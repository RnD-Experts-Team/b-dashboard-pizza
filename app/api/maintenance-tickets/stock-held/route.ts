import { NextRequest } from "next/server";
import { BASE_URL, proxyGet } from "@/app/api/maintenance-tickets/_lib/proxy";

/** What every technician has with him now. MAINTENANCE §5. */
export async function GET(request: NextRequest) {
  return proxyGet(request, `${BASE_URL}/stock-held`);
}
