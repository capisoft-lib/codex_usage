import { annualRecapRange } from '../../../../../public/annual-recap-data.js';
import { requireViewer } from '../../../../lib/auth';
import { db } from '../../../../lib/db';
import { json } from '../../../../lib/mesh';
import { storageErrorResponse } from '../../../../lib/storage-health.mjs';

let initialized = false;

async function handle(request: Request) {
  try {
    const owner = requireViewer(request).id;
    const url = new URL(request.url);
    const year = Number(url.searchParams.get('year'));
    let range;
    try { range = annualRecapRange(year); } catch { return json({ error: 'Invalid year' }, 400); }
    if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json({ error: 'Invalid origin' }, 403);
    const database = db();
    if (!initialized) {
      // Existing hosted databases can initialize this independent table on demand.
      await database.prepare(`CREATE TABLE IF NOT EXISTS dashboard_annual_recap_views (
        owner_id TEXT NOT NULL, year INTEGER NOT NULL, PRIMARY KEY (owner_id, year)
      )`).run();
      initialized = true;
    }
    if (request.method === 'DELETE') {
      await database.prepare('DELETE FROM dashboard_annual_recap_views WHERE owner_id=? AND year=?').bind(owner, year).run();
    }
    if (request.method === 'PUT') {
      await database.prepare(`INSERT INTO dashboard_annual_recap_views (owner_id, year)
        VALUES (?, ?) ON CONFLICT (owner_id, year) DO NOTHING`).bind(owner, year).run();
    }
    const seen = request.method === 'PUT' || (request.method === 'GET' && Boolean(await database.prepare(
      'SELECT 1 FROM dashboard_annual_recap_views WHERE owner_id=? AND year=?',
    ).bind(owner, year).first()));
    const available = !seen && request.method === 'GET' ? Boolean(await database.prepare(
      `SELECT 1 FROM mesh_nodes n JOIN usage_calls c ON c.node_id=n.id
        WHERE n.owner_id=? AND n.revoked_at IS NULL AND c.timestamp_ms BETWEEN ? AND ? LIMIT 1`,
    ).bind(owner, range.start, range.end).first()) : undefined;
    return Response.json({ seen, available }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof Response) return error;
    return storageErrorResponse(error, '/api/statistics/seen');
  }
}

export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
