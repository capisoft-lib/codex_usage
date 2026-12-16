import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readSessionSlices, readQuotaCalls, readQuotaCalibration, readQuotaSamples } from "../../src/storage/relational-reader.mjs";
import { readRecapRollups } from "../lib/annual-recap-rollups.mjs";
import { conversationStatements, applyConversationPage, selectConversationPage } from '../../src/storage/conversation-page.mjs';
import { createPageData } from '../../public/page-data.js';
import { refreshProjectDays, readProjectList, readProjectSubscription } from '../../src/storage/project-rollups.mjs';
import { createAnnualRecap } from "../../public/annual-recap-data.js";

test("real workerd D1 supports relational migrations, atomic ingest and grouped reads", async () => {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("ok"); } }',
      compatibilityDate: "2026-08-01",
      d1Databases: ["DB"],
    }),
  );
  try {
    const db = await mf.getD1Database("DB");
    const directory = new URL("../drizzle/", import.meta.url);
    for (const file of (await readdir(directory))
      .filter((name) => name.endsWith(".sql"))
      .sort()) {
      const sql = await readFile(new URL(file, directory), "utf8");
      await db.batch(
        sql
          .split("--> statement-breakpoint")
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => db.prepare(s)),
      );
    }
    await db
      .prepare(
        `INSERT INTO mesh_nodes(id,owner_id,alias,public_key,fingerprint,enrolled_at,privacy_json) VALUES('n','owner','PC','key','fp','2026-01-01','{}')`,
      )
      .run();
    const call = {
      timestamp: "2026-09-10T00:00:00Z",
      model: "gpt-5.6-sol",
      usage: {
        inputTokens: 1000,
        cachedInputTokens: 900,
        outputTokens: 10,
        totalTokens: 1010,
      },
    };
    const session = {
      id: "s",
      models: ["gpt-5.6-sol"],
      calls: Array.from({ length: 1000 }, () => call),
      turns: [],
    };
    const insert = () =>
      db
        .prepare(
          `INSERT INTO mesh_sessions(node_id,session_id,snapshot_json) VALUES('n','s',?)
      ON CONFLICT(node_id,session_id) DO UPDATE SET snapshot_json=excluded.snapshot_json`,
        )
        .bind(JSON.stringify(session));
    await insert().run();
    assert.equal(
      (await db.prepare("SELECT COUNT(*) n FROM usage_calls").first()).n,
      1000,
    );
    const projects = async pending => {
      const builder = createPageData({}, {view:'projects',start:'2026-01-01',billingTimeZone:'Europe/Paris'}, new Date('2026-12-01'));
      assert.equal(await readProjectList(db,'owner',builder),pending);
      await readProjectSubscription(db,'owner',builder);
      const page = builder.finish().pageData;
      assert.equal(page.subscription.projects['no-project'].shares.unknown,1);
      assert.equal(page.totals.count,session.calls.length);
      assert.equal(page.matched,1);
    };
    await projects(true);
    assert.equal((await refreshProjectDays(db,{node:'n'}).run()).meta.changes,1);
    assert.equal((await refreshProjectDays(db,{owner:'owner'}).run()).meta.changes,0);
    await projects(false);
    for (const options of [{}, {sortKey:'cost'}, {sortKey:'subscription'}, {sortKey:'subscription',search:'Conversation'}, {sortKey:'calls',usageThreshold:500}, {sortKey:'title',search:'Conversation'}]) {
      const builder = createPageData({}, {view:'conversations',start:'2026-01-01',billingTimeZone:'Europe/Paris',
        conversationSubscription:true,model:call.model,...options},new Date('2026-12-01'));
      const nodes = new Map([['n',{alias:'PC'}]]);
      const selection = await selectConversationPage(db,'owner',builder,nodes);
      const results = await db.batch(conversationStatements(db,'owner',builder,selection));
      applyConversationPage(builder,results,nodes,false,selection);
      const page = builder.finish();
      assert.equal(page.sessions.length,1);
      assert.equal(page.sessions[0].modelCalls,1000);
      assert.equal(page.sessions[0].subscription.shares.unknown,1);
    }
    const rows = [];
    await readSessionSlices(
      db,
      "owner",
      "2026-09-10",
      "2026-09-11",
      false,
      null,
      (row) => rows.push(JSON.parse(row.snapshot_json)),
      false,
      { aggregate: true },
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].calls.length, 1);
    assert.equal(rows[0].calls[0]._count, 1000);
    session.calls.push({ ...call, timestamp: "2026-09-10T01:00:00Z" });
    const update = await insert().run();
    await projects(true);
    assert.equal((await refreshProjectDays(db,{owner:'owner'}).run()).meta.changes,1);
    await projects(false);
    // An appended event must not rewrite the 1000 unchanged relational rows.
    assert.ok(update.meta.rows_written < 50, JSON.stringify(update.meta));
    assert.equal(
      (await db.prepare("SELECT COUNT(*) n FROM usage_calls").first()).n,
      1001,
    );
    await assert.rejects(
      db.batch([
        db.prepare("DELETE FROM mesh_sessions WHERE node_id='n'"),
        db.prepare(
          "INSERT INTO usage_calls(node_id,session_id,ordinal,model,service_tier) VALUES('missing','missing',0,'unknown','default')",
        ),
      ]),
    );
    assert.equal(
      (await db.prepare("SELECT COUNT(*) n FROM usage_calls").first()).n,
      1001,
    );
    await db.prepare("INSERT INTO mesh_sessions(node_id,session_id,snapshot_json,relational_version) VALUES('n','old',?,2)").bind(JSON.stringify({calls:Array.from({length:1000},()=>({...call,timestamp:'2025-06-10T12:00:00Z'})),turns:[]})).run();
    const historical=[];
    await readSessionSlices(db,'owner','2025-01-01','2026-09-16',false,null,row=>historical.push(JSON.parse(row.snapshot_json)),false,{aggregate:true});
    // Other fixture months become cache-eligible as the real calendar advances.
    // Assert the historical session under test rather than a time-dependent total.
    assert.equal((await db.prepare("SELECT COUNT(*) n FROM usage_daily_rollups WHERE session_id='old'").first()).n,1);
    assert.equal(historical.reduce((sum,s)=>sum+s.calls.reduce((n,c)=>n+c._count,0),0),2001);
    assert.equal((await db.prepare("SELECT dirty FROM usage_rollup_days WHERE session_id='old'").first()).dirty,0);
    const quotaCalls=[];
    await readQuotaCalls(db,'owner','2026-09-01','2026-09-16',(call,node)=>quotaCalls.push({call,node}));
    assert.equal(quotaCalls.length,1001);
    assert.ok(quotaCalls.every(({call,node})=>node==='n' && call.model==='gpt-5.6-sol'));
    const calibration=[];
    await readQuotaCalibration(db,'owner',[{start:Date.parse('2026-09-01'),end:Date.parse('2026-09-16')}],'n',(call)=>calibration.push(call));
    assert.equal(calibration.reduce((n,c)=>n+c.usage.inputTokens,0),1001000);
    const samples=[];
    await readQuotaSamples(db,'owner',Date.parse('2026-09-01'),Date.parse('2026-09-16'),Date.parse('2026-09-16T00:37:00Z'),'n',call=>samples.push(call));
    assert.equal(samples.length,2,'Exact EMA hours retain separate event groups');
    assert.equal(samples.reduce((n,c)=>n+c.usage.inputTokens,0),1001000);

    const first = Date.parse("2025-01-01");
    const last = Date.parse("2026-09-16");
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM usage_recap_days").first()).n, 0);
    assert.equal((await readRecapRollups(db, "owner", first, last)).rebuilt, true);
    const prepared = await readRecapRollups(db, "owner", first, last);
    assert.equal(prepared.rebuilt, false);
    const cached = [...prepared.sessions];
    for (const year of [2025, 2026]) {
      const start = Date.UTC(year, 0, 1);
      const end = Date.UTC(year + 1, 0, 1) - 1;
      const expected = createAnnualRecap(year, { start, end }, "Unknown", []);
      const actual = createAnnualRecap(year, { start, end }, "Unknown", []);
      await readSessionSlices(db, "owner", new Date(start).toISOString(), new Date(end).toISOString(), false, null, row => {
        expected.add({ ...JSON.parse(row.snapshot_json), nodeId: row.node_id });
      }, false, { recap: true });
      for (const row of cached) actual.add(row);
      assert.deepEqual(actual.finish(), expected.finish());
    }
    assert.deepEqual([...(await readRecapRollups(db, "another-owner", first, last)).sessions], []);
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM usage_recap_days").first()).n, 2);

    // A late correction moves the only historic session's calls to another UTC
    // day. The newer day's clean rows remain intact, and no stale rows survive.
    const correctHistory = db.prepare("UPDATE usage_calls SET timestamp_ms=?,model=? WHERE session_id='old'");
    await correctHistory.bind(Date.parse("2025-06-11T12:00:00Z"), "fixed-model").run();
    assert.deepEqual((await db.prepare("SELECT day_ms,dirty FROM usage_recap_days ORDER BY day_ms").all()).results, [
      { day_ms: Date.parse("2025-06-10"), dirty: 1 },
      { day_ms: Date.parse("2026-09-10"), dirty: 0 },
    ]);
    const repaired = await readRecapRollups(db, "owner", first, last);
    assert.equal(repaired.rebuilt, true);
    const corrected = [...repaired.sessions];
    assert.equal(corrected.find(s => s.sourceSessionId === "old").calls[0].timestamp, "2025-06-11T00:00:00.000Z");
    assert.equal(corrected.find(s => s.sourceSessionId === "old").calls[0].model, "fixed-model");
    await db.prepare("DELETE FROM mesh_sessions WHERE session_id='old'").run();
    assert.deepEqual([...(await readRecapRollups(db, "owner", first, last)).sessions].map(s => s.sourceSessionId), ["s"]);
    await db.prepare("UPDATE mesh_nodes SET revoked_at='2026-09-16' WHERE id='n'").run();
    assert.deepEqual([...(await readRecapRollups(db, "owner", first, last)).sessions], []);
  } finally {
    await mf.dispose();
  }
});
