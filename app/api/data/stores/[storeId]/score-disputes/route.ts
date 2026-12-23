import { NextRequest } from "next/server";
import { KPI, invalidSegment, proxyKpiUpload } from "@/app/api/data/_lib/kpi-proxy";

/**
 * POST /api/data/stores/[storeId]/score-disputes → dispute a line (or the penalty).
 * Multipart: week_start, line, category, reason, files[]. Streamed through as it comes.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  return invalidSegment(storeId, "storeId") ?? proxyKpiUpload(request, KPI.storeDisputes(storeId));
}
