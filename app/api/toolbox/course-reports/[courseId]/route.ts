import { NextRequest } from "next/server";
import { checkSegments, toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ courseId: string }> };

/** GET /course-reports/{id}: summary cards + the paged people table. Filters go through as is. */
export async function GET(request: NextRequest, { params }: Params) {
  const { courseId } = await params;
  const bad = checkSegments({ ids: [courseId] });
  if (bad) return bad;
  return toolboxGet(request, `/course-reports/${courseId}`);
}
