import { NextRequest } from "next/server";
import { proxyToolbox } from "@/app/api/toolbox/_lib/proxy";

export const dynamic = "force-dynamic";

/**
 * The event Type list (FRONTEND_UPDATE_2026-11-30): `{ data: [{ id, name }] }`, sorted by name, deleted
 * types left out. Everyone may read it.
 */
export async function GET(request: NextRequest) {
  return proxyToolbox(request, "/calendar/types", { method: "GET" });
}

/** Add a type, `{ name }` → 201 `{ data: { id, name } }`. Super admin only (pizzasys `administer calendar types`); a duplicate name is a 422. */
export async function POST(request: NextRequest) {
  return proxyToolbox(request, "/calendar/types", { method: "POST", forwardBody: true });
}
