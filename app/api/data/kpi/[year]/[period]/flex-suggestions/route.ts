import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** GET …/flex-suggestions → managers off more than 2 days in a week. Suggestions only. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ year: string; period: string }> }) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "flex-suggestions"), { method: "GET" });
}
