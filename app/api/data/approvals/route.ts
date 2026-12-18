import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/approvals?stores[]= → the pending approvals the caller may decide, steps included. */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.approvals(), { method: "GET" });
}
