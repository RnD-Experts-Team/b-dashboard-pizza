import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/data/task-templates/[id] */
export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.template(id), { method: "GET" });
}

/** PUT /api/data/task-templates/[id] — steps and choices not sent are deleted upstream. */
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.template(id), { method: "PUT", body: true });
}

/** DELETE /api/data/task-templates/[id] — soft delete; PATCH …/restore brings it back. */
export async function DELETE(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.template(id), { method: "DELETE" });
}
