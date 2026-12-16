import { db } from "./db";
import { readSessionSlices, migrateLegacySessions } from './session-reader';
import { normalizeQuotaPeriods, sameQuotaReset } from "../public/dashboard/quota-periods.js";

type NodeRow = { id: string; alias: string; enrolled_at: string; last_seen: string | null; revoked_at: string | null; privacy_json: string; short_quota_json: string | null; quota_json: string | null; quota_history_json: string | null; analyzer_version: number; last_generated_at: string | null; last_payload_hash: string | null };
type SessionRow = { node_id: string; snapshot_json: string };

export async function quotaMetadataForOwner(ownerId: string, includeFirstSession = false, includeQuotaHistory = true, includeCurrentObservations = false) {
  const database = db();
  if (includeFirstSession) await migrateLegacySessions(database, ownerId);
  const query = quotaMetadataQuery(database, ownerId, includeFirstSession, includeQuotaHistory, includeCurrentObservations);
  const results = typeof database.batch === 'function'
    ? await database.batch(query.statements)
    : await Promise.all(query.statements.map(statement => statement.all()));
  return query.finish(results);
}

export function quotaMetadataQuery(database: D1Database, ownerId: string, includeFirstSession: boolean, includeQuotaHistory: boolean, includeCurrentObservations: boolean) {
  const statements = [
    database.prepare(`SELECT id, alias, enrolled_at, last_seen, revoked_at, privacy_json,
      CASE WHEN json_valid(short_quota_json) THEN ${includeQuotaHistory ? 'short_quota_json' : "json_remove(short_quota_json,'$.observations')"} END AS short_quota_json,
      CASE WHEN json_valid(quota_json) THEN ${includeQuotaHistory || includeCurrentObservations ? 'quota_json' : "json_remove(quota_json,'$.observations')"} END AS quota_json,
      ${includeQuotaHistory ? "CASE WHEN json_valid(quota_history_json) THEN CASE WHEN json_type(quota_history_json)='array' THEN quota_history_json END END" : 'NULL'} AS quota_history_json,
      analyzer_version, last_generated_at, last_payload_hash FROM mesh_nodes WHERE owner_id = ? ORDER BY alias`).bind(ownerId),
    database.prepare(`SELECT COUNT(*) AS total${includeFirstSession ? ", MIN(s.started_at) AS first_session_at" : ""} FROM mesh_sessions s JOIN mesh_nodes n ON n.id = s.node_id WHERE n.owner_id = ? AND n.revoked_at IS NULL`).bind(ownerId),
    database.prepare("SELECT theme FROM dashboard_preferences WHERE owner_id = ?").bind(ownerId),
  ];
  return { statements, finish: (results: D1Result[]) => formatQuotaMetadata(results, includeCurrentObservations) };
}

async function formatQuotaMetadata(results: D1Result[], includeCurrentObservations: boolean) {
  const nodes = (results[0].results || []) as NodeRow[];
  const count = results[1].results[0] as { total: number; first_session_at?: string | null } | undefined;
  const preferences = results[2].results[0] as { theme: string } | undefined;
  const active = nodes.filter((node) => !node.revoked_at);
  const quotas = active.filter((node) => node.quota_json).map((node) => ({ ...JSON.parse(node.quota_json!), nodeId: node.id, nodeAlias: node.alias, receivedAt: node.last_seen }));
  quotas.sort((a, b) => String(b.observedAt || b.receivedAt).localeCompare(String(a.observedAt || a.receivedAt)));
  const shortQuotas = active.filter((node) => node.short_quota_json).map((node) => ({ ...JSON.parse(node.short_quota_json!), nodeId: node.id, nodeAlias: node.alias, receivedAt: node.last_seen }));
  shortQuotas.sort((a, b) => String(b.observedAt || b.receivedAt).localeCompare(String(a.observedAt || a.receivedAt)));
  const quotaHistory = active.flatMap((node) => node.quota_history_json
    ? (JSON.parse(node.quota_history_json) as (Record<string, unknown> & {observedAt?:string})[]).map((quota) => ({ ...quota, nodeId: node.id, nodeAlias: node.alias, receivedAt: node.last_seen }))
    : []);
  quotaHistory.sort((a, b) => String(b.observedAt || b.receivedAt).localeCompare(String(a.observedAt || a.receivedAt)));
  const currentQuotas = includeCurrentObservations && quotas.length ? quotas.filter(quota => sameQuotaReset(quota.resetsAt, quotas[0].resetsAt)) : [];
  const uniqueQuotaHistory = normalizeQuotaPeriods({ weeklyQuotaHistory: [...quotaHistory, ...currentQuotas], weeklyQuota: quotas[0] });
  const metadata = {
    theme: preferences?.theme || null,
    apiVersion: 1,
    analyzerVersion: Math.max(0, ...active.map((node) => node.analyzer_version || 0)),
    generatedAt: active.map((node) => node.last_generated_at || node.enrolled_at).sort().at(-1) || "1970-01-01T00:00:00.000Z",
    source: { mode: "mesh", sessionsAvailable: active.length > 0, archivedSessionsAvailable: false, sessionIndexAvailable: false },
    fiveHourQuota: shortQuotas[0] || null,
    weeklyQuota: uniqueQuotaHistory[0] || quotas[0] || null,
    weeklyQuotaHistory: uniqueQuotaHistory,
    nodes: nodes.map((node) => ({ id: node.id, alias: node.alias, enrolledAt: node.enrolled_at, lastSeen: node.last_seen, lastGeneratedAt: node.last_generated_at, revokedAt: node.revoked_at, privacy: JSON.parse(node.privacy_json) })),
    sessions: [],
    sessionCount: count?.total || 0,
    firstSessionAt: count?.first_session_at || null,
    quotaOnly: true,
    errorCount: 0,
  };
  // Signed reads update last_seen, but do not change usage. They must not invalidate it.
  const content = JSON.stringify([metadata,nodes.map(node=>node.last_payload_hash)], (key, value) => ["lastSeen", "receivedAt", "firstSessionAt"].includes(key) ? undefined : value);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  const revision = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { ...metadata, revision };
}

export async function aggregateUsageForOwner(ownerId: string) {
  const metadata = await quotaMetadataForOwner(ownerId);
  const byId = new Map(metadata.nodes.map((node) => [node.id, node]));
  const sessions: Record<string, unknown>[] = [];
  await readSessionSlices(db(),ownerId,'0001-01-01','9999-12-31',true,null,(row: SessionRow) => {
    const node = byId.get(row.node_id);
    if (!node) return;
    const session = JSON.parse(row.snapshot_json);
    sessions.push({ ...session, id: `${node.id}:${session.id}`, sourceSessionId: session.id, nodeId: node.id, nodeAlias: node.alias });
  },false,{allSessions:true});
  return { ...metadata, quotaOnly: false, sessions: sessions.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))) };
}

export async function administrationSummaryForOwner(ownerId: string) {
  const metadata = await quotaMetadataForOwner(ownerId, false, false);
  // Session snapshots retain their top-level totals after relational migration.
  // Older snapshots can fall back to their arrays or indexed relational rows.
  // Only one aggregate row per machine leaves D1.
  const summary = await db().prepare(`SELECT s.node_id AS nodeId, COUNT(*) AS sessionCount,
    SUM(coalesce(json_extract(s.snapshot_json,'$.modelCalls'),
      json_array_length(s.snapshot_json,'$.calls'),
      (SELECT COUNT(*) FROM usage_calls c WHERE c.node_id=s.node_id AND c.session_id=s.session_id))) AS calls,
    SUM(coalesce(json_extract(s.snapshot_json,'$.usage.totalTokens'),
      (SELECT SUM(json_extract(c.value,'$.usage.totalTokens')) FROM json_each(s.snapshot_json,'$.calls') c),
      (SELECT SUM(c.total_tokens) FROM usage_calls c WHERE c.node_id=s.node_id AND c.session_id=s.session_id),0)) AS tokens
    FROM mesh_sessions s JOIN mesh_nodes n ON n.id=s.node_id
    WHERE n.owner_id=? AND n.revoked_at IS NULL GROUP BY s.node_id`).bind(ownerId)
    .all<{ nodeId: string; sessionCount: number; calls: number; tokens: number }>();
  const byNode = new Map((summary.results || []).map(row => [row.nodeId, row]));
  const totals = (summary.results || []).reduce((total, row) => ({
    sessions: total.sessions + row.sessionCount,
    calls: total.calls + row.calls,
    tokens: total.tokens + row.tokens,
  }), { sessions: 0, calls: 0, tokens: 0 });
  return {
    ...metadata,
    nodes: metadata.nodes.map(node => ({ ...node, sessionCount: byNode.get(node.id)?.sessionCount || 0 })),
    totals,
  };
}
