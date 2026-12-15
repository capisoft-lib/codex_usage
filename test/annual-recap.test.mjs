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

function openTestShareDialog({ share, canShare = () => true, downloadShareImage, copyShareImage }) {
  const source = readFileSync(new URL("../public/annual-recap-ui.js", import.meta.url), "utf8");
  const dialogCode = source.slice(source.indexOf("function canShareRecapImage("), source.indexOf("let openShareDialog;"));
  const image = new File(["test image"], "codex-2026-activity.png", { type: "image/png" });
  const { createShareDialog, shareRecapImage } = runInNewContext(`${dialogCode}\n({ createShareDialog, shareRecapImage })`, {
    canShare,
    nativeShare: share,
    share,
    downloadShareImage,
    copyShareImage,
    ClipboardItem: class {},
    navigator: { clipboard: { write() {} } },
  });
  const feedback = {};
  const button = () => ({
    addEventListener(name, callback) { this[name] = callback; },
  });
  const copy = button();
  const download = button();
  const elements = {
    '[role="status"]': feedback,
    '[data-share-action="copy"]': copy,
    '[data-share-action="download"]': download,
  };
  const dialog = {
    open: false,
    querySelector: selector => elements[selector],
    showModal() { this.open = true; },
    close() { this.open = false; },
  };
  const show = createShareDialog(dialog, key => key);
  const data = { files: [image] };
  return { dialog, image, feedback, copy, download, shareDirect: () => shareRecapImage(data, show) };
}

test("a click sends only the PNG to the system immediately without opening the fallback", async () => {
  let checked;
  let shared;
  const share = Promise.withResolvers();
  const { shareDirect, dialog, image } = openTestShareDialog({
    canShare: data => { checked = data; return true; },
    share: data => { shared = data; return share.promise; },
  });
  const pending = shareDirect();
  assert.equal(checked, shared);
  assert.deepEqual(Object.keys(shared), ["files"]);
  assert.equal(shared.files[0], image);
  assert.equal(dialog.open, false);
  share.resolve();
  await pending;
  assert.equal(dialog.open, false);
});

test("system sharing failure offers the same PNG for copying or downloading", async () => {
  let downloaded;
  let copied;
  const { shareDirect, dialog, feedback, copy, download, image } = openTestShareDialog({
    share: async () => { throw new DOMException("Share failed", "AbortError"); },
    copyShareImage: file => { copied = file; },
    downloadShareImage: file => { downloaded = file; },
  });
  await shareDirect();
  assert.equal(dialog.open, true);
  assert.equal(feedback.textContent, "recap.shareIncomplete");
  await copy.click();
  assert.equal(copied, image);
  assert.equal(feedback.textContent, "recap.shareCopied");
  download.click();
  assert.equal(downloaded, image);
  assert.equal(dialog.open, false);
});

test("a browser without file sharing opens the fallback from the same button", async () => {
  const { shareDirect, dialog, feedback, download } = openTestShareDialog({
    canShare: () => false,
    share: () => assert.fail("Native sharing is unavailable"),
  });
  await shareDirect();
  assert.equal(dialog.open, true);
  assert.equal(feedback.textContent, "recap.shareIncomplete");
  assert.equal(download.disabled, false);
});
