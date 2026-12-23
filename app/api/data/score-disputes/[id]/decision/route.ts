import { NextRequest } from "next/server";
import { KPI, invalidId, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

/** PUT /api/data/score-disputes/[id]/decision → approve (percent > 0) or reject (0); also changes a decision later. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyKpi(request, KPI.decision(id), { method: "PUT", body: true });
}
