import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/stores/[storeId]/tasks/[instance] → one task with its steps. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; instance: string }> },
) {
  const { storeId, instance } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    proxyEngine(request, ENGINE.task(storeId, instance), { method: "GET" })
  );
}
