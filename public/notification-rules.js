import { quotaRemainingPercent } from "./quota-display.js";
import { sameQuotaReset } from "./quota-periods.js";
import { latestResetDeadlineMetadata } from "./reset-deadlines.js";

export const channels = ["browser", "desktop", "push", "telegram", "email"];
export const groups = {
  five: ["low", "empty", "risk", "before", "renewed", "started"],
  weekly: ["low", "empty", "risk", "before", "renewed"],
  bank: ["obtained", "before", "used", "expired", "rescue"],
};
export const languages = ["en", "fr", "de", "es", "it", "pt", "ja", "ru", "zh"];

export function defaults() {
  const rules = {};
  for (const [group, kinds] of Object.entries(groups)) {
    for (const kind of kinds) {
      rules[group + "." + kind] = {
        on: !["started", "risk"].includes(kind),
        channels: ["browser"],
        onlyEmpty: group === "five" && ["before", "renewed"].includes(kind),
        values: kind === "low" ? [10] : kind !== "before" ? [] :
          group === "weekly" ? [1440, 60, 10] : group === "bank" ? [60, 10] : [10],
      };
    }
  }
  return { enabled: false, sound: true, quiet: false, from: "22:00", to: "08:00",
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone, language: "en", source: "local", rules };
}

export function checkedSettings(input) {
  const out = defaults();
  function requireValid(condition) { if (!condition) throw new Error("Invalid notification setting"); }
  for (const key of ["enabled", "sound", "quiet"]) {
    requireValid(typeof input[key] === "boolean");
    out[key] = input[key];
  }
  for (const key of ["from", "to"]) {
    requireValid(typeof input[key] === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(input[key]));
    out[key] = input[key];
  }
  requireValid(["local", "centralized"].includes(input.source) && languages.includes(input.language));
  out.zone = new Intl.DateTimeFormat("en", { timeZone: String(input.zone) }).resolvedOptions().timeZone;
  out.language = input.language;
  out.source = input.source;
  for (const [key, r] of Object.entries(out.rules)) {
    const value = input.rules[key];
    requireValid(typeof value.on === "boolean" && typeof value.onlyEmpty === "boolean");
    requireValid(Array.isArray(value.channels) && value.channels.length <= channels.length && value.channels.every(c => channels.includes(c)));
    r.on = value.on;
    if (r.onlyEmpty) r.onlyEmpty = value.onlyEmpty;
    r.channels = [...new Set(value.channels)];
    if (r.values.length) {
      requireValid(Array.isArray(value.values) && value.values.length > 0 && value.values.length <= 8 &&
        value.values.every(v => Number.isInteger(v) && v > 0 && v <= (key.endsWith(".low") ? 99 : 10080)));
      r.values = [...new Set(value.values)].sort((a, b) => b - a);
    }
  }
  return out;
}

export function isQuiet(settings, now) {
  if (!settings.quiet) return false;
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit",
    hourCycle: "h23", timeZone: settings.zone }).format(now);
  return settings.from < settings.to ? time >= settings.from && time < settings.to :
    time >= settings.from || time < settings.to;
}

const minute = 60000;
// Use only recent authoritative observations. Never promote a countdown or a
// theoretical weekly period to a confirmed renewal.
export function evaluate(settings, memory, data, now = Date.now(), cachedReminders = false) {
  if (!settings.enabled || !data || data.stale) return [];
  const events = [];
  const seen = memory.seen ??= {};
  for (const [id, at] of Object.entries(seen)) if (now - at > 15 * 86400000) delete seen[id];
  function emit(rule, key, details, empty = false) {
    const config = settings.rules[rule];
    const id = [settings.source, rule, key].join("/");
    if (!config.on || (config.onlyEmpty && !empty) || seen[id]) return;
    seen[id] = now;
    const silent = isQuiet(settings, now);
    events.push({ id, rule, at: now, ...details, silent, channels: silent ? [] : config.channels.slice(), results: {} });
  }
  function before(group, key, end, extra, empty) {
    const rule = group + ".before";
    const left = Math.ceil((end - now) / minute);
    const threshold = settings.rules[rule].values.filter(v => v >= left).at(-1);
    if (left > 0 && threshold) emit(rule, key + ":" + threshold, { end, minutes: left, ...extra }, empty);
  }
  const fresh = time => time <= now + minute && time >= now - 5 * minute;
  const meta = latestResetDeadlineMetadata([data.weeklyQuota, data.fiveHourQuota].filter(Boolean));
  const read = Date.parse(meta.resetDeadlinesObservedAt);
  const known = Array.isArray(meta.resetDeadlines) && fresh(read) && read >= (memory.bank?.at || 0);
  const available = known && meta.resetDeadlines.some(d => Date.parse(d.expiresAt) > now);
  for (const [group, q] of [["five", data.fiveHourQuota], ["weekly", data.weeklyQuota]]) {
    const remaining = quotaRemainingPercent(q);
    const at = Date.parse(q?.observedAt);
    const end = Date.parse(q?.resetsAt);
    const prev = memory[group];
    if (remaining === null || !fresh(at) || !(end > now) || at < (prev?.at || 0)) continue;
    const same = prev && sameQuotaReset(new Date(prev.end).toISOString(), q.resetsAt);
    const period = same ? prev.period : end;
    const info = { end, remaining };
    if (prev && !same && at > prev.at && remaining > 0 && (at >= prev.end || remaining > prev.remaining)) {
      emit(group + ".renewed", period, info, prev.remaining === 0);
    }
    if (group === "five" && remaining < 100 && prev && (!same || prev.remaining === 100)) {
      emit("five.started", period, info);
    }
    if (remaining === 0) {
      emit(group + ".empty", period, info);
      if (available) emit("bank.rescue", group + period, { group, end });
    } else {
      const threshold = settings.rules[group + ".low"].values.filter(v => remaining <= v).at(-1);
      if (threshold && (!same || remaining <= prev.remaining)) emit(group + ".low", period + ":" + threshold, info);
    }
    before(group, period, end, {}, remaining === 0);

    // Estimate over a recent non-trivial interval. Reset the baseline if the
    // account balance increases or a disconnected collector returns later.
    const span = (group === "five" ? 30 : 360) * minute;
    const samples = same && remaining <= prev.remaining && at - prev.at < span ?
      prev.samples.filter(s => s.at >= at - span) : [];
    const first = samples[0];
    if (first && at - first.at >= span / 6 && first.remaining > remaining && remaining > 0) {
      const eta = remaining * (at - first.at) / (first.remaining - remaining);
      if (at + eta > now && at + eta < end) emit(group + ".risk", period,
        { end, minutes: Math.ceil((at + eta - now) / minute) });
    }
    if (!samples.length || at - samples.at(-1).at >= minute) samples.push({ at, remaining });
    memory[group] = { at, remaining, period, end, samples };
  }
  if (cachedReminders && !known && Array.isArray(meta.resetDeadlines) && read < now - 5 * minute &&
      read >= (memory.bank?.at || 0)) {
    for (const { expiresAt, count } of meta.resetDeadlines) {
      const end = Date.parse(expiresAt);
      before("bank", String(end), end, { count, asOf: read });
    }
  }
  if (known) {
    const current = Object.fromEntries(meta.resetDeadlines.map(d => [Date.parse(d.expiresAt), d.count]));
    const previous = memory.bank?.counts;
    for (const [stamp, count] of Object.entries(current)) {
      const end = Number(stamp);
      if (end > now && previous && count > (previous[stamp] || 0)) emit("bank.obtained", stamp + "/" + read, { end, count: count - (previous[stamp] || 0) });
      before("bank", stamp, end, { count });
    }
    for (const [stamp, count] of Object.entries(previous || {})) {
      const end = Number(stamp);
      const lost = count - (current[stamp] || 0);
      if (lost > 0) emit(read >= end ? "bank.expired" : "bank.used", stamp + "/" + read, { end, count: lost });
    }
    memory.bank = { at: read, counts: current };
  }
  return events;
}
