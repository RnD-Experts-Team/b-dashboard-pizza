import { NextRequest } from "next/server";
import { toolboxGet, toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** GET /course-types: the course Type list (`manage courses` or `view course reports`). */
export async function GET(request: NextRequest) {
  return toolboxGet(request, "/course-types");
}

/** POST /course-types: add a type (`manage courses`). A deleted name comes back. */
export async function POST(request: NextRequest) {
  return toolboxPost(request, "/course-types");
}
