import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** POST /api/data/stores/[storeId]/tasks/report { template_id, note? } → a new open task due now. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return (
    invalidSegment(storeId, "storeId") ?? proxyEngine(request, ENGINE.report(storeId), { method: "POST", body: true })
  );
}
