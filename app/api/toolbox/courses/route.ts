import { NextRequest } from "next/server";
import { toolboxGet, toolboxPostRaw } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** GET /courses: the course list (manage OR reports). The query goes through as is. */
export async function GET(request: NextRequest) {
  return toolboxGet(request, "/courses");
}

/** POST /courses: create a draft. JSON, or multipart when there is a `cover`. */
export async function POST(request: NextRequest) {
  return toolboxPostRaw(request, "/courses");
}
