import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { DASHBOARD_ASSETS } from "../scripts/dashboard-assets.mjs";

async function workerHarness(baseUrl = "https://example.test/dashboard/", { cacheFailure, active, showNotification } = {}) {
  const handlers = {}, stored = new Map(), deleted = [];
  let fetchImpl = async () => new Response("network");
  const bucket = (name) => {
    if (!stored.has(name)) stored.set(name, new Map());
    const values = stored.get(name);
    return {
      addAll: async (urls) => {
        if (cacheFailure) throw new Error("cache unavailable");
        for (const url of urls) values.set(url, new Response(new URL(url).pathname));
      },
      put: async (url, response) => values.set(url, response),
      match: async (url) => values.get(url)?.clone(),
    };
  };
  const source = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  vm.runInNewContext(source, {
    URL, Response, setTimeout,
    self: {
      registration: { active, showNotification },
      location: new URL("sw.js", baseUrl),
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting() {}, clients: { claim() {} },
    },
    caches: {
      open: async (name) => bucket(name), keys: async () => [...stored.keys()],
      delete: async (name) => { deleted.push(name); return stored.delete(name); },
    },
    fetch: (...args) => fetchImpl(...args),
  });
  return {
    stored, deleted,
    setFetch(value) { fetchImpl = value; },
    async lifecycle(name, data) {
      let work;
      handlers[name]({ data, waitUntil: (promise) => { work = promise; } });
      await work;
    },
    async request(path, mode = "navigate") {
      let response;
      const work = [];
      handlers.fetch({
        request: { url: new URL(path, baseUrl).href, mode, method: "GET" },
        waitUntil: (promise) => work.push(promise),
        respondWith: (promise) => { response = promise; },
      });
      const result = await response;
      await Promise.all(work);
      return result;
    },
  };
}

function pngDimensions(buffer) {
  assert.deepEqual([...buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test("publishes an Android-installable web app manifest", async () => {
  const manifest = JSON.parse(await readFile(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));

  assert.equal(manifest.start_url, "./index.html");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#0e110f");
  assert.ok(manifest.icons.some((icon) => icon.sizes === "192x192" && icon.purpose === "any"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "any"));
  assert.ok(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"));
});

test("ships correctly sized raster icons", async () => {
  for (const [file, size] of [["icon-180.png", 180], ["icon-192.png", 192], ["icon-512.png", 512], ["icon-maskable-512.png", 512]]) {
    const image = await readFile(new URL(`../public/${file}`, import.meta.url));
    assert.deepEqual(pngDimensions(image), { width: size, height: size }, file);
  }
});

test("scopes offline caching to the static dashboard shell", async () => {
  const [html, worker] = await Promise.all([
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
  ]);

  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /id="pwaInstallButton"/);
  assert.match(html, /id="pwaInstallToast"/);
  assert.match(html, /id="pwaInstallToastAction"/);
  assert.match(html, /id="pwaInstallToastClose"/);
  assert.match(worker, /requestUrl\.pathname\.includes\("\/api\/"\)/);
  assert.doesNotMatch(worker.match(/const SHELL_ASSETS = \[([\s\S]*?)\]/)?.[1] ?? "", /api\/usage|api\/capabilities/);
  for (const asset of ["manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
    assert.ok(DASHBOARD_ASSETS.includes(asset), `${asset} must be part of the deterministic bundle`);
  }
});

test("push test acknowledges browser display separately without sharing content or duplicating notifications", async () => {
  const requests = [];
  let calls = 0;
  const worker = await workerHarness(undefined, { showNotification: async title => {
    assert.equal(title, calls === 0 ? "Codex Usage" : "Codex Usage Dashboard");
    if (++calls === 3) throw new Error("display refused");
  } });
  worker.setFetch(async (url, opts) => {
    assert.equal(url, "/api/notifications");
    requests.push(JSON.parse(opts.body));
    return new Response(null, { status: requests.length === 1 ? 409 : 200 });
  });
  const payload = { tag: "id", body: "private" };
  await worker.lifecycle("push", { json: () => payload });
  assert.equal(requests.length, 0);
  payload.testReceipt = true;
  payload.title = "Codex Usage Dashboard";
  await worker.lifecycle("push", { json: () => payload });
  await assert.rejects(worker.lifecycle("push", { json: () => payload }), /display refused/);
  assert.equal(calls, 3);
  assert.deepEqual(requests, [true, true, false].map(shown => ({ action: "pushReceipt", id: "id", shown })));
});

test("first install can receive push when caching fails, upgrades keep the working worker", async () => {
  const first = await workerHarness(undefined, { cacheFailure: true });
  await first.lifecycle("install");
  await first.lifecycle("activate");
  const upgrade = await workerHarness(undefined, { cacheFailure: true, active: {} });
  await assert.rejects(upgrade.lifecycle("install"), /cache unavailable/);
});

test("offline installation caches every dashboard module and keeps unrelated caches", async () => {
  const worker = await workerHarness();
  worker.stored.set("codex-usage-shell-v17-credit-balance", new Map());
  worker.stored.set("other-feature-cache", new Map());
  await worker.lifecycle("install");
  await worker.lifecycle("activate");
  assert.deepEqual(worker.deleted, ["codex-usage-shell-v17-credit-balance"]);
  assert.ok(worker.stored.has("other-feature-cache"));
  const current = [...worker.stored.values()].find((values) => values.has("https://example.test/dashboard/index.html"));
  for (const asset of DASHBOARD_ASSETS.filter((name) => name !== "sw.js")) {
    assert.ok(current.has(`https://example.test/dashboard/${asset}`), `${asset} is available without the HTTP cache`);
  }
  for (const asset of DASHBOARD_ASSETS.filter((name) => name.endsWith(".js") && name !== "sw.js")) {
    const source = await readFile(new URL(`../public/${asset}`, import.meta.url), "utf8");
    for (const [, dependency] of source.matchAll(/from\s+["']\.\/([^"']+)["']/g)) {
      assert.ok(current.has(`https://example.test/dashboard/${dependency}`), `${asset} can load ${dependency} offline`);
    }
  }
});

test("offline navigation keeps main and mini documents separate in each installation path", async () => {
  for (const baseUrl of ["https://example.test/", "https://example.test/dashboard/", "https://example.test/tools/codex/"]) {
    const worker = await workerHarness(baseUrl);
    await worker.lifecycle("install");
    worker.setFetch(async () => new Response("mini-live"));
    assert.equal(await (await worker.request("mini?weekly=1")).text(), "mini-live");
    worker.setFetch(async () => { throw new Error("offline"); });
    assert.equal(await (await worker.request("./")).text(), new URL("index.html", baseUrl).pathname);
    assert.equal(await (await worker.request("index")).text(), new URL("index.html", baseUrl).pathname);
    assert.equal(await (await worker.request("mini")).text(), "mini-live");
    assert.equal(await (await worker.request("quota-plans.js", "cors")).text(), new URL("quota-plans.js", baseUrl).pathname);
    assert.equal(await worker.request("../admin"), undefined);
    assert.equal(await worker.request("/api/quota?source=centralized", "cors"), undefined);
  }
});

test("offers a dismissible install toast with a native-prompt fallback", async () => {
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../public/styles.css", import.meta.url), "utf8");

  assert.match(app, /beforeinstallprompt/);
  assert.match(app, /codex-usage-pwa-install-toast-dismissed-v1/);
  assert.match(app, /showPage\("settings"\)/);
  assert.match(styles, /\.pwa-install-toast\[hidden\]/);
  assert.match(styles, /bottom: calc\(86px \+ env\(safe-area-inset-bottom\)\)/);
});
