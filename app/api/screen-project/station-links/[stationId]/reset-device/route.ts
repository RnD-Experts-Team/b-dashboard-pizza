import { NextRequest } from "next/server";
import { badRequest, forwardStationLinks, stationIdOf } from "../../_lib/upstream";

/**
 * POST /api/screen-project/station-links/[stationId]/reset-device
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/station-links/{stationId}/reset-device
 * Keeps the link and clears its device binding, so the next device to open it
 * becomes the station. Answers 204. HQ only.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ stationId: string }> },
) {
  const stationId = stationIdOf((await params).stationId);
  if (!stationId) return badRequest("stationId must be a number");

  return forwardStationLinks(request, "POST", `/${stationId}/reset-device`);
}
