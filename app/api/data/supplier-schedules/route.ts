import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/supplier-schedules — every store's supplier schedules (one row per store and supplier). */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.allSupplierSchedules(), { method: "GET" });
}
