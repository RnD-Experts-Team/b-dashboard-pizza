import { NextRequest } from "next/server";
import { KPI, proxyKpi } from "@/app/api/data/_lib/kpi-proxy";

const ALLOWED = ["pending", "page", "per_page"] as const;
const NUMBER_RE = /^\d{1,6}$/;

/** GET /api/data/score-disputes?pending=1&page=1&per_page=20 → every store's disputes, newest first. */
export async function GET(request: NextRequest) {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of ALLOWED) {
    const value = incoming.get(name);
    if (value && NUMBER_RE.test(value)) query.set(name, value);
  }
  const search = query.size > 0 ? `?${query}` : "";
  return proxyKpi(request, KPI.disputes(), { method: "GET", search });
}
