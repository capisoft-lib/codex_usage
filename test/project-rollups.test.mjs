import test from 'node:test';
import assert from 'node:assert/strict';
import { openSqlite } from '../src/storage/sqlite.mjs';
import { LocalRepository } from '../src/storage/local-repository.mjs';
import { readProjectList, readProjectSubscription, refreshProjectDays } from '../src/storage/project-rollups.mjs';
import { createPageData } from '../public/page-data.js';

test('daily project totals match raw events across billing cuts, custom tariffs and late edits', async () => {
  const db = openSqlite(), repo = new LocalRepository(db);
  const now = new Date('2026-12-16T20:00:00Z');
  const call = (timestamp, usage = {}, serviceTier = 'default') => ({
    timestamp, model:'gpt-6.3-astra', effort:'high', serviceTier,
    usage:{inputTokens:150000,cachedInputTokens:20,outputTokens:20,totalTokens:0,...usage},
  });
  const calls = [
    call('2026-10-24T21:59:59.999Z'), call('2026-10-24T22:00:00Z'),
    call('2026-10-25T01:00:00Z'), call('2026-10-25T23:00:00Z'),
    call('2026-11-24T22:59:59.999Z'), call('2026-11-24T23:00:00Z'),
    call('2026-12-11T00:00:00Z'), call('2026-12-12T10:00:00Z'),
    call('2026-12-12T12:00:00Z',{totalTokens:7}),
    call('2026-12-12T15:00:00Z',{inputTokens:300000,cacheWriteInputTokens:150},'fast'),
    call('2026-12-12T16:00:00Z',{cachedInputTokens:160000}),
    call('2026-12-13T23:20:00Z'),call('2026-12-13T23:20:00.001Z'),
  ];
  const sessions = [
    {id:'a',cwd:'/alpha',models:['gpt-6.3-astra'],calls},
    {id:'b',cwd:'/alpha',calls:[calls[7],calls[8]]},
    {id:'c',cwd:'/beta',calls:[calls[0],calls[3],calls[5],calls[8]]},
    {id:'d',cwd:'/gamma',calls:[calls[2],calls[4],calls[7],calls[12]]},
  ];
  const metadata = {weeklyQuota:{planType:'pro',observedAt:now.toISOString()},
    weeklyQuotaHistory:[{planType:'prolite',observedAt:'2026-10-24T12:00:00Z'}]};
  const normalize = value => JSON.parse(JSON.stringify(value,(_,v) => typeof v==='number' ? Number(v.toPrecision(11)) : v));
  try {
    repo.saveUsage({sessions,generatedAt:now.toISOString()},'a',now.toISOString());
    const refresh = async () => (await refreshProjectDays(db,{owner:'local'}).run()).meta.changes;
    assert.equal(await refresh(),0);
    async function compare(mode, pending = false) {
      const q = {view:'projects',billingDay:25,billingTimeZone:'Europe/Paris',
        start:'2026-10-24T22:00:00Z',end:'2026-12-13T23:20:00Z',
        projectGroups:[{id:'one',name:'Group',members:['name:alpha','name:beta']}],
        pricing:{schemaVersion:2,mode,asOf:now.toISOString(),
          effortOverrides:{'gpt-6.3-astra::high':{input:3,cached:1,output:12}}}};
      const ref = createPageData(metadata,q,now), fast = createPageData(metadata,q,now);
      for (const session of sessions) {
        ref.add(session);
        ref.addSubscription(session);
      }
      assert.equal(await readProjectList(db,'local',fast),pending);
      await readProjectSubscription(db,'local',fast);
      assert.deepEqual(normalize(fast.finish().pageData),normalize(ref.finish().pageData));
    }
    for (const mode of ['current','custom','historical']) await compare(mode);
    calls.push(call('2026-12-12T14:00:00Z'));
    repo.writeSession('local',sessions[0]);
    await compare('historical',true);
    assert.equal(await refresh(),1);
    await compare('historical');
    db.raw.exec("DELETE FROM mesh_sessions WHERE session_id='d'");
    sessions.pop();
    await compare('current');
  } finally { db.close(); }
});
