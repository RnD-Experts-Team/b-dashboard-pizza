import { NextRequest } from "next/server";
import { toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** GET /course-library: public, published courses (paginated; `search`, `course_type_id`). */
export async function GET(request: NextRequest) {
  return toolboxGet(request, "/course-library");
}
