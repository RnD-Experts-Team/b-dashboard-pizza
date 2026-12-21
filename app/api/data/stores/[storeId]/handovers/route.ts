import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/**
 * GET /api/data/stores/[storeId]/handovers?mine=1 → the tasks the caller left (open, upcoming first),
 * the store's next times and its managers. Data `/engine/stores/{store}/handovers`.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? proxyEngine(request, ENGINE.handovers(storeId), { method: "GET" });
}

/**
 * POST /api/data/stores/[storeId]/handovers: "Leave a task".
 * Multipart (title, details, appears_at, due_at, for_user_id, files[]) is forwarded with its boundary.
 * Never retried: a write that timed out may have landed.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? proxyEngine(request, ENGINE.handovers(storeId), { method: "POST", body: true });
}
