import { NextRequest } from "next/server";
import { BASE_URL, proxyRawPost } from "@/app/api/maintenance-tickets/_lib/proxy";

type Params = { params: Promise<{ attachment: string }> };

/** POST multipart {file} -- replace any file (the MOS). Upstream keeps the old one as history. */
export async function POST(request: NextRequest, { params }: Params) {
  const { attachment } = await params;
  return proxyRawPost(request, `${BASE_URL}/attachments/${encodeURIComponent(attachment)}/edit`);
}
