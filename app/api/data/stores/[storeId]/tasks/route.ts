import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/stores/[storeId]/tasks?date=&include_upcoming= → Data `/engine/stores/{store}/tasks`. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? proxyEngine(request, ENGINE.tasks(storeId), { method: "GET" });
}
