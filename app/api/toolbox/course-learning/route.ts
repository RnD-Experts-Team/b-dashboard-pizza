import { NextRequest } from "next/server";
import { toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** GET /course-learning: the caller's own courses (`to_do`, `completed`). */
export async function GET(request: NextRequest) {
  return toolboxGet(request, "/course-learning");
}
