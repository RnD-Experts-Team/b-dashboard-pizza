import { NextRequest } from "next/server";
import { badRequest, forwardMediaLibrary, uploadPathOf } from "../../../../_lib/upstream";

// Only the hop from this server to Screens; the browser's own upload is over by then.
const UPSTREAM_TIMEOUT_MS = 120_000;

/**
 * POST /api/screen-project/media-library/uploads/{upload}/chunks/{chunkIndex}?store=X
 * Body: multipart/form-data, field "chunk". X is one of the upload's stores (the one
 * pizzasys checks the permission at).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ upload: string; chunkIndex: string }> },
) {
  const { upload, chunkIndex } = await params;
  const path = uploadPathOf(upload, chunkIndex);
  const store = request.nextUrl.searchParams.get("store")?.trim();
  if (!path) return badRequest("Invalid upload or chunk");
  if (!store) return badRequest("store is required");

  return forwardMediaLibrary(request, "POST", `/uploads/${path}`, {
    query: new URLSearchParams({ store }),
    body: "raw",
    timeoutMs: UPSTREAM_TIMEOUT_MS,
  });
}
