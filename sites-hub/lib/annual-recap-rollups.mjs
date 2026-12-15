// Probe one indexed timestamp per machine and UTC day. Empty days need no
// persisted row. A dirty day may have lost its last call and still needs cleanup.
const missingDays = `SELECT * FROM (
  WITH RECURSIVE days(day_ms) AS (
    SELECT ?2 UNION ALL SELECT day_ms+86400000 FROM days WHERE day_ms+86400000<=?3
  )
  SELECT n.id AS node_id,days.day_ms
  FROM mesh_nodes n CROSS JOIN days
  LEFT JOIN usage_recap_days d ON d.node_id=n.id AND d.day_ms=days.day_ms
  WHERE n.owner_id=?1 AND n.revoked_at IS NULL AND (d.dirty=1 OR (
    d.node_id IS NULL AND EXISTS (SELECT 1 FROM usage_calls c INDEXED BY usage_calls_node_time
      WHERE c.node_id=n.id AND c.timestamp_ms>=days.day_ms AND c.timestamp_ms<days.day_ms+86400000)
  ))
  ORDER BY days.day_ms DESC,n.id
)`;

const keys = `SELECT json_extract(value,'$[0]') AS node_id,json_extract(value,'$[1]') AS day_ms FROM json_each(?)`;

async function writeDays(database, days) {
  // Keep each grouping statement bounded. A batch groups the current source
  // rows and marks the result clean in one transaction, even if a sync races it.
  for (let offset = 0; offset < days.length; offset += 14) {
    const selection = JSON.stringify(days.slice(offset, offset + 14).map(row => [row.node_id, row.day_ms]));
    await database.batch([
      database.prepare(`INSERT INTO usage_recap_days(node_id,day_ms,dirty)
        SELECT k.node_id,k.day_ms,1 FROM (${keys}) k JOIN mesh_nodes n ON n.id=k.node_id
        WHERE true ON CONFLICT(node_id,day_ms) DO NOTHING`).bind(selection),
      database.prepare(`DELETE FROM usage_recap_rollups WHERE (node_id,day_ms) IN (
        SELECT k.node_id,k.day_ms FROM (${keys}) k JOIN usage_recap_days d
        ON d.node_id=k.node_id AND d.day_ms=k.day_ms WHERE d.dirty=1
      )`).bind(selection),
      database.prepare(`INSERT INTO usage_recap_rollups
        (node_id,day_ms,session_id,model,calls,input_tokens,cached_input_tokens,output_tokens,total_tokens)
        SELECT k.node_id,k.day_ms,c.session_id,c.model,count(*),
          sum(c.input_tokens),sum(c.cached_input_tokens),sum(c.output_tokens),sum(c.total_tokens)
        FROM (${keys}) k JOIN usage_recap_days d ON d.node_id=k.node_id AND d.day_ms=k.day_ms
        CROSS JOIN usage_calls c INDEXED BY usage_calls_node_time
        WHERE d.dirty=1 AND c.node_id=k.node_id AND c.timestamp_ms>=k.day_ms AND c.timestamp_ms<k.day_ms+86400000
        GROUP BY k.node_id,k.day_ms,c.session_id,c.model`).bind(selection),
      database.prepare(`UPDATE usage_recap_days SET dirty=0 WHERE dirty=1 AND (node_id,day_ms) IN (${keys})`).bind(selection),
    ]);
  }
}

export async function prepareRecapDays(database, owner, start, end) {
  const { results } = await database.prepare(missingDays).bind(owner, start, end).all();
  await writeDays(database, results);
}

const recapRows = `SELECT r.node_id,r.session_id,r.day_ms,r.model,r.calls,r.input_tokens,r.cached_input_tokens,
  r.output_tokens,r.total_tokens,s.cwd,json_extract(s.snapshot_json,'$.projectName') AS projectName,
  json_extract(s.snapshot_json,'$.projectGitHubUrl') AS projectGitHubUrl
  FROM mesh_nodes n JOIN usage_recap_days d ON d.node_id=n.id
  JOIN usage_recap_rollups r ON r.node_id=d.node_id AND r.day_ms=d.day_ms
  JOIN mesh_sessions s ON s.node_id=r.node_id AND s.session_id=r.session_id
  WHERE n.owner_id=? AND n.revoked_at IS NULL AND d.dirty=0 AND d.day_ms BETWEEN ? AND ?
  ORDER BY r.node_id,r.session_id,r.day_ms,r.model`;

export async function readRecapRollups(database, owner, start, end, extraStatements = []) {
  for (let attempt = 0; attempt < 2; attempt++) {
    // Both reads share a snapshot. A concurrent sync can invalidate a day,
    // but that day cannot silently disappear from the result.
    const [pending, summary, ...extraResults] = await database.batch([
      database.prepare(missingDays).bind(owner, start, end),
      database.prepare(recapRows).bind(owner, start, end),
      ...extraStatements,
    ]);
    if (pending.results.length) {
      if (attempt === 0) await writeDays(database, pending.results);
      continue;
    }

    return { sessions: recapSessions(summary.results), rebuilt: attempt > 0, extraResults };
  }
  return null;
}

function* recapSessions(rows) {
  let nodeId, sessionId, session;
  for (const row of rows) {
    if (row.node_id !== nodeId || row.session_id !== sessionId) {
      if (session) yield session;
      ({ node_id: nodeId, session_id: sessionId } = row);
      session = { id: `${nodeId}:${sessionId}`, nodeId, sourceSessionId: sessionId,
        cwd: row.cwd, projectName: row.projectName, projectGitHubUrl: row.projectGitHubUrl, calls: [] };
    }
    session.calls.push({
      timestamp: new Date(row.day_ms).toISOString(),
      model: row.model,
      _count: row.calls,
      _totals: { inputTokens: row.input_tokens, cachedInputTokens: row.cached_input_tokens,
        outputTokens: row.output_tokens, totalTokens: row.total_tokens },
    });
  }
  if (session) yield session;
}
