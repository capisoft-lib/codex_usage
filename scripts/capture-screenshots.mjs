// Render the real dashboard with deterministic, entirely synthetic usage data.
// Requires the existing desktop development dependencies (npm ci --prefix desktop).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = path.resolve(root, process.argv.includes('--source') ? process.argv[process.argv.indexOf('--source') + 1] : 'public');
const output = path.join(root, 'docs/screenshots');
const require = createRequire(new URL('../desktop/package.json', import.meta.url));
const { chromium } = require('playwright');
const { createPageData } = await import(pathToFileURL(path.join(source, 'page-data.js')));
const { createQuotaDetail, quotaMetadata } = await import(pathToFileURL(path.join(source, 'quota-data.js')));
const now = new Date('2026-12-16T12:00:00Z');
const hour = 3_600_000, day = 24 * hour;
const iso = time => new Date(time).toISOString();
const weekStart = +new Date('2026-12-12T00:00:00Z');
const quota = (start, observedAt, percent) => ({
  startsAt: iso(start), endsAt: iso(start + 7 * day), resetsAt: iso(start + 7 * day),
  observedAt: iso(observedAt), peakObservedAt: iso(observedAt), usedPercent: percent,
  peakUsedPercent: percent, remainingPercent: 100 - percent, windowMinutes: 10080,
  planType: 'pro', planTypes: ['pro'],
  observations: Array.from({ length: 10 }, (_, i) => ({ observedAt: iso(start + (observedAt - start) * i / 9), usedPercent: Math.round(percent * [0, .04, .16, .21, .4, .45, .54, .77, .83, 1][i]) })),
});
const data = {
  apiVersion: 1, analyzerVersion: 10, revision: 'synthetic-screenshots-v2', generatedAt: now.toISOString(),
  source: { mode: 'local', sessionsAvailable: true, archivedSessionsAvailable: true, sessionIndexAvailable: true },
  fiveHourQuota: { ...quota(+now - 3 * hour, +now, 32), endsAt: iso(+now + 2 * hour), resetsAt: iso(+now + 2 * hour), windowMinutes: 300 },
  weeklyQuota: { ...quota(weekStart, +now, 42), resetsAvailable: 2, resetDeadlinesObservedAt: now.toISOString(),
    creditBalanceObservations: [9800, 9800, 9520, 9340, 9340, 8960, 8752.25, 8752.25, 8610, 8475.50]
      .map((balance, i) => ({ observedAt: iso(weekStart + i * 12 * hour), balance })),
    resetDeadlines: [{ expiresAt: iso(+now + 36 * hour), count: 1 }, { expiresAt: iso(+now + 8 * day), count: 1 }] },
  weeklyQuotaHistory: [quota(weekStart - 7 * day, weekStart - hour, 89)], nodes: [], sessions: [], errors: [],
};
const projects = [
  ['Atlas Website', ['Build the analytics overview', 'Add keyboard navigation', 'Polish the checkout flow', 'Improve product search', 'Test the contact form', 'Simplify the site menu', 'Review the landing page'], 1.4],
  ['Pocket Planner', ['Sync offline changes', 'Improve calendar performance', 'Add recurring reminders', 'Design a weekly agenda', 'Filter completed tasks', 'Export calendar events', 'Handle time zone changes'], 1.1],
  ['Design System', ['Create accessible form controls', 'Document the color tokens', 'Review responsive layouts', 'Build a date picker', 'Refine focus styles', 'Add a compact table', 'Update the icon set'], 0.8],
  ['API Toolkit', ['Add pagination helpers', 'Write integration tests', 'Optimize the request cache', 'Add retry options', 'Validate request headers', 'Document HTTP errors', 'Stream large responses'], 0.65],
];
// Vary activity across the year for the recap and use all four projects
// each day in the latest week, which is shown in the other views.
for (let date = 0; date < 350; date++) for (let project = 0; project < projects.length; project++) {
  if (date < 343 && ((date * 31 + 7) % 17 < 4 || (date * 19 + project * 13) % 11 < 5)) continue;
  const [projectName, titles, weight] = projects[project];
  const start = +now - (349 - date) * day - (5 - project) * hour - ((date + 3 * project) % 4) * 600000;
  const calls = Array.from({ length: 12 + (date * 7 + project * 5) % 19 }, (_, index) => {
    const inputTokens = Math.round((28000 + index * 1300 + (date % 12) * 1700) * weight);
    const cachedInputTokens = Math.round(inputTokens * (0.61 + (index % 4) * 0.07));
    const outputTokens = Math.round((650 + (index * 83) % 1700) * weight);
    return { timestamp: iso(start + index * 90000), turnId: `turn-${date}-${project}-${index}`,
      model: date < 270 ? 'gpt-5' : project === 0 ? 'gpt-6.1-sol'
        : project === 1 && date % 3 ? 'gpt-6-astra' : 'gpt-6-sol',
      effort: project < 2 ? 'high' : 'medium', serviceTier: index % 9 === 0 ? 'fast' : 'default',
      usage: { inputTokens, cachedInputTokens, cacheWriteInputTokens: 0, outputTokens, reasoningOutputTokens: Math.round(outputTokens * .4), totalTokens: inputTokens + outputTokens } };
  });
  const turns = calls.filter((_, index) => index % 3 === 0).map(call => ({
    id: call.turnId, startedAt: call.timestamp, completedAt: iso(Date.parse(call.timestamp) + 78000),
    durationMs: 78000, model: call.model, effort: call.effort, serviceTier: call.serviceTier, calls: 3, usage: call.usage,
  }));
  const usage = Object.fromEntries(Object.keys(calls[0].usage).map(key => [key, calls.reduce((total, call) => total + call.usage[key], 0)]));
  data.sessions.push({ id: `demo-${date}-${project}`, title: titles[date % titles.length], projectName,
    cwd: `/demo/${projectName.toLowerCase().replaceAll(' ', '-')}`, source: 'cli', startedAt: calls[0].timestamp,
    updatedAt: calls.at(-1).timestamp, models: [...new Set(calls.map(call => call.model))],
    modelCalls: calls.length, exchanges: turns.length, completedExchanges: turns.length,
    durationMs: turns.length * 78000, usage, calls, turns });
}
data.firstSessionAt = data.sessions[0].startedAt;

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) {
      let body;
      if (url.pathname === '/api/capabilities') body = { apiVersion: 1, runtime: 'local', sources: ['local'], defaultSource: 'local', canRefresh: true };
      else if (url.pathname === '/api/page') {
        const builder = createPageData(data, url.searchParams.get('query'), now);
        for (const session of data.sessions) { builder.add(session); builder.addWeekly?.(session); builder.addSubscription?.(session); }
        body = builder.finish();
      } else if (url.pathname === '/api/quota') {
        if (url.searchParams.has('detail')) {
          const builder = createQuotaDetail(data, url.searchParams.get('period'), now);
          for (const session of data.sessions) for (const call of session.calls) builder.add(call);
          body = builder.finish();
        } else body = quotaMetadata(data);
      } else if (url.pathname === '/api/usage') body = data;
      else { response.writeHead(404).end(); return; }
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(body)); return;
    }
    const file = path.resolve(source, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
    if (!file.startsWith(source + path.sep)) { response.writeHead(404).end(); return; }
    const content = await readFile(file);
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
    response.end(content);
  } catch (error) { response.writeHead(500).end(error.message); }
});

await mkdir(output, { recursive: true });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--disable-gpu'], channel: process.env.SCREENSHOT_BROWSER || 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1920, height: 876 }, locale: 'en-US', timezoneId: 'Europe/Paris', deviceScaleFactor: 1, reducedMotion: 'reduce' });
  await context.addInitScript(() => {
    localStorage.setItem('codex-usage-language', 'en');
    localStorage.setItem('codex-usage-theme', 'green');
    localStorage.setItem('codex-usage-recap-seen:local:2026', '1');
    localStorage.setItem('codex-usage-forecast-goals-v1', JSON.stringify([
      { id: 'preview', name: 'Team demo', at: '2026-12-17T09:00:00Z' },
    ]));
    localStorage.setItem('codex-usage-subscription-amounts-v1', JSON.stringify({ pro: 200 }));
  });
  const page = await context.newPage(), errors = [], captures = [], images = new Map();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) errors.push(`${response.status()} ${new URL(response.url()).pathname}`); });
  await page.clock.setFixedTime(now);
  const base = `http://127.0.0.1:${server.address().port}`;
  async function capture(name, selector, fullPage = false) {
    await page.locator(selector).first().waitFor();
    await page.mouse.move(0, 0);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'));
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, 0));
    const overflow = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, elements: [...document.querySelectorAll('body *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).slice(0, 8).map(el => ({ tag: el.tagName, id: el.id, class: el.className, right: el.getBoundingClientRect().right })) }));
    assert.ok(overflow.scrollWidth <= overflow.width, `${name}: horizontal overflow ${JSON.stringify(overflow)}`);
    assert.doesNotMatch(await page.locator('#freshness').innerText(), /error|failed|loading/i);
    if (name === 'weekly-quota.png') {
      // Allow the debounced viewport resize to finish replacing the chart.
      await page.waitForTimeout(250);
      const creditSlider = page.locator('#quotaCreditChart [role="slider"]');
      const plot = await creditSlider.boundingBox();
      await creditSlider.hover({ position: { x: plot.width * 4 / 7, y: plot.height / 2 } });
      assert.match(await creditSlider.getAttribute('aria-valuetext'), /8,610\.00 cr/);
      await page.locator('#quotaCreditChart .quota-hover-layer.is-visible').waitFor();
      await page.waitForFunction(() => getComputedStyle(document.querySelector('#quotaCreditChart .quota-hover-layer')).opacity === '1');
    }
    const png = await page.screenshot({ animations: 'disabled', fullPage });
    images.set(name, png);
    captures.push({ file: name, viewport: page.viewportSize(), fullPage, width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
  }
  await page.goto(`${base}/#overview`);
  await page.locator('#kpis .kpi').first().waitFor();
  await page.locator('[data-period="7d"]').click();
  await page.locator('#costChart svg').first().waitFor();
  await capture('overview.png', '#overviewProjects .project-subscription:has-text("$")');
  assert.equal(await page.locator('#overviewProjects .project-row').count(), 4);
  await page.setViewportSize({ width: 1920, height: 1180 });
  await page.locator('[data-nav-section="projects"]').first().click();
  await page.locator('#projectList .project-row').first().click();
  await page.locator('#projectDetail .model-row').first().waitFor();
  await capture('projects.png', '#projectList .project-subscription:has-text("$")', true);
  await page.locator('[data-nav-section="conversations"]').first().click();
  await page.locator('#conversationRows .conversation-subscription').first().waitFor();
  await page.selectOption('#pageSizeSelect', '10');
  await page.locator('button[data-sort="subscription"]').click();
  await page.locator('th[aria-sort="descending"] button[data-sort="subscription"]').waitFor();
  const prices = await page.locator('#conversationRows .conversation-subscription').allTextContents();
  assert.equal(prices.length, 10);
  const amounts = prices.map(text => Number(text.split('$')[1]));
  assert.ok(amounts.every((amount, i) => amount > 0 && (!i || amount <= amounts[i - 1])));
  await capture('conversations.png', '#conversationRows .cost-stack', true);
  await page.setViewportSize({ width: 1920, height: 1940 });
  await page.locator('[data-header-quota="weekly"]').click();
  await page.locator('#forecastGoalList li').first().waitFor();
  await capture('weekly-quota.png', '#quotaForecastChart svg');
  assert.match(await page.locator('#quotaForecastSummary').innerText(), /project|forecast|pace/i);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.locator('[data-nav-section="statistics"]').first().click();
  await capture('statistics.png', '#annualRecap .recap-calendar', true);
  await page.setViewportSize({ width: 1160, height: 720 });
  await page.locator('[data-nav-section="settings"]').first().click();
  await page.locator('#settingsCostsTab').click();
  assert.ok(await page.locator('#showApiPrice').isChecked());
  assert.ok(await page.locator('#showSubscriptionPrice').isChecked());
  assert.equal(await page.locator('#subscriptionAmount').inputValue(), '200');
  await capture('settings.png', '#subscriptionAmount');
  await page.setViewportSize({ width: 1160, height: 940 });
  await page.locator('#settingsQuotaTab').click();
  await page.locator('#notificationSettings').click();
  await page.locator('#notificationCenter [data-group="five"] summary').click();
  await page.locator('#notificationCenter [data-group="bank"] summary').click();
  await capture('notifications.png', '#notificationCenter[open] [data-group="bank"][open]');
  await page.keyboard.press('Escape');
  await page.locator('#notificationCenter').waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 430, height: 932 });
  await page.goto(`${base}/#projects`);
  await capture('mobile.png', '#projectList .project-subscription:has-text("$")');
  assert.deepEqual(errors, []);
  // Keep the previous gallery intact if a later page fails its checks.
  for (const [file, png] of images) await writeFile(path.join(output, file), png);
  await writeFile(path.join(output, 'capture-manifest.json'), JSON.stringify({
    scenarioTime: now.toISOString(), data: 'Deterministic synthetic demo; no Codex files or credentials are read.',
    language: 'en', theme: 'green', captures, checks: { pageErrors: errors, horizontalOverflow: false },
  }, null, 2) + '\n');
  console.log(`Captured and checked ${captures.length} screenshots in ${path.relative(root, output)}.`);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
