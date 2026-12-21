import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/trigger-metrics — yesterday's numbers a "missed its limit" trigger can check (head only). */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.triggerMetrics(), { method: "GET" });
}
