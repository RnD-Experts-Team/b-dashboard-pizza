import { NextRequest } from "next/server";
import { KPI, invalidPeriod, invalidSegment, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

type Params = { params: Promise<{ storeId: string; year: string; period: string }> };

/** GET /api/data/stores/[storeId]/kpi/[year]/[period] → one store's KPI (store NUMBER, fiscal period). */
export async function GET(request: NextRequest, { params }: Params) {
  const { storeId, year, period } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidPeriod(year, period) ??
    proxyKpi(request, KPI.store(storeId, year, period), { method: "GET" })
  );
}
