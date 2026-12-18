import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** DELETE /api/data/task-help/[id] — remove one help item (and its uploaded file). */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.help(id), { method: "DELETE" });
}
