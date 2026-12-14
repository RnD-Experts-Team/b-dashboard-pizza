import { NextRequest } from "next/server";
import { badRequest, forwardMediaLibrary, uploadPathOf } from "../../../_lib/upstream";

// Joining the chunks into one file takes longer than a plain request; the copies to each
// store are made upstream AFTER this answers (202).
const UPSTREAM_TIMEOUT_MS = 120_000;

/**
 * POST /api/screen-project/media-library/uploads/{upload}/complete
 * Body: { stores[], type, file_name, total_size, total_chunks, is_primary, include_drive_thru, … }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ upload: string }> },
) {
  const { upload } = await params;
  const path = uploadPathOf(upload);
  if (!path) return badRequest("Invalid upload");

  return forwardMediaLibrary(request, "POST", `/uploads/${path}/complete`, {
    body: "json",
    timeoutMs: UPSTREAM_TIMEOUT_MS,
  });
}
