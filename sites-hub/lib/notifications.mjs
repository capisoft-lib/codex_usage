import { createNotificationEngine } from "../../src/notification-engine.mjs";
import { delivery } from "../../src/notification-delivery.mjs";
import { latestResetDeadlineMetadata } from "../../public/reset-deadlines.js";

async function readings(db, owner) {
  // Avoid materializing conversations or historical observations on each cron tick.
  const { results } = await db.prepare(`SELECT
    CASE WHEN json_valid(quota_json) THEN json_remove(quota_json, '$.observations', '$.creditBalanceObservations') END AS weekly,
    short_quota_json AS short FROM mesh_nodes WHERE owner_id=? AND revoked_at IS NULL`).bind(owner).all();
  const byTime = key => results.filter(row => row[key]).map(row => JSON.parse(row[key]))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
  const weeks = byTime("weekly"), shorts = byTime("short");
  const metadata = latestResetDeadlineMetadata([...weeks, ...shorts]);
  return { weeklyQuota: { ...weeks[0], ...metadata }, fiveHourQuota: shorts[0] };
}

export async function hostedNotifications(db, owner, origin, options = {}) {
  const row = await db.prepare("SELECT revision, state_json FROM dashboard_notifications WHERE owner_id=?")
    .bind(owner).first();
  let rev = row?.revision || 0;
  const initial = row ? JSON.parse(row.state_json) : null;
  const transport = delivery({ env: { NOTIFY_PUSH_CONTACT: origin }, fetchImpl: options.fetchImpl });
  // Only the request that commits the event IDs may deliver. A concurrent
  // scheduler or browser edit must re-read the owner's latest state.
  async function persist(state) {
    const result = await db.prepare(`INSERT INTO dashboard_notifications(owner_id,revision,enabled,state_json)
      VALUES (?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET revision=excluded.revision,
      enabled=excluded.enabled,state_json=excluded.state_json WHERE dashboard_notifications.revision=?`)
      .bind(owner, rev + 1, Number(state.settings.enabled), JSON.stringify(state), rev).run();
    if (!result.meta.changes) throw Object.assign(new Error("Conflict"), { status: 409 });
    rev++;
  }
  return createNotificationEngine({ initial, persist, sources: ["centralized"], getData: () => readings(db, owner),
    transport, clock: options.clock, cachedReminders: true });
}

export async function checkOwners(db, origin) {
  const { results } = await db.prepare("SELECT owner_id FROM dashboard_notifications WHERE enabled=1").all();
  for (const { owner_id } of results) {
    const engine = await hostedNotifications(db, owner_id, origin);
    await engine.tick();
  }
}
