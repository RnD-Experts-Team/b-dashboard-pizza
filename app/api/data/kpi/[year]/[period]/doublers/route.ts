import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** PUT …/doublers { user_ids } → the period's Doublers. Replaces the list. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ year: string; period: string }> }) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "doublers"), { method: "PUT", body: true });
}
