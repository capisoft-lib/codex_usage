import { storageErrorResponse } from '../../../lib/storage-health.mjs';
import { readSessionSlices, readFilters, StorageMigrationPending } from '../../../lib/session-reader';
import { requireViewer } from '../../../lib/auth';
import { json } from '../../../lib/mesh';
import { db } from '../../../lib/db';
import { DAY_MS } from '../../../../src/storage/daily-rollups.mjs';
import { readRecapRollups } from '../../../lib/annual-recap-rollups.mjs';
import { quotaMetadataForOwner, quotaMetadataQuery } from '../../../lib/usage';
import { PRICING_CATALOG_VERSION } from '../../../public/dashboard/pricing-catalog.js';
import { createPageData, parsePageQuery, subscriptionCostsRequested } from '../../../public/dashboard/page-data.js';
import { matchesQuotaEtag } from '../../../public/dashboard/quota-periods.js';

export async function GET(request: Request) {
  try {
    const owner = requireViewer(request).id;
    const params = new URL(request.url).searchParams;
    if ((params.get('source') || 'centralized') !== 'centralized') return json({error:'Source invalide.'},400);
    const raw = params.get('query') || '';
    if (raw.length > 64000) return json({error:'Requête trop longue.'},400);
    let parsed;
    try { parsed=JSON.parse(raw); } catch { return json({error:'Filtres invalides.'},400); }
    const now = new Date();
    const statistics = parsed?.view === 'statistics';
    let recapSnapshot = null;
    let recapTiming = null;
    if (statistics) {
      let range;
      try { range = parsePageQuery(parsed, now); } catch { return json({error:'Filtres invalides.'},400); }
      const start = performance.now();
      try {
        const database = db();
        const query = quotaMetadataQuery(database, owner, true, false, false);
        const legacy = database.prepare(`SELECT 1 FROM mesh_sessions s JOIN mesh_nodes n ON n.id=s.node_id
          WHERE s.relational_version=0 AND n.owner_id=? AND n.revoked_at IS NULL LIMIT 1`).bind(owner);
        // The metadata and daily totals come from the same D1 snapshot, so
        // ready recaps need neither an earlier migration probe nor a revision reread.
        const snapshot = await readRecapRollups(database, owner, range.start, range.end + 1 - DAY_MS, [legacy, ...query.statements]);
        if (snapshot) {
          const [pending, ...metadata] = snapshot.extraResults;
          if (!pending.results.length) recapSnapshot = { ...snapshot, metadata: await query.finish(metadata) };
        }
      } catch {
        console.warn('dashboard.statistics', { reason: 'recap_rollups_unavailable' });
      }
      const status = recapSnapshot ? (recapSnapshot.rebuilt ? 'rebuilt' : 'ready') : 'fallback';
      recapTiming = `recap-rollups;dur=${Math.round(performance.now()-start)};desc="${status}"`;
    }
    const needsSubscription = subscriptionCostsRequested(parsed);
    const projectView = ['overview','projects'].includes(parsed?.view);
    const quotaHistory = projectView || needsSubscription;
    const fullHistory = quotaHistory && (parsed.start == null || Date.parse(parsed.start) === 0);
    const metadata = recapSnapshot?.metadata ?? await quotaMetadataForOwner(owner, statistics || fullHistory, quotaHistory, quotaHistory);
    let builder;
    try { builder = createPageData(metadata, raw, now); } catch { return json({error:'Filtres invalides.'},400); }
    if (builder.query.view === 'project-groups') {
      // Read only identity fields in one owner-scoped snapshot; no call history,
      // rollup warming or revision retry is needed for an editable catalogue.
      const catalogue = await db().prepare(`SELECT s.node_id AS nodeId, s.session_id AS sourceSessionId,
        json_extract(s.snapshot_json,'$.cwd') AS cwd,
        json_extract(s.snapshot_json,'$.projectName') AS projectName,
        json_extract(s.snapshot_json,'$.projectGitHubUrl') AS projectGitHubUrl
        FROM mesh_sessions s JOIN mesh_nodes n ON n.id=s.node_id
        WHERE n.owner_id=? AND n.revoked_at IS NULL`).bind(owner).all();
      for (const row of catalogue.results || []) builder.add(row);
      return Response.json(builder.finish(), { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const q = builder.query;
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([owner, metadata.revision, raw, builder.weekly, builder.billingCycleStart, q.pricingCompact ? PRICING_CATALOG_VERSION : null, q.view === 'statistics' ? q.end : null])));
    const etag = `"${Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('')}"`;
    const headers: Record<string, string> = {ETag:etag, 'Cache-Control':'private, no-cache', Vary:'Cookie, OAI-Authenticated-User-Id'};
    if (recapTiming) headers['Server-Timing'] = recapTiming;
    const unchanged = matchesQuotaEtag(request.headers.get('if-none-match'),etag);
    if (q.projectSubscription !== 'only' && (!['settings','detail','pricing','statistics'].includes(q.view) || (q.pricingCompact && !unchanged)) && q.end-q.start >= 86400000) {
      await readSessionSlices(db(),owner,Number.isFinite(q.start)?new Date(q.start).toISOString():'0001-01-01',Number.isFinite(q.end)?new Date(q.end).toISOString():'9999-12-31',false,null,()=>{},false,{aggregate:true,prepareOnly:true});
    }
    if (unchanged) return new Response(null,{status:304,headers});
    if (recapSnapshot) {
      for (const session of recapSnapshot.sessions) builder.add(session);
      return Response.json(builder.finish(), {headers});
    }
    const nodes = new Map(metadata.nodes.filter(n=>!n.revokedAt).map(n=>[n.id,n]));
    if(q.view !== 'settings') {
      if (q.projectSubscription !== 'only') await readSessionSlices(db(),owner,Number.isFinite(q.start)?new Date(q.start).toISOString():'0001-01-01',Number.isFinite(q.end)?new Date(q.end).toISOString():'9999-12-31',false,q.id || null,(row: {node_id:string;session_id:string;snapshot_json:string})=>{
        builder.add({...JSON.parse(row.snapshot_json),id:`${row.node_id}:${row.session_id}`,sourceSessionId:row.session_id,nodeId:row.node_id,nodeAlias:nodes.get(row.node_id)?.alias});
      },false,{...(['conversations','detail','pricing'].includes(q.view)?{model:q.model,node:q.node,folders:q.folders}:{}),aggregate:q.pricingCompact || !['detail','pricing'].includes(q.view),recap:q.view === 'statistics',includeTurns:!q.pricingCompact && q.view !== 'statistics',buckets:q.buckets,prepareCache:false});
      if (builder.weekly) await readSessionSlices(db(),owner,new Date(builder.weekly.scanFrom).toISOString(),new Date(builder.weekly.scanTo).toISOString(),false,null,(row: {snapshot_json:string;node_id:string;session_id:string})=>{
        builder.addWeekly({...JSON.parse(row.snapshot_json),id:`${row.node_id}:${row.session_id}`,sourceSessionId:row.session_id,nodeId:row.node_id});
      },false,{aggregate:true,callTimes:true,prepareCache:false});
      const activity = builder.subscriptionActivity;
      if (activity) await readSessionSlices(db(),owner,new Date(activity.scanFrom).toISOString(),new Date(activity.scanTo).toISOString(),false,null,(row: {snapshot_json:string;node_id:string;session_id:string})=>{
        builder.addSubscription({...JSON.parse(row.snapshot_json),id:`${row.node_id}:${row.session_id}`,sourceSessionId:row.session_id,nodeId:row.node_id});
      },false,{subscriptionBoundaries:activity.boundaries,prepareCache:false});
      if(q.view === 'conversations') {
        const filters=await readFilters(db(),owner);
        for(const cwd of filters.folders) builder.add({cwd,models:filters.models,calls:[],turns:[]});
      }
      // Ingestion and quota updates can advance the revision during a long
      // history read. The completed summaries remain useful, but must never
      // be cached as an exact representation of the starting revision.
      if((await quotaMetadataForOwner(owner, false, quotaHistory, quotaHistory)).revision !== metadata.revision) {
        return Response.json(builder.finish(), {headers: {'Cache-Control':'private, no-store', Vary:headers.Vary}});
      }
    }
    return Response.json(builder.finish(),{headers});
  } catch(error) {
    if(error instanceof Response) return error;
    if(error instanceof StorageMigrationPending) return json({error:error.message,code:error.code},503);
    return storageErrorResponse(error,'/api/page');
  }
}
