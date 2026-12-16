import { checkedSettings, defaults, evaluate } from "./notification-rules.js";
import { eventText } from "./notification-text.js";

const browserReady = () => globalThis.Notification?.permission === "granted";
const canPush = () => "serviceWorker" in navigator && "PushManager" in globalThis && "Notification" in globalThis;
const storageKey = "codex-usage.notifications.v1";

async function remote(input) {
  const response = await fetch("/api/notifications", { cache: "no-store",
    headers: { "X-Codex-Notifications": "1", "Content-Type": "application/json" },
    method: input ? "POST" : "GET", body: input ? JSON.stringify(input) : undefined });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

// Sites and static deployments have no local notification daemon. Serialize
// evaluation and claims across tabs on this origin.
function localRequest(input, app) {
  const run = () => {
    const view = JSON.parse(localStorage.getItem(storageKey)) || {
      settings: { ...defaults(), source: app.dataMode }, memory: {}, history: [], version: 0, ready: {}, devices: [],
    };
    const previous = JSON.stringify(view);
    if (!input && view.settings.source === app.dataMode) {
      for (const e of evaluate(view.settings, view.memory, app.data)) {
        if (e.channels.includes("browser")) e.results.browser = "pending";
        view.history.unshift(e);
      }
    } else if (input?.action === "save") {
      if (view.version !== input.version) throw new Error("Conflict");
      if (input.settings.source !== view.settings.source || !input.settings.enabled) view.memory = { seen: view.memory.seen };
      view.settings = checkedSettings(input.settings);
      view.version++;
    } else if (input?.action === "read") {
      for (const e of view.history) if (input.ids.includes(e.id)) e.read = true;
    } else if (input?.action === "test") {
      view.history.unshift({ id: String(Date.now()), at: Date.now(), rule: "test", channels: ["browser"], results: { browser: "pending" } });
    } else if (input) {
      const event = view.history.find(e => e.id === input.id);
      if (!event || event.results.browser !== "pending" || (input.action === "claim" && event.claimed)) throw new Error("Conflict");
      if (input.action === "claim") event.claimed = true;
      if (input.action === "result") event.results.browser = input.sent ? "sent" : "failed";
    }
    view.history = view.history.slice(0, 100);
    for (const e of view.history) if (e.results.browser === "pending") {
      if (Date.now() - e.at >= 90000) e.results.browser = "failed";
      if (!view.settings.enabled && e.rule !== "test") e.results.browser = "silent";
      if (e.rule === "bank.before" && !view.memory.bank?.counts[e.end]) e.results.browser = "silent";
      if (e.rule.endsWith(".before") && e.end <= Date.now()) e.results.browser = "silent";
    }
    const next = JSON.stringify(view);
    if (previous !== next) localStorage.setItem(storageKey, next);
    return view;
  };
  return navigator.locks ? navigator.locks.request(storageKey, run) : run();
}

async function notify(event, settings) {
  if (!browserReady()) return false;
  const options = { body: eventText(event, settings.language, settings.zone), silent: !settings.sound,
    icon: "./icon-192.png", tag: event.id };
  const registration = await navigator.serviceWorker?.getRegistration();
  if (registration?.active && registration.showNotification) await registration.showNotification("Codex Usage", options);
  else new Notification("Codex Usage", options);
  return true;
}

async function deviceHash(device) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(device.endpoint));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export function createCenter(app, capabilities) {
  let shared = Boolean(capabilities.notifications);
  let view, device, hash;
  const request = async input => {
    const result = await (shared ? remote(input) : localRequest(input, app));
    view = result;
    return result;
  };
  async function checkDevice() {
    if (!canPush() || !view.ready.push) return;
    const registration = await navigator.serviceWorker.getRegistration();
    device = await registration?.pushManager?.getSubscription();
    hash = device ? await deviceHash(device) : null;
  }
  async function deliver() {
    if (!browserReady()) return;
    for (const e of view.history) {
      if (e.results.browser !== "pending" || e.claimed || Date.now() - e.at >= 90000) continue;
      try { await request({ action: "claim", id: e.id }); } catch { continue; }
      const sent = await notify(e, view.settings).catch(() => false);
      await request({ action: "result", id: e.id, sent });
    }
  }
  return {
    get shared() { return shared; },
    get view() { return view; },
    get connected() { return Boolean(hash && view.devices.includes(hash)); },
    get support() { return { ...view.ready, browser: "Notification" in globalThis, push: canPush() && view.ready.push }; },
    get ready() { return { ...view.ready, browser: browserReady(), push: view.ready.push && view.devices.length > 0 }; },
    async initialize() {
      try { await request(); } catch (error) {
        if (!shared || error.message !== "403") throw error;
        shared = false;
        await request();
      }
      await checkDevice().catch(() => {});
    },
    async poll() { await request(); await deliver(); },
    async save(settings, version) { await request({ action: "save", settings: checkedSettings(settings), version }); },
    async read() {
      const ids = view.history.filter(e => !e.read).map(e => e.id);
      if (ids.length) await request({ action: "read", ids });
    },
    async test(channel) {
      const result = await request({ action: "test", channel });
      const id = result.history[0].id;
      if (channel === "browser") await deliver();
      return view.history.find(e => e.id === id)?.results[channel] === "sent";
    },
    async prepare() {
      if (this.support.push && !view.pushKey) await request({ action: "prepare" });
    },
    async connect(channel, settings, version) {
      if (channel === "push" && this.connected) {
        await request({ action: "unsubscribe", hash });
        await device.unsubscribe();
        hash = device = null;
        return;
      }
      if (!browserReady() && await Notification.requestPermission() !== "granted") throw new Error("Permission denied");
      if (channel === "browser") return;
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.active) throw new Error("No service worker");
      if (!view.pushKey) await request({ action: "prepare" });
      device = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: view.pushKey });
      await request({ action: "subscribe", device: device.toJSON(), settings: settings && checkedSettings(settings), version });
      hash = await deviceHash(device);
    },
  };
}
