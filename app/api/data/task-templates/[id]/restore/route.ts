import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** PATCH /api/data/task-templates/[id]/restore */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.templateRestore(id), { method: "PATCH" });
}
