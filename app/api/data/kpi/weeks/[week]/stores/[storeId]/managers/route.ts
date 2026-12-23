import { NextRequest } from "next/server";
import { KPI, invalidSegment, invalidWeek, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

type Params = { params: Promise<{ week: string; storeId: string }> };

/** PUT …/kpi/weeks/[week]/stores/[storeId]/managers { user_ids } → correct who ran a store. Replaces the list. */
export async function PUT(request: NextRequest, { params }: Params) {
  const { week, storeId } = await params;
  return (
    invalidWeek(week) ??
    invalidSegment(storeId, "storeId") ??
    proxyKpi(request, KPI.weekManagers(week, storeId), { method: "PUT", body: true })
  );
}
