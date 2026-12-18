import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/** POST /api/data/task-templates/[id]/help — multipart: kind, label, url?, file?, step_id?. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.templateHelp(id), { method: "POST", body: true });
}
