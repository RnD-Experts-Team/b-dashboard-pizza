import { NextRequest } from "next/server";
import { ENGINE, invalidRange, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/stores/[storeId]/tasks/range?from=&to=&status=&subject_employee_id= → history. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? invalidRange(request) ?? proxyEngine(request, ENGINE.range(storeId), { method: "GET" });
}
