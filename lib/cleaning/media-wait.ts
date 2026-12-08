/* ────────────────────────────────────────────────────────────────────────── */
/*  How long has proof media been waiting to be processed? (no React)         */
/*                                                                            */
/*  The server never says when a file was uploaded in a usable form (`done_at` */
/*  is the store's wall clock stamped `+00:00`, so its offset can't be trusted */
/*  for minutes), so the browser remembers the moment it FIRST SAW each file   */
/*  still `pending` / `processing`. That memory survives a reload — without    */
/*  it a file stuck for hours would show fresh "Processing…" spinners again    */
/*  every time the page opens, which reads as "it is still working on it".     */
/*                                                                            */
/*  It is a best-effort hint only: every call swallows storage errors          */
/*  (private mode, quota, no `window`), and a missing/garbled entry just means */
/*  "first seen now". Entries expire after two days so the key can't grow.     */
/* ────────────────────────────────────────────────────────────────────────── */

const STORAGE_KEY = "cleaning.media-first-seen.v1";
/** A file still waiting after this long is not coming back by itself. */
const ENTRY_TTL_MS = 2 * 24 * 60 * 60_000;
const MAX_ENTRIES = 300;

type SeenMap = Record<string, number>;

function readMap(): SeenMap {
  try {
    if (typeof window === "undefined") return {};
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: SeenMap = {};
    for (const [id, at] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof at === "number" && Number.isFinite(at)) clean[id] = at;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeMap(map: SeenMap): void {
  try {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* storage full / blocked — the hint is optional */
  }
}

/**
 * Record the files in `ids` as "waiting since now" if they are new, and return
 * how long the OLDEST of them has been waiting, in ms (0 for a file first seen
 * just now, and 0 for an empty list).
 */
export function noteWaiting(ids: readonly number[], now: number = Date.now()): number {
  if (ids.length === 0) return 0;
  const map = readMap();
  let changed = false;

  for (const key of Object.keys(map)) {
    // Expired, or stamped in the future (clock moved back) — drop it.
    if (now - map[key] > ENTRY_TTL_MS || map[key] > now) {
      delete map[key];
      changed = true;
    }
  }

  let oldest = now;
  for (const id of ids) {
    const key = String(id);
    if (map[key] === undefined) {
      map[key] = now;
      changed = true;
    }
    oldest = Math.min(oldest, map[key]);
  }

  const keys = Object.keys(map);
  if (keys.length > MAX_ENTRIES) {
    // Keep the newest entries.
    keys
      .sort((a, b) => map[a] - map[b])
      .slice(0, keys.length - MAX_ENTRIES)
      .forEach((key) => delete map[key]);
    changed = true;
  }

  if (changed) writeMap(map);
  return Math.max(0, now - oldest);
}

/**
 * How long each of `ids` has been waiting, in ms, read without writing anything
 * — for drawing labels. A file the browser has no record of is simply left out
 * (storage blocked, or never polled), so callers can tell "unknown" from "new".
 */
export function waitedByMedia(
  ids: readonly number[],
  now: number = Date.now()
): Map<number, number> {
  const waited = new Map<number, number>();
  if (ids.length === 0) return waited;
  const map = readMap();
  for (const id of ids) {
    const at = map[String(id)];
    if (at !== undefined && at <= now) waited.set(id, now - at);
  }
  return waited;
}

/**
 * Past this long a file is "taking longer than usual": a photo is ready in
 * seconds and a long video in about a minute, so three minutes means the
 * compression is queued behind something or stuck.
 */
export const SLOW_AFTER_MS = 3 * 60_000;
/**
 * Past this long the compression worker is almost certainly not running — the
 * screen says so plainly and polling stops (it restarts on "Check again").
 */
export const GIVE_UP_MS = 30 * 60_000;

/**
 * "4 min" / "3 hr" / "2 days" in the viewer's language. Under a minute reads as
 * "1 min" so the label never says "0".
 */
export function formatWaited(ms: number, locale: string): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000));
  const unit = (value: number, name: "minute" | "hour" | "day") => {
    try {
      return new Intl.NumberFormat(locale, {
        style: "unit",
        unit: name,
        // Arabic's short units are a single letter ("د", "س") — spell them out.
        unitDisplay: locale.startsWith("ar") ? "long" : "short",
      }).format(value);
    } catch {
      return `${value} ${name}`;
    }
  };
  if (minutes < 60) return unit(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return unit(hours, "hour");
  return unit(Math.floor(hours / 24), "day");
}
