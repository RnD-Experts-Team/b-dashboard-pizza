import { NextRequest } from "next/server";
import { toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** GET /course-audience?search=: stores, roles and (search ≥ 2 chars) people. Manage OR reports. */
export async function GET(request: NextRequest) {
  return toolboxGet(request, "/course-audience");
}
