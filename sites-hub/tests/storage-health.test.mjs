import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';
import {retryStorageRead,resilientDatabase,storageErrorResponse} from '../lib/storage-health.mjs';

test('temporary D1 reads recover with bounded retries and sanitized references',async()=>{
  let attempts=0;const logs=[];
  assert.equal(await retryStorageRead(async()=>{
    if (++attempts<3) throw new Error('D1_ERROR: internal error; reference = abc123 secret-title');
    return 42;
  },{sleep:async()=>{},logger:{error:(...args)=>logs.push(args)}}),42);
  assert.equal(attempts,3);assert.equal(logs.length,2);
  assert.ok(JSON.stringify(logs).includes('abc123'));assert.ok(!JSON.stringify(logs).includes('secret-title'));
  attempts=0;
  await assert.rejects(retryStorageRead(async()=>{attempts++;throw new Error('no such table');},
    {logger:{error(){}},sleep:async()=>{}}),/no such table/);
  assert.equal(attempts,1);
});

test('database batches unwrap statements and never replay ingestion writes',async()=>{
  let reads=0,writes=0;
  const raw={prepare:sql=>({sql,bind(){return this;},all:async()=>({results:[]})}),
    batch:async statements=>{
      assert.ok(statements.every(statement=>statement.sql));
      if(statements.every(statement=>statement.sql.startsWith('SELECT'))) {
        reads++;if(reads===1) throw new Error('D1_ERROR: internal error; reference = bounded');
        return [];
      }
      writes++;throw new Error('D1_ERROR: internal error; reference = once');
    }};
  const db=resilientDatabase(raw);
  await db.batch([db.prepare('SELECT 1').bind()]);assert.equal(reads,2);
  await assert.rejects(db.batch([db.prepare('UPDATE mesh_nodes SET last_sequence=2').bind()]),/internal error/);
  assert.equal(writes,1);
});

test('D1 failure responses have a retry code and request ID without raw data',async()=>{
  const result=storageErrorResponse(new Error('D1_ERROR: internal error; reference = safe private-data'),'/api/page');
  assert.equal(result.status,503);assert.equal(result.headers.get('retry-after'),'1');
  const data=await result.json();assert.equal(data.code,'storage_unavailable');assert.ok(data.requestId);
  assert.ok(!JSON.stringify(data).includes('private-data'));
});

test('preferences recover transient reads and report failed writes as storage errors', async () => {
  const key = `preferencesTest${process.pid}`;
  let reads = 0, writes = 0;
  let failReads = 2;
  let writeError = null;
  const raw = { prepare() { return { bind(owner) {
    assert.equal(owner, 'owner');
    return {
      first: async () => {
        reads++;
        if (failReads-- > 0) throw new Error('D1_ERROR: internal error; reference = prefs private-text');
        return { theme: 'violet' };
      },
      run: async () => { writes++; if (writeError) throw writeError; },
    };
  } }; } };
  globalThis[key] = resilientDatabase(raw);
  const source = (await readFile(new URL('../app/api/preferences/route.ts', import.meta.url), 'utf8'))
    .replace(/^import .*;\r?\n/gm, '');
  const prefix = `import {requireViewer} from ${JSON.stringify(new URL('../lib/auth.ts', import.meta.url).href)};
    import {json,MeshRequestError,readJsonBody} from ${JSON.stringify(new URL('../lib/mesh.ts', import.meta.url).href)};
    import {storageErrorResponse} from ${JSON.stringify(new URL('../lib/storage-health.mjs', import.meta.url).href)};
    const db=()=>globalThis[${JSON.stringify(key)}];\n`;
  const route = await import(`data:text/javascript;base64,${Buffer.from(prefix + stripTypeScriptTypes(source)).toString('base64')}`);
  const headers = {'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'};
  const request = body => new Request('https://fixture.invalid/api/preferences', body === undefined ? {headers} : {
    method:'PUT', headers:{...headers,origin:'https://fixture.invalid','Content-Type':'application/json'},body,
  });
  try {
    const recovered = await route.GET(request());
    assert.equal(recovered.status, 200);
    assert.equal(reads, 3);
    assert.deepEqual(await recovered.json(), {theme:'violet'});
    failReads = 10;
    const unavailable = await route.GET(request());
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.headers.get('retry-after'), '1');
    const details = await unavailable.json();
    assert.equal(details.code, 'storage_unavailable');
    assert.ok(details.requestId);
    assert.ok(!JSON.stringify(details).includes('private-text'));
    writeError = new Error('D1_ERROR: internal error; reference = prefs private-text');
    const failed = await route.PUT(request(JSON.stringify({theme:'blue'})));
    assert.equal(failed.status, 503);
    assert.equal((await failed.json()).code, 'storage_unavailable');
    assert.equal(writes, 1, 'Writes are not replayed after an uncertain result');
    writeError = new Error('Unexpected database failure');
    assert.equal((await route.PUT(request(JSON.stringify({theme:'blue'})))).status, 500);
    for (const body of ['null', '{"theme":"removed"}', '{broken']) {
      assert.equal((await route.PUT(request(body))).status, 400);
    }
    writeError = null;
    assert.equal((await route.PUT(request(JSON.stringify({theme:'blue'})))).status, 200);
    assert.equal(writes, 3);
    assert.equal((await route.GET(new Request('https://fixture.invalid/api/preferences'))).status, 401);
  } finally { delete globalThis[key]; }
});
