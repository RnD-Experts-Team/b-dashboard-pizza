import { NextRequest } from "next/server";
import { ENGINE, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** GET /api/data/task-templates[?with_trashed=1] — every template. */
export async function GET(request: NextRequest) {
  return proxyEngine(request, ENGINE.templates(), { method: "GET" });
}

/** POST /api/data/task-templates — create a template with its roles, steps and choices. */
export async function POST(request: NextRequest) {
  return proxyEngine(request, ENGINE.templates(), { method: "POST", body: true });
}
