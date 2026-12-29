import { NextRequest } from "next/server";
import { proxyPaystubs } from "@/app/api/_lib/paystubs-proxy";

/** GET /api/v1/stores/[storeId]/paystubs/[employeeId]/pdf?week&lang — one employee's PDF. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; employeeId: string }> },
) {
  const { storeId, employeeId } = await params;
  return proxyPaystubs(request, storeId, `/${encodeURIComponent(employeeId)}/pdf`);
}
