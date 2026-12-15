import { projectIdentity } from "./project-identity.js";

const DAY = 86_400_000;
const USAGE_KEYS = ["inputTokens", "cachedInputTokens", "outputTokens", "totalTokens"];

export function featuredRecapYear(now = new Date()) {
  return now.getUTCFullYear() - (now.getUTCMonth() === 11 ? 0 : 1);
}

export function annualRecapRange(year, now = new Date()) {
  if (!Number.isInteger(year) || year < 1970 || year > now.getUTCFullYear()) throw new Error("Invalid recap year");
  return {
    start: Date.UTC(year, 0, 1),
    end: Math.min(Date.UTC(year + 1, 0, 1), Math.floor(+now / DAY) * DAY + DAY) - 1,
  };
}

// Relational reads can supply one aggregate per UTC day and configuration.
// Use the event count and token sums, rather than counting the aggregate as a call.
export function createAnnualRecap(year, range, unknownProject, projectGroups) {
  const projects = new Map();
  const models = new Map();
  const days = new Map();
  const seenSessions = new Set();
  const usage = Object.fromEntries(USAGE_KEYS.map(key => [key, 0]));
  let calls = 0;
  let conversations = 0;

  function add(session) {
    let sessionCalls = 0;
    for (const call of session.calls || []) {
      const timestamp = Date.parse(call.timestamp);
      if (!Number.isFinite(timestamp) || timestamp < range.start || timestamp > range.end) continue;
      const count = call._count ?? 1;
      const day = Math.floor(timestamp / DAY);
      days.set(day, (days.get(day) || 0) + count);
      models.set(call.model || null, (models.get(call.model || null) || 0) + count);
      for (const key of USAGE_KEYS) {
        usage[key] += call._totals?.[key] ?? (call.usage?.[key] || 0) * count;
      }
      sessionCalls += count;
    }
    if (!sessionCalls) return;
    const identity = projectIdentity(session, unknownProject, projectGroups);
    const project = projects.get(identity.key) ?? { name: identity.name, calls: 0, conversations: 0 };
    project.calls += sessionCalls;
    // The relational reader may send the same conversation in multiple date slices.
    const sessionKey = session.id && JSON.stringify([session.nodeId || "", session.id]);
    if (!sessionKey || !seenSessions.has(sessionKey)) {
      project.conversations++;
      conversations++;
      if (sessionKey) seenSessions.add(sessionKey);
    }
    projects.set(identity.key, project);
    calls += sessionCalls;
  }

  function finish() {
    const activeDates = [...days.keys()].sort((a, b) => a - b);
    const firstDay = activeDates[0];
    const lastDay = activeDates.at(-1);
    const isoDay = day => new Date(day * DAY).toISOString().slice(0, 10);
    const weekdayDays = Array(7).fill(0);
    const months = Array.from({ length: 12 }, (_, month) => {
      const start = Date.UTC(year, month, 1) / DAY;
      const end = Date.UTC(year, month + 1, 1) / DAY - 1;
      let status = "covered";
      if (!calls || end < firstDay || start > lastDay) status = "outside";
      else if (start < firstDay || end > lastDay) status = "partial";
      return { month, calls: 0, activeDays: 0, status };
    });
    let streak = 0;
    let longestStreak = 0;
    let previousDay = -Infinity;
    for (const day of activeDates) {
      const date = new Date(day * DAY);
      const month = months[date.getUTCMonth()];
      month.calls += days.get(day);
      month.activeDays++;
      weekdayDays[(date.getUTCDay() + 6) % 7]++;
      streak = day === previousDay + 1 ? streak + 1 : 1;
      longestStreak = Math.max(longestStreak, streak);
      previousDay = day;
    }
    const byCalls = (a, b) => b.calls - a.calls || String(a.name).localeCompare(String(b.name), "en");
    return {
      year, calls, conversations, usage, weekdayDays, months, longestStreak,
      firstDay: calls ? isoDay(firstDay) : null,
      lastDay: calls ? isoDay(lastDay) : null,
      days: activeDates.map(day => ({ date: isoDay(day), calls: days.get(day) })),
      projects: [...projects.values()].sort(byCalls),
      models: [...models].map(([name, calls]) => ({ name, calls })).sort(byCalls),
    };
  }

  return { add, finish };
}
