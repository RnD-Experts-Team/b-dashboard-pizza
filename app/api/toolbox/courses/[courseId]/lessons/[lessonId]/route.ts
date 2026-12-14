import { NextRequest } from "next/server";
import {
  checkSegments,
  toolboxDelete,
  toolboxPost,
} from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string; lessonId: string }> };

/** POST /courses/{id}/lessons/{lessonId}: change a lesson (title, required, replace video, quiz settings/questions). */
export async function POST(request: NextRequest, { params }: Params) {
  const { courseId, lessonId } = await params;
  const bad = checkSegments({ ids: [courseId, lessonId] });
  if (bad) return bad;
  return toolboxPost(request, `/courses/${courseId}/lessons/${lessonId}`);
}

/** DELETE /courses/{id}/lessons/{lessonId} → 204. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const { courseId, lessonId } = await params;
  const bad = checkSegments({ ids: [courseId, lessonId] });
  if (bad) return bad;
  return toolboxDelete(request, `/courses/${courseId}/lessons/${lessonId}`);
}
