import assert from 'node:assert/strict';
import test from 'node:test';
import { openSqlite } from '../src/storage/sqlite.mjs';
import { LocalRepository } from '../src/storage/local-repository.mjs';
import { readSessionSlices } from '../src/storage/relational-reader.mjs';
import { createPageData } from '../public/page-data.js';
import { apiCostOfCalls, mergeApiPricing } from '../public/api-pricing.js';
import { codexCreditsOfCalls } from '../public/usage-pricing.js';
import { pricingDiagnostics, pricingDiagnosticsMarkup } from '../public/pricing-ui.js';

function closeEnough(actual, expected, location = 'report') {
  if (typeof expected === 'number') {
    assert.ok(Math.abs(actual - expected) <= Math.max(1,Math.abs(expected))*1e-10, `${location}: ${actual} != ${expected}`);
  } else if (expected && typeof expected === 'object') {
    assert.deepEqual(Object.keys(actual).sort(),Object.keys(expected).sort(),location);
    for (const key of Object.keys(expected)) closeEnough(actual[key],expected[key],`${location}.${key}`);
  } else assert.equal(actual,expected,location);
}

test('compact SQL pricing reports match every raw accounting field without transferring calls or turns', async () => {
  const database = openSqlite();
  try {
    const repository = new LocalRepository(database);
    const calls = [];
    for (const model of ['gpt-6.1-sol','gpt-6-astra','unknown']) {
      for (const tier of ['standard','fast','ultrafast','batch','flex','unsupported']) {
        for (const inputTokens of [10000,300000]) {
          for (let i=0;i<20;i++) calls.push({
            timestamp:`2026-10-${i%2 ? '08' : '09'}T12:00:${String(i).padStart(2,'0')}Z`,
            model,effort:i%2 ? 'high' : 'low',serviceTier:tier,
            usage:{inputTokens,cachedInputTokens:5000,...(i%2 ? {cacheWriteInputTokens:200} : {}),outputTokens:20+i,totalTokens:inputTokens+20+i},
          });
        }
      }
    }
    calls.push(...[-1,100].map(inputTokens=>({timestamp:'2026-10-09T12:00:00Z',model:'gpt-6.1-sol',usage:{inputTokens,cachedInputTokens:200,outputTokens:1}})));
    repository.saveUsage({generatedAt:'2026-10-10T00:00:00Z',sessions:[{
      id:'pricing-fixture',title:'Private fixture title',projectName:'Project name',
      models:['gpt-6.1-sol','gpt-6-astra','unknown'],startedAt:'2026-10-08',calls,
      turns:[{id:'turn',startedAt:'2026-10-09T12:00:00Z',model:'gpt-6.1-sol',durationMs:1000}],
    }]},'fixture','2026-10-10T00:00:00Z');
    for (const mode of ['historical','current','custom']) {
      const pricing = mergeApiPricing({schemaVersion:2,mode,asOf:'2026-12-10'});
      const query = {view:'pricing',pricingCompact:true,start:'2026-10-08',end:'2026-10-10',pricing};
      const builder = createPageData(repository.metadata(),query);
      const overview = createPageData(repository.metadata(),{...query,view:'overview',start:'1970-01-01',end:null});
      let transferredCalls = 0;
      await readSessionSlices(database,'local',query.start,query.end,false,null,row=>{
        const session = JSON.parse(row.snapshot_json);
        transferredCalls += session.calls.length;
        assert.deepEqual(session.turns,[]);
        builder.add(session);
        overview.add(session);
      },false,{aggregate:true,includeTurns:false,rollups:false});
      assert.ok(transferredCalls < calls.length / 2);
      const result = builder.finish();
      assert.deepEqual(result.sessions,[]);
      assert.ok(!JSON.stringify(result).includes('Private fixture title'));
      const report = result.pageData.pricingReport;
      closeEnough(report.api,apiCostOfCalls(calls,pricing),'api');
      closeEnough(report.credits,codexCreditsOfCalls(calls),'credits');
      assert.deepEqual(report.diagnostics,pricingDiagnostics(calls,pricing));
      assert.deepEqual(result.pageData.pricingModels,['gpt-6-astra','gpt-6.1-sol','unknown']);
      assert.ok(result.pageData.pricingEfforts.some(call=>call.model==='gpt-6.1-sol' && call.effort==='high'));
      const inline = overview.finish().pageData;
      assert.deepEqual(inline.pricingModels,result.pageData.pricingModels);
      assert.deepEqual(inline.pricingEfforts,result.pageData.pricingEfforts);
      closeEnough(inline.pricingReport.api,report.api,'overview API');
      closeEnough(inline.pricingReport.credits,report.credits,'overview credits');
      assert.deepEqual(inline.pricingReport.diagnostics,report.diagnostics);
      assert.deepEqual(inline.pricingReport.selection,{start:'1970-01-01T00:00:00.000Z',end:null});
      const selection = [];
      selection.pricingReport = report;
      const t = key=>key;
      assert.equal(pricingDiagnosticsMarkup(t,selection,pricing),pricingDiagnosticsMarkup(t,calls,pricing));
    }
  } finally { database.close(); }
});
