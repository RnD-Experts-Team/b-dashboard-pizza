import { NextRequest } from "next/server";
import { errorJson, hasUnsafeSegment, proxyPassthrough, upstreamFromSegments } from "@/app/api/maintenance-tickets/_lib/proxy";

/** A store's equipment: add, one unit, edit, move, replace, delete, photos, issue history, costs. MAINTENANCE §8. */
async function handle(request: NextRequest, { params }: { params: Promise<{ store: string; path?: string[] }> }) {
  const { store, path = [] } = await params;
  if (hasUnsafeSegment([store, ...path])) return errorJson("INVALID_REQUEST", "Invalid path", 400);
  return proxyPassthrough(request, upstreamFromSegments(request, "stores", [store, "equipment", ...path]));
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
