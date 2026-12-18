import { NextRequest } from "next/server";
import { ENGINE, invalidId, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/data/task-templates/[id]/triggers/preview — what one trigger (saved or a draft) makes at one store; head only. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params;
  return invalidId(id, "id") ?? proxyEngine(request, ENGINE.templateTriggersPreview(id), { method: "POST", body: true });
}
