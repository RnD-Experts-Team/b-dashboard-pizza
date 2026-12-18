import { NextRequest } from "next/server";
import { ENGINE, invalidRange, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/oversight/all/tasks?stores[]=&from=&to=&templates[]=&outcome[]=&user_id=&page= → the tasks behind the all-stores counts (same `outcome[]` values, overdue first by default). */
export async function GET(request: NextRequest) {
  return invalidRange(request) ?? proxyEngine(request, ENGINE.oversightAllTasks(), { method: "GET" });
}
