import { NextRequest } from "next/server";
import { checkSegments, toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string; userId: string }> };

/** GET /course-reports/{id}/people/{userId}: one person in one course, lesson by lesson. */
export async function GET(request: NextRequest, { params }: Params) {
  const { courseId, userId } = await params;
  const bad = checkSegments({ ids: [courseId, userId] });
  if (bad) return bad;
  return toolboxGet(request, `/course-reports/${courseId}/people/${userId}`);
}
