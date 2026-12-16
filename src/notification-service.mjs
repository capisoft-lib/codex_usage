import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { checkedSettings, defaults, evaluate, channels } from "../public/notification-rules.js";
import { eventText } from "../public/notification-text.js";
import { subscription, publicKey, createPushKey } from "./notification-delivery.mjs";

export function allowedOrigin(request, external) {
  const local = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress);
  const { host, origin } = request.headers;
  if (request.headers["x-codex-notifications"] !== "1") return false;
  if (external && external.startsWith("https://") && external === "https://" + host)
    return origin === external || (!origin && request.method === "GET");
  return local && /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)
    && (origin === "http://" + host || (!origin && request.method === "GET"));
}

const fingerprint = endpoint => createHash("sha256").update(endpoint).digest("hex");
function fail(status = 400) { throw Object.assign(new Error("Notification request failed"), { status }); }

export async function notificationService({ file, sources, getData, transport, clock = Date.now }) {
  let state = { settings: { ...defaults(), source: sources[0] }, devices: [], memory: {}, history: [], version: 0 };
  try {
    state = JSON.parse(await readFile(file, "utf8"));
    state.settings = checkedSettings(state.settings);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let pending = Promise.resolve();
  function serialize(operation) {
    const next = pending.then(operation);
    pending = next.catch(() => {});
    return next;
  }
  async function persist() {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file + ".tmp", JSON.stringify(state), { mode: 0o600 });
    await rename(file + ".tmp", file);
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
    await persist();
    for (const e of events) {
      const { language, zone, sound } = state.settings;
      const payload = { body: eventText(e, language, zone), silent: !sound, tag: e.id };
      await Promise.all(e.channels.filter(c => c !== "browser").map(async c => {
        try { e.results[c] = await transport.send(c, payload, state) ? "sent" : "failed"; }
        catch { e.results[c] = "failed"; }
      }));
    }
    await persist();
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
      if (changed) await persist();
      return;
    }
    const before = JSON.stringify(state.memory);
    const data = await getData(state.settings.source);
    const events = evaluate(state.settings, state.memory, data, now);
    for (const e of state.history) {
      if (e.results.browser !== "pending" || e.claimed || !e.rule.endsWith(".before")) continue;
      const group = e.rule.split(".")[0];
      if (e.end <= now || (group === "bank" && !state.memory.bank?.counts[e.end])) {
        e.results.browser = "silent";
        changed = true;
      }
    }
    if (events.length) await dispatch(events);
    else if (changed || JSON.stringify(state.memory) !== before) await persist();
  }

  const lastTest = new Map();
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
        state.key ??= createPushKey();
        break;
      case "subscribe": {
        if (!transport.ready.push || !state.key) fail();
        const device = subscription(input.device);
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
        if (clock() - lastTest.get(c) < 5000) fail(429);
        lastTest.set(c, clock());
        await dispatch([{ id: randomUUID(), at: clock(), channels: [c], rule: "test", results: {} }]);
        return view();
      }
      default: fail();
    }
    await persist();
    return view();
  }
  return { request: input => serialize(() => handle(input)), tick: () => serialize(tick), idle: () => pending };
}
