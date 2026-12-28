import { NextRequest } from "next/server";
import { proxyPaystubs } from "@/app/api/_lib/paystubs-proxy";

/** GET /api/v1/stores/[storeId]/paystubs?week=YYYY-MM-DD — the store's pay weeks and one week's paystubs. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ storeId: string }> }) {
  return proxyPaystubs(request, (await params).storeId);
}
