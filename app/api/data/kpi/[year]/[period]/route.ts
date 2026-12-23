import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** GET /api/data/kpi/[year]/[period] → every store and manager of a period. Slow the first time (up to 60 s). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string; period: string }> }) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.period(year, period), { method: "GET" });
}
