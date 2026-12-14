import { NextRequest } from "next/server";
import { badRequest, forwardStationLink, readCredentials, readJsonObject } from "../_lib/forward";

const MAX_SEGMENTS = 500;
const MAX_FIELD_LENGTH = 64;

interface WitnessSegment {
  id: string;
  kind: string;
  state: string | null;
  started_at: string;
  ended_at: string;
}

function shortString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_FIELD_LENGTH;
}

/** Only the documented fields of a segment; null when one is missing or of the wrong type. */
function readSegment(raw: unknown): WitnessSegment | null {
  if (!raw || typeof raw !== "object") return null;
  const { id, kind, state, started_at, ended_at } = raw as Record<string, unknown>;
  if (!shortString(id) || !shortString(kind) || !shortString(started_at) || !shortString(ended_at)) return null;
  if (state !== null && state !== undefined && !shortString(state)) return null;
  return { id, kind, state: state ?? null, started_at, ended_at };
}

/**
 * POST /api/public/screen-project/station-link/witness
 * Public proxy — the station page reports what it witnessed (online / display /
 * audio / camera segments). Authenticated by the link key and the device
 * secret in the body, not by a user token.
 * Forwards `{ key, device, sent_at, clock_offset_ms?, segments }` to
 * POST {SCREEN_PROJECT_BASE_URL}/station-link/witness (204; 403 on a bad key/device).
 */
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return badRequest("Request body must be valid JSON");

  const credentials = readCredentials(body);
  if (!credentials) return badRequest("key and device are required");

  const { sent_at: sentAt, segments } = body;
  if (!shortString(sentAt)) return badRequest("sent_at is required");
  if (!Array.isArray(segments) || segments.length === 0 || segments.length > MAX_SEGMENTS) {
    return badRequest(`segments must hold 1 to ${MAX_SEGMENTS} rows`);
  }
  const rows = segments.map(readSegment);
  if (rows.some((row) => row === null)) return badRequest("segments are malformed");

  // The station's measured clock offset (server minus page, ms), unchanged; dropped when not a finite number.
  const clockOffset = body.clock_offset_ms;
  const offsetField = typeof clockOffset === "number" && Number.isFinite(clockOffset) ? { clock_offset_ms: clockOffset } : {};

  // Only forward the expected fields
  return forwardStationLink("witness", { ...credentials, sent_at: sentAt, ...offsetField, segments: rows });
}
