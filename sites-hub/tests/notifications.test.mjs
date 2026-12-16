import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createECDH, randomBytes } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

test("closed-tab notifications: private Worker, D1, cron, encrypted push, read receipts and revocation", async t => {
  const root = fileURLToPath(new URL("../dist/server/", import.meta.url));
  const delivered = [];
  const digest = randomBytes(32).toString("hex");
  let status = 201;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modulesRoot: root,
    modules: ["index.js", ...(await readdir(root, { recursive: true })).filter(name =>
      name !== "index.js" && name.endsWith(".js"))].map(name => ({ type: "ESModule", path: root + name })),
    compatibilityDate: "2026-08-13", compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"], bindings: { NOTIFY_SCHEDULER_DIGEST: digest },
    outboundService: async request => {
      delivered.push({ url: request.url, auth: request.headers.get("authorization"),
        encoding: request.headers.get("content-encoding"), bytes: await request.arrayBuffer() });
      return new Response(null, { status });
    },
  }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  const sql = await readFile(new URL("../drizzle/0011_notification_state.sql", import.meta.url), "utf8");
  await db.prepare(sql).run();
  await db.prepare("CREATE TABLE mesh_nodes(owner_id TEXT,quota_json TEXT,short_quota_json TEXT,revoked_at TEXT)").run();
  const origin = "https://private.example";
  const api = origin + "/api/notifications";
  const call = (input, owner = "owner") => mf.dispatchFetch(api, {
    method: input ? "POST" : "GET",
    headers: { origin, "x-codex-notifications": "1", "content-type": "application/json",
      "oai-authenticated-user-id": owner, "oai-authenticated-user-email": "test@example.org" },
    body: input ? JSON.stringify(input) : undefined,
  });
  const req = async input => {
    const response = await call(input);
    assert.equal(response.status, 200);
    return response.json();
  };
  const tick = (secret = digest) => mf.dispatchFetch(api + "/tick", {
    method: "POST", headers: { "x-mesh-schedule": secret },
  });
  assert.equal((await mf.dispatchFetch(api)).status, 401);
  assert.equal((await tick("bad")).status, 403);
  const { settings, pushKey, version } = await req({ action: "prepare" });
  assert.equal(pushKey.length, 87);
  settings.enabled = true;
  settings.rules["bank.before"].channels = ["push"];
  const device = { endpoint: "https://fcm.googleapis.com/fcm/send/synthetic",
    keys: { auth: randomBytes(16).toString("base64url"), p256dh: createECDH("prime256v1").generateKeys().toString("base64url") } };
  const view = await req({ action: "subscribe", device, settings, version });
  assert.equal(view.devices.length, 1);
  assert.equal(view.key, undefined);
  assert.ok(!JSON.stringify(view).includes(device.endpoint));
  assert.equal((await call({ action: "save", settings, version })).status, 409);
  const at = Date.now();
  const quota = { resetDeadlinesObservedAt: new Date(at - 7200000).toISOString(),
    resetDeadlines: [{ count: 1, expiresAt: new Date(at + 3500000).toISOString() }] };
  await db.prepare("INSERT INTO mesh_nodes VALUES ('owner',?,null,null)").bind(JSON.stringify(quota)).run();
  // No dashboard GET or running browser is needed to trigger the reminder.
  assert.equal((await tick()).status, 200);
  assert.equal((await tick()).status, 200);
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].url, device.endpoint);
  assert.match(delivered[0].auth, /^vapid t=/);
  assert.equal(delivered[0].encoding, "aes128gcm");
  assert.ok(delivered[0].bytes.byteLength > 110);
  const { history } = await req();
  assert.equal(history[0].rule, "bank.before");
  assert.ok(history[0].asOf);
  assert.equal(history[0].results.push, "sent");
  assert.equal((await req({ action: "read", ids: [history[0].id] })).history[0].read, true);
  assert.deepEqual((await (await call(null, "another")).json()).history, []);
  status = 410;
  const expired = await req({ action: "test", channel: "push" });
  assert.equal(expired.history[0].results.push, "failed");
  assert.deepEqual(expired.devices, []);
});
