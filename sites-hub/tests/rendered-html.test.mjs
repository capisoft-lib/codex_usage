import { DASHBOARD_ASSETS } from "../../scripts/dashboard-assets.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import test from "node:test";

async function render(t, headers = {}) {
  const root = fileURLToPath(new URL("../dist/server/", import.meta.url));
  const files = ["index.js", ...(await readdir(root, { recursive: true }))]
    .filter((name, index) => index === 0 || (name !== "index.js" && name.endsWith(".js")));
  const worker = new Miniflare(convertV4MiniflareOptions({
    modulesRoot: root,
    modules: files.map(name => ({ type: "ESModule", path: root + name })),
    compatibilityDate: "2026-12-10",
    compatibilityFlags: ["nodejs_compat"],
    serviceBindings: { ASSETS: () => new Response("Not found", { status: 404 }) },
  }));
  t.after(() => worker.dispose());
  return worker.dispatchFetch("http://localhost/", {
    redirect: "manual",
    headers: { accept: "text/html", ...headers },
  });
}

test("renders the private ChatGPT sign-in boundary", async t => {
  const response = await render(t);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Codex Usage Mesh<\/title>/i);
  assert.match(html, /Votre usage Codex, réuni en privé/);
  assert.match(html, /signin-with-chatgpt/);
  assert.doesNotMatch(html, /PC Bureau|Portable|124,82/);
});

test("redirects an authenticated owner to the shared dashboard", async t => {
  const response = await render(t, {
    "oai-authenticated-user-id": "owner-test",
    "oai-authenticated-user-email": "owner@example.test",
  });
  assert.ok([307, 308].includes(response.status));
  assert.equal(new URL(response.headers.get("location"), "http://localhost").pathname, "/dashboard/index.html");
});

test("packages the local dashboard as the hosted centralized interface", async () => {
  const html = await readFile(new URL("../public/dashboard/index.html", import.meta.url), "utf8");
  const app = await readFile(new URL("../public/dashboard/app.js", import.meta.url), "utf8");
  const manifest = JSON.parse(await readFile(new URL("../public/dashboard/bundle-manifest.json", import.meta.url), "utf8"));
  assert.match(html, /data-page="overview"/);
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /href="\.\/manifest\.webmanifest"/);
  assert.match(html, /id="pwaInstallButton"/);
  assert.match(html, /id="pwaInstallToast"/);
  assert.match(html, /href="\/admin"/);
  assert.match(app, /\/api\/capabilities/);
  assert.match(app, /\/api\/page/);
  assert.doesNotMatch(app, /\/api\/centralized-usage/);
  assert.equal(manifest.version, 1);
  assert.equal(Object.keys(manifest.assets).length, DASHBOARD_ASSETS.length);
  assert.ok(manifest.assets["conversation-title.js"]);
  assert.ok(manifest.assets['storage-fetch.js']);
  assert.ok(manifest.assets["quota-periods.js"]);
  assert.ok(manifest.assets["quota-data.js"]);
  assert.ok(manifest.assets["mini.html"]);
  assert.ok(manifest.assets["mini.css"]);
  assert.ok(manifest.assets["mini.js"]);
  assert.ok(manifest.assets["themes.js"]);
  assert.match(html, /<script src="\.\/themes\.js"><\/script>/);
  assert.match(html, /id="themeOptions"/);
  assert.ok(manifest.assets["pricing-catalog.js"]);
  assert.ok(manifest.assets["pricing-ui.js"]);
  assert.match(html, /id="pricingMode"/);
  assert.ok(manifest.assets["manifest.webmanifest"]);
  assert.ok(manifest.assets["sw.js"]);
  assert.ok(manifest.assets["project-identity.js"]);
});
