import { DAY_MS } from './daily-rollups.mjs';
import { groupedTurn } from './relational-reader.mjs';
import { dailyUsage, valid as validDailyUsage, subscriptionTokens, projectSubscriptionStatement } from './project-rollups.mjs';

export function canPageConversations(q) {
  return q.view === 'conversations' && !q.id &&
    ['lastCall','tokens','calls','title','node','project','model','cost','subscription'].includes(q.sortKey || 'lastCall') &&
    Number.isSafeInteger(q.page) && Number.isSafeInteger(q.pageSize) && Number.isFinite(Number(q.usageThreshold || 0));
}

export function needsConversationIndex(q) {
  return Boolean(q.search || q.projectFilter || !['lastCall','tokens','calls'].includes(q.sortKey || 'lastCall'));
}

// Fetch the columns used by this ranking only. Compact tuples avoid sending
// daily JSON property names and unused counters for thousands of sessions.
const indexLimit = 16384;
function needsGroups(q) {
  return q.sortKey !== 'subscription' || q.search || Number(q.usageThreshold) > 0;
}
function orderedGroups(q) {
  return q.sortKey === 'model' || /[\s,]/.test(q.search || '');
}
function dayExpressions(lo, hi, model, scan) {
  const days = `WHERE d.node_id=s.node_id AND d.session_id=s.session_id
    AND d.day_ms BETWEEN ${Math.floor(lo/DAY_MS)*DAY_MS} AND ${Math.floor(hi/DAY_MS)*DAY_MS}`;
  const ready = `d.day_ms>=${lo} AND d.day_ms+${DAY_MS}-1<=${hi} AND ${validDailyUsage}`;
  function groups(tuple, ordered) {
    // Older rollups lack call ordinals. Only multi-model sessions need
    // reconstruction to retain the original ordering of their model names.
    const orderReady = ordered && !model ? `AND (json_extract(d.project_usage,'$.groups[0].ord') IS NOT NULL
      OR NOT EXISTS (SELECT 1 FROM usage_session_models m WHERE m.node_id=d.node_id AND m.session_id=d.session_id
        AND m.model IS NOT json_extract(d.project_usage,'$.groups[0].m')))` : '';
    return `(SELECT json_group_array(${tuple}) FROM usage_rollup_days d
      CROSS JOIN json_each(CASE WHEN ${ready} ${orderReady} THEN d.project_usage
        ELSE ${dailyUsage('AND c.timestamp_ms BETWEEN '+lo+' AND '+hi)} END,'$.groups') j
      ${days} ${model ? "AND json_extract(j.value,'$.m')="+model : ''})`;
  }
  function activity() {
    // Split only partial UTC days and local billing boundaries. For a model
    // filter, per-call fallback tokens must also be scoped to that model.
    const cuts = [...new Set([...(scan?.boundaries || []), (scan?.scanTo ?? hi)+1]
      .filter(t=>t>lo && t<=hi && t%DAY_MS))].sort((a,b)=>a-b);
    const blocked = [...new Set(cuts.map(t=>Math.floor(t/DAY_MS)*DAY_MS))];
    const whole = blocked.length ? ' AND d.day_ms NOT IN ('+blocked.join(',')+')' : '';
    const segment = cuts.length ? 'CASE '+cuts.map((t,i)=>`WHEN c.timestamp_ms<${t} THEN ${i}`).join(' ')+` ELSE ${cuts.length} END` : '(0+0)';
    const raw = `(SELECT json_group_array(json_array(stamp,tokens)) FROM (
      SELECT max(c.timestamp_ms) stamp,sum(${subscriptionTokens}) tokens
      FROM usage_calls c INDEXED BY usage_calls_session_time
      WHERE c.node_id=d.node_id AND c.session_id=d.session_id
        AND c.timestamp_ms>=d.day_ms AND c.timestamp_ms<d.day_ms+${DAY_MS}
        AND c.timestamp_ms BETWEEN ${lo} AND ${hi} ${model ? 'AND c.model='+model : ''} GROUP BY ${segment}))`;
    const single = model ? " AND json_array_length(d.project_usage,'$.groups')=1 AND json_extract(d.project_usage,'$.groups[0].m')="+model : '';
    return `(SELECT json_group_array(json(CASE WHEN ${ready}${whole}${single}
      THEN json_array(json_array(d.day_ms,json_extract(d.project_usage,'$.tokens'))) ELSE ${raw} END))
      FROM usage_rollup_days d ${days})`;
  }
  return {groups,activity};
}

function indexStatement(database, owner, q, scan, node = '', session = '') {
  const lo = Number.isFinite(q.start) ? q.start : -8640000000000000;
  const hi = Number.isFinite(q.end) ? q.end : 8640000000000000;
  const params = [owner];
  const bind = value => { params.push(value); return '?' + params.length; };
  let filter = '';
  if (q.node && q.node !== 'all') filter += ' AND s.node_id='+bind(q.node);
  if (q.folders.length) filter += " AND coalesce(s.cwd,'') IN (SELECT value FROM json_each("+bind(JSON.stringify(q.folders))+"))";
  const model = q.model && q.model !== 'all' ? bind(q.model) : null;
  const project = q.search || q.projectFilter || q.sortKey === 'project'
    ? "json_array(s.cwd,json_extract(s.snapshot_json,'$.projectName'),json_extract(s.snapshot_json,'$.projectGitHubUrl'))" : 'NULL';
  const days = dayExpressions(lo,hi,model,scan);
  let groups = 'NULL', activity = 'NULL';
  if (needsGroups(q)) {
    const ordered = orderedGroups(q);
    const fields = ['t','m','e','s','n','a',...(ordered ? ['ord'] : []),...(q.sortKey==='cost' ? ['i','k','o','w','x'] : [])];
    const paths = fields.map(key => "'$."+key+"'").join(',');
    groups = days.groups('json_extract(j.value,'+paths+')',ordered);
  }
  if (q.sortKey === 'subscription') activity = days.activity();
  // Batch adjacent tuples so D1 doesn't repeat session keys, node identifiers
  // and column names on every record. Keep the cursor on the same unique key.
  return database.prepare(`WITH candidates AS (
    SELECT s.node_id,s.session_id,${q.search || q.sortKey === 'title' ? 's.title' : 'NULL'} title,
      ${project} AS project,${groups} AS calls,${activity} AS activity,
      (row_number() OVER (ORDER BY s.node_id,s.session_id)-1)/32 AS chunk
    FROM mesh_nodes n CROSS JOIN mesh_sessions s WHERE n.owner_id=?1 AND n.revoked_at IS NULL AND s.node_id=n.id
      AND s.last_call_day>=${lo/DAY_MS+2440587.5} AND s.first_call_day<=${hi/DAY_MS+2440587.5}
      ${filter} AND (s.node_id,s.session_id)>(${bind(node)},${bind(session)}) ORDER BY s.node_id,s.session_id LIMIT ${indexLimit}
  )
  SELECT node_id,max(session_id) last_id,count(*) n,
    json_group_array(json_array(session_id,title,json(project),json(calls),json(activity))) entries
    FROM candidates GROUP BY node_id,chunk ORDER BY node_id,chunk`).bind(...params);
}

export function conversationIndexStatements(database, owner, builder) {
  const q = builder.query, scan = builder.subscriptionActivity;
  return [indexStatement(database,owner,q,scan),
    ...(q.sortKey === 'subscription' && scan ? [projectSubscriptionStatement(database,owner,q,scan,true)] : [])];
}

/** @param {Array<{results: any[]}> | null} [first] Initial batch fetched with dashboard metadata. */
export async function selectConversationPage(database, owner, builder, nodes, local = false, first = null) {
  const q = builder.query;
  if (!needsConversationIndex(q)) return null;
  const ordered = orderedGroups(q);
  const [initial,totals] = first ?? await Promise.all(conversationIndexStatements(database,owner,builder).map(stmt=>stmt.all()));
  let {results} = initial;
  for (;;) {
    for (const row of results) {
      for (const [id,title,project,groups,days] of JSON.parse(row.entries)) {
        const activity = days?.flat() || [];
        if (groups ? !groups.length : !activity.length) continue;
        const [cwd,projectName,projectGitHubUrl] = project || [];
        if (ordered && groups) groups.sort((a,b)=>(a[6] ?? 0)-(b[6] ?? 0));
        const calls = (groups || []).map(group => {
          const [timestamp,model,effort,serviceTier,_count,totalTokens] = group;
          const call = {timestamp,model,effort,serviceTier,_count,usage:{totalTokens}};
          if (q.sortKey === 'cost') {
            const [inputTokens,cachedInputTokens,outputTokens,cacheWriteInputTokens,context] = group.slice(ordered ? 7 : 6);
            Object.assign(call.usage,{inputTokens,cachedInputTokens,outputTokens,...(cacheWriteInputTokens == null ? {} : {cacheWriteInputTokens})});
            call._contextInputTokens = context;
          }
          return call;
        });
        builder.addConversationIndex({id:local ? id : row.node_id+':'+id, sourceSessionId:id,
          nodeId:row.node_id,nodeAlias:nodes.get(row.node_id)?.alias,title,cwd,projectName,projectGitHubUrl},calls,activity);
      }
    }
    if (results.reduce((n,row)=>n+row.n,0)<indexLimit) break;
    const last = results.at(-1);
    results = (await indexStatement(database,owner,q,builder.subscriptionActivity,last.node_id,last.last_id).all()).results;
  }
  return builder.takeConversationPage(JSON.parse(totals?.results[0]?.activity ?? '[]'));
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
  const days = dayExpressions(lo,hi,modelParam,scan);
  return database.prepare(`WITH candidates AS MATERIALIZED (${candidates}),
    matched AS MATERIALIZED (SELECT * FROM candidates WHERE sort_value IS NOT NULL),
    total AS (SELECT count(*) n FROM matched),
    page AS MATERIALIZED (
      SELECT * FROM matched ORDER BY sort_value ${direction},node_id ${direction},session_id ${direction}
      LIMIT ${size} OFFSET (SELECT min(${offset},max(0,(n-1)/${size})*${size}) FROM total)
    )
    SELECT s.node_id,s.session_id,s.snapshot_json,(SELECT n FROM total) AS total,
      ${days.groups('json(j.value)',true)} AS calls,
      (SELECT json_group_array(json(value)) FROM (
        SELECT ${groupedTurn} value FROM usage_turns t INDEXED BY usage_turns_session_time
        WHERE t.node_id=s.node_id AND t.session_id=s.session_id AND t.started_ms BETWEEN ${lo} AND ${hi}
        ${model ? 'AND t.model='+modelParam : ''} GROUP BY t.model)) AS turns,
      ${scan ? days.activity() : 'NULL'} AS activity
    FROM page p JOIN mesh_sessions s ON s.node_id=p.node_id AND s.session_id=p.session_id`).bind(...params);
}

export function conversationStatements(database, owner, builder, selection = null) {
  const scan = selection && builder.query.sortKey === 'subscription' ? null : builder.subscriptionActivity;
  return [
    visibleStatement(database,owner,builder.query,scan,selection),
    database.prepare(`SELECT DISTINCT coalesce(s.cwd,'') cwd FROM mesh_nodes n JOIN mesh_sessions s ON s.node_id=n.id
      WHERE n.owner_id=? AND n.revoked_at IS NULL`).bind(owner),
    database.prepare(`SELECT DISTINCT m.model FROM mesh_nodes n JOIN usage_session_models m ON m.node_id=n.id
      WHERE n.owner_id=? AND n.revoked_at IS NULL`).bind(owner),
    ...(scan ? [projectSubscriptionStatement(database,owner,builder.query,scan,true)] : []),
  ];
}

function visibleCalls(json) {
  return JSON.parse(json).sort((a,b)=>(a.ord ?? 0)-(b.ord ?? 0)).map(g => ({
    timestamp:g.t,model:g.m,effort:g.e,serviceTier:g.s,_count:g.n,usage:{inputTokens:g.x},
    _totals:{inputTokens:g.i,cachedInputTokens:g.k,outputTokens:g.o,reasoningOutputTokens:g.r,totalTokens:g.a,
      ...(g.w == null ? {} : {cacheWriteInputTokens:g.w})},
  }));
}

export function applyConversationPage(builder, results, nodes, local = false, selection = null) {
  const [page,folders,models,totals] = results;
  builder.setConversationPage(selection?.total ?? page.results[0]?.total ?? 0,folders.results.map(r=>r.cwd),models.results.map(r=>r.model),
    JSON.parse(totals?.results[0]?.activity ?? '[]'));
  for (const row of page.results) {
    const session = JSON.parse(row.snapshot_json);
    builder.add({...session, ...(local ? {} : {id:row.node_id+':'+row.session_id,sourceSessionId:row.session_id,
      nodeId:row.node_id,nodeAlias:nodes.get(row.node_id)?.alias}),
      calls:visibleCalls(row.calls),turns:JSON.parse(row.turns),_subscriptionTokens:JSON.parse(row.activity ?? '[]').flat()});
  }
}
