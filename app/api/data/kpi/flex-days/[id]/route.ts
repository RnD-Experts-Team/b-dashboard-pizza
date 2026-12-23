import { NextRequest } from "next/server";
import { KPI, invalidId, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** DELETE /api/data/kpi/flex-days/[id] → remove a flex day. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyKpi(request, KPI.flexDay(id), { method: "DELETE" });
}
