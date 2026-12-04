import { NextRequest } from "next/server";
import { badRequest, forwardStationLinks, stationIdOf } from "../_lib/upstream";

/**
 * POST /api/screen-project/station-links/[stationId]
 * Proxy → POST {SCREEN_PROJECT_BASE_URL}/station-links/{stationId}
 * Creates the station's link or replaces it (the old link dies, the device binding is
 * cleared). Answers `{ key }` once; upstream keeps only its hash. HQ only.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ stationId: string }> },
) {
  const stationId = stationIdOf((await params).stationId);
  if (!stationId) return badRequest("stationId must be a number");

  return forwardStationLinks(request, "POST", `/${stationId}`);
}
