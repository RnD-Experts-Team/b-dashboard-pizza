import { NextRequest } from "next/server";
import { ENGINE, invalidRange, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/oversight/tasks?stores[]=&from=&to=&templates[]=&outcome[]=&user_id=&page= → the tasks behind the counts (no steps), 50 per page. `outcome[]` takes overdue, late, missed, skipped, rejected, waiting, on_time; the default list is overdue first. */
export async function GET(request: NextRequest) {
  return invalidRange(request) ?? proxyEngine(request, ENGINE.oversightTasks(), { method: "GET" });
}
