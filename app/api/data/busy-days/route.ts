import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/busy-days?from=YYYY-MM-DD&to=YYYY-MM-DD */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.busyDays(), { method: "GET" });
}

/** POST /api/data/busy-days — { store_id | null, date, label } */
export async function POST(request: NextRequest) {
  return proxyEngine(request, ENGINE.busyDays(), { method: "POST", body: true });
}
