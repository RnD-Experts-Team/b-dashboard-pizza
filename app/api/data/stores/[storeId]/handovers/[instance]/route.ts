import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

type Params = { params: Promise<{ storeId: string; instance: string }> };

/** PATCH /api/data/stores/[storeId]/handovers/[instance]: edits a task the caller left (JSON: title, details, appears_at, due_at, for_user_id). */
export async function PATCH(request: NextRequest, { params }: Params) {
  const { storeId, instance } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    proxyEngine(request, ENGINE.handover(storeId, instance), { method: "PATCH", body: true })
  );
}

/** DELETE /api/data/stores/[storeId]/handovers/[instance]: withdraws it (Data cancels it with "Withdrawn by <name>"). */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { storeId, instance } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    proxyEngine(request, ENGINE.handover(storeId, instance), { method: "DELETE" })
  );
}
