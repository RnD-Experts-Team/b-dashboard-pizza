import { NextRequest } from "next/server";
import { badRequest, forwardMediaLibrary } from "./_lib/upstream";

/**
 * GET /api/screen-project/media-library?stores=A&stores=B
 * Proxy → GET {SCREEN_PROJECT_BASE_URL}/media-library?stores[]=A&stores[]=B
 * Every station's media at those stores (store NUMBERS) and the recent uploads sent to them.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const stores = [...params.getAll("stores"), ...params.getAll("stores[]")]
    .map((s) => s.trim())
    .filter(Boolean);
  if (stores.length === 0) return badRequest("stores is required");

  const query = new URLSearchParams(stores.map((store) => ["stores[]", store]));

  return forwardMediaLibrary(request, "GET", "", { query });
}
