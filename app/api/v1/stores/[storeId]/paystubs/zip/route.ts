import { NextRequest } from "next/server";
import { proxyPaystubs } from "@/app/api/_lib/paystubs-proxy";

/** GET /api/v1/stores/[storeId]/paystubs/zip?week&lang — every active employee's PDF. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  return proxyPaystubs(request, (await params).storeId, "/zip");
}
