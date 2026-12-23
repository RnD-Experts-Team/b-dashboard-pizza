import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** PUT …/store-of-month { store } → the store of the month; null clears it. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ year: string; period: string }> }) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "store-of-month"), { method: "PUT", body: true });
}
