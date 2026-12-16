import test from 'node:test';
import assert from 'node:assert/strict';
import { openSqlite } from '../src/storage/sqlite.mjs';
import { LocalRepository } from '../src/storage/local-repository.mjs';
import { createPageData } from '../public/page-data.js';
import { conversationStatements, applyConversationPage, selectConversationPage } from '../src/storage/conversation-page.mjs';

test('paged conversations match full history for every table sort, filter and billing boundary', async () => {
  const db = openSqlite(), repo = new LocalRepository(db), nodes = new Map();
  const now = new Date('2026-12-16T18:00:00Z');
  const times = ['2026-10-24T21:59:59.999Z','2026-10-24T22:00:00Z','2026-10-25T00:00:00Z',
    '2026-11-24T22:59:59.999Z','2026-11-24T23:00:00Z','2026-12-12T10:00:00Z','2026-12-13T10:00:00Z'];
  const sessions = Array.from({length:17},(_,i) => {
    const calls = times.map((timestamp,k) => ({
      timestamp,model:(i+k)%2 ? 'gpt-5' : 'gpt-5-mini',effort:'high',serviceTier:'default',
      usage:{inputTokens:1000+i,cachedInputTokens:i,outputTokens:k+2,totalTokens:k===3?0:1002+k+i},
    }));
    return {id:String(i).padStart(3,'0'), title:i%2 ? 'Été '+i : 'Winter '+i, cwd:i%3 ? '/one' : '/two',
      models:['gpt-5','gpt-5-mini'],calls,turns:calls.map(c=>({id:c.timestamp,startedAt:c.timestamp,model:c.model,durationMs:1200}))};
  });
  const metadata = {weeklyQuota:{planType:'pro',observedAt:now.toISOString()},
    weeklyQuotaHistory:[{planType:'prolite',observedAt:times[0]}]};
  const base = {view:'conversations',conversationSubscription:true,billingTimeZone:'Europe/Paris',billingDay:25,
    start:times[1],end:times[5],pageSize:4,page:2,locale:'fr',pricing:{schemaVersion:2,mode:'historical',asOf:now.toISOString()}};
  const normalize = value => JSON.parse(JSON.stringify(value,(_,v) => typeof v==='number' ? Number(v.toPrecision(11)) : v));
  try {
    repo.saveUsage({sessions,generatedAt:now.toISOString()},'a',now.toISOString());
    async function check(options) {
      const q = {...base,...options}, slow = createPageData(metadata,q,now), fast = createPageData(metadata,q,now);
      for (const session of sessions) { slow.add(session); slow.addSubscription(session); }
      const selected = await selectConversationPage(db,'local',fast,nodes,true);
      const statements = conversationStatements(db,'local',fast,selected);
      const results = await Promise.all(statements.map(s=>s.all()));
      assert.ok(results[0].results.length<=q.pageSize);
      applyConversationPage(fast,results,nodes,true,selected);
      assert.deepEqual(normalize(fast.finish()),normalize(slow.finish()), JSON.stringify(options));
    }
    for (const sortKey of ['lastCall','tokens','calls','title','node','project','model','cost']) {
      await check({sortKey});
      await check({sortKey,sortDirection:'asc',model:'gpt-5',page:999});
    }
    await check({search:'ete',sortKey:'title'});
    await check({sortKey:'cost',folders:['/one']});
    await check({search:'high',sortKey:'tokens',usageThreshold:5030});
    await check({folders:['/one'],usageThreshold:5030});
    await check({projectFilter:'name:two'});
    await check({search:'missing',page:10});
    await check({model:'missing',page:3});
    await check({conversationSubscription:false});
    await check({start:null,end:null,billingTimeZone:'UTC'});
    sessions[0].calls[3].usage.totalTokens = 9000000;
    repo.writeSession('local',sessions[0]);
    await check({sortKey:'tokens',page:1});
  } finally { db.close(); }
});
