import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/stores/[storeId]/cash-settings → the store's cash settings row, or the defaults. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? proxyEngine(request, ENGINE.cashSettings(storeId), { method: "GET" });
}
