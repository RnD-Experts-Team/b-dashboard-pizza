import { NextRequest } from "next/server";
import { checkSegments, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string }> };

/** POST /course-library/{id}/start: 201 started, 200 already had it, 404 not public or not published. */
export async function POST(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxPost(request, `/course-library/${courseId}/start`);
}
