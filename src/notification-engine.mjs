import { randomUUID, createHash } from "node:crypto";
import { checkedSettings, defaults, evaluate, channels } from "../public/notification-rules.js";
import { eventText, eventTitle } from "../public/notification-text.js";
import { subscription, publicKey, createPushKey } from "./web-push.mjs";

const fingerprint = endpoint => createHash("sha256").update(endpoint).digest("hex");
function fail(status = 400) { throw Object.assign(new Error("Notification request failed"), { status }); }

export function createNotificationEngine({ initial, persist, sources, getData, transport, clock = Date.now, cachedReminders = false }) {
  const state = initial ?? { settings: { ...defaults(), source: sources[0] }, devices: [], memory: {}, history: [], version: 0 };
  state.settings = checkedSettings(state.settings);
  let pending = Promise.resolve();
  function serialize(operation) {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  }
  function view() {
    const { history, settings, devices, version, key } = state;
    return { history, settings, version, ready: transport.ready, devices: devices.map(d => fingerprint(d.endpoint)),
      pushKey: key ? publicKey(key) : null };
  }
  async function dispatch(events) {
    if (!events.length) return;
    for (const e of events) {
      for (const c of e.channels) e.results[c] = "pending";
      state.history.unshift(e);
    }
    state.history.length = Math.min(100, state.history.length);
    // Persist event ids before external delivery to avoid re-sending after a restart.
    await persist(state);
    for (const e of events) {
      const { language, zone, sound } = state.settings;
      const payload = { title: eventTitle(e), body: eventText(e, language, zone), silent: !sound, tag: e.id };
      if (e.rule === "test" && e.channels.includes("push")) payload.testReceipt = true;
      await Promise.all(e.channels.filter(c => c !== "browser").map(async c => {
        try { e.results[c] = await transport.send(c, payload, state) ? "sent" : "failed"; }
        catch { e.results[c] = "failed"; }
      }));
    }
    await persist(state);
  }
  async function tick() {
    if (!state.settings.enabled && !state.history.some(e => Object.values(e.results).includes("pending"))) return;
    const now = clock();
    let changed = false;
    for (const e of state.history) {
      if (now - e.at < 90000) continue;
      for (const c of e.channels) if (e.results[c] === "pending") {
        e.results[c] = "failed";
        changed = true;
      }
    }
    if (!state.settings.enabled || !sources.includes(state.settings.source)) {
      if (changed) await persist(state);
      return;
    }
    const before = JSON.stringify(state.memory);
    const data = await getData(state.settings.source);
    const events = evaluate(state.settings, state.memory, data, now, cachedReminders);
    for (const e of state.history) {
      if (e.results.browser !== "pending" || e.claimed || !e.rule.endsWith(".before")) continue;
      const group = e.rule.split(".")[0];
      if (e.end <= now || (group === "bank" && (!e.asOf || state.memory.bank?.at >= e.asOf) && !state.memory.bank?.counts[e.end])) {
        e.results.browser = "silent";
        changed = true;
      }
    }
    if (events.length) await dispatch(events);
    else if (changed || JSON.stringify(state.memory) !== before) await persist(state);
  }


  async function handle(input) {
    if (!input) return view();
    switch (input.action) {
      case "save": {
        if (input.version !== state.version) fail(409);
        const settings = checkedSettings(input.settings);
        if (!sources.includes(settings.source)) fail();
        if (settings.source !== state.settings.source) state.memory = { seen: state.memory.seen };
        if (!settings.enabled) {
          state.memory = { seen: state.memory.seen };
          for (const e of state.history) if (e.results.browser === "pending") e.results.browser = "silent";
        }
        state.settings = settings;
        state.version++;
        break;
      }
      case "prepare":
        if (!transport.ready.push) fail();
        state.key ??= await createPushKey();
        break;
      case "subscribe": {
        if (!transport.ready.push || !state.key) fail();
        if (state.devices.length >= 12 && !state.devices.some(d => d.endpoint === input.device?.endpoint)) fail();
        const device = await subscription(input.device);
        if (input.settings) {
          if (input.version !== state.version) fail(409);
          const settings = checkedSettings(input.settings);
          if (!sources.includes(settings.source)) fail();
          state.settings = settings;
          state.version++;
        }
        state.devices = state.devices.filter(d => d.endpoint !== device.endpoint);
        if (state.devices.length >= 12) fail();
        state.devices.push(device);
        break;
      }
      case "unsubscribe":
        state.devices = state.devices.filter(d => fingerprint(d.endpoint) !== input.hash);
        break;
      case "read":
        for (const e of state.history) if (input.ids.includes(e.id)) e.read = true;
        break;
      case "pushReceipt": {
        const event = state.history.find(e => e.id === input.id && e.rule === "test" && e.channels.includes("push"));
        if (!event || typeof input.shown !== "boolean" || clock() - event.at > 10 * 60000) fail();
        // A fast device can finish before the sender commits its transport result.
        if (event.results.push === "pending") fail(409);
        // One successful browser response takes precedence over failures on other devices.
        if (event.pushReceipt === "pushShown" || (event.pushReceipt && !input.shown)) return view();
        event.pushReceipt = input.shown ? "pushShown" : "pushBlocked";
        break;
      }
      case "claim":
      case "result": {
        const e = state.history.find(item => item.id === input.id);
        if (!e || e.results.browser !== "pending" || clock() - e.at >= 90000) fail(409);
        if (input.action === "claim") {
          if (e.claimed || (!state.settings.enabled && e.rule !== "test")) fail(409);
          e.claimed = true;
        } else {
          if (!e.claimed) fail();
          e.results.browser = input.sent ? "sent" : "failed";
        }
        break;
      }
      case "test": {
        const c = input.channel;
        if (!channels.includes(c) || (c !== "browser" && !transport.ready[c])) fail();
        if (state.history.some(e => e.rule === "test" && e.channels.includes(c) && clock() - e.at < 5000)) fail(429);
        await dispatch([{ id: randomUUID(), at: clock(), channels: [c], rule: "test", results: {} }]);
        return view();
      }
      default: fail();
    }
    await persist(state);
    return view();
  }
  return { request: input => serialize(() => handle(input)), tick: () => serialize(tick), idle: () => pending };
}
