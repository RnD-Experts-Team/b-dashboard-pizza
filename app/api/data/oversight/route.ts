import { NextRequest } from "next/server";
import { ENGINE, invalidRange, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/oversight?stores[]=&from=&to=&templates[]= → counts by store × day, template × day, store × template and user, plus `as_of` (the server clock); every row carries overdue / due_open / upcoming. Forwarded as is. */
export async function GET(request: NextRequest) {
  return invalidRange(request) ?? proxyEngine(request, ENGINE.oversight(), { method: "GET" });
}
