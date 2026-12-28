import { NextRequest } from "next/server";
import { errorJson, hasUnsafeSegment, proxyPassthrough, upstreamFromSegments } from "@/app/api/maintenance-tickets/_lib/proxy";

/** One store's profile: providers, equipment, past equipment. MAINTENANCE §8. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  const { store } = await params;
  if (hasUnsafeSegment([store])) return errorJson("INVALID_REQUEST", "Invalid path", 400);
  return proxyPassthrough(request, upstreamFromSegments(request, "stores", [store, "profile"]));
}
