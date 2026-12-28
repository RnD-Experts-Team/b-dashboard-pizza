import { NextRequest } from "next/server";
import { errorJson, hasUnsafeSegment, proxyPassthrough, upstreamFromSegments } from "@/app/api/maintenance-tickets/_lib/proxy";

/** Which provider a store uses for one utility. MAINTENANCE §8. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ store: string; utility: string }> }) {
  const { store, utility } = await params;
  if (hasUnsafeSegment([store, utility])) return errorJson("INVALID_REQUEST", "Invalid path", 400);
  return proxyPassthrough(request, upstreamFromSegments(request, "stores", [store, "providers", utility]));
}
