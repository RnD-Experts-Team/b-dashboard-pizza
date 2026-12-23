import { NextRequest } from "next/server";
import { KPI, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** GET /api/data/kpi/people → every name for the pickers (searched in the browser). */
export async function GET(request: NextRequest) {
  return proxyKpi(request, KPI.people(), { method: "GET" });
}
