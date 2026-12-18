import { NextRequest } from "next/server";
import {
  checkSegments,
  toolboxGet,
  toolboxPostRaw,
} from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string }> };

/** GET /courses/{id}: the builder (lessons, assignments, upload settings). */
export async function GET(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxGet(request, `/courses/${courseId}`);
}

/**
 * POST /courses/{id}: change a course (title, description, cover, remove_cover,
 * status, lesson_order). Updates are POST, never PUT. JSON, or multipart with a cover.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxPostRaw(request, `/courses/${courseId}`);
}
