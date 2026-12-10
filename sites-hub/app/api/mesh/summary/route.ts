import { requireViewer } from "../../../../lib/auth";
import { administrationSummaryForOwner } from "../../../../lib/usage";
import { storageErrorResponse } from "../../../../lib/storage-health.mjs";

export async function GET(request: Request) {
  try {
    return Response.json(await administrationSummaryForOwner(requireViewer(request).id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (error instanceof Response) return error;
    return storageErrorResponse(error, "/api/mesh/summary");
  }
}
