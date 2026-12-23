import { NextRequest } from "next/server";
import { KPI, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** POST /api/data/kpi/flex-days { date, absent_user_id, covering_user_id } → record a flex day. */
export async function POST(request: NextRequest) {
  return proxyKpi(request, KPI.flexDays(), { method: "POST", body: true });
}
