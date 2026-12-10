import { db } from "../../../lib/db";
import { requireViewer } from "../../../lib/auth";
import { json, MeshRequestError, readJsonBody } from "../../../lib/mesh";
import { storageErrorResponse } from "../../../lib/storage-health.mjs";

export async function GET(request: Request) {
  try {
    const owner = requireViewer(request).id;
    const row = await db().prepare("SELECT theme FROM dashboard_preferences WHERE owner_id = ?").bind(owner).first<{ theme: string }>();
    return json({ theme: row?.theme || null });
  } catch (error) {
    if (error instanceof Response) return error;
    return storageErrorResponse(error, "/api/preferences:read");
  }
}

export async function PUT(request: Request) {
  try {
    const owner = requireViewer(request).id;
    if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "Invalid origin" }, 403);
    if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "JSON required" }, 415);
    const body = await readJsonBody<{ theme?: unknown } | null>(request, 1024);
    const theme = body?.theme;
    if (typeof theme !== "string" || !["green", "blue", "violet", "amber"].includes(theme)) return json({ error: "Invalid theme" }, 400);
    await db().prepare("INSERT INTO dashboard_preferences (owner_id, theme) VALUES (?, ?) ON CONFLICT(owner_id) DO UPDATE SET theme = excluded.theme").bind(owner, theme).run();
    return json({ theme });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof MeshRequestError) return json({ error: error.message }, error.status);
    return storageErrorResponse(error, "/api/preferences:write");
  }
}
