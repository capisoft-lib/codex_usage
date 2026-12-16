import { requireViewer } from "../../../lib/auth";
import { db } from "../../../lib/db";
import { json, readJsonBody } from "../../../lib/mesh";
import { hostedNotifications } from "../../../lib/notifications.mjs";
import { storageErrorResponse } from "../../../lib/storage-health.mjs";

async function handle(request: Request) {
  try {
    const owner = requireViewer(request).id;
    const origin = new URL(request.url).origin;
    if (request.headers.get("x-codex-notifications") !== "1") return json({}, 403);
    let input;
    if (request.method === "POST") {
      if (request.headers.get("origin") !== origin) return json({}, 403);
      if (!request.headers.get("content-type")?.startsWith("application/json")) return json({}, 415);
      input = await readJsonBody<Record<string, unknown>>(request, 32768);
      if (!input?.action) return json({}, 400);
    }
    const engine = await hostedNotifications(db(), owner, origin);
    const result = await engine.request(input);
    if (input?.action === "pushReceipt") {
      console.info(input.shown ? "mesh.push.test.displayAccepted" : "mesh.push.test.displayFailed");
      return json({ ok: true });
    }
    return json(result);
  } catch (error) {
    if (error instanceof Response) return error;
    const status = (error as { status?: number })?.status;
    if (status && [400, 409, 413, 429].includes(status)) return json({}, status);
    if (error instanceof TypeError || error instanceof RangeError ||
        (error instanceof Error && /^(Invalid notification|Invalid push|Unsupported push)/.test(error.message))) return json({}, 400);
    return storageErrorResponse(error, "/api/notifications");
  }
}

export const GET = handle;
export const POST = handle;
