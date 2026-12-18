import { NextRequest } from "next/server";
import { checkSegments, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** Shorter than the browser's 10 s, so a retry never overlaps the call it replaces. */
const UPSTREAM_TIMEOUT_MS = 8_000;

type Params = { params: Promise<{ lessonId: string }> };

/**
 * POST /lessons/{id}/progress: the watch report `{ segments, position }`. Also
 * sent with `fetch(..., { keepalive: true })` when the page is left; the bearer
 * token travels in the header, which is why `sendBeacon` is not used.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { lessonId } = await params;
  const bad = checkSegments({ ids: [lessonId] });
  if (bad) return bad;
  return toolboxPost(request, `/lessons/${lessonId}/progress`, {
    timeoutMs: UPSTREAM_TIMEOUT_MS,
    forwardAbort: true,
  });
}
