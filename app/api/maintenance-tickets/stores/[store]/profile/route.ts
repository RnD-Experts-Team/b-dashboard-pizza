import { NextRequest } from "next/server";
import { errorJson, hasUnsafeSegment, proxyPassthrough, upstreamFromSegments } from "@/app/api/maintenance-tickets/_lib/proxy";

type StoreContext = { params: Promise<{ store: string }> };

async function handle(request: NextRequest, { params }: StoreContext) {
  const { store } = await params;
  if (hasUnsafeSegment([store])) return errorJson("INVALID_REQUEST", "Invalid path", 400);
  return proxyPassthrough(request, upstreamFromSegments(request, "stores", [store, "profile"]));
}

/** One store's profile. GET: photo, address, providers, equipment. POST: its photo and address. MAINTENANCE §8. */
export const GET = handle;
export const POST = handle;
