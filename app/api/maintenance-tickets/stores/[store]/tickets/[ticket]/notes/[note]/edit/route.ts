import { NextRequest } from "next/server";
import { BASE_URL, proxyJsonPost } from "@/app/api/maintenance-tickets/_lib/proxy";

type Params = { params: Promise<{ store: string; ticket: string; note: string }> };

/** POST {body} -- edit a note on this ticket. Upstream keeps the old version as history. */
export async function POST(request: NextRequest, { params }: Params) {
  const { store, ticket, note } = await params;
  return proxyJsonPost(
    request,
    `${BASE_URL}/stores/${encodeURIComponent(store)}/tickets/${encodeURIComponent(ticket)}/notes/${encodeURIComponent(note)}/edit`,
  );
}
