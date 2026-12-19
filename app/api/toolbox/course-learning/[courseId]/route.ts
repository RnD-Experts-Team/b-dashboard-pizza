import { NextRequest } from "next/server";
import { checkSegments, toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string }> };

/** GET /course-learning/{id}: one of the caller's courses with every lesson's state. 404 when not theirs. */
export async function GET(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxGet(request, `/course-learning/${courseId}`);
}
