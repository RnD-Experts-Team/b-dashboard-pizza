import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/data/task-templates/[id]/triggers — one row per store. */
export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.templateTriggers(id), { method: "GET" });
}

/** PUT /api/data/task-templates/[id]/triggers — replaces every trigger of the template. */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.templateTriggers(id), { method: "PUT", body: true });
}
