import { NextRequest } from "next/server";
import { BASE_URL, proxyJsonPost } from "@/app/api/maintenance-tickets/_lib/proxy";

type Params = { params: Promise<{ store: string; ticket: string; warranty: string }> };

/** POST {body, expiry_date} -- edit a warranty on this ticket. Upstream keeps the old version. */
export async function POST(request: NextRequest, { params }: Params) {
  const { store, ticket, warranty } = await params;
  return proxyJsonPost(
    request,
    `${BASE_URL}/stores/${encodeURIComponent(store)}/tickets/${encodeURIComponent(ticket)}/warranties/${encodeURIComponent(warranty)}/edit`,
  );
}
