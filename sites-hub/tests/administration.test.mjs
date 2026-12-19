import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import vm from "node:vm";

const source = path => readFile(new URL(path, import.meta.url), "utf8");
async function load(path, prefix) {
  const text = (await source(path)).replace(/^import .*;\r?\n/gm, "");
  return import(`data:text/javascript;base64,${Buffer.from(prefix + stripTypeScriptTypes(text)).toString("base64")}`);
}

test("administration returns bounded owner-scoped totals for current and legacy sessions", async () => {
  const database = new DatabaseSync(":memory:");
  const key = `administration${process.pid}`;
  let largestBatch = 0;
  globalThis[key] = { prepare(sql) {
    assert.ok(!sql.includes("AS snapshot_json"), "Administration must never reconstruct session histories");
    const statement = database.prepare(sql);
    return { bind(...values) { return {
      first: async () => statement.get(...values),
      all: async () => {
        const results = statement.all(...values);
        largestBatch = Math.max(largestBatch, results.length);
        return { results };
      },
    }; } };
  } };
  try {
    database.exec(`CREATE TABLE mesh_nodes (id TEXT PRIMARY KEY, owner_id TEXT, alias TEXT, enrolled_at TEXT,
      last_seen TEXT, revoked_at TEXT, privacy_json TEXT, short_quota_json TEXT, quota_json TEXT,
      quota_history_json TEXT, analyzer_version INTEGER, last_generated_at TEXT, last_payload_hash TEXT);
      CREATE TABLE mesh_sessions (node_id TEXT, session_id TEXT, snapshot_json TEXT);
      CREATE TABLE dashboard_preferences (owner_id TEXT, theme TEXT);
      CREATE TABLE usage_calls (node_id TEXT, session_id TEXT, total_tokens REAL);`);
    const insertNode = database.prepare("INSERT INTO mesh_nodes VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)");
    for (const [id, owner, revoked] of [["a", "owner", null], ["b", "owner", null], ["revoked", "owner", "2026-01-01"], ["other", "other", null]]) {
      insertNode.run(id, owner, id, "2026-01-01", "2026-01-01", revoked, "{}", null, null, null, 10, "2026-01-01", id);
    }
    const insertSession = database.prepare("INSERT INTO mesh_sessions VALUES(?,?,?)");
    for (let i = 0; i < 1000; i++) insertSession.run("a", String(i), JSON.stringify({ modelCalls: 2, usage: { totalTokens: 30 }, title: "private-title" }));
    insertSession.run("b", "legacy-array", JSON.stringify({ calls: [{ usage: { totalTokens: 7 } }] }));
    insertSession.run("b", "legacy-relational", "{}");
    database.prepare("INSERT INTO usage_calls VALUES('b','legacy-relational',11)").run();
    for (const id of ["revoked", "other"]) insertSession.run(id, "excluded", JSON.stringify({ modelCalls: 10000, usage: { totalTokens: 1000000 } }));
    const usage = await load("../lib/usage.ts", `
      import { normalizeQuotaPeriods, sameQuotaReset } from ${JSON.stringify(new URL("../../public/quota-periods.js", import.meta.url).href)};
      const db = () => globalThis[${JSON.stringify(key)}];
      const migrateLegacySessions = () => { throw new Error('Summary does not require migration'); };
      const readSessionSlices = () => { throw new Error('No session histories'); };
    `);
    const result = await usage.administrationSummaryForOwner("owner");
    assert.deepEqual(result.totals, { sessions: 1002, calls: 2002, tokens: 30018 });
    assert.equal(result.nodes.find(node => node.id === "a").sessionCount, 1000);
    assert.equal(result.nodes.find(node => node.id === "b").sessionCount, 2);
    assert.equal(result.nodes.find(node => node.id === "revoked").sessionCount, 0);
    assert.ok(!result.nodes.some(node => node.id === "other"));
    assert.deepEqual(result.sessions, []);
    assert.ok(!JSON.stringify(result).includes("private-title"));
    assert.ok(largestBatch <= 3, "Only machine aggregates may leave D1");
    globalThis[`${key}Summary`] = usage.administrationSummaryForOwner;
    const route = await load("../app/api/mesh/summary/route.ts", `
      import { requireViewer } from ${JSON.stringify(new URL("../lib/auth.ts", import.meta.url).href)};
      import { storageErrorResponse } from ${JSON.stringify(new URL("../lib/storage-health.mjs", import.meta.url).href)};
      const administrationSummaryForOwner = globalThis[${JSON.stringify(`${key}Summary`)}];
    `);
    assert.equal((await route.GET(new Request("https://example.test/api/mesh/summary"))).status, 401);
    const response = await route.GET(new Request("https://example.test/api/mesh/summary", {
      headers: { "oai-authenticated-user-id": "owner", "oai-authenticated-user-email": "owner@example.test" },
    }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual((await response.json()).totals, result.totals);
  } finally { database.close(); delete globalThis[key]; delete globalThis[`${key}Summary`]; }
});

test("enrollment status is owner-scoped and clears used, expired and absent codes", async () => {
  const database = new DatabaseSync(":memory:");
  const key = `enrollmentStatus${process.pid}`;
  globalThis[key] = { prepare(sql) {
    const statement = database.prepare(sql);
    return { bind(...values) { return { first: async () => statement.get(...values) }; } };
  } };
  try {
    database.exec("CREATE TABLE mesh_enrollments (code_hash TEXT, owner_id TEXT, expires_at TEXT, used_at TEXT)");
    const { sha256 } = await import("../lib/mesh.ts");
    const code = "AAAA-BBBB-CCCC-DDDD-EEEE-FFFF-AAAA-BBBB";
    const hash = await sha256(code);
    database.prepare("INSERT INTO mesh_enrollments VALUES(?,?,?,NULL)").run(hash, "owner", new Date(Date.now() + 60000).toISOString());
    const route = await load("../app/api/mesh/enrollments/status/route.ts", `
      import { requireViewer } from ${JSON.stringify(new URL("../lib/auth.ts", import.meta.url).href)};
      import { json, MeshRequestError, readJsonBody, sha256 } from ${JSON.stringify(new URL("../lib/mesh.ts", import.meta.url).href)};
      import { storageErrorResponse } from ${JSON.stringify(new URL("../lib/storage-health.mjs", import.meta.url).href)};
      const db = () => globalThis[${JSON.stringify(key)}];
    `);
    const request = (owner = "owner", value = code) => new Request("https://example.test/api/mesh/enrollments/status", {
      method: "POST", headers: { "oai-authenticated-user-id": owner, "oai-authenticated-user-email": "owner@example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ code: value }),
    });
    assert.equal((await route.POST(new Request("https://example.test/api/mesh/enrollments/status", { method: "POST" }))).status, 401);
    assert.equal((await route.POST(request("owner", "bad"))).status, 400);
    assert.equal((await (await route.POST(request())).json()).active, true);
    assert.equal((await (await route.POST(request("other"))).json()).active, false);
    database.prepare("UPDATE mesh_enrollments SET used_at=?").run(new Date().toISOString());
    assert.equal((await (await route.POST(request())).json()).active, false);
    database.prepare("UPDATE mesh_enrollments SET used_at=NULL, expires_at='2020-01-01'").run();
    assert.equal((await (await route.POST(request())).json()).active, false);
    database.prepare("DELETE FROM mesh_enrollments").run();
    assert.equal((await (await route.POST(request())).json()).active, false);
  } finally { database.close(); delete globalThis[key]; }
});

test("machine actions show connection errors and re-enable their controls", async () => {
  const dashboard = await source("../app/mesh-dashboard.tsx");
  for (const [name, pattern, setter] of [
    ["createEnrollment", / {2}async function createEnrollment\(\) \{[\s\S]*?\n {2}\}/, "setCreating"],
    ["revoke", / {2}async function revoke\(node: Node\) \{[\s\S]*?\n {2}\}/, "setRevoking"],
  ]) {
    const errors = [], pending = [];
    const context = {
      setError: value => errors.push(value), setCopied() {}, setEnrollment() {},
      setCreating: value => pending.push(value), setRevoking: value => pending.push(value),
      confirm: () => true, fetch: async () => { throw new TypeError("Network unavailable"); },
      AbortSignal, encodeURIComponent,
    };
    const action = vm.runInNewContext(`(${stripTypeScriptTypes(dashboard.match(pattern)[0])})`, context);
    await action({ id: "test", alias: "Fixture" });
    assert.match(errors.at(-1), /connexion/, `${name} must surface network failure`);
    assert.equal(pending.length, 2);
    assert.equal(pending.at(-1), setter === "setCreating" ? false : null);
  }
});

test("association command disappears locally at expiry and when its status becomes inactive", async () => {
  const dashboard = await source("../app/mesh-dashboard.tsx");
  const effect = dashboard.match(/ {2}useEffect\(\(\) => \{\r?\n {4}if \(!enrollment\)[\s\S]*?\n {2}\}, \[enrollment, reload\]\);/)[0];
  const callback = stripTypeScriptTypes(effect.replace("  useEffect(", "").replace(/, \[enrollment, reload\]\);$/, ""));
  const expired = [], timeouts = [], intervals = [], loads = [];
  let finishLoad;
  const context = {
    enrollment: { code: "fixture", expiresAt: new Date(Date.now() + 60000).toISOString() },
    setEnrollment: value => expired.push(value), setCopied() {},
    setTimeout: (callback, delay) => { timeouts.push({ callback, delay }); return 1; },
    clearTimeout() {}, setInterval: callback => { intervals.push(callback); return 1; }, clearInterval() {},
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    AbortController, AbortSignal, Date, JSON,
    enrollmentActive: async () => false,
    reload: async () => { loads.push(true); await new Promise(resolve => { finishLoad = resolve; }); },
  };
  const cleanup = vm.runInNewContext(`(${callback})()`, context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(expired.at(-1), null);
  assert.equal(loads.length, 1);
  finishLoad();
  assert.ok(timeouts[0].delay > 0 && timeouts[0].delay <= 60000);
  expired.length = 0;
  timeouts[0].callback();
  assert.deepEqual(expired, [null]);
  cleanup();
});

test("copying an association command checks server consumption before writing the clipboard", async () => {
  const dashboard = await source("../app/mesh-dashboard.tsx");
  const action = stripTypeScriptTypes(dashboard.match(/ {2}async function copyAssociationCommand\(\) \{[\s\S]*?\n {2}\}/)[0]);
  const errors = [], cleared = [], writes = [];
  let active = false;
  const context = {
    enrollment: { code: "fixture", expiresAt: new Date(Date.now() + 60000).toISOString(), hubUrl: "https://example.test" },
    mountedControllerRef: { current: null },
    enrollmentActive: async () => active,
    setCopied() {}, setEnrollment: value => cleared.push(value), setError: value => errors.push(value),
    navigator: { clipboard: { writeText: async value => writes.push(value) } },
    Date,
  };
  const copy = vm.runInNewContext(`(${action})`, context);
  await copy();
  assert.deepEqual(cleared, [null]);
  assert.equal(writes.length, 0);
  assert.match(errors.at(-1), /utilisé ou expiré/);
  active = true;
  await copy();
  assert.equal(writes.length, 1);
  assert.match(writes[0], /--associate "fixture"/);
});
