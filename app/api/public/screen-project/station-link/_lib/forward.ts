import { NextResponse } from "next/server";

const SCREEN_PROJECT_BASE_URL =
  process.env.SCREEN_PROJECT_BASE_URL ||
  process.env.NEXT_PUBLIC_SCREEN_PROJECT_BASE_URL ||
  "https://control.screens.lcportal.cloud/api";

const UPSTREAM_TIMEOUT_MS = 15_000;

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_BAD_GATEWAY = 502;
const HTTP_GATEWAY_TIMEOUT = 504;

/** The link's secret: an opaque token from the URL. Bounded so a junk body can't be forwarded. */
const MAX_KEY_LENGTH = 512;
/**
 * The device secret the station page generates once: exactly 64 hex characters.
 * Matches "9f2c…" (64 of 0-9 / a-f, any case), e.g. "0123456789abcdef" repeated 4 times.
 * Rejects "abc123" (too short) and "zz" + 62 hex characters (not hex).
 * Tester: https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24&flags=i
 */
const DEVICE_PATTERN = /^[0-9a-f]{64}$/i;

export function badRequest(error: string) {
  return NextResponse.json({ error }, { status: HTTP_BAD_REQUEST });
}

/** Reads the request body as a JSON object; null when it is not one. */
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const parsed: unknown = JSON.parse(await request.text());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The two credentials every station-link call carries; null when either is missing or malformed. */
export function readCredentials(body: Record<string, unknown>): { key: string; device: string } | null {
  const { key, device } = body;
  if (typeof key !== "string" || key.length === 0 || key.length > MAX_KEY_LENGTH) return null;
  if (typeof device !== "string" || !DEVICE_PATTERN.test(device)) return null;
  return { key, device };
}

/**
 * POSTs `payload` to `{SCREEN_PROJECT_BASE_URL}/station-link/{path}` and passes
 * the answer through (status, body and the upstream's `Date` header, or this
 * server's time when it sent none: the station page measures its clock offset
 * from it, lib/screen-usage/clock-offset.ts). Public: the key + device secret in
 * the body are the only credentials, there is no user token.
 */
export async function forwardStationLink(path: "join" | "witness", payload: unknown): Promise<NextResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(`${SCREEN_PROJECT_BASE_URL}/station-link/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: controller.signal,
    });

    const date = upstream.headers.get("Date") || new Date().toUTCString();
    if (upstream.status === HTTP_NO_CONTENT) {
      return new NextResponse(null, { status: HTTP_NO_CONTENT, headers: { Date: date } });
    }

    const responseBody = await upstream.text();
    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: {
        "Content-Type": upstream.headers.get("Content-Type") || "application/json",
        "Cache-Control": "no-store",
        Date: date,
      },
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      return NextResponse.json({ error: "Upstream request timed out" }, { status: HTTP_GATEWAY_TIMEOUT });
    }
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: `Failed to reach screen project service: ${message}` },
      { status: HTTP_BAD_GATEWAY },
    );
  } finally {
    clearTimeout(timer);
  }
}
