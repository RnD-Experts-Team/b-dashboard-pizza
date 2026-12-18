import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/cash-settings — every store's cash settings. */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.allCashSettings(), { method: "GET" });
}
