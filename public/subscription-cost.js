import { subscriptionPlan } from './project-allocation.js';

export const SUBSCRIPTION_BILLING_KEY = "codex-usage-subscription-billing-v1";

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

// Billing-cycle totals include recorded activity outside the displayed dates.
// The quota readings only supply the plan name when available.
export function createSubscriptionCost(data, { start, end, billingDay, timeZone = "UTC" }, now) {
  const cycleAt = billingCalendar(normalizeBillingDay(billingDay), timeZone);
  const current = cycleAt(now);
  const firstSession = Date.parse(data.firstSessionAt);
  const first = Math.max(start, Number.isFinite(firstSession) ? Math.min(firstSession, now) : 0);
  const last = Math.min(end, now);
  const cycles = [];
  const plans = [...(data.weeklyQuotaHistory || []), data.weeklyQuota]
    .map(quota => ({ at:Date.parse(quota?.observedAt), plan:subscriptionPlan(quota) }))
    .filter(({ at, plan }) => Number.isFinite(at) && plan !== "unknown")
    .sort((left, right) => left.at - right.at);
  const currentPlan = subscriptionPlan(data.weeklyQuota);
  if (first <= last) {
    for (let bounds = cycleAt(first); bounds.start <= last; bounds = cycleAt(bounds.end + 6 * 3_600_000)) {
      const observed = plans.findLast(({ at }) => at < bounds.end);
      cycles.push({ ...bounds, plan:observed?.plan || currentPlan, total:0, selections:new Map() });
    }
  }
  const boundaries = [start, Number.isFinite(end) ? end + 1 : null, ...cycles.map(cycle => cycle.start)]
    .filter(Number.isFinite);
  const scan = cycles.length ? {
    scanFrom:cycles[0].start, scanTo:Math.min(now, cycles.at(-1).end - 1), boundaries,
  } : null;

  function add(key, time, tokens, selected = true, countTotal = true) {
    if (!scan || !Number.isFinite(time) || time < scan.scanFrom || time > scan.scanTo || !Number.isFinite(tokens) || tokens < 0) return;
    let low = 0, high = cycles.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (time >= cycles[middle].end) low = middle + 1;
      else high = middle;
    }
    const cycle = cycles[low];
    if (countTotal) cycle.total += tokens;
    if (selected && time >= start && time <= end) {
      cycle.selections.set(key, (cycle.selections.get(key) || 0) + tokens);
    }
  }

  function finish() {
    const allocations = new Map();
    for (const cycle of cycles) {
      for (const [key, tokens] of cycle.selections) {
        const allocation = allocations.get(key) || { shares:Object.create(null), provisional:false };
        const fraction = cycle.total ? tokens / cycle.total : 0;
        allocation.shares[cycle.plan] = (allocation.shares[cycle.plan] || 0) + fraction;
        allocation.provisional ||= cycle.end > now;
        allocations.set(key, allocation);
      }
    }
    return allocations;
  }
  return { scan, billingCycleStart:current.start, add, finish };
}

// Only ratios are needed for cross-plan ordering. Keep the actual monthly
// amounts out of request URLs, logs and server-side cache keys.
export function subscriptionWeights(amounts) {
  const scale = Math.max(0, ...Object.values(amounts)) || 1;
  return Object.fromEntries(Object.entries(amounts).map(([plan, amount]) =>
    [plan, amount === null ? null : amount / scale]));
}

export function subscriptionAmount(allocation, monthlyAmounts, currentPlan = "unknown") {
  const shares = Object.entries(allocation?.shares || {});
  if (!shares.length) return null;
  let total = 0;
  for (const [plan, share] of shares) {
    const monthly = monthlyAmounts[plan === "unknown" ? currentPlan : plan];
    if (!Number.isFinite(monthly) && share > 0) return null;
    total += (monthly || 0) * share;
  }
  return total;
}
