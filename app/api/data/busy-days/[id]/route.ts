import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** DELETE /api/data/busy-days/[id] */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.busyDay(id), { method: "DELETE" });
}
