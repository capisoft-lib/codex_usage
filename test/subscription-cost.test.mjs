import assert from "node:assert/strict";
import test from "node:test";
import { createPageData } from "../public/page-data.js";
import { createSubscriptionCost, subscriptionAmount, subscriptionCycleAt } from "../public/subscription-cost.js";

const time = value => Date.parse(value);
const stamp = value => new Date(value).toISOString();
const amounts = { pro:120, plus:60 };
function week(start, entries, planType = "pro") {
  const startsAt = stamp(start);
  const observations = entries.map(([observedAt, usedPercent]) => ({ observedAt:stamp(observedAt), usedPercent }));
  return { startsAt, resetsAt:stamp(time(startsAt) + 7 * 86400000), windowMinutes:10080, planType, observations, ...observations.at(-1) };
}
const opening = week("2026-01-01T00:00Z", [
  ["2026-01-01T00:00Z", 0], ["2026-01-01T01:00Z", 20], ["2026-01-01T02:00Z", 40],
]);
const earlyReset = week("2026-01-02T00:00Z", [
  ["2026-01-02T00:00Z", 0], ["2026-01-02T01:00Z", 10],
]);
const calls = [
  ["alpha","2026-01-01T00:15Z"], ["alpha","2026-01-01T00:45Z"],
  ["beta","2026-01-01T01:45Z"], ["beta","2026-01-02T00:45Z"],
];
function allocation(periods, activity = calls, start = -Infinity, end = Infinity, now = "2026-01-03T00:00Z") {
  const calculator = createSubscriptionCost({ weeklyQuotaHistory:periods }, { start, end }, time(now));
  for (const [key, at] of activity) calculator.add(key, time(at));
  return calculator.finish();
}
function cost(allocation, key) {
  const amount = subscriptionAmount(allocation.projects[key], amounts);
  return amount === null ? null : Number(amount.toFixed(8));
}

test("used quota after a banked or automatic reset lowers the cost per point without increasing the fee", () => {
  const before = allocation([opening]);
  assert.equal(cost(before, "alpha"), 60);
  assert.equal(cost(allocation([{ ...opening, resetsAvailable:1 }]), "alpha"), 60);
  for (const resetsAvailable of [0, 1]) {
    const after = allocation([opening, { ...earlyReset, resetsAvailable }]);
    assert.equal(cost(after, "alpha"), 48);
    assert.equal(cost(after, "beta"), 72);
    assert.equal(after.projects.alpha.provisional, true);
    assert.equal(subscriptionAmount(after.unallocated, amounts), null);
  }
});

test("changing the displayed dates selects a share of the same billing cycle", () => {
  const morning = allocation([opening, earlyReset], calls, time("2026-01-01T00:00Z"), time("2026-01-01T00:30Z"));
  const later = allocation([opening, earlyReset], calls, time("2026-01-01T00:30:00.001Z"), time("2026-01-01T02:00Z"));
  assert.equal(cost(morning, "alpha"), 24);
  assert.equal(cost(later, "alpha"), 24);
  assert.equal(cost(later, "beta"), 48);
});

test("a sustained refill with an unchanged deadline preserves earlier spending and leaves its interval unallocated", () => {
  const refill = week("2026-01-01T00:00Z", [
    ["2026-01-01T00:00Z",0], ["2026-01-01T01:00Z",20], ["2026-01-01T01:20Z",3],
    ["2026-01-01T02:00Z",10],
  ]);
  const result = allocation([refill]);
  assert.equal(cost(result, "alpha"), 80);
  assert.equal(cost(result, "beta"), 28);
  assert.equal(subscriptionAmount(result.unallocated, amounts), 12);
});

test("a brief stale reading and duplicate Mesh observations do not inflate usage", () => {
  const noisy = week("2026-01-01T00:00Z", [
    ["2026-01-01T00:00Z",0], ["2026-01-01T01:00Z",20], ["2026-01-01T01:05Z",1],
    ["2026-01-01T01:07Z",20], ["2026-01-01T02:00Z",40],
  ]);
  assert.deepEqual(allocation([noisy, noisy]), allocation([opening]));
});

test("shared or unattributed quota stays at account level, even when a competing call is outside the date filter", () => {
  const result = allocation([opening], [...calls, ["other","2026-01-01T00:50Z"]],
    time("2026-01-01T00:00Z"), time("2026-01-01T00:45Z"));
  assert.equal(cost(result, "alpha"), null);
  assert.equal(subscriptionAmount(result.unallocated, amounts), 45);
  assert.equal(subscriptionAmount({ shares:{ pro:0.5 } }, { pro:null }), null);
  assert.equal(subscriptionAmount({ shares:{ pro:0.5 } }, { pro:0 }), 0);
});

test("past and current billing cycles contribute their own share and fee", () => {
  const weeks = [opening, ...[8,15,22,29].map(day => {
    const date = `2026-01-${String(day).padStart(2, "0")}`;
    return week(`${date}T00:00Z`, [[`${date}T00:00Z`,0], [`${date}T01:00Z`,0]]);
  }), week("2026-02-01T00:00Z", [
    ["2026-02-01T00:00Z",0], ["2026-02-01T01:00Z",25], ["2026-02-01T02:00Z",50],
  ], "plus")];
  const activity = [...calls, ["alpha","2026-02-01T00:45Z"], ["beta","2026-02-01T01:45Z"]];
  const complete = allocation(weeks, activity, -Infinity, Infinity, "2026-02-02T00:00Z");
  assert.equal(cost(complete, "alpha"), 90);
  assert.equal(cost(complete, "beta"), 90);
  const january = allocation(weeks, activity, time("2026-01-01T00:00Z"), time("2026-01-31T23:59:59Z"), "2026-02-02T00:00Z");
  assert.equal(cost(january, "alpha"), 60);
  assert.equal(january.projects.alpha.provisional, false);
  assert.equal(cost(allocation([earlyReset]), "beta"), null);
  assert.equal(cost(allocation([opening, weeks.at(-1)], activity, -Infinity, Infinity, "2026-02-02T00:00Z"), "alpha"), 30);
});

test("the configured renewal date follows the browser time zone and short months", () => {
  const cycle = subscriptionCycleAt(time("2026-03-30T12:00Z"), 31, "Europe/Paris");
  assert.equal(stamp(cycle.start), "2026-02-27T23:00:00.000Z");
  assert.equal(stamp(cycle.end), "2026-03-30T22:00:00.000Z");
  assert.equal(stamp(subscriptionCycleAt(time("2026-03-31T00:00Z"), 31, "Europe/Paris").start), stamp(cycle.end));
});

test("page summaries use full-precision activity collected outside the selection boundary", () => {
  const builder = createPageData({ weeklyQuotaHistory:[opening, earlyReset] }, {
    view:"projects", start:"2026-01-01T00:20Z", end:"2026-01-01T00:59Z", billingDay:1,
  }, new Date("2026-01-03T00:00Z"));
  assert.equal(stamp(builder.projectActivity.scanFrom), "2026-01-01T00:00:00.000Z");
  builder.addWeekly({ projectName:"Alpha", _callTimes:calls.filter(([key]) => key === "alpha").map(([, at]) => time(at)) });
  assert.equal(cost(builder.finish().pageData.subscription, "name:alpha"), 24);
});

test("conversation and model filters preserve account usage and the siblings' share of the same interval", () => {
  const createSession = (id, ...entries) => ({
    id, title:id, projectName:"Alpha", calls:entries.map(([timestamp, model]) => ({
      timestamp, model, usage:{inputTokens:12, totalTokens:12},
    })),
  });
  const sessions = [
    createSession("First", ["2026-01-01T00:15Z","gpt-6.2-sol"], ["2026-01-01T00:35Z","gpt-6.2-astra"]),
    createSession("Second", ["2026-01-01T00:45Z","gpt-6.2-sol"]),
    { ...createSession("Shared", ["2026-01-01T01:15Z","gpt-6.2-sol"]), projectName:"Beta" },
    createSession("Shared alpha", ["2026-01-01T01:20Z","gpt-6.2-sol"]),
  ];
  const buildConversations = (query = {}) => {
    const builder = createPageData({ weeklyQuotaHistory:[opening] }, { view:"conversations",
      conversationSubscription:true, ...query }, new Date("2026-01-03T00:00Z"));
    for (const session of sessions) { builder.add(session); builder.addWeekly(session); }
    return builder.finish().sessions;
  };
  const displayedAmount = row => {
    const amount = subscriptionAmount(row.subscription, amounts);
    return amount === null ? null : Number(amount.toFixed(2));
  };
  const all = Object.fromEntries(buildConversations().map(row => [row.id, displayedAmount(row)]));
  assert.deepEqual(all, { "Shared alpha":null, Shared:null, Second:20, First:40 });
  const [filtered] = buildConversations({search:"First", model:"gpt-6.2-sol", pageSize:1});
  assert.equal(displayedAmount(filtered),20);
  const [hidden] = buildConversations({conversationSubscription:false, search:"First"});
  assert.equal(hidden.subscription,undefined);
});
