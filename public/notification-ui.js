import { createCenter } from "./notification-center.js";
import { channels, groups } from "./notification-rules.js";
import { tr, ruleTitle, eventText } from "./notification-text.js";

const $ = s => document.querySelector(s);
const checked = enabled => enabled ? "checked" : "";
const esc = value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const tabs = ["alerts", "channels", "prefs", "history"];
const setup = {
  telegram: "NOTIFY_TELEGRAM_TOKEN · NOTIFY_TELEGRAM_CHAT",
  email: "NOTIFY_RESEND_KEY · NOTIFY_EMAIL_FROM · NOTIFY_EMAIL_TO",
  push: "NOTIFY_PUSH_CONTACT · HTTPS",
  desktop: "npm run start:desktop",
};

export function mountNotifications(app, capabilities, translate) {
  const center = createCenter(app, capabilities);
  const dialog = $("#notificationCenter");
  const bell = $("#notificationBell");
  const badge = bell.querySelector("span");
  const settings = $("#notificationSettings");
  const t = key => tr(app.language, key);
  const hosted = capabilities.runtime === "hosted";
  let draft, version, tab, busy = false, refreshing = false;
  const find = selector => dialog.querySelector(selector);
  function update() {
    const unread = center.view?.history.filter(e => !e.read).length || 0;
    badge.hidden = !unread;
    badge.textContent = String(unread);
    bell.title = t("title");
    bell.setAttribute("aria-label", t("title") + (unread ? " · " + unread : ""));
    $("#notificationLabel").textContent = t("title");
    settings.textContent = t("manage");
    $("#notificationSummary").textContent = Object.keys(groups).map(t).join(" · ");
  }

  function ruleMarkup(group, kind) {
    const key = group + "." + kind;
    const r = draft.rules[key];
    const label = ruleTitle(app.language, key);
    const unit = kind === "low" ? t("remaining") + " %" : t("minutes");
    const available = channels.filter(c => center.ready[c] || c === "browser" && center.support.browser || r.channels.includes(c));
    return `<div class="nc-rule" data-rule="${key}">
      <div class="nc-line">
        <label><input type="checkbox" role="switch" data-on ${checked(r.on)}>${label}</label>
        ${r.values.length ? `<label class="nc-values">${unit}
          <input type="text" data-values aria-label="${label} · ${unit}" value="${esc(r.values.join(", "))}" maxlength="55"></label>` : ""}
      </div>
      <div class="nc-route">${available.map(c => `<label><input type="checkbox" data-channel="${c}" ${checked(r.channels.includes(c))}>${t(c)}${center.ready[c] ? "" : " *"}</label>`).join("")}
        ${!available.length ? t("inbox") : ""}
        ${group === "five" && ["renewed", "before"].includes(kind) ? `<label class="nc-only"><input type="checkbox" data-only ${checked(r.onlyEmpty)}>${t("only")}</label>` : ""}
      </div></div>`;
  }
  function alerts() {
    const prompt = hosted && center.support.push && !center.connected ?
      `<button class="primary-button nc-background" data-tab="channels">${t("background")}</button>` : "";
    return prompt + `<p class="nc-hint">${t("list")} · <b>60, 10</b></p>` +
      Object.entries(groups).map(([group, kinds]) => `<details data-group="${group}" ${group === "five" ? "open" : ""}>
        <summary>${t(group)} <span>${kinds.filter(k => draft.rules[group + "." + k].on).length} / ${kinds.length}</span></summary>
        ${kinds.map(k => ruleMarkup(group, k)).join("")}</details>`).join("") +
      (!center.ready.browser ? `<button data-tab="channels" class="nc-link">* ${t("channels")} · ${t("permission")} →</button>` : "");
  }
  function channelList() {
    return channels.map(c => {
      const ready = center.ready[c];
      const connect = center.support[c] && (c === "push" || c === "browser" && !ready);
      const note = c === "push" && center.support.push ? t("background") : c === "browser" ? t("tab") : !ready && !connect && center.shared && !hosted ?
        t("configure") + " · " + setup[c] : "";
      return `<div class="nc-service"><div><strong>${t(c)}</strong>
        <span class="${ready ? "nc-ok" : ""}">${ready ? t("ready") : !connect ? t("missing") : ""}</span>
        ${note ? `<small>${note}</small>` : ""}</div>
        ${connect ? `<button class="${hosted && c === "push" && !center.connected ? "primary-button" : "secondary-button"}" data-connect="${c}">${t(c === "browser" ? "permission" : center.connected ? "disconnect" : hosted ? "activate" : "connect")}</button>` : ""}
        <button class="secondary-button" data-test="${c}" ${ready ? "" : "disabled"}>${t("test")}</button></div>`;
    }).join("");
  }
  function prefs() {
    return `<div class="nc-prefs">
      ${capabilities.sources.length > 1 ? `<label>${translate("data.source")}<select data-pref="source">${capabilities.sources.map(s =>
        `<option value="${esc(s)}" ${s === draft.source ? "selected" : ""}>${esc(translate("data." + s))}</option>`).join("")}</select></label>` : ""}
      <label><input type="checkbox" role="switch" data-pref="sound" ${checked(draft.sound)}>${t("sound")}</label>
      <label><input type="checkbox" role="switch" data-pref="quiet" ${checked(draft.quiet)}>${t("quiet")}</label>
      <div class="nc-line"><input aria-label="${t("quiet")} 1" type="time" data-pref="from" value="${esc(draft.from)}"> →
        <input aria-label="${t("quiet")} 2" type="time" data-pref="to" value="${esc(draft.to)}">
        <small>${esc(draft.zone)}</small></div></div>`;
  }
  function history() {
    return center.view.history.map(e => {
      const results = e.channels.map(c => {
        const result = e.results[c];
        const status = c === "push" ? e.pushReceipt || (result === "sent" ? "pushAccepted" : result) : result;
        return t(c) + " · " + t(status);
      }).join(" / ");
      return `<article><time>${new Date(e.at).toLocaleString(app.language)}</time>
        <p>${esc(eventText(e, app.language, center.view.settings.zone))}</p>
        <small class="${e.pushReceipt === "pushBlocked" || Object.values(e.results).includes("failed") ? "nc-error" : ""}">${esc(results || t(e.silent ? "silent" : "inbox"))}</small></article>`;
    }).join("") || `<p class="nc-empty">${t("noHistory")}</p>`;
  }
  function message(key, error = false, code = "") {
    const status = find("[role=status]");
    status.textContent = t(key) + (code ? " · " + code : "");
    status.classList.toggle("nc-error", error);
  }
  async function show(next) {
    tab = next;
    for (const button of dialog.querySelectorAll("nav button")) button.setAttribute("aria-pressed", String(button.dataset.tab === tab));
    const content = find(".nc-content");
    content.innerHTML = ({ alerts, channels: channelList, prefs, history })[tab]();
    content.scrollTop = 0;
    if (tab === "history") { await center.read(); update(); }
    if (tab === "channels" && hosted && !center.view.pushKey && center.support.push) {
      const connect = find('[data-connect="push"]');
      if (connect) connect.disabled = true;
      try { await center.prepare(); }
      finally { if (connect) connect.disabled = false; }
    }
  }
  function open(first) {
    if (!center.view) {
      dialog.innerHTML = `<header><h2 id="notificationTitle">${t("title")}</h2><button class="icon-button" data-close>×</button></header><div class="nc-content">${t("missing")}</div>`;
      dialog.showModal();
      return;
    }
    draft = structuredClone(center.view.settings);
    version = center.view.version;
    if (!version) {
      draft.source = app.dataMode;
      // The desktop helper can deliver even after the browser is closed.
      const channel = center.ready.desktop ? "desktop" : center.support.browser ? "browser" : null;
      for (const rule of Object.values(draft.rules)) rule.channels = channel ? [channel] : [];
    }
    draft.language = app.language;
    draft.zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    dialog.innerHTML = `<header><div><h2 id="notificationTitle">${t("title")}</h2><small>${t(center.shared ? "server" : "tab")}</small></div>
      <label><input type="checkbox" data-pref="enabled" role="switch" ${checked(draft.enabled)}>${t("enabled")}</label>
      <button class="icon-button" data-close aria-label="${t("close")}">×</button></header>
      <nav aria-label="${t("title")}">${tabs.map(k => `<button data-tab="${k}">${t(k)}</button>`).join("")}</nav>
      <div class="nc-content"></div>
      <footer><span role="status"></span><button class="secondary-button" data-close>${t("close")}</button>
      <button class="primary-button" data-save>${t("save")}</button></footer>`;
    void show(first).catch(() => message("failed", true));
    dialog.showModal();
    find("[data-tab=" + tab + "]").focus();
  }
  dialog.addEventListener("input", ({ target }) => {
    find("[role=status]").textContent = "";
    if (target.dataset.pref) draft[target.dataset.pref] = target.type === "checkbox" ? target.checked : target.value;
    const row = target.closest("[data-rule]");
    if (!row) return;
    const rule = draft.rules[row.dataset.rule];
    rule.on = row.querySelector("[data-on]").checked;
    if (target.hasAttribute("data-values")) rule.values = target.value.split(/[,，]/).map(Number);
    if (target.hasAttribute("data-only")) rule.onlyEmpty = target.checked;
    rule.channels = Array.from(row.querySelectorAll("[data-channel]:checked"), el => el.dataset.channel);
    const section = row.closest("details");
    const total = section.querySelectorAll("[data-on]").length;
    section.querySelector("summary span").textContent = section.querySelectorAll("[data-on]:checked").length + " / " + total;
  });
  dialog.addEventListener("click", async event => {
    const button = event.target.closest("button");
    if (!button) return;
    const action = button.dataset;
    if ("close" in action) return dialog.close();
    if (busy) return;
    busy = true;
    find("[role=status]").textContent = "";
    try {
      if (action.tab) await show(action.tab);
      if ("save" in action) {
        const needsBrowser = draft.enabled && center.support.browser && !center.ready.browser &&
          Object.values(draft.rules).some(r => r.on && r.channels.includes("browser"));
        if (needsBrowser && Notification.permission === "default") {
          await center.connect("browser").catch(() => {});
        }
        await center.save(draft, version);
        if (needsBrowser) await show(center.ready.browser ? tab : "channels");
        version = center.view.version;
        if (needsBrowser && !center.ready.browser) message("permission", true);
        else message("saved");
      }
      if (action.connect) {
        if (action.connect === "push" && !center.connected) message("pushConnecting");
        if (action.connect === "push" && hosted && !center.connected) {
          const enabled = structuredClone(draft);
          enabled.enabled = true;
          for (const rule of Object.values(enabled.rules)) {
            if (!rule.on || rule.channels.includes("push")) continue;
            // Keep custom routing when another device subscribes.
            if (!center.ready.push) rule.channels = [...rule.channels.filter(c => c !== "browser"), "push"];
          }
          await center.connect("push", enabled, version);
          draft = enabled;
          version = center.view.version;
          find("[data-pref=enabled]").checked = true;
          message("saved");
        } else await center.connect(action.connect);
        await show("channels");
      }
      if (action.test) {
        const sent = await center.test(action.test);
        message(!sent ? "failed" : action.test === "push" ? "pushAccepted" : "sent", !sent);
      }
      update();
    } catch (error) {
      message(error.reason || ("save" in action ? "invalid" : "failed"), true, error.reason ? error.code : "");
    }
    finally { busy = false; }
  });
  async function refresh() {
    if (busy || refreshing) return;
    refreshing = true;
    try {
      if (!center.view) await center.initialize();
      if (!busy) await center.poll();
      update();
      if (!busy && dialog.open && tab === "history") {
        const content = find(".nc-content");
        const top = content.scrollTop;
        content.innerHTML = history();
        content.scrollTop = top;
        await center.read();
        update();
      }
    } catch { bell.title = t("missing"); }
    finally { refreshing = false; }
  }
  bell.onclick = () => open("history");
  settings.onclick = () => open("alerts");
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  update();
  void refresh();
  setInterval(refresh, 15000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void refresh(); });
}
