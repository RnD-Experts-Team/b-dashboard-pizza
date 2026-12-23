import { NextRequest } from "next/server";
import { KPI, invalidPeriod, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

type Params = { params: Promise<{ year: string; period: string }> };

/** GET …/payments → the saved versions, newest first; empty when nothing has been paid. */
export async function GET(request: NextRequest, { params }: Params) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "payments"), { method: "GET" });
}

/** POST …/payments (no body) → saves everyone's KPI as it is now. A version can't be deleted, so it is never retried. */
export async function POST(request: NextRequest, { params }: Params) {
  const { year, period } = await params;
  return invalidPeriod(year, period) ?? proxyKpi(request, KPI.periodPart(year, period, "payments"), { method: "POST", slow: true });
}
