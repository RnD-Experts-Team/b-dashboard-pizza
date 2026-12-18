import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/**
 * PUT /api/data/supplier-schedules/[storeId] — `{ schedules: [...] }` replaces the store's rows.
 * [storeId] is the store NUMBER (03795-00012).
 */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    proxyEngine(request, ENGINE.storeSupplierSchedules(storeId), { method: "PUT", body: true })
  );
}
