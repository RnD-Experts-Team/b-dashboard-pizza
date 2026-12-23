import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** PUT …/weeks { weeks } → the period's weeks. Replaces the list; a week leaves the period it was in. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ year: string; period: string }> }) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "weeks"), { method: "PUT", body: true });
}
