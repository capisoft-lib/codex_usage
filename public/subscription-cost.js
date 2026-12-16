import { normalizeQuotaPeriods, QUOTA_RESET_TOLERANCE_MS } from "./quota-periods.js";
import { quotaPlanSegment } from "./quota-plans.js";
import { subscriptionPlan } from "./project-allocation.js";
import { NO_PROJECT_KEY } from "./project-identity.js";

export const SUBSCRIPTION_BILLING_KEY = "codex-usage-subscription-billing-v1";
const MAX_ATTRIBUTION_GAP = 6 * 60 * 60_000;

export function normalizeBillingDay(value) {
  return Number.isInteger(value) && value >= 1 && value <= 31 ? value : 1;
}

function billingCalendar(day, timeZone) {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone, year:"numeric", month:"numeric", day:"numeric",
    hour:"numeric", minute:"numeric", second:"numeric", hourCycle:"h23" });
  const partsAt = time => Object.fromEntries(date.formatToParts(time).map(({ type, value }) => [type, Number(value)]));
  const starts = new Map();
  function midnight(year, month) {
    const target = Date.UTC(year, month, Math.min(day, new Date(Date.UTC(year, month + 1, 0)).getUTCDate()));
    if (!starts.has(target)) {
      let candidate = target;
      // Resolve local midnight using the offset at the boundary, including daylight saving.
      for (let i = 0; i < 3; i++) {
        const parts = partsAt(candidate);
        const wallTime = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
        if (wallTime === target) break;
        candidate += target - wallTime;
      }
      starts.set(target, candidate);
    }
    return starts.get(target);
  }
  return time => {
    const { year, month } = partsAt(time);
    const start = midnight(year, month - 1);
    return time < start ? { start:midnight(year, month - 2), end:start } : { start, end:midnight(year, month) };
  };
}

export function subscriptionCycleAt(time, billingDay, timeZone = "UTC") {
  return billingCalendar(normalizeBillingDay(billingDay), timeZone)(time);
}

function quotaIntervals(data, now) {
  const intervals = [], periods = [];
  for (const quota of normalizeQuotaPeriods(data).reverse()) {
    const start = Date.parse(quota.startsAt);
    const end = Date.parse(quota.endsAt);
    const readings = new Map();
    for (const { observedAt, usedPercent } of [
      { observedAt:quota.peakObservedAt, usedPercent:quota.peakUsedPercent },
      ...(quota.observations || []), quota,
    ]) {
      const time = Date.parse(observedAt);
      if (time >= start && time <= Math.min(end, now)
        && Number.isFinite(usedPercent) && usedPercent >= 0 && usedPercent <= 100) readings.set(time, usedPercent);
    }
    const points = [...readings].sort(([left], [right]) => left - right);
    if (!points.length) continue;
    const plan = quotaPlanSegment(quota).changed ? "unknown" : subscriptionPlan(quota);
    periods.push({ start, end, through:points.at(-1)[0], plan, duration:quota.windowMinutes * 60_000 });
    let before = start, highWater = 0;
    for (const [index, [at, used]] of points.entries()) {
      const next = points[index + 1];
      const drop = highWater - used;
      // A stale Mesh reading can briefly move backwards. A sustained refill
      // opens a fresh baseline without cancelling earlier consumption.
      if (drop > 0 && ((drop <= 1 && used > 0)
        || (next && next[0] - at <= QUOTA_RESET_TOLERANCE_MS && next[1] >= highWater))) continue;
      const reset = drop > 0;
      const pointsUsed = reset ? used : used - highWater;
      if (pointsUsed > 0) intervals.push({
        from:before, to:at, points:pointsUsed, includesStart:index === 0,
        attributable:!reset && at - before <= MAX_ATTRIBUTION_GAP,
      });
      highWater = used;
      before = at;
    }
  }
  return { intervals, periods };
}

// Account quota sets the denominator. The requested dates only select the
// project calls in each measured interval, independent of dashboard filters.
export function createSubscriptionCost(data, { start, end, billingDay, timeZone = "UTC" }, now) {
  const cycleAt = billingCalendar(normalizeBillingDay(billingDay), timeZone);
  const { intervals, periods } = quotaIntervals(data, now);
  const cycles = new Map(), slices = [];
  const first = periods[0]?.start, last = periods.at(-1)?.through;
  const missing = periods.slice(1).flatMap((period, index) => {
    const previous = periods[index];
    return period.start - previous.through >= previous.duration ? [[previous.through, period.start]] : [];
  });
  let bounds = intervals.length ? cycleAt(intervals[0].from) : null;
  for (const interval of intervals) {
    let from = interval.from;
    do {
      if (from >= bounds.end) bounds = cycleAt(from);
      const to = Math.min(interval.to, bounds.end);
      if (!cycles.has(bounds.start)) {
        const plans = new Set(periods.filter(period => period.start < bounds.end && period.end > bounds.start)
          .map(period => period.plan));
        const plan = plans.size === 1 ? plans.values().next().value : "unknown";
        const provisional = bounds.end > now;
        const complete = plan !== "unknown" && first <= bounds.start && (provisional || last >= bounds.end)
          && !missing.some(([left, right]) => left < Math.min(bounds.end, now) && right > bounds.start);
        cycles.set(bounds.start, { plan, complete, provisional, total:0 });
      }
      const cycle = cycles.get(bounds.start);
      const points = to === interval.from ? interval.points : interval.points * (to - from) / (interval.to - interval.from);
      cycle.total += points;
      if (from <= end && to >= start) {
        slices.push({ from, to, points, cycle, attributable:interval.attributable,
          includesStart:interval.includesStart && from === interval.from, calls:0, selected:0, key:null, shared:false });
      }
      from = to;
    } while (from < interval.to);
  }

  function add(key, time, conversationId = null) {
    // A call at the reading timestamp belongs to the interval ending there.
    let low = 0, high = slices.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (slices[middle].to < time) low = middle + 1;
      else high = middle;
    }
    let slice = slices[low];
    if (slice?.to === time && slices[low + 1]?.from === time && slices[low + 1].includesStart) slice = slices[low + 1];
    if (!slice?.attributable || !slice.cycle.complete || time < slice.from || (time === slice.from && !slice.includesStart)) return;
    slice.shared ||= slice.key !== null && slice.key !== key;
    slice.key ??= key;
    slice.calls++;
    if (time < start || time > end) return;
    slice.selected++;
    if (conversationId) {
      slice.conversations ||= new Map();
      slice.conversations.set(conversationId, (slice.conversations.get(conversationId) || 0) + 1);
    }
  }

  function finish() {
    const projects = new Map(), conversations = new Map();
    const unallocated = { shares:Object.create(null), provisional:false };
    function assign(target, slice, points) {
      const { plan, total, provisional } = slice.cycle;
      target.shares[plan] = (target.shares[plan] || 0) + points / total;
      target.provisional ||= provisional;
    }
    function assignCalls(targets, key, slice, count) {
      const target = targets.get(key) || { shares:Object.create(null), provisional:false };
      assign(target, slice, slice.points * count / slice.calls);
      targets.set(key, target);
    }
    for (const slice of slices) {
      if (!slice.cycle.complete) continue;
      if (!slice.key || slice.shared || slice.key === NO_PROJECT_KEY) {
        const overlap = Math.min(slice.to, end) - Math.max(slice.from, start);
        const ratio = slice.to === slice.from ? 1 : overlap / (slice.to - slice.from);
        if (ratio > 0) assign(unallocated, slice, slice.points * ratio);
      } else if (slice.selected) {
        assignCalls(projects, slice.key, slice, slice.selected);
        for (const [id, count] of slice.conversations || []) assignCalls(conversations, id, slice, count);
      }
    }
    return { projects:Object.fromEntries(projects), conversations, unallocated };
  }
  const scan = slices.filter(slice => slice.cycle.complete && slice.attributable);
  return { scan:scan.length ? { scanFrom:scan[0].from, scanTo:scan.at(-1).to } : null, add, finish };
}

export function subscriptionAmount(allocation, monthlyAmounts) {
  const shares = Object.entries(allocation?.shares || {});
  if (!shares.length || shares.some(([plan]) => !Number.isFinite(monthlyAmounts[plan]))) return null;
  return shares.reduce((sum, [plan, share]) => sum + monthlyAmounts[plan] * share, 0);
}
