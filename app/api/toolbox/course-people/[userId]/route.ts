import { NextRequest } from "next/server";
import { checkSegments, toolboxGet } from "@/app/api/toolbox/_lib/toolbox-proxy";

type Params = { params: Promise<{ userId: string }> };

/** GET /course-people/{userId}: every course of one person. */
export async function GET(request: NextRequest, { params }: Params) {
  const { userId } = await params;
  const bad = checkSegments({ ids: [userId] });
  if (bad) return bad;
  return toolboxGet(request, `/course-people/${userId}`);
}
