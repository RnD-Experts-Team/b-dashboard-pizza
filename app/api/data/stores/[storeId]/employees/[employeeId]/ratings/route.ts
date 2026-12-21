import { NextRequest } from "next/server";
import { ENGINE, invalidId, invalidRange, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/**
 * GET /api/data/stores/[storeId]/employees/[employeeId]/ratings?from=&to= →
 * Data `/engine/stores/{store}/employees/{employee}/ratings`: an employee's shift ratings and notes.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string; employeeId: string }> }) {
  const { storeId, employeeId } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidId(employeeId, "employeeId") ??
    invalidRange(request) ??
    proxyEngine(request, ENGINE.employeeRatings(storeId, employeeId), { method: "GET" })
  );
}
