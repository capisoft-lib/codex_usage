import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { ADDITIONAL_I18N, LOCALE_TAGS, THEME_I18N, TIME_FORMAT_I18N, SETTINGS_LAYOUT_I18N, GROUP_I18N, MIGRATION_I18N, QUOTA_CHANGE_I18N, CREDIT_BALANCE_I18N, PROJECT_QUOTA_I18N, SUBSCRIPTION_COST_I18N, resolveLanguage } from "../public/translations.js";
import { PRICING_I18N } from "../public/pricing-ui.js";
import { FORECAST_GOALS_I18N } from "../public/forecast-goals.js";
import { RECAP_I18N } from "../public/annual-recap-ui.js";

const expectedLanguages = ["fr", "en", "de", "es", "it", "pt", "ja", "ru", "zh"];
const dynamicKeys = [
  "period.todayLabel",
  "period.7dLabel",
  "period.30dLabel",
  "period.12mLabel",
  "period.allLabel",
  "effort.low",
  "effort.medium",
  "effort.high",
  "effort.xhigh",
  "effort.minimal",
  "effort.max",
  "effort.ultra",
  "theme.green",
  "theme.blue",
  "theme.violet",
  "theme.amber",
  "projects.sessionCount",
];

function messageKeysIn(source) {
  return [...source.matchAll(/\bt\(\s*["']([^"']+)["']/g)].map((match) => match[1]);
}

function attributeKeysIn(source) {
  return [...source.matchAll(/data-i18n(?:-placeholder|-aria)?="([^"]+)"/g)].map((match) => match[1]);
}

function placeholdersIn(message) {
  return [...String(message).matchAll(/\{\w+\}/g)].map((match) => match[0]).sort();
}

test("exposes the nine supported languages in the selector and locale map", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const optionLanguages = [...html.matchAll(/<option value="([a-z]{2})">[A-Z]{2}<\/option>/g)].map((match) => match[1]);

  assert.deepEqual(optionLanguages, expectedLanguages);
  assert.deepEqual(Object.keys(LOCALE_TAGS), expectedLanguages);
  assert.deepEqual(Object.keys(ADDITIONAL_I18N), expectedLanguages.slice(3));
});

test("resolves exact, regional, and browser language preferences", () => {
  assert.equal(resolveLanguage("es-MX"), "es");
  assert.equal(resolveLanguage("pt_BR"), "pt");
  assert.equal(resolveLanguage("zh-Hans-CN"), "zh");
  assert.equal(resolveLanguage(["ko-KR", "ja-JP"]), "ja");
  assert.equal(resolveLanguage("ru"), "ru");
  assert.equal(resolveLanguage("unknown"), "fr");
});

test("fully translates every label used by the runtime", async () => {
  const [app, html, goalsSource] = await Promise.all([
    readFile(new URL("../public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../public/forecast-goals.js", import.meta.url), "utf8"),
  ]);
  const requiredKeys = [...new Set([...messageKeysIn(app), ...attributeKeysIn(html), ...messageKeysIn(goalsSource), ...Object.keys(FORECAST_GOALS_I18N.en), ...Object.keys(CREDIT_BALANCE_I18N.en), ...Object.keys(RECAP_I18N.en), ...Object.keys(SUBSCRIPTION_COST_I18N.en), ...dynamicKeys])].sort();
  const englishBody = app.match(/\r?\n  en: \{([\s\S]*?)\r?\n  \},\r?\n  de:/)?.[1];
  assert.ok(englishBody, "English reference catalogue not found");
  const settingsBody = app.match(/const PROJECT_SETTINGS_I18N = (\{[\s\S]*?\r?\n\});/)?.[1];
  assert.ok(settingsBody, "Project settings catalogue not found");
  const settings = vm.runInNewContext(`(${settingsBody})`);
  for (const language of expectedLanguages) assert.ok(settings[language] && PROJECT_QUOTA_I18N[language], `${language} needs project translations`);
  const projectRowsBody = app.match(/const PROJECT_ROW_I18N = (\{[\s\S]*?\r?\n\});/)?.[1];
  assert.ok(projectRowsBody, "Project row catalogue not found");
  const projectRows = vm.runInNewContext(`(${projectRowsBody})`);
  for (const language of expectedLanguages) {
    for (const [key, message] of Object.entries(projectRows[language])) {
      if (key.startsWith("projects.sessionCount")) {
        assert.deepEqual(placeholdersIn(message), ["{n}"], `${language}.${key} must preserve the session count`);
      }
    }
  }
  const english = { ...vm.runInNewContext(`({${englishBody}\n})`), ...PRICING_I18N.en, ...THEME_I18N.en, ...TIME_FORMAT_I18N.en, ...SETTINGS_LAYOUT_I18N.en, ...MIGRATION_I18N.en, ...QUOTA_CHANGE_I18N.en, ...GROUP_I18N.en, ...settings.en, ...projectRows.en, ...FORECAST_GOALS_I18N.en, ...CREDIT_BALANCE_I18N.en, ...PROJECT_QUOTA_I18N.en, ...RECAP_I18N.en, ...SUBSCRIPTION_COST_I18N.en };

  for (const [language, baseMessages] of Object.entries(ADDITIONAL_I18N)) {
    const messages = { ...baseMessages, ...PRICING_I18N[language], ...THEME_I18N[language], ...TIME_FORMAT_I18N[language], ...SETTINGS_LAYOUT_I18N[language], ...MIGRATION_I18N[language], ...QUOTA_CHANGE_I18N[language], ...GROUP_I18N[language], ...settings[language], ...projectRows[language], ...FORECAST_GOALS_I18N[language], ...CREDIT_BALANCE_I18N[language], ...PROJECT_QUOTA_I18N[language], ...RECAP_I18N[language], ...SUBSCRIPTION_COST_I18N[language] };
    const missing = requiredKeys.filter((key) => !Object.hasOwn(messages, key));
    assert.deepEqual(missing, [], `${language} is missing runtime translations`);
    for (const key of requiredKeys) {
      assert.deepEqual(placeholdersIn(messages[key]), placeholdersIn(english[key]), `${language}.${key} must preserve placeholders`);
    }
  }
});

test("translates recap controls and preserves message placeholders in all nine languages", () => {
  for (const language of expectedLanguages) {
    assert.deepEqual(Object.keys(RECAP_I18N[language]), Object.keys(RECAP_I18N.en));
    for (const [key, value] of Object.entries(RECAP_I18N.en)) {
      assert.ok(RECAP_I18N[language][key]);
      assert.deepEqual(placeholdersIn(RECAP_I18N[language][key]), placeholdersIn(value), `${language}.${key}`);
    }
  }
});
