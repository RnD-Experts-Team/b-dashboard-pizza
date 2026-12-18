import { NextRequest } from "next/server";
import { toolboxPost } from "@/app/api/toolbox/_lib/toolbox-proxy";

/** POST /media/video/uploads: start a chunked MP4 upload → `{ upload_uuid, chunk_size_bytes, min_chunk_bytes }`. */
export async function POST(request: NextRequest) {
  return toolboxPost(request, "/media/video/uploads");
}
