import { PRICING_CATALOG } from '../../public/pricing-catalog.js';
import { DAY_MS } from './daily-rollups.mjs';
import { migrateLegacySessions } from './relational-reader.mjs';

// Keep additive counters, not a price frozen at ingestion. The tariff engine
// still applies the current catalog and the viewer's overrides at read time.
const thresholds = [...new Set(PRICING_CATALOG.map(r => r.longContextThreshold).filter(Boolean))].sort((a,b) => a-b);
const signature = 'p1_' + thresholds.join('_');
export const valid = "json_extract(d.project_usage,'$.v')='" + signature + "'";
const invalid = `c.input_tokens<0 OR c.cached_input_tokens<0 OR c.output_tokens<0 OR coalesce(c.cache_write_input_tokens,0)<0
  OR c.cached_input_tokens+coalesce(c.cache_write_input_tokens,0)>c.input_tokens`;
export const subscriptionTokens = 'CASE WHEN c.total_tokens>0 THEN c.total_tokens ELSE max(0,c.input_tokens)+max(0,c.output_tokens) END';
const bands = [
  'c.cache_write_input_tokens IS NULL', 'coalesce(c.cache_write_input_tokens,0)>0',
  'c.cached_input_tokens>0', 'c.input_tokens>c.cached_input_tokens',
  'c.input_tokens>c.cached_input_tokens+coalesce(c.cache_write_input_tokens,0)', 'c.output_tokens>0',
  ...thresholds.map(t => 'c.input_tokens>'+t),
].map((condition,i) => `((${condition}) << ${i})`).join(' | ');
const dayCalls = `usage_calls c INDEXED BY usage_calls_session_time
  WHERE c.node_id=d.node_id AND c.session_id=d.session_id
    AND c.timestamp_ms>=d.day_ms AND c.timestamp_ms<d.day_ms+${DAY_MS}`;

export function dailyUsage(extra = '') {
  return `(SELECT json_object('v','${signature}','tokens',sum(tokens),'groups',json_group_array(
    json_object('m',model,'e',effort,'s',service_tier,'b',band,'t',stamp,'n',calls,
      'i',i,'k',k,'o',o,'r',r,'a',a,'w',w,'x',context,'ord',first_ordinal)))
    FROM (SELECT c.model,c.effort,c.service_tier,max(c.timestamp) stamp,count(*) calls,min(c.ordinal) first_ordinal,
      CASE WHEN ${invalid} THEN -1-c.ordinal ELSE ${bands} END band,
      sum(c.input_tokens) i,sum(c.cached_input_tokens) k,sum(c.output_tokens) o,
      sum(c.reasoning_output_tokens) r,sum(c.total_tokens) a,sum(c.cache_write_input_tokens) w,
      max(c.input_tokens) context,sum(${subscriptionTokens}) tokens
      FROM ${dayCalls} ${extra} GROUP BY c.model,c.effort,c.service_tier,band))`;
}

// One statement re-reads only missing/invalidated session-days. A concurrent
// change either precedes this update or invalidates it via the dirty trigger.
export function refreshProjectDays(database, {node, owner}, limit = 256) {
  const scope = node != null ? 'd.node_id=?' :
    'd.node_id IN (SELECT id FROM mesh_nodes WHERE owner_id=? AND revoked_at IS NULL)';
  return database.prepare(`UPDATE usage_rollup_days AS d SET project_usage=${dailyUsage()}
    WHERE rowid IN (SELECT d.rowid FROM usage_rollup_days d WHERE ${scope}
      AND (d.project_usage IS NULL OR NOT (${valid}))
      ORDER BY d.day_ms DESC LIMIT ?)`).bind(node ?? owner,limit);
}

// Bounded and restartable. A failed cache fill cannot fail an accepted sync
// or hide any usage. Older installations catch up outside the HTTP response.
export async function refreshProjectBacklog(database, scope, batches = 32) {
  try {
    for (let i=0; i<batches; i++) {
      const result = await refreshProjectDays(database,scope,512).run();
      if (result.meta.changes < 512) break;
    }
  } catch {
    console.warn('dashboard.projects', {reason:'rollup_refresh_failed'});
  }
}

export function projectListQuery(q) {
  return q.view === 'projects' && !q.id && !q.project && !q.buckets?.length;
}

// Group by original metadata. Viewer-specific aliases are resolved afterwards,
// so changing a group never requires rewriting the daily cache.
function scope(q, start, end, totalsOnly = false) {
  const legacy = q.projectGroups.some(g => g.members.some(m => m.startsWith('session:')));
  const lo = Number.isFinite(start) ? start : -8640000000000000;
  const hi = Number.isFinite(end) ? end : 8640000000000000;
  const identity = totalsOnly ? 'NULL' : `json_array(s.cwd,json_extract(s.snapshot_json,'$.projectName'),
    json_extract(s.snapshot_json,'$.projectGitHubUrl')${legacy ? ',s.node_id,s.session_id' : ''})`;
  const source = `mesh_nodes n CROSS JOIN usage_rollup_days d
    ${totalsOnly ? '' : 'JOIN mesh_sessions s ON s.node_id=d.node_id AND s.session_id=d.session_id'}
    WHERE n.owner_id=?1 AND n.revoked_at IS NULL AND d.node_id=n.id
      AND d.day_ms BETWEEN ${Math.floor(lo/DAY_MS)*DAY_MS} AND ${Math.floor(hi/DAY_MS)*DAY_MS}`;
  return {identity, source, full:`d.day_ms>=${lo} AND d.day_ms+${DAY_MS}-1<=${hi}`,
    range:`AND c.timestamp_ms BETWEEN ${lo} AND ${hi}`};
}

function project(key) {
  const [cwd,projectName,projectGitHubUrl,nodeId,sourceSessionId] = JSON.parse(key);
  return {cwd,projectName,projectGitHubUrl,nodeId,sourceSessionId};
}

export async function readProjectList(database, owner, builder) {
  await migrateLegacySessions(database,owner);
  const {results} = await projectListStatement(database,owner,builder.query).all();
  return applyProjectList(builder,results);
}

export function projectListStatement(database, owner, q) {
  const {identity,source,full,range} = scope(q,q.start,q.end);
  // A session spanning many days contributes once to the session count.
  // Never combine bad counters with a valid group, even across sessions.
  const sql = `WITH days AS MATERIALIZED (
    SELECT s.rowid sid,s.node_id,s.session_id,${identity} p,d.day_ms,
      d.project_usage IS NULL OR NOT (${valid}) missing,
      CASE WHEN ${full} AND ${valid} THEN d.project_usage ELSE ${dailyUsage(range)} END u FROM ${source}
  ), matched AS MATERIALIZED (
    SELECT DISTINCT sid,node_id,session_id,p FROM days WHERE json_extract(u,'$.tokens') IS NOT NULL
  ), counts AS (
    SELECT p,count(DISTINCT sid) sessions,json_group_array(DISTINCT m.model) models,
      min(json_array(a.node_id,a.session_id)) first_id
    FROM matched a LEFT JOIN usage_session_models m ON m.node_id=a.node_id AND m.session_id=a.session_id GROUP BY p
  ), totals AS (
    SELECT p,day_ms,json_extract(j.value,'$.m') m,json_extract(j.value,'$.e') e,
      json_extract(j.value,'$.s') tier,json_extract(j.value,'$.b') band,
      max(json_extract(j.value,'$.t')) t,max(json_extract(j.value,'$.x')) x,
      ${['n','i','k','o','r','a','w'].map(k => `sum(json_extract(j.value,'$.${k}')) ${k}`).join(',')}
    FROM days CROSS JOIN json_each(u,'$.groups') j
    GROUP BY p,day_ms,m,e,tier,band,CASE WHEN json_extract(j.value,'$.b')<0 THEN sid END
  )
  SELECT p,sessions,models,(SELECT max(missing) FROM days) pending,json_group_array(json_array(m,e,tier,t,x,n,i,k,o,r,a,w)) calls
  FROM counts JOIN totals USING(p) GROUP BY p ORDER BY first_id`;
  return database.prepare(sql).bind(owner);
}

export function applyProjectList(builder, results) {
  for (const row of results) {
    const calls = JSON.parse(row.calls).map(([model,effort,serviceTier,timestamp,context,_count,
      inputTokens,cachedInputTokens,outputTokens,reasoningOutputTokens,totalTokens,writes]) => ({
      model,effort,serviceTier,timestamp,_count,usage:{inputTokens:context},
      _totals:{inputTokens,cachedInputTokens,outputTokens,reasoningOutputTokens,totalTokens,
        ...(writes == null ? {} : {cacheWriteInputTokens:writes})},
    }));
    builder.addProjectTotals({...project(row.p),models:JSON.parse(row.models).filter(m => m != null),calls},row.sessions);
  }
  return Boolean(results[0]?.pending);
}

export async function readProjectSubscription(database, owner, builder) {
  const scan = builder.subscriptionActivity;
  if (!scan) return;
  await migrateLegacySessions(database,owner);
  const {results} = await projectSubscriptionStatement(database,owner,builder.query,scan).all();
  applyProjectSubscription(builder,results);
}

export function projectSubscriptionStatement(database, owner, q, scan, totalsOnly = false) {
  const {identity,source,full,range} = scope(q,scan.scanFrom,scan.scanTo,totalsOnly);
  const cuts = [...new Set(scan.boundaries.filter(t => t>scan.scanFrom && t<=scan.scanTo && t%DAY_MS))].sort((a,b)=>a-b);
  const blocked = [...new Set(cuts.map(t=>Math.floor(t/DAY_MS)*DAY_MS))];
  const whole = full + (blocked.length ? ` AND d.day_ms NOT IN (${blocked.join(',')})` : '');
  // Keep the entire cycle denominator. Only a split or unprepared day needs
  // raw counters, including the per-event fallback for missing totalTokens.
  const segment = cuts.length ? `CASE ${cuts.map((t,i)=>`WHEN c.timestamp_ms<${t} THEN ${i}`).join(' ')} ELSE ${cuts.length} END` : '(0+0)';
  return database.prepare(`WITH days AS MATERIALIZED (
    SELECT ${identity} p,d.node_id,d.session_id,d.day_ms,
      CASE WHEN ${whole} AND ${valid} THEN json_extract(d.project_usage,'$.tokens') END tokens,
      CASE WHEN ${whole} AND ${valid} THEN 1 ELSE 0 END ready FROM ${source}
  ), parts AS (
    SELECT p,day_ms t,sum(tokens) tokens FROM days WHERE ready AND tokens IS NOT NULL GROUP BY p,day_ms
    UNION ALL
    SELECT d.p,max(c.timestamp_ms),sum(${subscriptionTokens}) FROM days d CROSS JOIN ${dayCalls}
      AND NOT d.ready ${range} GROUP BY d.p,d.day_ms,${segment}
  ) SELECT p,json_group_array(json_array(t,tokens)) activity FROM parts GROUP BY p`).bind(owner);
}

export function applyProjectSubscription(builder, results) {
  for (const row of results) builder.addSubscription({...project(row.p),_subscriptionTokens:JSON.parse(row.activity)});
}
