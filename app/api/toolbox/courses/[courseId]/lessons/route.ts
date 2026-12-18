import { NextRequest } from "next/server";
import { checkSegments, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string }> };

/** POST /courses/{id}/lessons: add a video lesson (`upload_uuid`) or a quiz lesson. */
export async function POST(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxPost(request, `/courses/${courseId}/lessons`);
}
