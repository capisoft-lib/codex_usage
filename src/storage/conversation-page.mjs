import { DAY_MS } from './daily-rollups.mjs';
import { dailyGroupBy, groupedCall, groupedTurn } from './relational-reader.mjs';
import { dailyUsage, valid as validDailyUsage, subscriptionTokens, projectSubscriptionStatement } from './project-rollups.mjs';

export function canPageConversations(q) {
  return q.view === 'conversations' && !q.id &&
    ['lastCall','tokens','calls','title','node','project','model','cost'].includes(q.sortKey || 'lastCall') &&
    Number.isSafeInteger(q.page) && Number.isSafeInteger(q.pageSize) && Number.isFinite(Number(q.usageThreshold || 0));
}

export function needsConversationIndex(q) {
  return Boolean(q.search || q.projectFilter || !['lastCall','tokens','calls'].includes(q.sortKey || 'lastCall'));
}

// Locale-sensitive search, project aliases and user pricing need JS. Read
// compact daily figures in bounded chunks and keep just the ranking fields.
const indexLimit = 8192;
export function conversationIndexStatement(database, owner, q, node = '', session = '') {
  const lo = Number.isFinite(q.start) ? q.start : -8640000000000000;
  const hi = Number.isFinite(q.end) ? q.end : 8640000000000000;
  const params = [owner];
  let filter = '';
  if (q.node && q.node !== 'all') { filter += ' AND s.node_id=?'; params.push(q.node); }
  if (q.folders.length) {
    filter += " AND coalesce(s.cwd,'') IN (SELECT value FROM json_each(?))";
    params.push(JSON.stringify(q.folders));
  }
  // Old single-group days have no ordinal. Rebuild only ambiguous groups
  // when model order affects filtering, without invalidating project prices.
  const ordered = q.search || q.sortKey === 'model';
  const orderReady = ordered ? "AND (json_array_length(d.project_usage,'$.groups')<=1 OR json_extract(d.project_usage,'$.groups[0].ord') IS NOT NULL)" : '';
  const needProject = q.folders.length || q.search || q.projectFilter || q.sortKey === 'project';
  const needTitle = q.search || q.sortKey === 'title';
  const project = needProject ? `,s.cwd,json_extract(s.snapshot_json,'$.projectName') projectName,
      json_extract(s.snapshot_json,'$.projectGitHubUrl') projectGitHubUrl` : '';
  return database.prepare(`WITH candidates AS MATERIALIZED (
    SELECT s.node_id,s.session_id${needTitle ? ',s.title' : ''}${project}
    FROM mesh_nodes n CROSS JOIN mesh_sessions s WHERE n.owner_id=? AND n.revoked_at IS NULL AND s.node_id=n.id
      AND s.last_call_day>=${lo/DAY_MS+2440587.5} AND s.first_call_day<=${hi/DAY_MS+2440587.5}
      ${filter} AND (s.node_id,s.session_id)>(?,?) ORDER BY s.node_id,s.session_id LIMIT ${indexLimit}
  )
  SELECT s.*,(SELECT json_group_array(json_extract(CASE
    WHEN d.day_ms>=${lo} AND d.day_ms+${DAY_MS}-1<=${hi} AND ${validDailyUsage} ${orderReady}
    THEN d.project_usage ELSE ${dailyUsage('AND c.timestamp_ms BETWEEN '+lo+' AND '+hi)} END,'$.groups'))
    FROM usage_rollup_days d WHERE d.node_id=s.node_id AND d.session_id=s.session_id
      AND d.day_ms BETWEEN ${Math.floor(lo/DAY_MS)*DAY_MS} AND ${Math.floor(hi/DAY_MS)*DAY_MS}) AS days
    FROM candidates s ORDER BY s.node_id,s.session_id`).bind(...params,node,session);
}

/** @param {{results: unknown[]} | null} [first] First chunk already fetched with the dashboard metadata. */
export async function selectConversationPage(database, owner, builder, nodes, local = false, first = null) {
  const q = builder.query;
  if (!needsConversationIndex(q)) return null;
  const ordered = q.search || q.sortKey === 'model';
  let batch = first ?? await conversationIndexStatement(database,owner,q).all();
  for (;;) {
    const {results} = batch;
    for (const row of results) {
      const groups = JSON.parse(row.days).flat();
      if (ordered) groups.sort((a,b)=>(a.ord ?? 0)-(b.ord ?? 0));
      const calls = groups.map(g => ({
        timestamp:g.t,model:g.m,effort:g.e,serviceTier:g.s,_count:g.n,usage:{inputTokens:g.x},
        _totals:{inputTokens:g.i,cachedInputTokens:g.k,outputTokens:g.o,reasoningOutputTokens:g.r,totalTokens:g.a,
          ...(g.w == null ? {} : {cacheWriteInputTokens:g.w})},
      }));
      builder.add({id:local ? row.session_id : row.node_id+':'+row.session_id,sourceSessionId:row.session_id,
        nodeId:row.node_id,nodeAlias:nodes.get(row.node_id)?.alias,title:row.title,cwd:row.cwd,
        projectName:row.projectName,projectGitHubUrl:row.projectGitHubUrl,calls}, {indexOnly:true});
    }
    if (results.length<indexLimit) break;
    const last = results.at(-1);
    batch = await conversationIndexStatement(database,owner,q,last.node_id,last.session_id).all();
  }
  return builder.takeConversationPage();
}

// Only rank identifiers and the requested sort key. Do not fetch a snapshot,
// group turns or run the price catalog for off-page conversations.
function visibleStatement(database, owner, q, scan, selection) {
  const lo = Number.isFinite(q.start) ? q.start : -8640000000000000;
  const hi = Number.isFinite(q.end) ? q.end : 8640000000000000;
  const model = q.model && q.model !== 'all';
  const params = [owner];
  const bind = value => { params.push(value); return '?' + params.length; };
  const modelParam = model ? bind(q.model) : null;
  const filter = model ? ` AND c.model=${modelParam}` : '';
  const sessionScope = `mesh_nodes n CROSS JOIN mesh_sessions s
    WHERE n.owner_id=?1 AND n.revoked_at IS NULL AND s.node_id=n.id
    AND s.last_call_day>=${lo/DAY_MS+2440587.5} AND s.first_call_day<=${hi/DAY_MS+2440587.5}
    ${q.node && q.node !== 'all' ? 'AND s.node_id='+bind(q.node) : ''}
    ${q.folders.length ? "AND coalesce(s.cwd,'') IN (SELECT value FROM json_each("+bind(JSON.stringify(q.folders))+"))" : ''}`;
  const calls = `usage_calls c INDEXED BY usage_calls_session_time
    WHERE c.node_id=s.node_id AND c.session_id=s.session_id AND c.timestamp_ms BETWEEN ${lo} AND ${hi}${filter}`;
  const threshold = Number(q.usageThreshold) || 0;
  const key = q.sortKey || 'lastCall';
  // With an open end the indexed session bound is already exact. For custom
  // end dates and model filters find the last matching event in the time index.
  const last = `(SELECT max(c.timestamp_ms) FROM ${calls})`;
  const lastTime = model ? last : `CASE WHEN s.last_call_day<=${hi/DAY_MS+2440587.5}
    THEN round((s.last_call_day-2440587.5)*${DAY_MS}) ELSE ${last} END`;
  let candidates = `SELECT s.node_id,s.session_id,${lastTime} AS sort_value FROM ${sessionScope}`;
  if (selection) {
    candidates = `SELECT s.node_id,s.session_id,1 sort_value FROM ${sessionScope}
      AND (s.node_id,s.session_id) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(${bind(JSON.stringify(selection.ids))}))`;
  } else if (threshold || key === 'tokens' || key === 'calls') {
    const sort = key === 'calls' ? "sum(json_extract(j.value,'$.n'))" : key === 'tokens'
      ? "sum(json_extract(j.value,'$.a'))" : "max(julianday(json_extract(j.value,'$.t')))";
    candidates = `WITH days AS MATERIALIZED (
      SELECT s.node_id,s.session_id,CASE WHEN d.day_ms>=${lo} AND d.day_ms+${DAY_MS}-1<=${hi} AND ${validDailyUsage}
        THEN d.project_usage ELSE ${dailyUsage('AND c.timestamp_ms BETWEEN '+lo+' AND '+hi)} END usage
      FROM (SELECT s.node_id,s.session_id FROM ${sessionScope}) s
      JOIN usage_rollup_days d ON d.node_id=s.node_id AND d.session_id=s.session_id
        AND d.day_ms BETWEEN ${Math.floor(lo/DAY_MS)*DAY_MS} AND ${Math.floor(hi/DAY_MS)*DAY_MS}
    )
    SELECT node_id,session_id,${sort} sort_value FROM days CROSS JOIN json_each(usage,'$.groups') j
    ${model ? "WHERE json_extract(j.value,'$.m')="+modelParam : ''}
    GROUP BY node_id,session_id HAVING sum(json_extract(j.value,'$.a'))>=${bind(threshold)}`;
  }
  const direction = q.sortDirection === 'asc' ? 'ASC' : 'DESC';
  const size = q.pageSize;
  const offset = Math.min(Number.MAX_SAFE_INTEGER,(q.page-1)*size);
  // Only the numerator is scoped to the visible sessions and selected model.
  // Billing boundaries are half-open, even across a local DST transition.
  let share = 'NULL';
  if (scan) {
    const cuts = scan.boundaries.filter(t => t>lo && t<=hi && t>scan.scanFrom && t<=scan.scanTo).sort((a,b)=>a-b);
    const segment = cuts.length ? `CASE ${cuts.map((t,i)=>`WHEN c.timestamp_ms<${t} THEN ${i}`).join(' ')} ELSE ${cuts.length} END` : '(0+0)';
    share = `(SELECT json_group_array(json_array(stamp,tokens)) FROM (
      SELECT max(c.timestamp_ms) stamp,sum(${subscriptionTokens}) tokens FROM ${calls}
      AND c.timestamp_ms BETWEEN ${scan.scanFrom} AND ${scan.scanTo} GROUP BY ${segment}))`;
  }
  return database.prepare(`WITH candidates AS MATERIALIZED (${candidates}),
    matched AS MATERIALIZED (SELECT * FROM candidates WHERE sort_value IS NOT NULL),
    total AS (SELECT count(*) n FROM matched),
    page AS MATERIALIZED (
      SELECT * FROM matched ORDER BY sort_value ${direction},node_id ${direction},session_id ${direction}
      LIMIT ${size} OFFSET (SELECT min(${offset},max(0,(n-1)/${size})*${size}) FROM total)
    )
    SELECT s.node_id,s.session_id,s.snapshot_json,(SELECT n FROM total) AS total,
      (SELECT json_group_array(json(value)) FROM (
        SELECT ${groupedCall} value FROM ${calls} GROUP BY ${dailyGroupBy} ORDER BY min(c.ordinal))) AS calls,
      (SELECT json_group_array(json(value)) FROM (
        SELECT ${groupedTurn} value FROM usage_turns t INDEXED BY usage_turns_session_time
        WHERE t.node_id=s.node_id AND t.session_id=s.session_id AND t.started_ms BETWEEN ${lo} AND ${hi}
        ${model ? 'AND t.model='+modelParam : ''} GROUP BY t.model)) AS turns,
      ${share} AS activity
    FROM page p JOIN mesh_sessions s ON s.node_id=p.node_id AND s.session_id=p.session_id`).bind(...params);
}

export function conversationStatements(database, owner, builder, selection = null) {
  const scan = builder.subscriptionActivity;
  return [
    visibleStatement(database,owner,builder.query,scan,selection),
    database.prepare(`SELECT DISTINCT coalesce(s.cwd,'') cwd FROM mesh_nodes n JOIN mesh_sessions s ON s.node_id=n.id
      WHERE n.owner_id=? AND n.revoked_at IS NULL`).bind(owner),
    database.prepare(`SELECT DISTINCT m.model FROM mesh_nodes n JOIN usage_session_models m ON m.node_id=n.id
      WHERE n.owner_id=? AND n.revoked_at IS NULL`).bind(owner),
    ...(scan ? [projectSubscriptionStatement(database,owner,builder.query,scan,true)] : []),
  ];
}

export function applyConversationPage(builder, results, nodes, local = false, selection = null) {
  const [page,folders,models,totals] = results;
  builder.setConversationPage(selection?.total ?? page.results[0]?.total ?? 0,folders.results.map(r=>r.cwd),models.results.map(r=>r.model),
    JSON.parse(totals?.results[0]?.activity ?? '[]'));
  for (const row of page.results) {
    const session = JSON.parse(row.snapshot_json);
    builder.add({...session, ...(local ? {} : {id:row.node_id+':'+row.session_id,sourceSessionId:row.session_id,
      nodeId:row.node_id,nodeAlias:nodes.get(row.node_id)?.alias}),
      calls:JSON.parse(row.calls),turns:JSON.parse(row.turns),_subscriptionTokens:JSON.parse(row.activity ?? '[]')});
  }
}
