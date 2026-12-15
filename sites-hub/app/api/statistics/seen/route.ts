import { annualRecapRange } from '../../../../../public/annual-recap-data.js';
import { requireViewer } from '../../../../lib/auth';
import { db } from '../../../../lib/db';
import { json } from '../../../../lib/mesh';
import { storageErrorResponse } from '../../../../lib/storage-health.mjs';

let initialized = false;

async function handle(request: Request, markSeen: boolean) {
  try {
    const owner = requireViewer(request).id;
    const url = new URL(request.url);
    const year = Number(url.searchParams.get('year'));
    try { annualRecapRange(year); } catch { return json({ error: 'Invalid year' }, 400); }
    if (markSeen && request.headers.get('origin') !== url.origin) return json({ error: 'Invalid origin' }, 403);
    const database = db();
    if (!initialized) {
      // Existing hosted databases can initialize this independent table on demand.
      await database.prepare(`CREATE TABLE IF NOT EXISTS dashboard_annual_recap_views (
        owner_id TEXT NOT NULL, year INTEGER NOT NULL, PRIMARY KEY (owner_id, year)
      )`).run();
      initialized = true;
    }
    if (markSeen) {
      await database.prepare(`INSERT INTO dashboard_annual_recap_views (owner_id, year)
        VALUES (?, ?) ON CONFLICT (owner_id, year) DO NOTHING`).bind(owner, year).run();
    }
    const seen = markSeen || Boolean(await database.prepare(
      'SELECT 1 FROM dashboard_annual_recap_views WHERE owner_id=? AND year=?',
    ).bind(owner, year).first());
    return Response.json({ seen }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof Response) return error;
    return storageErrorResponse(error, '/api/statistics/seen');
  }
}

export const GET = (request: Request) => handle(request, false);
export const PUT = (request: Request) => handle(request, true);
