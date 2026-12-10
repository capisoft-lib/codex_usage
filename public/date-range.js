export function toDateTimeLocalValue(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function defaultCustomRange(now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return { start: toDateTimeLocalValue(start), end: null };
}

export function normalizeCustomRange(value, now = new Date()) {
  const fallback = defaultCustomRange(now);
  const start = typeof value?.start === "string" && Number.isFinite(Date.parse(value.start)) ? value.start : fallback.start;
  let end = value?.end === null
    ? null
    : typeof value?.end === "string" && Number.isFinite(Date.parse(value.end)) ? value.end : fallback.end;
  if (end !== null && Date.parse(end) < Date.parse(start)) end = start;
  return { start, end };
}

export function resolveDateRange(period, customRange, now = new Date(), quota = null) {
  if (period === "weeklyQuota") {
    const range = resolveWeeklyRange(quota, now);
    const startsAt = Date.parse(quota?.startsAt);
    const resetAt = Date.parse(quota?.endsAt || quota?.resetsAt);
    if (Number.isFinite(startsAt) && startsAt <= now.getTime() && now.getTime() < resetAt) {
      range.start = new Date(startsAt);
    }
    return range;
  }
  if (period === "custom") {
    const custom = normalizeCustomRange(customRange, now);
    return { start: new Date(custom.start), end: custom.end === null ? null : new Date(custom.end) };
  }
  const end = new Date(now);
  if (period === "all") return { start: new Date(0), end };
  if (period === "12m") {
    const start = new Date(now);
    const day = start.getDate();
    start.setDate(1);
    start.setFullYear(start.getFullYear() - 1);
    const lastDay = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(day, lastDay));
    start.setHours(0, 0, 0, 0);
    return { start, end };
  }
  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return { start, end };
  }
  const days = period === "7d" ? 7 : 30;
  const start = new Date(now);
  start.setDate(start.getDate() - days + 1);
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

export const WEEKLY_WINDOW_MINUTES = 7 * 24 * 60;

export function weeklyWindowMinutes(quota) {
  const minutes = Number(quota?.windowMinutes);
  if (Number.isFinite(minutes) && minutes > 0) return Math.min(minutes, WEEKLY_WINDOW_MINUTES);
  return WEEKLY_WINDOW_MINUTES;
}

export function resolveWeeklyRange(quota, now = new Date()) {
  const windowMs = weeklyWindowMinutes(quota) * 60_000;
  const nowTime = now instanceof Date ? now.getTime() : Date.parse(now);
  const currentNow = Number.isFinite(nowTime) ? new Date(nowTime) : new Date();
  const currentTime = currentNow.getTime();
  const resetTime = Date.parse(quota?.resetsAt);
  if (!Number.isFinite(resetTime)) {
    return { start: new Date(currentTime - windowMs), end: currentNow, resetsAt: null };
  }
  const periodsBehind = Math.floor((currentTime - resetTime) / windowMs) + 1;
  const nextReset = resetTime + periodsBehind * windowMs;
  return {
    start: new Date(nextReset - windowMs),
    end: currentNow,
    resetsAt: new Date(nextReset),
  };
}

export function theoreticalWeeklyQuotaPeriod(quota, now = new Date()) {
  if (!quota || typeof quota !== "object") return null;
  const nowTime = now instanceof Date ? now.getTime() : Date.parse(now);
  const observedEnd = Date.parse(quota.endsAt || quota.resetsAt);
  if (!Number.isFinite(nowTime) || !Number.isFinite(observedEnd) || nowTime < observedEnd) return null;

  const windowMinutes = weeklyWindowMinutes(quota);
  const windowMs = windowMinutes * 60_000;
  const periodsAhead = Math.floor((nowTime - observedEnd) / windowMs) + 1;
  const startTime = observedEnd + (periodsAhead - 1) * windowMs;
  const endTime = startTime + windowMs;
  return {
    theoretical: true,
    startsAt: new Date(startTime).toISOString(),
    endsAt: new Date(endTime).toISOString(),
    resetsAt: new Date(endTime).toISOString(),
    windowMinutes,
    usedPercent: null,
    remainingPercent: null,
    peakUsedPercent: null,
    resetsAvailable: null,
    observedAt: null,
    firstObservedAt: null,
    peakObservedAt: null,
    planType: null,
    planTypes: [],
  };
}

export function quotaCountdownParts(resetAt, now = new Date()) {
  const resetTime = resetAt instanceof Date ? resetAt.getTime() : Date.parse(resetAt);
  const nowTime = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(resetTime) || !Number.isFinite(nowTime)) return null;

  let remainingSeconds = Math.max(0, Math.ceil((resetTime - nowTime) / 1_000));
  const days = Math.floor(remainingSeconds / 86_400);
  remainingSeconds -= days * 86_400;
  const hours = Math.floor(remainingSeconds / 3_600);
  remainingSeconds -= hours * 3_600;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds - minutes * 60;
  return { days, hours, minutes, seconds };
}

export function timestampInRange(timestamp, range) {
  const time = Date.parse(timestamp);
  const start = range?.start?.getTime();
  const end = range?.end?.getTime();
  return Number.isFinite(time)
    && Number.isFinite(start)
    && time >= start
    && (!Number.isFinite(end) || time <= end);
}

export function latestTimestamp(items = [], key = "timestamp") {
  let latest = null;
  for (const item of items) {
    const candidate = item?.[key];
    const time = Date.parse(candidate);
    if (Number.isFinite(time) && (latest === null || time > latest.time)) latest = { value: candidate, time };
  }
  return latest?.value || null;
}
