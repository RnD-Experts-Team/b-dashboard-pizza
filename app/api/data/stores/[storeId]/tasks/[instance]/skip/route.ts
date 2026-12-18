import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** POST /api/data/stores/[storeId]/tasks/[instance]/skip: skips it with { reason }. */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; instance: string }> },
) {
  const { storeId, instance } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    proxyEngine(request, ENGINE.action(storeId, instance, "skip"), { method: "POST", body: true })
  );
}
