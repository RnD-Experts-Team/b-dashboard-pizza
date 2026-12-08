import { NextRequest } from "next/server";
import { BASE_URL, proxyRawPost } from "@/app/api/maintenance-tickets/_lib/proxy";

type Params = { params: Promise<{ store: string; ticket: string; attachment: string }> };

/** POST multipart {file} -- replace a file on this ticket. Upstream keeps the old one as history. */
export async function POST(request: NextRequest, { params }: Params) {
  const { store, ticket, attachment } = await params;
  return proxyRawPost(
    request,
    `${BASE_URL}/stores/${encodeURIComponent(store)}/tickets/${encodeURIComponent(ticket)}/attachments/${encodeURIComponent(attachment)}/edit`,
  );
}
