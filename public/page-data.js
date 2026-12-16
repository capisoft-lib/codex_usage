import { conversationTitle } from './conversation-title.js';
import { apiCostOfCalls, mergeApiPricing } from './api-pricing.js';
import { codexCreditsOfCalls, usageProfilesOfCalls, compareUsageProfiles } from './usage-pricing.js';
import { projectIdentity, normalizeProjectGroups, OVERVIEW_PROJECT_LIMIT } from './project-identity.js';
import { normalizeSubscriptionAmounts, subscriptionPlan, projectQuotaWindow, projectQuotaReading, quotaObservationInterval } from './project-allocation.js';
import { subscriptionAmount, createSubscriptionCost, normalizeBillingDay } from './subscription-cost.js';
import { createPricingReportAccumulator } from './pricing-ui.js';
import { annualRecapRange, createAnnualRecap } from './annual-recap-data.js';

export function parsePageQuery(value, now = new Date()) {
  let q = typeof value === 'string' ? JSON.parse(value) : value;
  if (!q || !['project-groups', 'overview', 'projects', 'conversations', 'statistics', 'settings', 'detail', 'pricing'].includes(q.view)) throw new Error('Invalid page');
  if (q.view === 'statistics') {
    return { view: q.view, year: q.year, ...annualRecapRange(q.year, now),
      unknownProject: typeof q.unknownProject === 'string' ? q.unknownProject : 'No project',
      projectGroups: normalizeProjectGroups(q.projectGroups || []) };
  }
  if (['id','node','model','projectFilter'].some(key=>q[key]!=null && typeof q[key]!=='string') || (q.folders!=null && (!Array.isArray(q.folders) || q.folders.some(value=>typeof value!=='string')))) throw new Error('Invalid filters');
  if (q.pricingCompact != null && typeof q.pricingCompact !== 'boolean') throw new Error('Invalid pricing report');
  if (q.conversationSubscription != null && typeof q.conversationSubscription !== 'boolean') throw new Error('Invalid cost visibility');
  if (q.projectSubscription != null && (!['overview', 'projects'].includes(q.view) || !['omit', 'only'].includes(q.projectSubscription))) throw new Error('Invalid project cost request');
  if (q.view === 'conversations' && q.sortKey === 'subscription' && !q.conversationSubscription) {
    q = {...q,sortKey:'lastCall'};
  }
  const start = q.start == null ? -Infinity : Date.parse(q.start);
  const end = q.end == null ? Infinity : Date.parse(q.end);
  if (Number.isNaN(start) || Number.isNaN(end) || start > end) throw new Error('Invalid range');
  if (q.buckets && (!Array.isArray(q.buckets) || q.buckets.length > 400 || q.buckets.some(b => !Number.isFinite(Date.parse(b.start)) || !Number.isFinite(Date.parse(b.end)) || Date.parse(b.start) >= Date.parse(b.end)))) throw new Error('Invalid buckets');
  return { ...q, pricingCompact:q.view === 'pricing' && q.pricingCompact === true, projectGroups: normalizeProjectGroups(q.projectGroups || []), start, end, page: Math.max(1, Math.floor(Number(q.page) || 1)), pageSize: Math.min(100, Math.max(1, Math.floor(Number(q.pageSize) || 25))), folders: Array.isArray(q.folders) ? q.folders : [], pricing: mergeApiPricing(q.pricing) };
}

export function pageMetadata(data) {
  const weeklyQuota = { ...data.weeklyQuota }; delete weeklyQuota.observations;
  return { ...data, firstSessionAt: data.firstSessionAt || data.sessions?.map(s=>s.startedAt).filter(Boolean).sort()[0] || null, weeklyQuota: data.weeklyQuota ? weeklyQuota : null, weeklyQuotaHistory: [], sessions: [], quotaOnly: false, pageOnly: true, sessionCount: data.sessionCount ?? data.sessions?.length ?? 0 };
}

export function subscriptionCostsRequested(query) {
  return (['overview', 'projects'].includes(query?.view) && query.projectSubscription !== 'omit')
    || (query?.view === 'conversations' && query.conversationSubscription === true);
}

function usageOf(calls) {
  const usage = { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0, totalTokens: 0 };
  for (const call of calls) for (const key of Object.keys(usage)) usage[key] += call.usage?.[key] || 0;
  return usage;
}
function compactPrice(price) {
  const summary = { ...price };
  delete summary.ratesUsed; delete summary.usageByRate; delete summary.unratedReasons;
  return summary;
}
function rawSummary(calls, api, credits) {
  return { cost: compactPrice(api), credits: compactPrice(credits), usage: usageOf(calls), profiles: usageProfilesOfCalls(calls), count: calls.length, lastCall: calls.map(c => c.timestamp).sort().at(-1) || null };
}
function summarize(calls, pricing, cache = null, report = null) {
  if (calls.some(call => call._count != null)) {
    const total = summarize([], pricing), profiles = new Map();
    for (const call of calls) {
      const count = call._count ?? 1;
      const key = cache && JSON.stringify([call.timestamp,call.model,call.effort,call.serviceTier,count,call.usage,call._totals]);
      let entry = cache?.get(key);
      if (!entry || (report && !entry.api)) {
        const values = [{ ...call, _count: undefined,
          ...(call._totals ? {usage:call._totals,_contextInputTokens:call.usage.inputTokens} : {}) }];
        const api = apiCostOfCalls(values, pricing), credits = codexCreditsOfCalls(values);
        const one = rawSummary(values, api, credits);
        for (const object of [one.cost, one.credits, one.usage]) {
          for (const key of Object.keys(object)) {
            if (typeof object[key] === 'number' && !['officialCoverage','catalogVersion'].includes(key)
              && (!call._totals || key.endsWith('Calls'))) object[key] *= count;
          }
        }
        one.count = count;
        // Request-local and bounded; prices and user overrides never cross requests.
        entry = report ? {one, api, credits} : {one};
        if (cache) { if (cache.size >= 512) cache.delete(cache.keys().next().value); cache.set(key,entry); }
      }
      const one = entry.one;
      report?.addPriced(call, entry.api, entry.credits);
      mergeSummary(total, one);
      for (const profile of one.profiles) {
        const key = JSON.stringify([profile.model,profile.effort,profile.tier,profile.multiplier]);
        const merged = profiles.get(key) || { ...profile,calls:0 };
        merged.calls += profile.calls * count; profiles.set(key,merged);
      }
    }
    total.profiles = [...profiles.values()].sort(compareUsageProfiles);
    return total;
  }
  const api = apiCostOfCalls(calls, pricing), credits = codexCreditsOfCalls(calls);
  if (report) {
    if (calls.length === 1) report.addPriced(calls[0], api, credits);
    else report.add(calls);
  }
  return rawSummary(calls, api, credits);
}
function addTotals(target, source) {
  for (const key of Object.keys(source)) if (typeof source[key] === 'number' && !['officialCoverage', 'catalogVersion'].includes(key)) target[key] = (target[key] || 0) + source[key];
  target.complete = target.unratedCalls === 0;
  if ('officialCoverage' in target) target.officialCoverage = target.totalCalls ? (target.ratedCalls - target.estimatedCalls) / target.totalCalls : 1;
}
function mergeSummary(target, source) {
  addTotals(target.cost, source.cost); addTotals(target.credits, source.credits);
  for (const key of Object.keys(target.usage)) target.usage[key] += source.usage[key] || 0;
  target.count += source.count;
  if (source.lastCall > (target.lastCall || '')) target.lastCall = source.lastCall;
}
const normalized = (v, locale) => String(v || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase(locale).trim();

// Consume bounded database batches. Only summaries survive between batches;
// individual calls and turns are returned solely for explicit detail/report requests.
export function createPageData(metadata, query, now = new Date()) {
  const q = parsePageQuery(query, now);
  if (q.view === 'statistics') {
    const recap = createAnnualRecap(q.year, q, q.unknownProject, q.projectGroups);
    const data = pageMetadata(metadata);
    return { query: q, weekly: null, add: recap.add, addWeekly() {}, addSubscription() {},
      finish: () => ({ ...data, pageData: { view: q.view, recap: recap.finish() } }) };
  }
  const summaryCache = new Map();
  const summarizeCalls = (calls, report = null) => summarize(calls, q.pricing, summaryCache, report);
  const data = pageMetadata(metadata);
  const totals = summarize([], q.pricing);
  const groups = new Map(), models = new Set(), folders = new Set(), rows = [];
  const buckets = (q.buckets || []).map(b => ({ ...b, summary: summarize([], q.pricing) }));
  const rawSessions = [];
  const overviewPricing = q.view === 'overview' && q.start === 0 && q.end === Infinity;
  const pricingReport = q.pricingCompact || overviewPricing ? createPricingReportAccumulator(q.pricing, {
    start: Number.isFinite(q.start) ? new Date(q.start).toISOString() : null,
    end: Number.isFinite(q.end) ? new Date(q.end).toISOString() : null,
  }) : null;
  const pricingModels = new Set(), pricingEfforts = new Map();
  const needsConversationFilter = Boolean(q.search) || Number(q.usageThreshold) > 0;
  function addPricingCalls(calls) {
    if (!overviewPricing) pricingReport.add(calls);
    for (const call of calls) {
      if (call.model) pricingModels.add(call.model);
      if (call.effort) pricingEfforts.set(JSON.stringify([call.model, call.effort]), {model:call.model,effort:call.effort});
    }
  }
  function pricingFields() {
    return {pricingReport:pricingReport.finish(), pricingModels:[...pricingModels].sort(), pricingEfforts:[...pricingEfforts.values()]};
  }
  const projectCatalog = new Map();
  const projectView = ['overview', 'projects'].includes(q.view);
  const conversationSubscription = q.view === 'conversations' && q.conversationSubscription === true;
  const activityModel = conversationSubscription && q.model !== 'all' ? q.model || null : null;
  const weekly = projectView && q.includeProjectQuota !== false && q.projectSubscription !== 'only' ? projectQuotaWindow(metadata, q.start, q.end, now) : null;
  const billingDay = normalizeBillingDay(q.billingDay);
  const timeZone = typeof q.billingTimeZone === 'string' && q.billingTimeZone.length <= 80 ? q.billingTimeZone : 'UTC';
  const needsSubscription = subscriptionCostsRequested(q);
  const subscription = needsSubscription ? createSubscriptionCost(metadata, {start:q.start,end:q.end,billingDay,timeZone}, +now) : null;
  const projectCallBounds = new Map();
  const quotaActivity = new Map();
  let matched = 0;
  let conversationTotal = null;
  const search = normalized(q.search, q.locale);
  const weights = q.sortKey === 'subscription' ? normalizeSubscriptionAmounts(q.subscriptionWeights) : null;
  const currentPlan = subscriptionPlan(data.weeklyQuota);
  let rankedAllocation = null;
  let pageOrder = null;
  function matchesSearch(title, session, project, models, profiles) {
    if (!search) return true;
    const profileText = profiles.map(p => `${p.model} ${(q.effortLabels || {})[p.effort] || p.effort || ''} ${p.tier}`).join(' ');
    return normalized(`${title} ${session.nodeAlias || q.localNode || ''} ${project} ${models.join(', ')} ${profileText} ${session.cwd || ''}`, q.locale).includes(search);
  }
  function conversationPage(allocation) {
    const value = r => {
      switch (q.sortKey) {
        case 'title': return r.tableTitle;
        case 'node': return r.nodeAlias || q.localNode || '';
        case 'project': return r.tableProject;
        case 'model': return r.models.join(', ') || 'unknown';
        case 'exchanges': return r.exchanges;
        case 'calls': return r.modelCalls;
        case 'tokens': return r.usage.totalTokens;
        case 'duration': return r.durationMs;
        case 'cost': return r.summary.cost.ratedCalls ? r.summary.cost.cost : null;
        case 'subscription': return subscriptionAmount(allocation?.get(r.id), weights, currentPlan);
        default: return Date.parse(r.summary.lastCall) || 0;
      }
    };
    if (pageOrder) {
      rows.sort((a,b) => pageOrder.get(a.id) - pageOrder.get(b.id));
    } else {
      const collator = new Intl.Collator(q.locale, {sensitivity:'base'});
      const direction = q.sortDirection === 'asc' ? 1 : -1;
      const keys = new Map(rows.map(row => [row, value(row)]));
      rows.sort((a,b) => {
        const x = keys.get(a), y = keys.get(b);
        if ((x == null) !== (y == null)) return x == null ? 1 : -1;
        const order = typeof x === 'string' ? collator.compare(x,String(y)) : x-y;
        return (order || a.id.localeCompare(b.id)) * direction;
      });
    }
    const total = conversationTotal ?? rows.length, page = Math.min(q.page, Math.max(1, Math.ceil(total / q.pageSize)));
    const visible = conversationTotal === null ? rows.slice((page-1)*q.pageSize, page*q.pageSize) : rows;
    return {visible,total,page};
  }
  function mergeProject(identity, cwd, summary, count) {
    matched += count;
    mergeSummary(totals, summary);
    let group = groups.get(identity.key);
    if (!group) {
      group = { ...identity, paths: new Set(), sessionCount: 0, summary: summarize([], q.pricing), sessions: [], models: new Map() };
      groups.set(identity.key, group);
    }
    group.paths.add(cwd || '');
    group.sessionCount += count;
    mergeSummary(group.summary, summary);
    return group;
  }
  const inRange = timestamp => { const n = Date.parse(timestamp); return n >= q.start && n <= q.end; };
  return {
    query: q,
    weekly,
    subscriptionActivity:subscription?.scan,
    billingCycleStart:subscription?.billingCycleStart,
    // Already date/model/node scoped by SQL. Keep only the sort field for
    // off-page matches and defer all API pricing until after text filtering.
    addConversationIndex(session, calls, activity) {
      const tokens = calls.reduce((sum,c) => sum + c.usage.totalTokens, 0);
      if (tokens < (Number(q.usageThreshold) || 0)) return;
      const project = search || q.projectFilter || q.sortKey === 'project'
        ? projectIdentity(session, q.unknownProject || 'No project', q.projectGroups) : null;
      if (q.projectFilter && project.key !== q.projectFilter) return;
      const title = search || q.sortKey === 'title' ? conversationTitle(session) : null;
      const models = search || q.sortKey === 'model' ? [...new Set(calls.map(c=>c.model))] : [];
      if (search && !matchesSearch(title,session,project.name,models,usageProfilesOfCalls(calls,true))) return;
      for (const [time,count] of activity) subscription.add(session.id,time,count,true,false);
      const price = q.sortKey === 'cost' ? apiCostOfCalls(calls,q.pricing,{totalsOnly:true}) : null;
      rows.push({...session,tableTitle:title,tableProject:project?.name,models,usage:{totalTokens:tokens},
        modelCalls:calls.reduce((sum,c)=>sum+c._count,0),
        summary:{lastCall:calls.map(c=>c.timestamp).sort().at(-1),
          cost:price && {cost:price.cost,ratedCalls:price.ratedCalls}}});
    },
    takeConversationPage(cycleTotals = []) {
      if (weights && subscription) {
        for (const [time, tokens] of cycleTotals) subscription.add(null,time,tokens,false);
        rankedAllocation = subscription.finish();
      }
      const {visible,total} = conversationPage(rankedAllocation);
      pageOrder = new Map(visible.map((row,i)=>[row.id,i]));
      const ids = visible.map(row => [row.nodeId,row.sourceSessionId || row.id]);
      rows.length = 0;
      return {ids,total};
    },
    setConversationPage(total, filterFolders, filterModels, cycleTotals) {
      conversationTotal = total;
      for (const cwd of filterFolders) folders.add(cwd);
      for (const model of filterModels) models.add(model);
      // The denominator covers every machine, model and session in each
      // complete cycle, including calls outside the visible page and filters.
      for (const [time, tokens] of cycleTotals) subscription.add(null,time,tokens,false);
    },
    addProjectTotals(session, count) {
      for (const model of session.models) models.add(model);
      folders.add(session.cwd || '');
      const identity = projectIdentity(session, q.unknownProject || 'No project', q.projectGroups);
      mergeProject(identity, session.cwd, summarizeCalls(session.calls), count);
    },
    addSubscription(session) {
      if (!subscription?.scan) return;
      const key = conversationSubscription ? session.id : projectIdentity(session, q.unknownProject || 'No project', q.projectGroups).key;
      const values = session._subscriptionTokens || (session.calls || []).map(call => {
        const usage = call.usage || {};
        const total = usage.totalTokens > 0 ? usage.totalTokens : Math.max(0, usage.inputTokens || 0) + Math.max(0, usage.outputTokens || 0);
        return [Date.parse(call.timestamp), total, call.model];
      });
      for (const [time, tokens, model] of values) subscription.add(key, time, tokens, !activityModel || model === activityModel);
    },
    addWeekly(session) {
      if (!weekly) return;
      const key = projectIdentity(session, q.unknownProject || 'No project', q.projectGroups).key;
      const times = session._callTimes || (session.calls || []).map(call => Date.parse(call.timestamp));
      const bounds = projectCallBounds.get(key) || [Infinity, -Infinity];
      for (const time of times) {
        if (!Number.isFinite(time)) continue;
        if (time < weekly.scanFrom || time > weekly.scanTo) continue;
        const selected = time >= weekly.from && time <= weekly.to;
        if (selected) {
          bounds[0] = Math.min(bounds[0], time);
          bounds[1] = Math.max(bounds[1], time);
        }
        const index = quotaObservationInterval(weekly.points, time);
        if (index !== null) {
          const interval = quotaActivity.get(index) || { key, shared:false, outsideSelection:false };
          interval.shared ||= interval.key !== key;
          interval.outsideSelection ||= !selected;
          quotaActivity.set(index, interval);
        }
      }
      if (bounds[0] <= bounds[1]) projectCallBounds.set(key, bounds);
    },
    add(session) {
      if (q.view === 'settings' || q.projectSubscription === 'only') return;
      if (q.view === 'project-groups') {
        const identity = projectIdentity(session, q.unknownProject || 'No project');
        projectCatalog.set(identity.key, identity);
        return;
      }
      for (const model of session.models || []) models.add(model);
      folders.add(session.cwd || '');
      if (q.id && session.id !== q.id) return;
      const scoped = ['conversations', 'detail', 'pricing'].includes(q.view);
      if (scoped && q.node && q.node !== 'all' && session.nodeId !== q.node) return;
      if (scoped && q.folders.length && !q.folders.includes(session.cwd || '')) return;
      const calls = (session.calls || []).filter(c => inRange(c.timestamp) && (!scoped || !q.model || q.model === 'all' || c.model === q.model));
      if (!calls.length) return;
      if (q.pricingCompact && !needsConversationFilter && !q.projectFilter) {
        addPricingCalls(calls);
        return;
      }
      const identity = projectIdentity(session, q.unknownProject || 'No project', q.projectGroups);
      if (scoped && q.projectFilter && identity.key !== q.projectFilter) return;
      const turns = (session.turns || []).filter(t => inRange(t.startedAt) && (!scoped || !q.model || q.model === 'all' || t.model === q.model));
      const summary = summarizeCalls(calls, overviewPricing ? pricingReport : null);
      const row = { id: session.id, sourceSessionId: session.sourceSessionId, title: conversationTitle(session), nodeId: session.nodeId, nodeAlias: session.nodeAlias, cwd: session.cwd, projectName: session.projectName, projectGitHubUrl: session.projectGitHubUrl, startedAt: session.startedAt, models: [...new Set(calls.map(c => c.model))], summary, usage: summary.usage, modelCalls: summary.count, exchanges: turns.reduce((n,t)=>n+(t._count ?? 1),0), durationMs: turns.reduce((n, t) => n + (t.durationMs || 0), 0), calls: [], turns: [] };
      if (['conversations', 'pricing'].includes(q.view)) {
        const title = row.title === 'Conversation sans titre' ? q.untitled : row.title;
        if (summary.usage.totalTokens < (Number(q.usageThreshold) || 0) || !matchesSearch(title,row,identity.name,row.models,summary.profiles)) return;
        if (q.view === 'conversations') {
          if (conversationTotal !== null && subscription) {
            for (const [time, tokens] of session._subscriptionTokens || []) {
              subscription.add(row.id,time,tokens,true,false);
            }
          }
          rows.push({ ...row, tableTitle: title, tableProject: identity.name });
          return;
        }
      }
      if (pricingReport) {
        addPricingCalls(calls);
        if (q.pricingCompact) return;
      }
      if (['detail', 'pricing'].includes(q.view)) { rawSessions.push({ ...row, calls, turns }); return; }
      const group = mergeProject(identity, row.cwd, summary, 1);
      group.sessions.push(row); group.sessions.sort((a,b) => String(b.summary.lastCall).localeCompare(String(a.summary.lastCall))); group.sessions.length = Math.min(group.sessions.length, 6);
      if (q.project === group.key) for (const model of row.models) {
        const s = summarizeCalls(calls.filter(c => c.model === model));
        if (!group.models.has(model)) group.models.set(model, summarize([], q.pricing));
        mergeSummary(group.models.get(model), s);
      }
      rows.push(row); rows.sort((a,b) => String(b.summary.lastCall).localeCompare(String(a.summary.lastCall))); rows.length = Math.min(rows.length, 6);
      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i], start = Date.parse(b.start), end = Date.parse(b.end);
        const selected = calls.filter(c => { const t = Date.parse(c.timestamp); return t >= start && (t < end || (b.inclusiveEnd && t === end)); });
        if (selected.length) mergeSummary(b.summary, summarizeCalls(selected));
      }
    },
    finish() {
      if (q.projectSubscription === 'only') return { ...data, pageData: {view:q.view, subscription:{projects:Object.fromEntries(subscription.finish())}} };
      if (q.view === "project-groups") return { ...data, sessions: [], pageData: { view: q.view, projectCatalog: [...projectCatalog.values()] } };
      const filters = { models: [...models].sort(), folders: [...folders].sort() };
      if (q.pricingCompact) return { ...data, sessions: [], pageData: { view:q.view, filters, ...pricingFields() } };
      if (['detail', 'pricing'].includes(q.view)) return { ...data, sessions: rawSessions, pageData: { view: q.view, filters } };
      if (q.view === 'conversations') {
        const allocation = rankedAllocation ?? subscription?.finish();
        const {visible,total,page} = conversationPage(allocation);
        const sessions = visible
          .map(row => allocation ? { ...row, subscription:allocation.get(row.id) || null } : row);
        return { ...data, sessions, pageData: { view: q.view, total, page, pageSize: q.pageSize, filters } };
      }
      const projects = [...groups.values()].sort((a,b) => b.summary.cost.cost - a.summary.cost.cost);
      const projectQuota = weekly ? { resetsAt: weekly.resetsAt, plan:weekly.plan, projects: Object.fromEntries([...projectCallBounds].flatMap(([key, bounds]) => {
        const reading = projectQuotaReading(weekly.points, bounds, quotaActivity, key);
        return reading ? [[key, reading]] : [];
      })) } : null;
      const serializeGroup = g => ({ ...g, paths: [...g.paths], sessions: g.key === q.project ? g.sessions : [], models: [...g.models].map(([model, summary]) => ({model, summary})), cost: g.summary.cost, calls: [] });
      const allocation = subscription?.finish();
      return { ...data, sessions: q.view === 'overview' ? rows : [], pageData: { view: q.view, totals, matched, projectCount: projects.length, projects: (q.view === 'overview' ? projects.slice(0, OVERVIEW_PROJECT_LIMIT) : projects).map(serializeGroup), projectQuota, subscription:allocation && {projects:Object.fromEntries(allocation)}, buckets, filters, ...(overviewPricing ? pricingFields() : {}) } };
    },
  };
}
