import { NextRequest } from "next/server";
import { badRequest, forwardStationLink, readCredentials, readJsonObject } from "../_lib/forward";

const MAX_UA_LENGTH = 512;
const MAX_LABEL_LENGTH = 128;

type DeviceInfo = Partial<{
  ua: string;
  screen_w: number;
  screen_h: number;
  touch: number;
  mobile: boolean;
  /** How many screens the browser sees, and the name of the one the page is on (monitor check). */
  screens: number;
  screen_label: string;
}>;

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Only the documented fields of `info`, each with its documented type; anything else is dropped. */
function readInfo(raw: unknown): DeviceInfo | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const info = raw as Record<string, unknown>;
  const picked: DeviceInfo = {
    ua: typeof info.ua === "string" ? info.ua.slice(0, MAX_UA_LENGTH) : undefined,
    screen_w: finiteNumber(info.screen_w),
    screen_h: finiteNumber(info.screen_h),
    touch: finiteNumber(info.touch),
    mobile: typeof info.mobile === "boolean" ? info.mobile : undefined,
    screens: finiteNumber(info.screens),
    screen_label: typeof info.screen_label === "string" ? info.screen_label.slice(0, MAX_LABEL_LENGTH) : undefined,
  };
  // JSON.stringify drops the undefined ones.
  return picked;
}

/**
 * POST /api/public/screen-project/station-link/join
 * Public proxy — the station page's secret link. Authenticated by the link key
 * and the device secret in the body, not by a user token.
 * Forwards `{ key, device, info }` to POST {SCREEN_PROJECT_BASE_URL}/station-link/join
 * (200 token response, 404 unknown_link, 423 device_mismatch, 429 throttled).
 */
export async function POST(request: NextRequest) {
  const body = await readJsonObject(request);
  if (!body) return badRequest("Request body must be valid JSON");

  const credentials = readCredentials(body);
  if (!credentials) return badRequest("key and device are required");

  // Only forward the expected fields
  return forwardStationLink("join", { ...credentials, info: readInfo(body.info) });
}
