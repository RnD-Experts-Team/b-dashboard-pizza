import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/app/api/_lib/auth";
import { NOTIFICATIONS_BASE_URL } from "./proxy";

/**
 * What the Announcements routes check BEFORE a request is forwarded.
 *
 * The Notifications service validates everything again; this is the front door,
 * so a bad value never reaches it and never ends up shown to other users.
 */

const MEDIA_TYPES = new Set(["image", "gif", "video"]);

/** A path the Notifications service issued: `announcements/media/<uuid>.png`. */
const ISSUED_PATH = /^announcements\/[A-Za-z0-9][A-Za-z0-9._/-]*$/;

/** Giphy serves from media.giphy.com, i.giphy.com, media0.giphy.com … */
const GIPHY_HOST = /(^|\.)giphy\.com$/i;

function hostOf(url: string): string | null {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return null;
  }
}

const NOTIFICATIONS_HOST = hostOf(NOTIFICATIONS_BASE_URL);

/**
 * Where an announcement's or a comment's media may come from: a path the
 * Notifications service issued from one of its upload endpoints, or an https
 * address on Giphy (a picked GIF) or on the Notifications host itself.
 *
 * Anything else would make every reader's browser fetch a stranger's address.
 */
export function isAllowedMediaPath(value: string): boolean {
  if (value.length === 0 || value.length > 2048) return false;

  if (ISSUED_PATH.test(value)) {
    return !value.split("/").some((part) => part === ".." || part === ".");
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  return (
    GIPHY_HOST.test(url.hostname) ||
    (NOTIFICATIONS_HOST !== null && url.host.toLowerCase() === NOTIFICATIONS_HOST)
  );
}

/**
 * For the create / update / comment bodies: `media_path` and `media_type`, when
 * present, must be allowed values. Returns a message to reject with, or null.
 */
export function validateMediaFields(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return "The request body must be a JSON object";
  }
  const body = data as Record<string, unknown>;

  const path = body.media_path;
  if (path !== undefined && path !== null) {
    if (typeof path !== "string" || !isAllowedMediaPath(path)) {
      return "media_path is not an allowed media location";
    }
  }

  const type = body.media_type;
  if (type !== undefined && type !== null) {
    if (typeof type !== "string" || !MEDIA_TYPES.has(type)) {
      return "media_type must be image, gif or video";
    }
  }
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Query strings                                                             */
/* ────────────────────────────────────────────────────────────────────────── */

function badQuery(name: string): NextResponse {
  return errorResponse("INVALID_REQUEST", `Invalid ${name}`, 400);
}

/** `page` and `per_page` of the paged lists: whole numbers, when present. */
export function invalidPagingQuery(request: NextRequest): NextResponse | null {
  const params = request.nextUrl.searchParams;
  const page = params.get("page");
  if (page !== null && !/^\d{1,6}$/.test(page)) return badQuery("page");
  const perPage = params.get("per_page");
  if (perPage !== null && !/^\d{1,3}$/.test(perPage)) return badQuery("per_page");
  return null;
}

/** `q`, `limit` and `offset` of the GIF picker. */
export function invalidGifQuery(request: NextRequest): NextResponse | null {
  const params = request.nextUrl.searchParams;
  const limit = params.get("limit");
  if (limit !== null && !/^\d{1,3}$/.test(limit)) return badQuery("limit");
  const offset = params.get("offset");
  if (offset !== null && !/^\d{1,6}$/.test(offset)) return badQuery("offset");
  const q = params.get("q");
  if (q !== null && q.length > 100) return badQuery("q");
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Polls, mentions, reports                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

/** `{ option_ids: [3, 5] }`: 1–50 whole ids. The server checks the poll's own rules. */
export function validateVoteBody(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "Expected a JSON object";
  const ids = (data as Record<string, unknown>).option_ids;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50) return "Invalid option_ids";
  return ids.every((id) => Number.isSafeInteger(id) && (id as number) > 0) ? null : "Invalid option_ids";
}

/**
 * `{ answer: "..." }`: a string, nothing else. Its LENGTH is deliberately left to
 * the server: a too short / too long answer must come back as the server's own
 * 422 on `answer`, which the box shows under the field (the client checks first).
 * The cap only keeps a runaway body from travelling.
 */
export function validateAnswerBody(data: unknown): string | null {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "Expected a JSON object";
  const answer = (data as Record<string, unknown>).answer;
  if (typeof answer !== "string") return "Invalid answer";
  return answer.length > 20_000 ? "Invalid answer" : null;
}

/** `option_id`, `page`, `per_page` of the poll voters list. */
export function invalidVotersQuery(request: NextRequest): NextResponse | null {
  const paging = invalidPagingQuery(request);
  if (paging) return paging;
  const option = request.nextUrl.searchParams.get("option_id");
  if (option !== null && !/^[1-9]\d{0,9}$/.test(option)) return badQuery("option_id");
  return null;
}

/** `q` (required, 1–100 characters) and `limit` (1–20) of the @ search. */
export function invalidMentionQuery(request: NextRequest): NextResponse | null {
  const params = request.nextUrl.searchParams;
  const q = params.get("q");
  if (q === null || q.trim() === "" || q.length > 100) return badQuery("q");
  const limit = params.get("limit");
  if (limit !== null && !/^([1-9]|1\d|20)$/.test(limit)) return badQuery("limit");
  return null;
}

/**
 * `role[]` of the "By role" stores list: at most 20 names (the most a post can hold), each 1–255
 * characters. The role names themselves are the server's to judge: an unknown one just matches nobody.
 */
export function invalidAudienceStoresQuery(request: NextRequest): NextResponse | null {
  const roles = request.nextUrl.searchParams.getAll("role[]");
  if (roles.length > 20) return badQuery("role");
  if (roles.some((role) => role.trim() === "" || role.length > 255)) return badQuery("role");
  return null;
}

export const REPORT_LIST_NAMES: ReadonlySet<string> = new Set([
  "viewers",
  "unseen",
  "likers",
  "comments",
  "voters",
  "not_voted",
  "answers",
  "not_answered",
]);

/** Filters and paging of the reports. The server keeps the last word (422). */
export function invalidReportQuery(request: NextRequest): NextResponse | null {
  const params = request.nextUrl.searchParams;
  for (const name of ["from", "to"]) {
    const value = params.get(name);
    if (value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return badQuery(name);
  }
  const store = params.get("store_id");
  if (store !== null && !/^[\w-]{1,64}$/.test(store)) return badQuery("store_id");
  const paging = invalidPagingQuery(request);
  if (paging) return paging;
  const list = params.get("list");
  if (list !== null && !REPORT_LIST_NAMES.has(list)) return badQuery("list");
  const option = params.get("option_id");
  if (option !== null && !/^[1-9]\d{0,9}$/.test(option)) return badQuery("option_id");
  const format = params.get("format");
  if (format !== null && format !== "csv") return badQuery("format");
  if (format === "csv" && list === null) return badQuery("list");
  return null;
}
