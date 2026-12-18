import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** POST /api/data/stores/[storeId]/tasks/[instance]/snooze: mutes the due alert for { minutes } (1 to 120). */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; instance: string }> },
) {
  const { storeId, instance } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    proxyEngine(request, ENGINE.action(storeId, instance, "snooze"), { method: "POST", body: true })
  );
}
