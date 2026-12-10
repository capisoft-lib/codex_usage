import { db } from "../../../../../lib/db";
import { requireViewer } from "../../../../../lib/auth";
import { json, MeshRequestError, readJsonBody, sha256 } from "../../../../../lib/mesh";
import { storageErrorResponse } from "../../../../../lib/storage-health.mjs";

export async function POST(request: Request) {
  try {
    const viewer = requireViewer(request);
    const { code } = await readJsonBody<{ code?: unknown }>(request, 1024);
    if (typeof code !== "string" || !/^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/i.test(code)) {
      return json({ error: "Code invalide." }, 400);
    }
    const enrollment = await db().prepare("SELECT expires_at, used_at FROM mesh_enrollments WHERE code_hash = ? AND owner_id = ?")
      .bind(await sha256(code.toUpperCase()), viewer.id).first<{ expires_at: string; used_at: string | null }>();
    return json({ active: Boolean(enrollment && !enrollment.used_at && Date.parse(enrollment.expires_at) > Date.now()) });
  } catch (error) {
    if (error instanceof Response) return error;
    if (error instanceof MeshRequestError) return json({ error: error.message }, error.status);
    return storageErrorResponse(error, "/api/mesh/enrollments/status");
  }
}
