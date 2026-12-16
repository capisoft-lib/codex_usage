import test from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, verify } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { defaults, checkedSettings, evaluate, isQuiet, languages, groups } from "../public/notification-rules.js";
import { ruleTitle, eventText, eventTitle } from "../public/notification-text.js";
import { notificationService, allowedOrigin } from "../src/notification-service.mjs";
import { normalizeAccountQuotas, applyAccountQuotas } from "../src/account-quota.mjs";
import { createPushKey, pushRequest, subscription } from "../src/web-push.mjs";
import { delivery } from "../src/notification-delivery.mjs";

const min = 60000;
const start = Date.parse("2026-12-26T05:18:31Z");
const iso = at => new Date(at).toISOString();
test("test messages identify the channel and use the event time in the selected zone", () => {
  const event = { rule: "test", at: start, channels: ["push"] };
  assert.equal(eventTitle(event), "Codex Usage Dashboard");
  assert.equal(eventTitle({ rule: "bank.before" }), "Codex Usage");
  assert.equal(eventText(event, "fr", "Europe/Paris"), "Test Web Push de 06:18:31. Tes alertes de quota s’afficheront ici.");
  assert.match(eventText({ ...event, channels: ["browser"] }, "fr", "UTC"), /Navigateur de 05:18:31/);
  for (const lang of languages) {
    const body = eventText(event, lang, "UTC");
    assert.match(body, /Web Push/);
    assert.doesNotMatch(body, /[{}]|undefined/);
    assert.notEqual(body, eventText({ ...event, at: start + 1000 }, lang, "UTC"));
  }
});
const active = () => ({ ...defaults(), enabled: true, zone: "Europe/Paris", language: "fr" });
const bank = (time, count, end = start + 60 * min) => ({ weeklyQuota: { resetDeadlinesObservedAt: iso(time),
  resetDeadlines: count == null ? null : count ? [{ expiresAt: iso(end), count }] : [] } });
const quota = (at, remaining, end = start + 300 * min) => ({
  observedAt: iso(at), remainingPercent: remaining, resetsAt: iso(end),
});
const rules = events => events.map(e => e.rule);

test("a 5-hour-only account keeps its live readings, and incomplete credit lists stay unknown", () => {
  const account = normalizeAccountQuotas({
    rateLimits: { primary: { windowDurationMins: 300, usedPercent: 100, resetsAt: (start + 90 * min) / 1000 } },
    rateLimitResetCredits: { availableCount: 1, credits: [] },
  }, iso(start));
  assert.equal(account.fiveHourQuota.resetDeadlines, null);
  const data = applyAccountQuotas({}, account);
  assert.deepEqual(rules(evaluate(active(), {}, data, start)), ["five.empty"]);
});

test("exact expiry offsets, shared quantity, partial use, unknown reads and cancellation", () => {
  const settings = active(), memory = {};
  const run = (time, count) => evaluate(settings, memory, bank(time, count), time);
  assert.deepEqual(run(start - 1, 2), []);
  const first = run(start, 2);
  assert.equal(first.length, 1);
  assert.equal(first[0].count, 2);
  assert.equal(first[0].minutes, 60);
  assert.match(eventText(first[0], "fr", settings.zone), /07:18/);
  assert.deepEqual(run(start, 2), []);
  assert.deepEqual(run(start + min, null), []);
  assert.deepEqual(rules(run(start + 2 * min, 1)), ["bank.used"]);
  assert.deepEqual(run(start + 50 * min - 1, 1), []);
  assert.equal(run(start + 50 * min, 1)[0].minutes, 10);
  assert.deepEqual(rules(run(start + 51 * min, 0)), ["bank.used"]);
  assert.deepEqual(run(start + 60 * min, 0), []);
  assert.deepEqual(run(start + 10 * min, 1), []);
});

test("no obsolete reminders at startup or after expiry, acquisition and expiry are separate", () => {
  const memory = {}, settings = active();
  const run = (n, count) => evaluate(settings, memory, bank(start + n * min, count), start + n * min);
  assert.deepEqual(run(0, 0), []);
  assert.deepEqual(rules(run(51, 1)), ["bank.obtained", "bank.before"]);
  assert.deepEqual(run(60, 1), []);
  assert.deepEqual(rules(run(61, 0)), ["bank.expired"]);
  assert.deepEqual(run(62, 0), []);
});

test("fresh data, corrected timestamps, crossed thresholds and actual 5h renewal", () => {
  const memory = {}, settings = active();
  settings.rules["five.low"].values = [20, 10, 5];
  const end = start + 60 * min;
  const run = (at, n, reset = end, extra = {}) => rules(evaluate(settings, memory, {
    fiveHourQuota: { ...quota(at, n, reset), ...extra },
  }, at));
  assert.deepEqual(run(start, 12), ["five.low"]);
  assert.deepEqual(run(start + min, 11, end + min), []);
  assert.deepEqual(run(start + 2 * min, 4), ["five.low"]);
  assert.deepEqual(run(end - 11 * min, 0), ["five.empty"]);
  assert.deepEqual(run(end - 10 * min, 0), ["five.before"]);
  assert.deepEqual(run(end, 0), []);
  assert.deepEqual(run(end + min, 100, end + 300 * min, { theoretical: true }), []);
  assert.deepEqual(run(end + 2 * min, 100, end + 300 * min), ["five.renewed"]);
  settings.rules["five.started"].on = true;
  assert.deepEqual(run(end + 3 * min, 99, end + 300 * min), ["five.started"]);
  assert.deepEqual(run(end + 4 * min, 98, end + 300 * min), []);
  assert.deepEqual(evaluate(settings, {}, { fiveHourQuota: quota(start, 0) }, start + 10 * min), []);
});

test("weekly, conditional renewals, optional forecasts and emergency resets", () => {
  const memory = {}, settings = active();
  settings.rules["five.risk"].on = settings.rules["weekly.risk"].on = true;
  const weeklyEnd = start + 5 * 1440 * min;
  assert.deepEqual(evaluate(settings, memory, { fiveHourQuota: quota(start, 50), weeklyQuota: quota(start, 80, weeklyEnd) }, start), []);
  let now = start + 6 * min;
  assert.deepEqual(rules(evaluate(settings, memory, { fiveHourQuota: quota(now, 45) }, now)), ["five.risk"]);
  now = start + 60 * min;
  assert.deepEqual(rules(evaluate(settings, memory, { weeklyQuota: quota(now, 75, weeklyEnd) }, now)), ["weekly.risk"]);
  const data = { ...bank(start, 1), fiveHourQuota: quota(start, 0) };
  assert.deepEqual(rules(evaluate(settings, {}, data, start)), ["five.empty", "bank.rescue", "bank.before"]);
  assert.deepEqual(evaluate(settings, {}, { fiveHourQuota: quota(start, 25, start + 9 * min) }, start), []);
});

test("quiet hours use the configured zone and keep history without delivery", () => {
  const settings = { ...active(), quiet: true };
  assert.equal(isQuiet(settings, start), true);
  assert.equal(isQuiet(settings, Date.parse("2026-12-26T07:00Z")), false);
  assert.deepEqual(evaluate(settings, {}, bank(start, 1), start)[0].channels, []);
  assert.deepEqual(evaluate(defaults(), {}, bank(start, 1), start), []);
  assert.throws(() => checkedSettings({ ...settings, zone: "invalid" }));
  settings.rules["bank.before"].values = [0];
  assert.throws(() => checkedSettings(settings));
  for (const language of languages) for (const [group, kinds] of Object.entries(groups)) {
    for (const kind of kinds) assert.notEqual(ruleTitle(language, group + "." + kind), kind);
  }
});

test("origin and host checks protect settings and channel tests", () => {
  const request = { method: "POST", headers: { "x-codex-notifications": "1", host: "localhost:4317", origin: "http://localhost:4317" }, socket: { remoteAddress: "127.0.0.1" } };
  assert.ok(allowedOrigin(request));
  request.headers.origin = "https://example.org";
  assert.ok(!allowedOrigin(request));
  request.headers.host = "example.org";
  assert.ok(!allowedOrigin(request));
  assert.ok(allowedOrigin(request, "https://example.org"));
  delete request.headers["x-codex-notifications"];
  assert.ok(!allowedOrigin(request, "https://example.org"));
});

test("one delivery across restarts, serialized browser claims, stale edits, and failures", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "notification-service-"));
  t.after(() => rm(root, { recursive: true }));
  const sent = [];
  const options = { file: path.join(root, "store.json"), sources: ["local"], clock: () => start,
    getData: () => bank(start, 1), transport: { ready: { desktop: true, email: true },
      send(c) { sent.push(c); if (c === "email") throw new Error("private"); return true; } } };
  const service = await notificationService(options);
  const settings = active();
  settings.rules["bank.before"].channels = ["browser", "desktop", "email"];
  const save = { action: "save", settings, version: 0 };
  await service.request(save);
  await assert.rejects(service.request(save), { status: 409 });
  await Promise.all([service.tick(), service.tick()]);
  const restarted = await notificationService(options);
  await restarted.tick();
  assert.deepEqual(sent, ["desktop", "email"]);
  const { history } = await restarted.request();
  assert.equal(history.length, 1);
  const [{ id, results }] = history;
  assert.deepEqual(results, { desktop: "sent", email: "failed", browser: "pending" });
  const claim = () => restarted.request({ action: "claim", id });
  assert.equal((await Promise.allSettled([claim(), claim()])).filter(r => r.status === "fulfilled").length, 1);
  await restarted.request({ action: "result", id, sent: true });
  assert.equal((await restarted.request({ action: "read", ids: [id] })).history[0].read, true);
});

test("a reminder waiting for a browser is suppressed if the reset is used", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "notification-service-"));
  t.after(() => rm(root, { recursive: true }));
  let time = start, count = 1;
  const service = await notificationService({ file: path.join(root, "store.json"), sources: ["local"],
    clock: () => time, getData: () => bank(time, count), transport: { ready: {} } });
  await service.request({ action: "save", settings: active(), version: 0 });
  await service.tick();
  const id = (await service.request()).history[0].id;
  count = 0;
  time += 15000;
  await service.tick();
  await assert.rejects(service.request({ action: "claim", id }), { status: 409 });
});

test("email, Telegram and native requests only use configured recipients", async () => {
  const requests = [];
  const transport = delivery({ env: { NOTIFY_TELEGRAM_TOKEN: "fake", NOTIFY_TELEGRAM_CHAT: "chat",
    NOTIFY_EMAIL_FROM: "sender", NOTIFY_EMAIL_TO: "recipient", NOTIFY_RESEND_KEY: "fake" },
    desktop: p => p.silent, fetchImpl: async (url, opts) => {
      requests.push([url, JSON.parse(opts.body)]); return Response.json({ ok: true });
    } });
  for (const c of ["email", "telegram", "desktop"]) assert.ok(await transport.send(c, { body: "test", silent: true }));
  assert.deepEqual(requests[0][1].to, ["recipient"]);
  assert.deepEqual(requests[1][1], { chat_id: "chat", text: "test", disable_notification: true });
});

test("Web Push payload decrypts on recipient side and VAPID signature verifies", async () => {
  const ua = createECDH("prime256v1");
  const user = ua.generateKeys();
  const auth = Buffer.alloc(16, 5);
  const key = await createPushKey();
  const device = { endpoint: "https://fcm.googleapis.com/fcm/send/mock",
    keys: { p256dh: user.toString("base64url"), auth: auth.toString("base64url") } };
  await assert.rejects(subscription({ ...device, endpoint: "http://localhost:1234" }));
  const { headers, body } = await pushRequest(device, key, "mailto:owner@example.org", { body: "Quota épuisé" });
  const [header, claims, sig] = headers.Authorization.split(",")[0].slice(8).split(".");
  assert.ok(verify("sha256", Buffer.from(header + "." + claims),
    { key: createPublicKey({ key, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url")));
  assert.equal(JSON.parse(Buffer.from(claims, "base64url")).aud, "https://fcm.googleapis.com");
  const salt = body.subarray(0, 16);
  const serverKey = body.subarray(21, 86);
  const ikm = hkdfSync("sha256", ua.computeSecret(serverKey), auth,
    Buffer.concat([Buffer.from("WebPush: info\0"), user, serverKey]), 32);
  const secret = hkdfSync("sha256", ikm, salt, "Content-Encoding: aes128gcm\0", 16);
  const nonce = hkdfSync("sha256", ikm, salt, "Content-Encoding: nonce\0", 12);
  const decipher = createDecipheriv("aes-128-gcm", Buffer.from(secret), Buffer.from(nonce));
  decipher.setAuthTag(body.subarray(-16));
  const decoded = Buffer.concat([decipher.update(body.subarray(86, -16)), decipher.final()]);
  assert.equal(decoded.toString(), '{"body":"Quota épuisé"}\x02');
});
