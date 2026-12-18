import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/stores/[storeId]/tasks/[instance]/steps/[step]/history → every saved version of the step's answer. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; instance: string; step: string }> },
) {
  const { storeId, instance, step } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    invalidSegment(step, "step") ??
    proxyEngine(request, ENGINE.stepHistory(storeId, instance, step), { method: "GET" })
  );
}
