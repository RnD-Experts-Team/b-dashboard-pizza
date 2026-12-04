import { NextRequest } from "next/server";
import { badRequest, forwardStationLinks } from "./_lib/upstream";

/**
 * GET /api/screen-project/station-links?store={storeNumber}
 * Proxy → GET {SCREEN_PROJECT_BASE_URL}/station-links?store={storeNumber}
 * The link status of every station of a store. HQ only: upstream answers 403 to anyone else.
 */
export async function GET(request: NextRequest) {
  const store = request.nextUrl.searchParams.get("store")?.trim();
  if (!store) return badRequest("store is required");

  return forwardStationLinks(request, "GET", "", new URLSearchParams({ store }));
}
