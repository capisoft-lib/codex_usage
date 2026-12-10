import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/theme-sync.js", import.meta.url), "utf8");
const tick = () => new Promise((resolve) => setImmediate(resolve));
function page(remote, pathname = "/dashboard/index.html", { request, stored = new Map() } = {}) {
  const document = new EventTarget();
  const window = new EventTarget();
  const status = { hidden: true, textContent: "" };
  document.querySelector = () => status;
  let theme = "blue";
  const writes = [];
  const manager = {
    themes: ["green", "blue", "violet", "amber"].map((id) => ({ id })),
    getTheme: () => theme,
    setTheme(value) { theme = value; document.dispatchEvent(new CustomEvent("dashboardthemechange", { detail: value })); },
  };
  const context = { document, location: { pathname }, CodexUsageThemes: manager, AbortSignal,
    localStorage: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) },
    addEventListener: window.addEventListener.bind(window),
    fetch: async (_, options) => {
      if (request) return request(options, writes);
      if (options.method === "PUT") { writes.push(JSON.parse(options.body).theme); return { ok: true }; }
      return { ok: true, json: async () => ({ theme: await remote }) };
    },
  };
  vm.runInNewContext(source, context);
  return { manager, writes, status, stored, document, online: () => window.dispatchEvent(new Event("online")), renderStatus: context.CodexUsageThemeSync?.renderStatus };
}

test("hosted palette initializes from the owner without feedback writes", async () => {
  const view = page("violet");
  await tick();
  assert.equal(view.manager.getTheme(), "violet");
  assert.deepEqual(view.writes, []);
  view.manager.setTheme("amber");
  await tick();
  assert.deepEqual(view.writes, ["amber"]);
});

test("first hosted visit migrates the existing palette; local dashboards never sync", async () => {
  const hosted = page(null);
  const local = page(null, "/index.html");
  await tick();
  assert.deepEqual(hosted.writes, ["blue"]);
  local.manager.setTheme("amber");
  await tick();
  assert.deepEqual(local.writes, []);
});

test("a slow restore cannot overwrite a newer user selection", async () => {
  let resolve;
  const view = page(new Promise((done) => { resolve = done; }));
  view.manager.setTheme("amber");
  resolve("green");
  await tick();
  assert.equal(view.manager.getTheme(), "amber");
  assert.deepEqual(view.writes, ["amber"]);
});

test("failed or malformed preference reads preserve the local palette and never migrate it", async () => {
  for (const response of [{ ok: false }, { ok: true, json: async () => ({ error: "unavailable" }) }]) {
    const view = page(null, undefined, { request: async (options, writes) => {
      if (options.method === "PUT") writes.push(JSON.parse(options.body).theme);
      return response;
    } });
    await tick();
    view.renderStatus(key => key);
    assert.equal(view.manager.getTheme(), "blue");
    assert.deepEqual(view.writes, []);
    assert.equal(view.status.hidden, false);
    assert.equal(view.status.textContent, "theme.syncReadError");
  }
});

test("failed theme writes remain visible and recover without reading an older remote theme", async () => {
  let failing = true;
  let reads = 0;
  const view = page(null, undefined, { request: async (options, writes) => {
    if (options.method === "PUT") {
      writes.push(JSON.parse(options.body).theme);
      return { ok: !failing };
    }
    reads++;
    return { ok: true, json: async () => ({ theme: "violet" }) };
  } });
  await tick();
  view.manager.setTheme("amber");
  await tick();
  view.renderStatus(key => key);
  assert.equal(view.status.textContent, "theme.syncSaveError");
  assert.equal(view.stored.get("codex-usage-theme-sync-pending"), "amber");
  assert.equal(view.manager.getTheme(), "amber");
  failing = false;
  view.document.dispatchEvent(new Event("visibilitychange"));
  await tick();
  assert.equal(reads, 1);
  assert.deepEqual(view.writes, ["amber", "amber"]);
  assert.equal(view.manager.getTheme(), "amber");
  assert.equal(view.status.hidden, true);
  assert.equal(view.stored.has("codex-usage-theme-sync-pending"), false);
});

test("pending theme survives reload and retries on reconnection while reads recover independently", async () => {
  const stored = new Map([["codex-usage-theme-sync-pending", "amber"]]);
  const reloaded = page("green", undefined, { stored });
  await tick();
  assert.equal(reloaded.manager.getTheme(), "amber");
  assert.deepEqual(reloaded.writes, ["amber"]);
  assert.equal(stored.size, 0);
  let online = false;
  const view = page(null, undefined, { request: async () => {
    if (!online) throw new TypeError("Offline");
    return { ok: true, json: async () => ({ theme: "violet" }) };
  } });
  await tick();
  assert.equal(view.status.hidden, false);
  online = true;
  view.online();
  await tick();
  assert.equal(view.manager.getTheme(), "violet");
  assert.equal(view.status.hidden, true);
});

test("rapid selections save the final preference and a failed older request cannot show success", async () => {
  let finish;
  const view = page(null, undefined, { request: async (options, writes) => {
    if (options.method !== "PUT") return { ok: true, json: async () => ({ theme: "blue" }) };
    writes.push(JSON.parse(options.body).theme);
    if (writes.length === 1) return new Promise(resolve => { finish = resolve; });
    return { ok: false };
  } });
  await tick();
  view.manager.setTheme("violet");
  await tick();
  view.manager.setTheme("green");
  view.manager.setTheme("amber");
  finish({ ok: true });
  await tick();
  view.renderStatus(key => key);
  assert.deepEqual(view.writes, ["violet", "amber"]);
  assert.equal(view.status.textContent, "theme.syncSaveError");
  assert.equal(view.stored.get("codex-usage-theme-sync-pending"), "amber");
});
