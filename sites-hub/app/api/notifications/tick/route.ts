import { timingSafeEqual } from "node:crypto";
import { db } from "../../../../lib/db";
import { json } from "../../../../lib/mesh";
import { checkOwners } from "../../../../lib/notifications.mjs";
import { storageErrorResponse } from "../../../../lib/storage-health.mjs";

// Called by the private Mesh service only. No user or recipient is accepted
// from the request and no quota data is returned to the scheduler.
export async function POST(request: Request) {
  const expected = process.env.NOTIFY_SCHEDULER_DIGEST || "";
  const supplied = request.headers.get("x-mesh-schedule") || "";
  if (request.headers.has("oai-authenticated-user-id") || !/^[a-f0-9]{64}$/.test(expected) ||
      !/^[a-f0-9]{64}$/.test(supplied) || !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))) return json({}, 403);
  try {
    await checkOwners(db(), new URL(request.url).origin);
    console.info("mesh.notifications.checked");
    return json({ ok: true });
  } catch (error) {
    if ((error as { status?: number })?.status === 409) return json({ ok: true, concurrent: true });
    return storageErrorResponse(error, "/api/notifications/tick");
  }
}
