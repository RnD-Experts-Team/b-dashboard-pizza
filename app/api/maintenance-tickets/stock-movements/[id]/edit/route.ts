import { NextRequest } from "next/server";
import { BASE_URL, errorJson, proxyRawPost } from "@/app/api/maintenance-tickets/_lib/proxy";

/**
 * Edits a movement recorded by hand: upstream marks the old one mistaken
 * (writing its undo) and records the new version in its place. Same body as
 * create; raw passthrough keeps the multipart `lines[N][…]` keys intact.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!id) return errorJson("MISSING_PARAM", "id is required", 400);
  return proxyRawPost(request, `${BASE_URL}/stock-movements/${encodeURIComponent(id)}/edit`);
}
