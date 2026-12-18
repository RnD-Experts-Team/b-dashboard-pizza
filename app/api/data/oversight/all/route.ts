import { NextRequest } from "next/server";
import { ENGINE, invalidRange, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/oversight/all?stores[]=&from=&to=&templates[]= → the same counts (with `as_of`, overdue, due_open, upcoming) over every store asked (holders of "review all tasks"). */
export async function GET(request: NextRequest) {
  return invalidRange(request) ?? proxyEngine(request, ENGINE.oversightAll(), { method: "GET" });
}
