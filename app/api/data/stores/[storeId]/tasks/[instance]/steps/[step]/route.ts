import { NextRequest } from "next/server";
import { ENGINE, invalidSegment, proxyEngine } from "@/app/api/data/_lib/engine-proxy";

/**
 * POST /api/data/stores/[storeId]/tasks/[instance]/steps/[step]: saves one step.
 * Multipart (value, choice_id, employee_id, note, proofs[], proof_kinds[],
 * proof_tiles[], proof_captured_at[], keep_proof_ids[], proofs_replace, attachments[],
 * keep_attachment_ids[], attachments_replace) is forwarded with its boundary.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ storeId: string; instance: string; step: string }> },
) {
  const { storeId, instance, step } = await params;
  return (
    invalidSegment(storeId, "storeId") ??
    invalidSegment(instance, "instance") ??
    invalidSegment(step, "step") ??
    proxyEngine(request, ENGINE.step(storeId, instance, step), { method: "POST", body: true })
  );
}
