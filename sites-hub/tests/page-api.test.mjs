import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

test("page API aggregates bounded batches, isolates owners, paginates and loads details on demand", async () => {
  const database = new DatabaseSync(":memory:");
  const globalsKey = `pageApiTest${process.pid}`;
  let sessionQueries = 0;
  let batchCalls = 0;
  let materializedRows=0;
  let onSessionRead = () => {};
  globalThis[globalsKey] = { async batch(statements) {
    batchCalls++;
    database.exec("BEGIN");
    try {
      const results = [];
      for (const statement of statements) results.push(await statement.all());
      database.exec("COMMIT");
      return results;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  }, prepare(sql) {
    if (sql.includes("AS snapshot_json")) sessionQueries++;
    const statement = database.prepare(sql);
    return { run: async () => ({meta:statement.run()}), bind(...values) { return {
      first: async () => statement.get(...values),
      run: async () => ({meta:statement.run(...values)}),
      all: async () => { const results=statement.all(...values); if(sql.includes("AS snapshot_json")) { materializedRows+=results.length; onSessionRead(); } return {results}; },
    }; } };
  } };
  const load = async (path, prefix) => {
    const source = (await readFile(new URL(path, import.meta.url), "utf8")).replace(/^import .*;\r?\n/gm, "");
    return import(`data:text/javascript;base64,${Buffer.from(prefix + stripTypeScriptTypes(source)).toString("base64")}`);
  };
  try {
    database.exec(`CREATE TABLE mesh_nodes (id TEXT PRIMARY KEY, owner_id TEXT, alias TEXT, enrolled_at TEXT, last_seen TEXT, revoked_at TEXT, privacy_json TEXT, short_quota_json TEXT, quota_json TEXT, quota_history_json TEXT, analyzer_version INTEGER, last_generated_at TEXT);
      CREATE TABLE mesh_sessions (node_id TEXT, session_id TEXT, snapshot_json TEXT, PRIMARY KEY(node_id, session_id));
      CREATE TABLE dashboard_preferences (owner_id TEXT, theme TEXT);`);
    const reset = new Date(Date.now() + 3 * 86400000).toISOString();
    const start = new Date(Date.parse(reset) - 7 * 86400000).toISOString();
    const now = new Date().toISOString();
    const instant = seconds => new Date(Date.parse(now) + seconds * 1000).toISOString();
    const quota = { startsAt: start, resetsAt: reset, usedPercent: 75, remainingPercent: 25, windowMinutes: 10080, observedAt: now,
      observations:[{observedAt:instant(-20),usedPercent:74},{observedAt:instant(-2),usedPercent:75}] };
    const insertNode = database.prepare("INSERT INTO mesh_nodes VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const [node, owner, revoked] of [["a", "owner", null], ["b", "other", null], ["c", "owner", now]]) insertNode.run(node, owner, node, start, now, revoked, "{}", null, JSON.stringify(quota), JSON.stringify([quota]), 10, now);
    const value = { timestamp: instant(-1), model: "gpt-6.1-sol", serviceTier: "default", usage: { inputTokens: 1000, outputTokens: 100 } };
    const insertSession = database.prepare("INSERT INTO mesh_sessions VALUES (?, ?, ?)");
    for (let i = 0; i < 501; i++) insertSession.run("a", String(i).padStart(4, "0"), JSON.stringify({ startedAt: "2020-01-01", title: "never-return-this-title", projectName:i<300?"Alpha":"Beta", ...(i<300?{projectGitHubUrl:"https://github.com/example/alpha"}:{}), calls: [{ ...value, timestamp: "2020-01-01T00:00:00Z" }, i === 0 ? {...value, timestamp:instant(-3)} : value], turns: [{ private: "omit" }] }));
    for(let i=0;i<501;i++) insertSession.run("a",String(i).padStart(4,"0")+"-old",JSON.stringify({startedAt:"2020-01-01",models:["old-model"],cwd:"old-project",calls:[{...value,timestamp:"2020-01-01T00:00:00Z"}],turns:[]}));
    for (const node of ["b", "c"]) insertSession.run(node, "excluded", JSON.stringify({ calls: [value] }));
    database.exec(await readFile(new URL("../drizzle/0005_wise_anthem.sql", import.meta.url), "utf8"));
    database.exec("ALTER TABLE mesh_nodes ADD last_payload_hash TEXT");
    database.exec(await readFile(new URL("../drizzle/0006_relational_usage.sql", import.meta.url), "utf8"));
    database.exec(await readFile(new URL("../drizzle/0008_keen_the_enforcers.sql", import.meta.url), "utf8"));
    database.exec(await readFile(new URL("../drizzle/0010_annual_recap_rollups.sql", import.meta.url), "utf8"));
    database.exec(await readFile(new URL("../drizzle/0012_project_usage.sql", import.meta.url), "utf8"));
    const prefix = `import { storageErrorResponse } from ${JSON.stringify(new URL("../lib/storage-health.mjs", import.meta.url).href)};\nimport { readSessionSlices, readFilters, migrateLegacySessions, StorageMigrationPending } from ${JSON.stringify(new URL("../lib/session-reader.ts", import.meta.url).href)};\nimport { normalizeQuotaPeriods, sameQuotaReset, matchesQuotaEtag } from ${JSON.stringify(new URL("../../public/quota-periods.js", import.meta.url).href)};\nconst db = () => globalThis[${JSON.stringify(globalsKey)}];\n`;
    const usage = await load("../lib/usage.ts", prefix);
    globalThis[`${globalsKey}Metadata`] = usage.quotaMetadataForOwner;
    globalThis[`${globalsKey}MetadataQuery`] = usage.quotaMetadataQuery;
    const route = await load("../app/api/page/route.ts", prefix + `
      import { conversationIndexStatements, selectConversationPage, needsConversationIndex, canPageConversations, conversationStatements, applyConversationPage } from ${JSON.stringify(new URL("../../src/storage/conversation-page.mjs", import.meta.url).href)};
      import { projectSubscriptionStatement, applyProjectSubscription, projectListStatement, applyProjectList, projectListQuery, readProjectList, readProjectSubscription } from ${JSON.stringify(new URL("../../src/storage/project-rollups.mjs", import.meta.url).href)};
      const waitUntil = () => {}, refreshProjectBacklog = () => {};
      import { DAY_MS } from ${JSON.stringify(new URL("../../src/storage/daily-rollups.mjs", import.meta.url).href)};
      import { readRecapRollups } from ${JSON.stringify(new URL("../lib/annual-recap-rollups.mjs", import.meta.url).href)};
      import { PRICING_CATALOG_VERSION } from ${JSON.stringify(new URL("../../public/pricing-catalog.js", import.meta.url).href)};
      import { createPageData, parsePageQuery, subscriptionCostsRequested } from ${JSON.stringify(new URL("../../public/page-data.js", import.meta.url).href)};
      import { requireViewer } from ${JSON.stringify(new URL("../lib/auth.ts", import.meta.url).href)};
      import { json } from ${JSON.stringify(new URL("../lib/mesh.ts", import.meta.url).href)};
      const quotaMetadataQuery = globalThis[${JSON.stringify(`${globalsKey}MetadataQuery`)}];
      const quotaMetadataForOwner = globalThis[${JSON.stringify(`${globalsKey}Metadata`)}];\n`);
    const request = (query, headers = {}) => new Request(`http://localhost/api/page?${new URLSearchParams({query:JSON.stringify(query)})}`, {headers:{"oai-authenticated-user-id":"owner","oai-authenticated-user-email":"owner@example.test",...headers}});
    assert.equal((await route.GET(new Request("http://localhost/api/page"))).status,401);
    const settings = await route.GET(request({view:"settings"}));
    assert.equal(settings.status,200);assert.equal((await settings.json()).sessions.length,0);assert.equal(sessionQueries,0);
    const catalogueResponse = await route.GET(request({view:"project-groups"}));
    assert.equal(catalogueResponse.status,200);
    const catalogue = await catalogueResponse.json();
    assert.equal(catalogue.pageData.projectCatalog.length,3);
    assert.ok(catalogue.pageData.projectCatalog.some(p=>p.key==='github:https://github.com/example/alpha'));
    assert.ok(catalogue.pageData.projectCatalog.some(p=>p.name==='old-project'));
    assert.ok(!JSON.stringify(catalogue).includes('excluded'));
    assert.equal(sessionQueries,0, 'Catalogue must not read or aggregate calls');
    const query={view:"overview",start,end:now};
    assert.equal((await route.GET(request(query))).status,503);
    assert.equal((await route.GET(request(query))).status,503);
    const response=await route.GET(request(query));assert.equal(response.status,200);
    const data=await response.json();assert.equal(data.pageData.totals.count,501);assert.equal(data.sessions.length,6);assert.equal(sessionQueries,2);assert.equal(materializedRows,1002);
    assert.equal(Object.keys(data.pageData.projectQuota.projects).length,2);
    assert.equal(data.pageData.projectQuota.projects['github:https://github.com/example/alpha'].delta,1);
    assert.equal(data.pageData.projectQuota.projects['github:https://github.com/example/alpha'].attributedPercent,1);
    assert.equal(data.pageData.projectQuota.projects['name:beta'].belowResolution,true);
    assert.equal(data.weeklyQuota.observations,undefined);
    assert.ok(data.sessions.every(s=>s.calls.length===0 && s.turns.length===0));
    const unchanged=await route.GET(request(query,{"If-None-Match":`W/${response.headers.get("etag")}`}));assert.equal(unchanged.status,304);assert.equal(sessionQueries,2);
    const grouped = await (await route.GET(request({...query,view:'projects',projectGroups:[{id:'all',name:'Both',members:['github:https://github.com/example/alpha','name:beta']}]}))).json();
    assert.deepEqual(Object.keys(grouped.pageData.projectQuota.projects),['group:all']);
    assert.equal(grouped.pageData.projectQuota.projects['group:all'].delta,1);
    const annualProjects = { view:'projects', start: new Date(Date.parse(now) - 365 * 86400000).toISOString(), end:now,
      billingDay:new Date(now).getUTCDate(), pricing:{asOf:now}, projectGroups:[{id:'all',name:'Both',members:['github:https://github.com/example/alpha','name:beta']}] };
    let before = sessionQueries;
    const annualResponse = await route.GET(request(annualProjects));
    assert.match(annualResponse.headers.get('server-timing'), /project-days.*subscription-days/);
    const annual = await annualResponse.json();
    const combinedReads = sessionQueries - before;
    before = sessionQueries;
    const projectsFirst = await (await route.GET(request({...annualProjects,projectSubscription:'omit'}))).json();
    assert.deepEqual(projectsFirst.pageData.projects, annual.pageData.projects);
    assert.deepEqual(projectsFirst.pageData.projectQuota, annual.pageData.projectQuota);
    assert.equal(projectsFirst.pageData.subscription, undefined);
    assert.equal(sessionQueries - before, combinedReads, 'Only the weekly quota needs session timestamps');
    before = sessionQueries;
    const beforeCosts = batchCalls;
    const deferred = await (await route.GET(request({...annualProjects,projectSubscription:'only'}))).json();
    assert.equal(batchCalls - beforeCosts, 1, 'One D1 round trip for subscription estimates');
    assert.deepEqual(deferred.pageData.subscription, annual.pageData.subscription);
    assert.ok(deferred.pageData.subscription.projects['group:all']);
    assert.equal(deferred.pageData.projects, undefined);
    assert.equal(sessionQueries - before, 0, 'Subscription reads no session snapshots');
    before = sessionQueries;
    const beforeCompact = batchCalls;
    const compact = await (await route.GET(request({...annualProjects,projectSubscription:'omit',includeProjectQuota:false}))).json();
    assert.equal(batchCalls - beforeCompact, 1, 'One D1 round trip for the initial project list');
    assert.deepEqual(compact.pageData.projects, annual.pageData.projects);
    assert.equal(sessionQueries, before, 'The list never materializes session snapshots');
    const beforeList = batchCalls;
    const listResponse = await route.GET(request({...query,view:"conversations",page:2,pageSize:20,conversationSubscription:true}));
    assert.match(listResponse.headers.get('server-timing'), /conversation-page.*20 rows/);
    assert.equal(batchCalls-beforeList,1);
    const list = await listResponse.json();
    assert.ok(list.sessions.every(row => row.subscription && row.id.startsWith('a:')));
    const beforeRanking = batchCalls;
    const ranked = await (await route.GET(request({...query,view:'conversations',sortKey:'subscription',page:2,pageSize:20,conversationSubscription:true}))).json();
    assert.equal(batchCalls-beforeRanking,2);
    assert.equal(ranked.pageData.total,501);
    assert.equal(ranked.sessions.length,20);
    assert.ok(ranked.sessions.every(row => row.subscription && row.id.startsWith('a:')));
    const searched = await (await route.GET(request({...query,view:'conversations',search:'alpha',sortKey:'title',page:2,pageSize:20,conversationSubscription:true}))).json();
    assert.equal(searched.pageData.total,300);
    assert.equal(searched.sessions.length,20);
    assert.deepEqual(searched.sessions[0].subscription,list.sessions[0].subscription);
    assert.equal(list.sessions.length,20);assert.equal(list.pageData.total,501);assert.equal(list.pageData.page,2);assert.ok(list.pageData.filters.models.includes("old-model"));
    const detail=await (await route.GET(request({...query,view:"detail",id:"a:0001"}))).json();assert.equal(detail.sessions.length,1);assert.equal(detail.sessions[0].calls.length,1);
    const pricingQuery={...query,view:'pricing',pricingCompact:true,model:value.model,search:'Alpha'};
    const pricingResponse=await route.GET(request(pricingQuery));
    const readCount = sessionQueries;
    const tag = pricingResponse.headers.get('etag');
    assert.ok(tag);
    assert.equal((await route.GET(request(pricingQuery,{'If-None-Match':tag}))).status,304);
    assert.equal(sessionQueries,readCount);
    assert.equal((await route.GET(request(pricingQuery,{'If-None-Match':tag,'oai-authenticated-user-id':'other'}))).status,200);
    assert.equal(pricingResponse.status,200);
    const pricing=await pricingResponse.json();
    assert.deepEqual(pricing.sessions,[]);
    assert.equal(pricing.pageData.pricingReport.api.totalCalls,300);
    assert.equal(pricing.pageData.pricingReport.credits.totalCalls,300);
    assert.deepEqual(pricing.pageData.pricingModels,[value.model]);
    assert.ok(!JSON.stringify(pricing).includes('never-return-this-title'));
    const emptyPricing=await (await route.GET(request({...query,view:'pricing',pricingCompact:true,search:'Alpha',usageThreshold:1000000000}))).json();
    assert.equal(emptyPricing.pageData.pricingReport.api.totalCalls,0);
    for(const id of ["b:excluded","c:excluded"]) {
      const blocked=await (await route.GET(request({...query,view:"detail",id}))).json();assert.equal(blocked.sessions.length,0);
    }
    assert.equal((await route.GET(request({view:"invalid"}))).status,400);
    // All-history reads must finish even when live quota/ingestion metadata
    // changes between batches, without caching them under a stale revision.
    onSessionRead = () => database.prepare("UPDATE mesh_nodes SET last_payload_hash=? WHERE id='a'").run(String(sessionQueries));
    const allResponse = await route.GET(request({view:'overview',start:'1970-01-01T00:00:00.000Z'}));
    assert.equal(allResponse.status,200);
    assert.equal(allResponse.headers.get('etag'),null);
    assert.equal(allResponse.headers.get('cache-control'),'private, no-store');
    const allData = await allResponse.json();
    assert.equal(allData.pageData.totals.count,1503);
    assert.equal(allData.pageData.matched,1002);
    assert.deepEqual(allData.pageData.projectQuota,data.pageData.projectQuota);
    onSessionRead = () => {};
    const year = new Date(now).getUTCFullYear();
    const recapResponse = await route.GET(request({view:"statistics", year}));
    assert.equal(recapResponse.status, 200);
    assert.match(recapResponse.headers.get("server-timing"), /desc="rebuilt"/);
    const recapData = await recapResponse.json();
    assert.deepEqual(recapData.sessions, []);
    assert.equal(recapData.pageData.recap.calls, 501);
    assert.equal(recapData.pageData.recap.conversations, 501);
    assert.equal(recapData.pageData.recap.usage.inputTokens, 501000);
    assert.deepEqual(recapData.pageData.recap.projects.map(project => project.calls), [300, 201]);
    assert.ok(!JSON.stringify(recapData).includes("never-return-this-title"));
    const beforeWarm = batchCalls;
    const warmRecap = await route.GET(request({view:"statistics", year}));
    assert.match(warmRecap.headers.get("server-timing"), /desc="ready"/);
    assert.equal(batchCalls - beforeWarm, 1, "The recap and its metadata share a single D1 snapshot");
    assert.deepEqual((await warmRecap.json()).pageData.recap, recapData.pageData.recap);
    const otherRecap = await route.GET(request({view:"statistics", year}, {"oai-authenticated-user-id":"other"}));
    assert.equal((await otherRecap.json()).pageData.recap.calls, 1);

    const recapState = await load("../app/api/statistics/seen/route.ts", prefix + `
      import { annualRecapRange } from ${JSON.stringify(new URL("../../public/annual-recap-data.js", import.meta.url).href)};
      import { requireViewer } from ${JSON.stringify(new URL("../lib/auth.ts", import.meta.url).href)};
      import { json } from ${JSON.stringify(new URL("../lib/mesh.ts", import.meta.url).href)};
    `);
    const stateUrl = `http://localhost/api/statistics/seen?year=${year}`;
    const stateRequest = (owner, method = "GET", origin = "http://localhost") => new Request(stateUrl, {
      method, headers: { origin, "oai-authenticated-user-id": owner, "oai-authenticated-user-email": "viewer@example.test" },
    });
    assert.equal((await recapState.GET(new Request(stateUrl))).status, 401);
    assert.deepEqual(await (await recapState.GET(stateRequest("owner"))).json(), { seen: false, available: true });
    assert.equal((await recapState.PUT(stateRequest("owner", "PUT", "https://other.example"))).status, 403);
    assert.deepEqual(await (await recapState.PUT(stateRequest("owner", "PUT"))).json(), { seen: true });
    assert.equal((await recapState.PUT(stateRequest("owner", "PUT"))).status, 200);
    assert.deepEqual(await (await recapState.GET(stateRequest("owner"))).json(), { seen: true });
    assert.deepEqual(await (await recapState.GET(stateRequest("other"))).json(), { seen: false, available: true });
    assert.deepEqual(await (await recapState.GET(stateRequest("no-sessions"))).json(), { seen: false, available: false });
    assert.equal(database.prepare("SELECT count(*) AS count FROM dashboard_annual_recap_views").get().count, 1);
    assert.equal((await recapState.DELETE(stateRequest("owner", "DELETE", "https://other.example"))).status, 403);
    assert.deepEqual(await (await recapState.DELETE(stateRequest("owner", "DELETE"))).json(), { seen: false });
    assert.deepEqual(await (await recapState.GET(stateRequest("owner"))).json(), { seen: false, available: true });

    // Date bounds must track edits and new snapshots, including malformed dates.
    database.prepare("UPDATE mesh_sessions SET snapshot_json=? WHERE node_id='a' AND session_id='0001'").run(JSON.stringify({calls:[{...value,timestamp:'2020-01-01'}, {...value,timestamp:'invalid'}]}));
    const indexed=database.prepare("SELECT first_call_day,last_call_day,invalid_call_dates FROM mesh_sessions WHERE node_id='a' AND session_id='0001'").get();
    assert.equal(indexed.first_call_day,indexed.last_call_day);assert.equal(indexed.invalid_call_dates,1);
    const updated=await (await route.GET(request({...query,view:'detail',id:'a:0001'}))).json();assert.equal(updated.sessions.length,0);
    database.prepare("INSERT INTO mesh_sessions(node_id,session_id,snapshot_json) VALUES('a','new',?)").run(JSON.stringify({calls:[value]}));
    assert.equal(database.prepare("SELECT invalid_call_dates FROM mesh_sessions WHERE session_id='new'").get().invalid_call_dates,0);
    const plan=database.prepare("EXPLAIN QUERY PLAN SELECT session_id FROM mesh_sessions WHERE node_id=? AND last_call_day>=julianday(?) AND first_call_day<=julianday(?)").all('a',start,now);
    assert.ok(plan.some(row=>row.detail.includes('USING INDEX mesh_sessions_node_call_range')));
    const billingStart = new Date(start);
    billingStart.setUTCHours(0,0,0,0);
    const metered = { ...quota, startsAt:billingStart.toISOString(), planType:"pro",
      resetsAt:new Date(+billingStart + 7 * 86400000).toISOString() };
    database.prepare("UPDATE mesh_nodes SET quota_json=?, quota_history_json=? WHERE id='a'").run(JSON.stringify(metered), JSON.stringify([metered]));
    const subscriptionQuery = {view:"projects", start:instant(-10), end:instant(-2), billingDay:billingStart.getUTCDate(), billingTimeZone:"UTC"};
    const measured = await route.GET(request(subscriptionQuery));
    assert.equal(measured.status,200);
    const subscription = (await measured.json()).pageData.subscription;
    // The selection contains one of the 501 equal-sized calls in the cycle.
    assert.equal(subscription.projects["github:https://github.com/example/alpha"].shares.pro,1 / 501);
    assert.equal(subscription.projects["github:https://github.com/example/alpha"].provisional,true);
    const conversations = await route.GET(request({...subscriptionQuery, view:"conversations",
      conversationSubscription:true, model:value.model}));
    assert.equal(conversations.status,200);
    const conversation = (await conversations.json()).sessions.find(row => row.id === "a:0000");
    assert.equal(conversation.subscription.shares.pro,1 / 501);
    database.prepare("UPDATE mesh_nodes SET quota_history_json='broken-history', quota_json='broken-quota' WHERE id='a'").run();
    const resilient=await route.GET(request({...query,view:'projects'}));
    assert.equal(resilient.status,200,'Projects must not depend on parsing quota data');
    const available=await resilient.json();
    assert.ok(available.pageData.projects.length>0);
    assert.equal(available.pageData.projectQuota,null);
    assert.ok(available.pageData.subscription.projects["github:https://github.com/example/alpha"].shares.unknown > 0);

  } finally {
    database.close();
    delete globalThis[globalsKey];
    delete globalThis[`${globalsKey}Metadata`];
    delete globalThis[`${globalsKey}MetadataQuery`];
  }
});
