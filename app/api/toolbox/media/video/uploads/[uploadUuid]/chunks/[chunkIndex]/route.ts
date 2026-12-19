import { NextRequest } from "next/server";
import { checkUpload, toolboxPostChunk } from "@/app/api/toolbox/_lib/courses-proxy";

type Params = { params: Promise<{ uploadUuid: string; chunkIndex: string }> };

/**
 * POST /media/video/uploads/{uuid}/chunks/{i}: one chunk, multipart field `chunk`.
 * 202 while pending, 201 `complete` on the chunk that finishes the set (the file is
 * joined and checked then, which can take a few seconds). A body over the cap
 * answers 413, the client's signal to halve the chunk size.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const { uploadUuid, chunkIndex } = await params;
  const bad = checkUpload(uploadUuid, chunkIndex);
  if (bad) return bad;
  return toolboxPostChunk(request, `/media/video/uploads/${uploadUuid}/chunks/${chunkIndex}`);
}
