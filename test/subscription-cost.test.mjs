import assert from "node:assert/strict";
import test from "node:test";
import { createPageData } from "../public/page-data.js";
import { createSubscriptionCost, subscriptionAmount, subscriptionCycleAt } from "../public/subscription-cost.js";

const time = Date.parse;
const stamp = value => new Date(value).toISOString();
const amounts = { pro:120, plus:60 };
const usage = [
  ["alpha","2026-01-01T10:00Z",50],
  ["alpha","2026-01-02T10:01Z",50],
  ["beta","2026-01-02T10:02Z",100],
  ["beta","2026-01-03T10:00Z",200],
];
const planAt = (observedAt, planType = "pro", additions = {}) => ({observedAt, planType, ...additions});

function allocation(calls = usage, query = {}, quotas = {}, now = "2026-01-03T12:00Z") {
  const calculator = createSubscriptionCost({ weeklyQuota:planAt(now), ...quotas }, {start:-Infinity,end:Infinity,...query}, time(now));
  for (const [key, at, tokens] of calls) calculator.add(key, time(at), tokens);
  return calculator.finish();
}

test("overlapping projects and a flat or delayed quota still receive a subscription estimate", () => {
  for (const quota of [
    planAt("2026-01-03T11:00Z", "pro", {usedPercent:49}),
    planAt("2026-01-03T11:05Z", "pro", {usedPercent:50, resetsAvailable:1}),
  ]) {
    const result = allocation(usage, {}, {weeklyQuota:quota});
    assert.equal(subscriptionAmount(result.get("alpha"), amounts),30);
    assert.equal(subscriptionAmount(result.get("beta"), amounts),90);
    assert.equal(result.get("alpha").provisional,true);
  }
});

test("free resets leave the fee fixed and all recorded activity contributes", () => {
  const earlier = allocation(usage.slice(0,3));
  const after = allocation();
  assert.equal(subscriptionAmount(earlier.get("alpha"), amounts),60);
  assert.equal(subscriptionAmount(after.get("alpha"), amounts),30);
});

test("date filters only change the usage included in the numerator", () => {
  const selection = allocation(usage,{start:time("2026-01-02T00:00Z"),end:time("2026-01-02T10:01Z")});
  assert.equal(subscriptionAmount(selection.get("alpha"), amounts),15);
  assert.equal(selection.has("beta"),false);
});

test("historical cycles use separate recorded totals and plan fees", () => {
  const result = allocation([...usage,["alpha","2026-02-01T00:00Z",50],["beta","2026-02-01T00:01Z",50]],
    {}, {weeklyQuota:planAt("2026-02-02T00:00Z","plus"),weeklyQuotaHistory:[planAt("2026-01-30T00:00Z")]}, "2026-02-02T01:00Z");
  assert.equal(subscriptionAmount(result.get("alpha"), amounts),60);
  assert.equal(subscriptionAmount(result.get("beta"), amounts),120);
});

test("missing quota readings do not prevent estimation when the current rate is configured", () => {
  const result = allocation(usage, {}, {weeklyQuota:null});
  assert.equal(subscriptionAmount(result.get("alpha"), amounts,"pro"),30);
  assert.equal(subscriptionAmount(result.get("alpha"), amounts),null);
  assert.equal(subscriptionAmount(result.get("alpha"), {pro:0},"pro"),0);
});

test("renewal dates follow the browser time zone and short months", () => {
  const cycle = subscriptionCycleAt(time("2026-03-30T12:00Z"),31,"Europe/Paris");
  assert.equal(stamp(cycle.start),"2026-02-27T23:00:00.000Z");
  assert.equal(stamp(cycle.end),"2026-03-30T22:00:00.000Z");
  assert.equal(stamp(subscriptionCycleAt(time("2026-03-31T00:00Z"),31,"Europe/Paris").start),stamp(cycle.end));
});

test("conversations use their selected tokens and retain other models and conversations in the total", () => {
  const builder = createPageData({ weeklyQuota:planAt("2026-01-03T12:00Z") }, {
    view:"conversations", conversationSubscription:true, start:"2026-01-01T20:00Z", model:"gpt-6.2-sol",
  }, new Date("2026-01-03T12:00Z"));
  const model = "gpt-6.2-sol";
  builder.addSubscription({id:"older", _subscriptionTokens:[[time("2026-01-01T10:00Z"),100,model]]});
  builder.addSubscription({id:"other", _subscriptionTokens:[[time("2026-01-02T12:00Z"),100,"other-model"]]});
  const target = {id:"target", projectName:"Alpha", calls:[{timestamp:"2026-01-02T20:00Z",model,usage:{totalTokens:100}}]};
  builder.add(target);
  builder.addSubscription(target);
  const [row] = builder.finish().sessions;
  assert.equal(subscriptionAmount(row.subscription, amounts),40);
});
