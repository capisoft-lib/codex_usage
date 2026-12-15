import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { featuredRecapYear } from "../public/annual-recap-data.js";
import { createPageData } from "../public/page-data.js";

test("the December edition remains featured until the next December", () => {
  assert.equal(featuredRecapYear(new Date("2026-11-30T23:59:59Z")), 2025);
  assert.equal(featuredRecapYear(new Date("2026-12-01T00:00:00Z")), 2026);
  assert.equal(featuredRecapYear(new Date("2027-01-01T00:00:00Z")), 2026);
});

test("counts UTC days, grouped calls and tokens within the selected edition", () => {
  const builder = createPageData({}, { view: "statistics", year: 2024, start: "2024-04-01" }, new Date("2024-12-12Z"));
  builder.add({
    title: "Private title", cwd: "/private/Alpha", calls: [
      { timestamp: "2023-12-31T23:59:59Z", model: "old" },
      { timestamp: "2024-02-29T15:00:00Z", model: "m1", _count: 2, _totals: { inputTokens: 30, totalTokens: 37 } },
      { timestamp: "2024-03-01T16:00:00+02:00", model: "m1", usage: { inputTokens: 6, totalTokens: 8 } },
      { timestamp: "2024-12-13T00:00:00Z", model: "future" },
      { timestamp: "invalid", model: "invalid" },
    ],
  });
  builder.add({ projectName: "Alpha", calls: [{ timestamp: "2024-03-02T02:00:00Z", model: "m2" }] });
  const body = builder.finish();
  const recap = body.pageData.recap;
  assert.deepEqual(body.sessions, []);
  assert.equal(recap.calls, 4);
  assert.equal(recap.conversations, 2);
  assert.deepEqual(recap.projects, [{ name: "Alpha", calls: 4, conversations: 2 }]);
  assert.deepEqual(recap.models, [{ name: "m1", calls: 3 }, { name: "m2", calls: 1 }]);
  assert.deepEqual(recap.days.map(day => day.date), ["2024-02-29", "2024-03-01", "2024-03-02"]);
  assert.equal(recap.months[0].status, "outside");
  assert.equal(recap.months[1].status, "partial");
  assert.equal(recap.longestStreak, 3);
  assert.equal(recap.usage.inputTokens, 36);
  assert.equal(recap.usage.totalTokens, 45);
  assert.doesNotMatch(JSON.stringify(body), /Private title|\/private/);
  assert.throws(() => createPageData({}, { view: "statistics", year: 2025 }, new Date("2024-12-12Z")));
});

test("date slices contribute to the same conversation without dropping calls", () => {
  const builder = createPageData({}, { view: "statistics", year: 2026 }, new Date("2026-12-15T12:00:00Z"));
  builder.add({ id: "shared", nodeId: "a", projectName: "Alpha", calls: [{ timestamp: "2026-06-24T00:00:00Z", model: "m1" }] });
  builder.add({ id: "shared", nodeId: "a", projectName: "Alpha", calls: [{ timestamp: "2026-10-25T00:00:00Z", model: "m2", _count: 2 }] });
  builder.add({ id: "shared", nodeId: "b", projectName: "Alpha", calls: [{ timestamp: "2026-11-25T00:00:00Z", model: "m2" }] });
  const recap = builder.finish().pageData.recap;
  assert.equal(recap.conversations, 2);
  assert.equal(recap.calls, 4);
  assert.deepEqual(recap.projects, [{ name: "Alpha", calls: 4, conversations: 2 }]);
  assert.equal(recap.months[9].calls, 2);
});

test("native recap sharing sends the PNG without a text alternative", async () => {
  const source = readFileSync(new URL("../public/annual-recap-ui.js", import.meta.url), "utf8");
  const dialogCode = source.slice(source.indexOf("function createShareDialog("), source.indexOf("let openShareDialog;"));
  const image = new File(["test image"], "codex-2026-activity.png", { type: "image/png" });
  let checked;
  let shared;
  const createDialog = runInNewContext(`${dialogCode}\ncreateShareDialog`, {
    createShareImage: () => image,
    navigator: {
      canShare: data => { checked = data; return true; },
      share: async data => { shared = data; },
    },
  });
  const events = new Map();
  const dialog = {
    querySelector: () => ({}), querySelectorAll: () => [],
    addEventListener: (name, callback) => events.set(name, callback),
    showModal() { this.open = true; },
    close() { this.open = false; },
  };
  createDialog(dialog, key => key)({ title: "My recap" }, 0);
  await events.get("click")({
    target: { closest: () => ({ dataset: { shareAction: "native" } }) },
  });
  assert.equal(checked, shared);
  assert.deepEqual(Object.keys(shared), ["files"]);
  assert.equal(shared.files[0], image);
});
