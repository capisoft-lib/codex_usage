// Browser validation with synthetic quota data; never reads the user's sessions.
// Uses the existing desktop Playwright dependency and installed Chrome.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createPageData } from "../public/page-data.js";
import { createQuotaDetail, quotaMetadata } from "../public/quota-data.js";
import { FORECAST_GOALS_KEY } from "../public/forecast-goals.js";

const require = createRequire(new URL("../desktop/package.json", import.meta.url));
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
const source = path.join(root, process.argv.includes("--dist") ? "dist/dashboard" : "public");
const output = process.env.QUOTA_BROWSER_QA_OUTPUT || path.join(root, ".cache/forecast-goals");
const now = new Date("2026-10-27T20:00:00Z"), hour = 3_600_000, day = 24 * hour;
let fixtureNow = now;
let quotaCalls = [];
const iso = time => new Date(time).toISOString();
const start = Date.parse("2026-10-25T20:00:00Z");
const quota = (from, to, percent) => ({
  startsAt: iso(from), endsAt: iso(from + 7 * day), resetsAt: iso(from + 7 * day),
  observedAt: iso(to), peakObservedAt: iso(to), usedPercent: percent, peakUsedPercent: percent,
  remainingPercent: 100 - percent, windowMinutes: 10080, planType: "pro", planTypes: ["pro"],
  observations: Array.from({ length: 5 }, (_, i) => ({ observedAt: iso(from + (to - from) * i / 4), usedPercent: percent * i / 4 })),
});
const data = {
  apiVersion: 1, analyzerVersion: 10, revision: "synthetic-goals-v1", generatedAt: now.toISOString(),
  source: { mode: "local", sessionsAvailable: true, archivedSessionsAvailable: true, sessionIndexAvailable: true },
  weeklyQuota: quota(start, +now, 40), weeklyQuotaHistory: [quota(start - 7 * day, start - hour, 70)],
  nodes: [], sessions: [], errors: [],
};
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      let body;
      if (url.pathname === "/api/capabilities") body = { apiVersion: 1, runtime: "local", sources: ["local"], defaultSource: "local", canRefresh: true };
      else if (url.pathname === "/api/statistics/seen") body = { seen: false, available: false };
      else if (url.pathname === "/api/page") body = createPageData(data, url.searchParams.get("query")).finish();
      else if (url.pathname === "/api/quota" && url.searchParams.has("detail")) {
        const detail = createQuotaDetail(data, url.searchParams.get("period"), fixtureNow);
        for (const call of quotaCalls) detail.add(call);
        body = detail.finish();
      }
      else if (url.pathname === "/api/quota") body = quotaMetadata(data);
      else if (url.pathname === "/api/usage") body = data;
      else { response.writeHead(404).end(); return; }
      response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(body)); return;
    }
    const file = path.resolve(source, "." + (url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname)));
    if (!file.startsWith(source + path.sep)) { response.writeHead(404).end(); return; }
    const content = await readFile(file);
    response.writeHead(200, { "Content-Type": mime[path.extname(file)] || "application/octet-stream" }).end(content);
  } catch (error) { response.writeHead(500).end(error.message); }
});

await mkdir(output, { recursive: true });
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
const checks = [], errors = [];
try {
  browser = await chromium.launch({ headless: true, channel: "chrome" });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1100 }, locale: "fr-FR", timezoneId: "Europe/Paris", reducedMotion: "reduce", serviceWorkers: "block" });
  await context.addInitScript(() => localStorage.setItem("codex-usage-language", "fr"));
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => { if (response.status() >= 400) errors.push(`${response.status()} ${new URL(response.url()).pathname}`); });
  await page.clock.setFixedTime(now);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function checkBarTooltips(selector, capture) {
    const chart = page.locator(selector);
    const columns = chart.locator(".chart-column");
    await columns.first().waitFor();
    await chart.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const count = await columns.count();
    const tip = chart.locator(".chart-tooltip");
    const check = async column => {
      assert.equal(await tip.textContent(), await column.getAttribute("data-tip"));
      const box = await tip.boundingBox(), bounds = await chart.boundingBox();
      assert.ok(box.x >= bounds.x && box.x + box.width <= bounds.x + bounds.width);
      assert.ok(box.y >= bounds.y && box.y + box.height <= bounds.y + bounds.height);
      assert.ok(await tip.evaluate(el => el.scrollWidth <= el.clientWidth));
    };
    for (const i of [0, 1, Math.floor(count / 2), count - 2, count - 1]) {
      const column = columns.nth(i);
      await column.hover();
      await check(column);
      if (i === count - 2) await chart.screenshot({ path: path.join(output, capture) });
    }
    await page.mouse.move(0, 0);
    assert.equal(await tip.count(), 0);
    await columns.first().focus();
    await page.keyboard.press("Tab");
    await check(columns.nth(1));
    await columns.nth(1).blur();
    assert.equal(await tip.count(), 0);
  }
  await page.goto(`${base}/#quota`);
  await page.locator(".quota-projected-line").waitFor();
  const observedLine = page.locator(".quota-actual-line");
  await observedLine.waitFor({ state: "visible" });
  assert.equal(await page.locator("#quotaCreditChart").isHidden(), true);
  assert.equal(await observedLine.evaluate(line => line.points.numberOfItems), data.weeklyQuota.observations.length);
  assert.equal(await observedLine.evaluate(line => getComputedStyle(line).strokeDasharray), "none");
  checks.push("Observed quota readings form a solid line without synthetic points");
  const rows = page.locator(".forecast-goal-row"), markers = page.locator(".quota-goal-marker");
  async function saveGoal(name, date) {
    await page.locator("#addForecastGoal").click();
    await page.locator("#forecastGoalName").fill(name);
    await page.locator("#forecastGoalDate").fill(date);
    await page.locator("#forecastGoalForm button[type=submit]").click();
    assert.equal(await page.locator("#forecastGoalForm").isVisible(), false);
  }
  await saveGoal("Reset à utiliser avant", "2026-10-29T20:00");
  assert.equal(await markers.count(), 1);
  assert.match(await rows.first().innerText(), /80 %/);
  assert.match(await rows.first().innerText(), /20:00 UTC/);
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key))[0].at, FORECAST_GOALS_KEY), "2026-10-29T20:00:00.000Z");
  checks.push("October 29 at 20:00 UTC persists correctly in Europe/Paris and forecasts 80%");
  await saveGoal("Livraison du projet", "2026-10-30T12:00");
  await saveGoal("Objectif suivant", "2026-11-05T20:00");
  assert.equal(await markers.count(), 2);
  assert.equal(await rows.count(), 3);
  assert.match(await rows.last().innerText(), /Hors de la période affichée/);
  const marker = await markers.first().locator("line").evaluate(line => ({ x: +line.getAttribute("x1"), width: +line.ownerSVGElement.viewBox.baseVal.width }));
  assert.ok(Math.abs(marker.x - (62 + (marker.width - 84) * 4 / 7)) < .01);
  checks.push("Multiple dates: aligned vertical guides, curve points, outside-period status");
  await page.reload();
  await page.locator(".quota-projected-line").waitFor();
  assert.equal(await rows.count(), 3);
  await rows.nth(1).getByRole("button", { name: /^Modifier/ }).click();
  await page.locator("#forecastGoalDate").fill("2026-10-31T20:00");
  await page.locator("#forecastGoalForm button[type=submit]").click();
  assert.match(await rows.nth(1).innerText(), /120 %/);
  await page.locator("#quotaForecastGoals").scrollIntoViewIfNeeded();
  await page.locator(".quota-forecast-panel").screenshot({ path: path.join(output, "desktop.png") });
  checks.push("Reload, edit deadline, and over-limit forecast at 120%");
  // Keep an in-progress draft intact across the same resize rerender used by polling.
  await page.locator("#addForecastGoal").click();
  await page.locator("#forecastGoalName").fill("Brouillon conservé");
  await page.locator("#forecastGoalDate").fill("2026-10-30T10:30");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#forecastGoalName").inputValue(), "Brouillon conservé");
  assert.equal(await page.locator("#forecastGoalDate").inputValue(), "2026-10-30T10:30");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  assert.equal(overflow, false);
  await page.locator(".quota-forecast-panel").screenshot({ path: path.join(output, "mobile.png") });
  await page.locator("#cancelForecastGoal").click();
  await rows.last().getByRole("button", { name: /^Supprimer/ }).click();
  assert.equal(await rows.count(), 2);
  await page.reload();
  await page.locator(".quota-projected-line").waitFor();
  assert.equal(await rows.count(), 2);
  checks.push("Mobile 390px: no horizontal overflow, draft preserved, cancel and persistent deletion");
  await saveGoal('<img src=x onerror="alert(1)">', "2026-10-29T20:00");
  assert.equal(await page.locator("#forecastGoalList img").count(), 0);
  assert.equal(await markers.count(), 3);
  const badgeRows = await markers.locator(".quota-goal-badge").evaluateAll(badges => badges.map(el => +el.getAttribute("cy")));
  assert.notEqual(badgeRows[0], badgeRows[1]);
  checks.push("HTML names rendered as text, identical deadlines get separate numbered badges");
  // Force a denied persistence write without affecting existing saved goals.
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("Denied", "QuotaExceededError"); }; });
  await rows.first().getByRole("button", { name: /^Supprimer/ }).click();
  assert.equal(await rows.count(), 3);
  assert.equal(await page.locator("#forecastGoalError").isVisible(), true);
  checks.push("Denied storage writes are reported and preserve existing goals");
  fixtureNow = new Date(start + 6 * day);
  quotaCalls = [1, 2, 6, 8, 24, 25, 68, 71, 72, 131, 140, 142].map((offset, i) => {
    const scale = offset === 142 ? 150 : 5 + (i * 37) % 100;
    return { timestamp: iso(start + offset * hour), model: "gpt-5", serviceTier: "default",
      usage: { inputTokens: 100000 * scale, cachedInputTokens: 80000 * scale, outputTokens: 3000 * scale, totalTokens: 103000 * scale } };
  });
  data.weeklyQuota = {
    ...quota(start, +fixtureNow, 77),
    observations: [[4, 75], [4.1, 75], [5.8, 77], [6, 77]].map(([offset, usedPercent]) => ({
      observedAt: iso(start + offset * day), usedPercent,
    })),
    creditBalanceObservations: [[4, 43000], [6, 41500.25]].map(([offset, balance]) => ({
      observedAt: iso(start + offset * day), balance,
    })),
  };
  await context.addInitScript(key => {
    localStorage.removeItem(key);
    localStorage.setItem("codex-usage-theme", "blue");
  }, FORECAST_GOALS_KEY);
  await page.clock.setFixedTime(fixtureNow);
  for (const [width, height, name] of [[1440, 1100, "sparse-desktop.png"], [390, 844, "sparse-mobile.png"]]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await observedLine.waitFor({ state: "visible" });
    await page.locator("#quotaChart .chart-column").nth(142).locator(".chart-segment").first().waitFor();
    await checkBarTooltips("#quotaChart", "bars-" + name);
    const trace = await observedLine.evaluate(line => ({
      count: line.points.numberOfItems,
      first: line.points.getItem(0).x,
      last: line.points.getItem(line.points.numberOfItems - 1).x,
      width: line.ownerSVGElement.viewBox.baseVal.width,
    }));
    assert.equal(trace.count, 4);
    assert.ok(Math.abs(trace.first - (62 + (trace.width - 84) * 4 / 7)) < .01);
    assert.ok(Math.abs(trace.last - (62 + (trace.width - 84) * 6 / 7)) < .01);
    assert.equal(await page.locator(".quota-actual-point").count(), 1);
    assert.match(await page.locator(".quota-endpoint-label").textContent(), /≈ 90 %/);
    const balance = page.locator("#quotaCreditChart");
    assert.match(await balance.locator("path").getAttribute("d"), /^M[\d.,]+ L[\d.,]+$/);
    assert.equal(await balance.locator("svg > circle").count(), 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    const hover = page.locator("#quotaForecastChart .quota-hover-target");
    const bounds = await hover.boundingBox();
    await hover.hover({ position: { x: bounds.width * 4.5 / 7, y: bounds.height / 2 } });
    assert.match(await hover.getAttribute("aria-valuetext"), /75 %/);
    assert.equal(await page.locator(".quota-forecast-svg > title").count(), 0);
    await hover.hover({ position: { x: bounds.width * 6.5 / 7, y: bounds.height / 2 } });
    assert.match(await hover.getAttribute("aria-valuetext"), /≈ .*%/);
    await page.mouse.move(0, 0);
    const capture = width > 480 ? ".quota-forecast-panel" : "#quotaForecastChart";
    await page.locator(capture).screenshot({ path: path.join(output, name) });
    const slider = balance.getByRole("slider");
    const layer = balance.locator(".quota-hover-layer");
    const area = await slider.boundingBox();
    const hoverAt = fraction => slider.hover({ position: { x: area.width * fraction, y: area.height / 2 } });
    await hoverAt(4.5 / 7);
    assert.equal(await layer.getAttribute("aria-hidden"), "false");
    assert.match(await slider.getAttribute("aria-valuetext"), /29 oct.*21:00.*43\s000,00 cr/);
    await hoverAt(5.8 / 7);
    assert.match(await layer.locator(".quota-hover-value").textContent(), /41\s500,25 cr/);
    assert.match(await layer.locator(".quota-hover-date").textContent(), /31 oct.*21:00/);
    assert.equal(await layer.locator("circle").getAttribute("cx"), await balance.locator("svg > circle").getAttribute("cx"));
    await balance.screenshot({ path: path.join(output, "credits-" + name), animations: "disabled" });
    await hoverAt(.98);
    assert.equal(await layer.getAttribute("aria-hidden"), "true");
    await hoverAt(4.5 / 7);
    await page.mouse.move(0, 0);
    assert.equal(await layer.getAttribute("aria-hidden"), "true");
    await slider.focus();
    await slider.press("End");
    assert.match(await slider.getAttribute("aria-valuetext"), /41\s500,25 cr/);
    await slider.press("ArrowLeft");
    assert.match(await slider.getAttribute("aria-valuetext"), /43\s000,00 cr/);
    await slider.press("ArrowRight");
    assert.match(await slider.getAttribute("aria-valuetext"), /41\s500,25 cr/);
    await slider.blur();
    assert.equal(await layer.getAttribute("aria-hidden"), "true");
  }
  checks.push("Sparse quota and credit histories on desktop and mobile: continuous lines, one marker each, and the original 90% projection");
  data.weeklyQuota.creditBalanceObservations = [{ observedAt: iso(+fixtureNow), balance: 0 }];
  await page.reload();
  const single = page.locator("#quotaCreditChart");
  await single.locator("svg > circle").waitFor();
  // Keep the zero marker clear of the fixed mobile navigation bar.
  await single.evaluate(chart => chart.scrollIntoView({ block: "center", behavior: "instant" }));
  const dot = await single.locator("svg > circle").boundingBox();
  await page.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2);
  assert.equal(await single.locator(".quota-hover-layer").getAttribute("aria-hidden"), "false");
  assert.equal(await single.locator(".quota-hover-value").textContent(), "0,000 cr");
  checks.push("A single zero balance is readable directly on its marker; missing history hides the chart");
  await page.goto(`${base}/#overview`);
  await checkBarTooltips("#costChart", "bars-overview.png");
  checks.push("Bar tooltips stay inside both charts at the edges and center with pointer and keyboard");
  await page.goto(`${base}/#settings`);
  const hint = page.locator("#miniQuotaDesktopHint");
  await hint.waitFor();
  assert.equal(await hint.locator("code").textContent(), "npm run start:desktop");
  for (const [runtime, desktopHelper] of [["hosted", false], ["local", true]]) {
    await page.route("**/api/capabilities", route => route.fulfill({
      json: { apiVersion: 1, runtime, desktopHelper, sources: ["local"], defaultSource: "local" },
    }), { times: 1 });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#miniQuotaButton").waitFor();
    if (desktopHelper) {
      assert.equal(await hint.isHidden(), true);
    } else {
      await hint.waitFor();
      assert.equal(await hint.locator("code").textContent(), `npm run start:desktop -- --url ${base}/`);
      assert.ok(await hint.evaluate(el => el.scrollWidth <= el.clientWidth));
    }
  }
  checks.push("Mini quota settings show the local or hosted command only for browser popups");
  assert.deepEqual(errors, []);
  checks.push("Credit hover and keyboard navigation select recorded dates and balances, including decimals, without extrapolation");
  await writeFile(path.join(output, "result.json"), JSON.stringify({ scenarioTime: now.toISOString(), synthetic: true, source, checks, errors, captures: ["desktop.png", "mobile.png", "sparse-desktop.png", "sparse-mobile.png", "credits-sparse-desktop.png", "credits-sparse-mobile.png", "bars-sparse-desktop.png", "bars-sparse-mobile.png", "bars-overview.png"] }, null, 2) + "\n");
  console.log(JSON.stringify({ passed: checks.length, checks, errors, output }, null, 2));
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
