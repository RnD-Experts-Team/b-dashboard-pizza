import { NextRequest } from "next/server";
import { checkSegments, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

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
  return toolboxPost(request, `/lessons/${lessonId}/progress`);
}
