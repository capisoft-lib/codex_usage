import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const markup = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const tabSource = source.slice(source.indexOf("function selectSettingsTab("), source.indexOf("function setActiveNav("));
const installSource = source.slice(source.indexOf("async function requestPwaInstall("), source.indexOf("function initializePwa("));
const tabIds = ["settingsQuotaTab", "settingsCostsTab", "settingsDataTab", "settingsInterfaceTab"];

function settings(savedTab) {
  const panels = new Map();
  const tabs = tabIds.map((id) => {
    const markupTab = markup.match(new RegExp(`role="tab" id="${id}" aria-controls="([^"]+)"`));
    assert.ok(markupTab, `Missing control for ${id}`);
    const panelId = markupTab[1];
    assert.match(markup, new RegExp(`role="tabpanel" id="${panelId}" aria-labelledby="${id}"`));
    panels.set(panelId, {});
    return {
      id, events: {}, focused: false,
      getAttribute() { return panelId; },
      setAttribute(key, value) { this[key] = value; },
      addEventListener(type, handler) { this.events[type] = handler; },
      focus() { this.focused = true; },
    };
  });
  const actions = [];
  const installCard = { scrollIntoView() { actions.push("scroll"); }, focus() { actions.push("focus"); } };
  const context = vm.createContext({
    $$: () => tabs,
    $: (selector) => selector === "#pwaInstallCard" ? installCard : tabs.find((tab) => `#${tab.id}` === selector),
    document: { getElementById: (id) => panels.get(id) },
    localStorage: { getItem: () => savedTab, setItem(_, value) { savedTab = value; } },
    SETTINGS_TAB_KEY: "settings-tab",
    pwaInstallState: { prompt: null },
    showPage: (page) => actions.push(page),
    setTimeout: (callback) => callback(),
  });
  vm.runInContext(tabSource + installSource + "\ninitializeSettingsTabs();", context);
  return {
    tabs, actions,
    active() { return tabs.filter((tab) => tab["aria-selected"] === "true").map((tab) => tab.id); },
    visible() { return Array.from(panels).filter(([, panel]) => !panel.hidden).map(([id]) => id); },
    saved() { return savedTab; },
    openInstallHelp() { return vm.runInContext("requestPwaInstall()", context); },
  };
}

test("settings tabs default to quotas, remember the selection and support keyboard navigation", () => {
  const page = settings("retired-tab");
  assert.deepEqual(page.active(), ["settingsQuotaTab"]);
  page.tabs[1].events.click();
  assert.deepEqual(page.visible(), ["settingsCostsPanel"]);
  assert.deepEqual(page.tabs.map((tab) => tab.tabIndex), [-1, 0, -1, -1]);
  assert.deepEqual(settings(page.saved()).active(), ["settingsCostsTab"]);

  let prevented = false;
  page.tabs[1].events.keydown({ key: "End", preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(page.visible(), ["settingsInterfacePanel"]);
  assert.equal(page.tabs[3].focused, true);
  page.tabs[3].events.keydown({ key: "ArrowRight", preventDefault() {} });
  assert.deepEqual(page.visible(), ["settingsQuotaPanel"]);
});

test("the installation shortcut reveals its tab before scrolling and focusing", async () => {
  const page = settings("settingsCostsTab");
  await page.openInstallHelp();
  assert.deepEqual(page.visible(), ["settingsInterfacePanel"]);
  assert.deepEqual(page.actions, ["settings", "scroll", "focus"]);
});
