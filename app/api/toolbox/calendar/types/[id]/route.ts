import { NextRequest } from "next/server";
import { proxyToolbox, seg } from "@/app/api/toolbox/_lib/proxy";

export const dynamic = "force-dynamic";

/** Rename a type, `{ name }` → 200 `{ data: { id, name } }`. Super admin only. An unknown or deleted id is a 404, a duplicate name a 422. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyToolbox(request, `/calendar/types/${seg(id)}`, { method: "POST", forwardBody: true });
}

/** Delete a type → 204. Events that used it keep showing its name; adding the same name again brings it back. Super admin only. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyToolbox(request, `/calendar/types/${seg(id)}`, { method: "DELETE" });
}
