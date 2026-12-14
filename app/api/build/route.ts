import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/build → `{ build: "<id>" }`
 * The id of the build this server runs, read from `.next/BUILD_ID` (written by `next build`,
 * replaced by every deploy). The station page polls it to reload itself after a deploy
 * (lib/station-witness/build-reload.ts). Public and tiny; never cached. "unknown" when the
 * file can't be read, e.g. under `next dev` (the page then never reloads for a build).
 */
export async function GET() {
  let build = "unknown";
  try {
    build = (await readFile(path.join(process.cwd(), ".next", "BUILD_ID"), "utf8")).trim() || "unknown";
  } catch {
    /* no build file: unknown */
  }
  return NextResponse.json({ build }, { headers: { "Cache-Control": "no-store" } });
}
