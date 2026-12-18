import { NextRequest } from "next/server";
import { checkSegments } from "@/app/api/toolbox/_lib/toolbox-proxy";
import { toolboxGetBinary } from "@/app/api/toolbox/_lib/courses-proxy";

type Params = { params: Promise<{ courseId: string }> };

/**
 * GET /course-reports/{id}/export: the xlsx of the WHOLE filtered list (same
 * filters as the report). Streamed through untouched, with its file name.
 */
export async function GET(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxGetBinary(request, `/course-reports/${courseId}/export`);
}
