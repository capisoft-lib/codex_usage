import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { languages } from "../public/notification-rules.js";

const { chromium } = createRequire(new URL("../desktop/package.json", import.meta.url))("playwright");
const root = await mkdtemp(path.join(tmpdir(), "notify-test-"));
const server = createServer().listen(0, "127.0.0.1");
await once(server, "listening");
const port = server.address().port;
server.close();
const base = "http://127.0.0.1:" + port;
await mkdir(path.join(root, "sessions"));
await writeFile(path.join(root, "index.jsonl"), "");
const child = spawn(process.execPath, ["server.mjs"], { windowsHide: true, env: {
  ...process.env, HOST: "127.0.0.1", PORT: String(port), CODEX_ACCOUNT_QUOTA_MODE: "off", DASHBOARD_MODE: "local",
  CODEX_HOME: root, CODEX_SOURCE_MODE: "scoped", CODEX_SESSIONS_PATH: path.join(root, "sessions"),
  CODEX_ARCHIVED_SESSIONS_PATH: path.join(root, "sessions"), CODEX_SESSION_INDEX_PATH: path.join(root, "index.jsonl"),
  SNAPSHOT_PATH: path.join(root, "snapshot.json"), NOTIFY_STATE_PATH: path.join(root, "notifications.json"),
  USAGE_DATABASE_PATH: path.join(root, "test.sqlite"), MESH_HUB_URL: "", MESH_AGENT_STATE_PATH: path.join(root, "agent.json"),
  NOTIFY_RESEND_KEY: "", NOTIFY_TELEGRAM_TOKEN: "", NOTIFY_PUSH_CONTACT: "https://private.example",
} });
let browser;
try {
  await Promise.race([
    once(child.stdout, "data"),
    once(child, "exit").then(() => { throw new Error("Dashboard exited during startup"); }),
  ]);
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage({ locale: "fr-FR", viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem("codex-usage-language", "fr");
    window.deliveries = [];
    // Exercise the real HTTP claim and acknowledgement without notifying a real device.
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    ServiceWorkerRegistration.prototype.showNotification = async (title, options) => window.deliveries.push({ title, ...options });
  });
  await page.goto(base + "/#settings");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const dialog = page.locator("#notificationCenter");
  const button = name => dialog.locator("nav [data-tab=" + name + "]");
  const capture = async name => {
    if (process.env.NOTIFY_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.NOTIFY_SCREENSHOTS, name + ".png") });
  };
  await page.click("#notificationSettings");
  await dialog.waitFor();
  for (const theme of ["green", "violet", "amber", "blue"]) {
    await page.evaluate(id => window.CodexUsageThemes.setTheme(id), theme);
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    assert.notEqual(await dialog.evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  }
  await page.evaluate(() => window.CodexUsageThemes.setTheme("green"));
  await dialog.locator("[data-pref=enabled]").check();
  await dialog.locator("[data-group=five] summary").click();
  await dialog.locator("[data-group=bank] summary").click();
  await capture("alerts");
  await dialog.locator('[data-rule="bank.before"] [data-values]').fill("60, 10, 5");
  await button("prefs").click();
  await dialog.locator("[data-pref=quiet]").check();
  await dialog.locator("[data-save]").click();
  await dialog.getByText("Enregistré", { exact: true }).waitFor();
  await button("channels").click();
  await capture("channels");
  await dialog.locator("[data-test=browser]").click();
  await dialog.getByText("Envoyé", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.deliveries.length), 1);
  const localTest = await page.evaluate(() => window.deliveries[0]);
  assert.equal(localTest.title, "Codex Usage Dashboard");
  assert.match(localTest.body, /Test Navigateur de \d\d:\d\d:\d\d/);
  assert.equal(await page.textContent("#notificationBell span"), "1");
  await page.keyboard.press("Escape");
  await page.click("#notificationBell");
  await dialog.locator("article").waitFor();
  await page.locator("#notificationBell span").waitFor({ state: "hidden" });
  await page.keyboard.press("Escape");
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/notifications")), page.reload()]);
  await page.click("#notificationSettings");
  await dialog.waitFor();
  assert.equal(await dialog.locator('[data-rule="bank.before"] [data-values]').inputValue(), "60, 10, 5");
  assert.ok(await dialog.locator("[data-pref=enabled]").isChecked());
  await page.keyboard.press("Escape");
  for (const language of languages) {
    await page.selectOption("#languageSelect", language);
    await page.click("#notificationSettings");
    await dialog.waitFor();
    for (const width of [1440, 1182, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width < 600 ? 800 : 900 });
      if (language === "fr" && width === 390) await capture("mobile");
      for (const tab of ["channels", "prefs", "history", "alerts"]) {
        await button(tab).click();
        const overflow = await page.evaluate(() => {
          const nodes = [...document.querySelectorAll("#notificationCenter, .nc-content, .nc-line, .nc-route, .actions, .topbar")];
          return nodes.filter(n => n.clientWidth && n.scrollWidth > n.clientWidth + 2).map(n => [n.className, n.scrollWidth, n.clientWidth]);
        });
        assert.deepEqual(overflow, [], JSON.stringify({ width, language, tab, overflow }));
      }
    }
    await page.keyboard.press("Escape");
  }
  await page.selectOption("#languageSelect", "fr");
  await page.evaluate(() => { location.hash = "overview"; });
  await page.waitForSelector('body[data-page="overview"]');
  for (const width of [1440, 1182, 1080, 960, 768, 520, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.locator(".topbar").evaluate(el => ({
      width: el.clientWidth, content: el.scrollWidth, right: el.querySelector(".actions").getBoundingClientRect().right,
    }));
    if (width === 1182) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await capture("overview");
      assert.ok(await page.locator(".topbar").evaluate(el => el.clientHeight < 150));
    }
    assert.ok(dimensions.right <= width && dimensions.content <= dimensions.width + 2, JSON.stringify({ width, dimensions }));
  }
  await page.evaluate(() => { location.hash = "settings"; });
  // Test hosted opt-in with a synthetic browser subscription. Never contact a provider.
  const fake = { endpoint: "https://fcm.googleapis.com/fcm/send/ui-test",
    keys: { auth: randomBytes(16).toString("base64url"), p256dh: createECDH("prime256v1").generateKeys().toString("base64url") } };
  await page.addInitScript(device => {
    PushManager.prototype.subscribe = async function (opts) {
      if (!opts.userVisibleOnly || !(opts.applicationServerKey instanceof Uint8Array) ||
        opts.applicationServerKey.length !== 65 || opts.applicationServerKey[0] !== 4) throw new Error("Invalid VAPID key");
      if (window.pushFailure) throw new DOMException(device.endpoint, window.pushFailure);
      return { ...device, toJSON: () => device, unsubscribe: async () => true };
    };
  }, fake);
  await page.route("**/api/capabilities", async route => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...await response.json(), runtime: "hosted" } });
  });
  await page.setViewportSize({ width: 390, height: 840 });
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/notifications")), page.reload()]);
  await page.click("#notificationSettings");
  await dialog.locator(".nc-background").click();
  await dialog.locator("[data-connect=push]:enabled").waitFor();
  await capture("hosted");
  const connectPush = dialog.locator("[data-connect=push]");
  for (const [failure, label] of [["NotAllowedError", "Autorise les notifications"], ["AbortError", "créer l’abonnement"]]) {
    await page.evaluate(value => { window.pushFailure = value; }, failure);
    await connectPush.click();
    await dialog.locator("[role=status]").filter({ hasText: label }).waitFor();
    const status = await dialog.locator("[role=status]").innerText();
    assert.ok(status.includes(failure) && !status.includes(fake.endpoint));
    assert.equal(await dialog.locator("[data-test=push]").isEnabled(), false);
    assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    if (failure === "AbortError") await capture("push-error");
  }
  // First activation may still be installing while the user taps Connect.
  await page.evaluate(() => {
    window.pushFailure = null;
    navigator.serviceWorker.getRegistration = async () => ({ installing: {} });
  });
  await dialog.locator("[data-connect=push]").click();
  await dialog.locator("[data-test=push]:enabled").waitFor();
  await button("alerts").click();
  assert.ok(await dialog.locator('[data-rule="bank.before"] [data-channel=push]').isChecked());
  assert.equal(await dialog.locator('[data-rule="bank.before"] [data-channel=browser]').isChecked(), false);
  await button("channels").click();
  await dialog.locator("[data-connect=push]").click();
  await dialog.locator("[data-test=push]:disabled").waitFor();
  await page.keyboard.press("Escape");
  await page.route("**/api/notifications", async route => {
    const response = await route.fetch();
    const view = await response.json();
    view.history = [undefined, "pushShown", "pushBlocked"].map((pushReceipt, index) => ({
      id: String(index), rule: "test", at: Date.now() - index * 60000, read: true,
      channels: ["push"], results: { push: "sent" }, pushReceipt,
    }));
    await route.fulfill({ json: view });
  });
  await Promise.all([page.waitForResponse(r => r.url().endsWith("/api/notifications")), page.reload()]);
  await page.click("#notificationBell");
  for (const label of ["Accepté par le service push", "Affichage accepté par le navigateur", "échec d’affichage"]) {
    await dialog.getByText(label).waitFor();
  }
  await capture("push-receipt");
  await page.keyboard.press("Escape");
  await page.unroute("**/api/notifications");
  await page.unroute("**/api/capabilities");
  // No server capability: exercise the browser-only path.
  await page.route("**/api/capabilities", async route => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...await response.json(), notifications: false } });
  });
  await page.reload();
  await page.click("#notificationSettings");
  await dialog.locator("[data-pref=enabled]").check();
  await dialog.locator("[data-save]").click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("codex-usage.notifications.v1"))?.settings.enabled);
  await button("channels").click();
  await dialog.locator("[data-test=browser]").click();
  await page.waitForFunction(() => window.deliveries.length === 1);
  assert.deepEqual(errors, []);
  console.log("Notifications OK: HTTP, settings, browser test, badge, history, 9 languages, 5 widths.");
} finally {
  await browser?.close();
  if (child.exitCode == null) { child.kill(); await once(child, "exit"); }
  await rm(root, { recursive: true });
}
