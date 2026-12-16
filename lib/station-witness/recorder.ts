/**
 * Station witness recorder — a module singleton, no React.
 *
 * The station page (secret link, `components/screen-project/station/`) is a
 * witness: it tells ScreensPizza, straight from the store, whether the station
 * was connected, whether its page was really on screen, whether its speaker was
 * really audible and whether its camera was covered. The probe opens / changes /
 * closes segments here; this module keeps every one of them with exact
 * timestamps in a journal that is also saved to localStorage, and pushes the
 * whole journal in one request:
 *   - every 60 seconds,
 *   - ~1.5 s after any state change,
 *   - when the page is closed or reloaded (`pagehide`, `fetch(keepalive)`).
 * Open segments are pushed with `ended_at` = the push moment and the server
 * extends the same row (same ULID) on the next push.
 *
 * Modelled on `lib/screen-usage/recorder.ts` (same rules: back-dated changes,
 * per-tab journal, orphans adopted on the next load, rollover at 6 h). It is a
 * separate copy on purpose: the station has no user token and no store id.
 *
 * Must never affect the call: every entry point swallows its own errors and
 * nothing is awaited by callers.
 */

import { latestSuccessor } from "@/lib/screen-usage/successors";
import { bestSample, offsetFromDateHeader, withSample, type RoundTripSample } from "@/lib/screen-usage/clock-offset";

export type WitnessKind = "online" | "manager" | "display" | "audio" | "camera" | "mic" | "talk" | "video" | "hear";
/**
 * display: shown | hidden — audio: heard | silent — camera: ok | covered | missing —
 * mic: missing | dead (only trouble is recorded: no segment while the mic is fine) — online: null —
 * manager: the user id of the manager connected to the station (digits). The backend files every
 * other segment under the manager connected during it; time with no manager is not stored.
 * talk / video: per manager, state = that manager's user id (digits): their voice arrived at the
 * station at speaking level / their camera's frames arrived and were decoded (shared contract §5).
 * hear: per manager, state = that manager's user id (digits): their microphone track is subscribed,
 * unmuted and its RTP packets and real (not concealed) decoded samples keep arriving, whatever the level (stored as st_hear
 * `receiving`). The station only confirms the audio ARRIVES; talking is the manager's own
 * speaking detection (`speak` on the manager page).
 */
/** camera / mic `off`: switched off from the dashboard by a manager (not trouble). */
export type WitnessState = "shown" | "hidden" | "heard" | "silent" | "ok" | "covered" | "missing" | "dead" | "off" | `${number}` | null;

/** What the browser sends (the shared contract's `WitnessSegment`). */
export interface WitnessSegment {
  id: string;
  kind: WitnessKind;
  state: WitnessState;
  started_at: string;
  ended_at: string;
}

const WITNESS_URL = "/api/public/screen-project/station-link/witness";
const FLUSH_INTERVAL_MS = 60_000;
/** After a state change, wait for the changes that come with it, then push once. */
const CHANGE_FLUSH_DELAY_MS = 1_500;
/** How often an open segment's "still alive" time is saved. */
const HEARTBEAT_MS = 30_000;
/** A journal whose tab hasn't saved a heartbeat for this long (3 min) belongs to a dead tab. */
const ORPHAN_AFTER_MS = 180_000;
/** Open segments longer than this (6 h) are split so no single row grows unbounded. */
const ROLLOVER_MS = 21_600_000;
const MAX_PER_REQUEST = 500;
/** keepalive bodies are limited to 64 KB */
const MAX_PER_KEEPALIVE = 120;
const MAX_ENTRIES = 3000;
const PUSH_TIMEOUT_MS = 20_000;
const PERSIST_DELAY_MS = 1_000;
/** A journal adopted from an earlier page load is pushed this long after the page starts. */
const ADOPTED_FLUSH_DELAY_MS = 5_000;
const STORAGE_PREFIX = "station-witness:journal:";

/** Crockford base32, for ULIDs: 10 time chars + 16 random chars. */
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ULID_TIME_CHARS = 10;
const ULID_RANDOM_CHARS = 16;
const TAB_ID_CHARS = 12;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const TAG_RADIX = 36;

const HTTP_CLIENT_ERROR = 400;
const HTTP_SERVER_ERROR = 500;
const HTTP_REQUEST_TIMEOUT = 408;
const HTTP_TOO_EARLY = 425;
const HTTP_TOO_MANY_REQUESTS = 429;
/** Throttled or timed out: worth another try. Any other 4xx is a permanent refusal. */
const RETRYABLE_STATUSES = new Set([HTTP_REQUEST_TIMEOUT, HTTP_TOO_EARLY, HTTP_TOO_MANY_REQUESTS]);
const HTTP_UNPROCESSABLE = 422;
/**
 * Kinds an older ScreensPizza refuses (hear: 2026-12-14). It refuses the WHOLE batch (422), and a
 * refused batch is dropped: so on a 422 the batch is sent once more without them.
 */
const NEWER_KINDS: readonly WitnessKind[] = ["hear"];

interface Entry {
  id: string;
  kind: WitnessKind;
  state: WitnessState;
  startedAt: number;
  /** null while open */
  endedAt: number | null;
  /** Last moment the segment was known to be open (crash recovery). */
  lastSeenAt: number;
}

interface SavedJournal {
  heartbeatAt: number;
  /** Which link the rows belong to (a short hash, never the key itself). */
  link: string;
  entries: Entry[];
}

interface Credentials {
  key: string;
  device: string;
  link: string;
}

const tabId = randomId(TAB_ID_CHARS);
const entries = new Map<string, Entry>();
/** Segments split internally (rollover) → their continuation, so callers' old ids keep working. */
const successors = new Map<string, string>();
let credentials: Credentials | null = null;
let started = false;
let changeFlushTimer: ReturnType<typeof setTimeout> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let lastPush: WitnessRecorderSnapshot["lastPush"] = null;
/**
 * Server clock minus this page's, from the `Date` header of the last pushes' answers
 * (clock-offset.ts); the shortest round trip among them is sent as `clock_offset_ms`.
 */
let offsetSamples: RoundTripSample[] = [];
/**
 * Closed segments the server has taken, kept for LIVE_DELIVERED_MS after they left the journal:
 * the live rows (liveRows()) still carry them, so a manager page that has not re-read the
 * server yet does not lose them in between.
 */
const recentlyDelivered = new Map<string, { entry: Entry; at: number }>();
/** Run first on pagehide, so a tracker can end its segments at their last evidence before the rest end now. */
const pageHideListeners = new Set<() => void>();
/** A delivered segment stays in the live rows this long: longer than the manager page's 30 s re-read. */
const LIVE_DELIVERED_MS = 180_000;

/* ── Ids ───────────────────────────────────────────────────────────────── */

function randomId(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => B32[b % B32.length]).join("");
}

function ulid(at = Date.now()): string {
  const head = Array.from(
    { length: ULID_TIME_CHARS },
    (_, i) => B32[Math.floor(at / B32.length ** (ULID_TIME_CHARS - 1 - i)) % B32.length],
  ).join("");
  return head + randomId(ULID_RANDOM_CHARS);
}

/** FNV-1a, only to tell two links' journals apart without storing the secret. */
function linkTag(key: string): string {
  const hash = [...key].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), FNV_PRIME), FNV_OFFSET);
  return (hash >>> 0).toString(TAG_RADIX);
}

/* ── Persistence (per-tab localStorage journal) ─────────────────────────── */

function storageKey(id = tabId) {
  return STORAGE_PREFIX + id;
}

function openEntries(): Entry[] {
  return [...entries.values()].filter((e) => e.endedAt === null);
}

/** Entries are replaced, never edited in place. */
function patch(e: Entry, changes: Partial<Entry>) {
  entries.set(e.id, { ...e, ...changes });
}

function persistNow() {
  try {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (entries.size === 0 || !credentials) {
      localStorage.removeItem(storageKey());
      return;
    }
    const saved: SavedJournal = { heartbeatAt: Date.now(), link: credentials.link, entries: [...entries.values()] };
    localStorage.setItem(storageKey(), JSON.stringify(saved));
  } catch {
    /* storage full / blocked — the in-memory journal still works */
  }
}

function persistSoon() {
  if (persistTimer) return;
  persistTimer = setTimeout(persistNow, PERSIST_DELAY_MS);
}

function isEntry(e: unknown): e is Entry {
  if (!e || typeof e !== "object") return false;
  const x = e as Record<string, unknown>;
  return (
    typeof x.id === "string" &&
    typeof x.kind === "string" &&
    typeof x.startedAt === "number" &&
    typeof x.lastSeenAt === "number" &&
    (x.endedAt === null || typeof x.endedAt === "number")
  );
}

function readJournal(key: string): SavedJournal | null {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null") as SavedJournal | null;
    if (!saved || !Array.isArray(saved.entries)) return null;
    return { ...saved, entries: saved.entries.filter(isEntry) };
  } catch {
    return null; // corrupt: the caller removes it
  }
}

/** Takes one other tab's journal over, unless that tab is still alive. */
function adoptJournal(key: string, link: string, now: number) {
  const saved = readJournal(key);
  const tabEnded = saved?.entries.every((e) => e.endedAt !== null) ?? true;
  if (saved && !tabEnded && now - saved.heartbeatAt < ORPHAN_AFTER_MS) return; // that tab is alive
  // Rows recorded under another link (it was rotated, or this PC was given
  // another station) must not be reported under this one.
  if (saved?.link === link) {
    saved.entries.forEach((e) => {
      // What the dead tab left open ends at the last moment it was seen alive.
      entries.set(e.id, e.endedAt === null ? { ...e, endedAt: Math.max(e.startedAt, e.lastSeenAt) } : e);
    });
  }
  localStorage.removeItem(key);
}

/** Close what a dead tab left open at the last moment it was seen, and take its journal over. */
function adoptOrphans() {
  try {
    if (!credentials) return;
    const { link } = credentials;
    const now = Date.now();
    const own = storageKey();
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))
      .filter((key): key is string => !!key && key.startsWith(STORAGE_PREFIX) && key !== own)
      .forEach((key) => adoptJournal(key, link, now));
    trim();
  } catch {
    /* ignore a corrupt journal */
  }
}

/* ── Lifecycle ─────────────────────────────────────────────────────────── */

function heartbeat() {
  const now = Date.now();
  openEntries().forEach((e) => patch(e, { lastSeenAt: now }));
  persistNow();
}

function onPageHide(event: PageTransitionEvent) {
  try {
    if (!event.persisted) {
      pageHideListeners.forEach((listener) => {
        try {
          listener();
        } catch {
          /* a broken listener never stops the rest */
        }
      });
      // The page is going away for good: everything ends now. The journal is
      // saved first, so whatever the keepalive push doesn't deliver is pushed
      // by the next page load.
      const now = Date.now();
      openEntries().forEach((e) => patch(e, { endedAt: now, lastSeenAt: now }));
    }
    heartbeat();
  } catch {
    /* ignore */
  }
  flush(true);
}

function ensureStarted() {
  if (started || typeof window === "undefined" || !credentials) return;
  started = true;
  adoptOrphans();
  // Module-lifetime timers: the recorder lives as long as the page.
  setInterval(() => flush(false), FLUSH_INTERVAL_MS);
  setInterval(heartbeat, HEARTBEAT_MS);
  window.addEventListener("pagehide", onPageHide);
  // Push whatever an earlier page load left behind.
  if (entries.size > 0) setTimeout(() => flush(false), ADOPTED_FLUSH_DELAY_MS);
}

/** Over the cap: the oldest closed segments go first (open ones are never dropped). */
function trim() {
  const excess = entries.size - MAX_ENTRIES;
  if (excess <= 0) return;
  [...entries.values()]
    .filter((e) => e.endedAt !== null)
    .slice(0, excess)
    .forEach((e) => entries.delete(e.id));
}

/**
 * Pushes for a change go out at most this often. On a bad connection the audio and video
 * trackers open and close every few seconds, and a push 1.5 s after each change made every
 * station a constant stream of requests. The manager pages get the rows live over LiveKit
 * (live-rows.ts), so the server can wait; the 60 s push and pagehide still carry everything.
 */
const CHANGE_FLUSH_MIN_GAP_MS = 20_000;
let lastChangeFlushAt = 0;

function scheduleChangeFlush() {
  if (changeFlushTimer) return; // the pending push already carries this change
  const delay = Math.max(CHANGE_FLUSH_DELAY_MS, lastChangeFlushAt + CHANGE_FLUSH_MIN_GAP_MS - Date.now());
  changeFlushTimer = setTimeout(() => {
    changeFlushTimer = null;
    lastChangeFlushAt = Date.now();
    flush(false);
  }, delay);
}

/** Follows rollover continuations, any number, to the segment an id stands for today (successors.ts compresses the chain). */
function resolve(id: string | null): Entry | undefined {
  return id ? entries.get(latestSuccessor(successors, id)) : undefined;
}

/* ── Public API ─────────────────────────────────────────────────────────── */

export interface OpenWitnessSegment {
  kind: WitnessKind;
  state?: WitnessState;
  /** When it actually started (default: now). */
  at?: number;
}

export interface WitnessRecorderSnapshot {
  pending: number;
  open: number;
  pushing: boolean;
  lastPush: { at: number; ok: boolean; status: number | null; count: number; keepalive: boolean; error?: string } | null;
}

export const witnessRecorder = {
  /**
   * Who is reporting: the link's key and this device's secret. Must be called
   * before `open` (segments opened without credentials are refused).
   */
  configure(key: string, device: string) {
    try {
      if (!key || !device) return;
      const link = linkTag(key);
      if (credentials && credentials.link !== link) {
        // Another link on the same page load: the old rows can't be sent under it.
        entries.clear();
        successors.clear();
        recentlyDelivered.clear();
      }
      credentials = { key, device, link };
      ensureStarted();
    } catch {
      /* never break the call */
    }
  },

  /** Opens a segment and returns its id (null if anything went wrong). */
  open(seg: OpenWitnessSegment): string | null {
    try {
      if (!credentials) return null;
      ensureStarted();
      const at = Math.min(seg.at ?? Date.now(), Date.now());
      const id = ulid(at);
      entries.set(id, {
        id,
        kind: seg.kind,
        state: seg.state ?? null,
        startedAt: at,
        endedAt: null,
        lastSeenAt: Date.now(),
      });
      trim();
      persistSoon();
      scheduleChangeFlush();
      return id;
    } catch {
      return null;
    }
  },

  /**
   * The segment's state changed at `at` (e.g. display shown → hidden): closes
   * it there and opens its continuation in the new state from the same moment.
   * Returns the new segment's id (the old id if nothing changed).
   */
  transition(id: string | null, state: WitnessState, at = Date.now()): string | null {
    try {
      const e = resolve(id);
      if (!e || e.endedAt !== null || e.state === state) return e?.id ?? id;
      const cut = Math.min(Math.max(at, e.startedAt), Date.now());
      patch(e, { endedAt: cut, lastSeenAt: cut });
      return witnessRecorder.open({ kind: e.kind, state, at: cut });
    } catch {
      return id;
    }
  },

  /** Idempotent: closing an already-closed (or unknown) id does nothing. */
  close(id: string | null, opts: { at?: number } = {}) {
    try {
      const e = resolve(id);
      if (!e || e.endedAt !== null) return;
      const at = Math.min(Math.max(opts.at ?? Date.now(), e.startedAt), Date.now());
      patch(e, { endedAt: at, lastSeenAt: at });
      persistSoon();
      scheduleChangeFlush();
    } catch {
      /* never break the call */
    }
  },

  /** For the station's debug overlay. */
  snapshot(): WitnessRecorderSnapshot {
    return { pending: entries.size, open: openEntries().length, pushing: flushing, lastPush };
  },

  /**
   * The rows as the server has them or will get them, for the manager pages in the room
   * (station/live-rows.ts): every segment in the journal, open ones ending `now`, and the
   * ones delivered in the last LIVE_DELIVERED_MS, in the exact form a push sends them.
   */
  liveRows(now = Date.now()): WitnessSegment[] {
    try {
      recentlyDelivered.forEach(({ at }, id) => {
        if (now - at > LIVE_DELIVERED_MS || entries.has(id)) recentlyDelivered.delete(id);
      });
      return [...[...recentlyDelivered.values()].map(({ entry }) => entry), ...entries.values()].map((e) => report(e, now));
    } catch {
      return [];
    }
  },

  /** Push the journal now (debug). */
  pushNow() {
    flush(false);
  },

  /**
   * Called when the page goes away for good, before every still-open segment is ended at that
   * moment: close yours at their last evidence here. Returns the unsubscribe.
   */
  onPageHide(listener: () => void): () => void {
    pageHideListeners.add(listener);
    return () => {
      pageHideListeners.delete(listener);
    };
  },
};

/* ── Push ──────────────────────────────────────────────────────────────── */

/** Split open segments that have run too long, so each row stays bounded. */
function rollover(now: number) {
  openEntries()
    .filter((e) => now - e.startedAt >= ROLLOVER_MS)
    .forEach((e) => {
      patch(e, { endedAt: now, lastSeenAt: now });
      const next = witnessRecorder.open({ kind: e.kind, state: e.state, at: now });
      if (next) successors.set(e.id, next);
    });
}

function report(e: Entry, now: number): WitnessSegment {
  const end = Math.max(e.startedAt, e.endedAt ?? now);
  return {
    id: e.id,
    kind: e.kind,
    state: e.state,
    started_at: new Date(e.startedAt).toISOString(),
    ended_at: new Date(end).toISOString(),
  };
}

/** Closed segments the server has now (or refused for good) leave the journal; open ones stay. */
function forget(batch: Entry[], endedAtWhenSent: Map<string, number | null>) {
  batch
    .filter((e) => {
      const sentEnd = endedAtWhenSent.get(e.id);
      return sentEnd !== null && sentEnd !== undefined && entries.get(e.id)?.endedAt === sentEnd;
    })
    .forEach((e) => {
      const kept = entries.get(e.id);
      if (kept) recentlyDelivered.set(e.id, { entry: kept, at: Date.now() });
      entries.delete(e.id);
    });
  persistNow();
}

async function post(creds: Credentials, segments: WitnessSegment[], now: number, keepalive: boolean, signal?: AbortSignal) {
  const best = bestSample(offsetSamples);
  const requestStart = Date.now();
  const res = await fetch(WITNESS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      key: creds.key,
      device: creds.device,
      sent_at: new Date(now).toISOString(),
      // Omitted until one push has been answered: the server then falls back to arrival - sent_at.
      ...(best ? { clock_offset_ms: Math.round(best.offsetMs) } : {}),
      segments,
    }),
    keepalive,
    cache: "no-store",
    signal,
  });
  // Answered by the server (through the proxy): its Date header against this request's midpoint.
  const sample = res.ok ? offsetFromDateHeader(res.headers.get("Date"), requestStart, Date.now()) : null;
  if (sample) offsetSamples = withSample(offsetSamples, sample);
  return res;
}

async function push(creds: Credentials, batch: Entry[], now: number, keepalive: boolean) {
  const segments = batch.map((e) => report(e, now));
  const endedAtWhenSent = new Map(batch.map((e) => [e.id, e.endedAt] as const));
  // A keepalive push runs while the page unloads: no timer, no abort.
  const controller = keepalive ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), PUSH_TIMEOUT_MS) : null;
  try {
    let res = await post(creds, segments, now, keepalive, controller?.signal);
    const older = segments.filter((s) => !NEWER_KINDS.includes(s.kind));
    if (res.status === HTTP_UNPROCESSABLE && older.length > 0 && older.length < segments.length) {
      // An older server: the rows it knows still get there (the newer ones are dropped with this batch).
      res = await post(creds, older, now, keepalive, controller?.signal);
    }
    const { status } = res;
    lastPush = { at: Date.now(), ok: res.ok, status, count: segments.length, keepalive };
    const refused =
      !res.ok && status >= HTTP_CLIENT_ERROR && status < HTTP_SERVER_ERROR && !RETRYABLE_STATUSES.has(status);
    // Delivered, or refused for good (the same rows would be refused again): done.
    // 5xx / throttled: still in the journal, the next push retries.
    if (res.ok || refused) forget(batch, endedAtWhenSent);
  } catch (err) {
    // Network error / timeout: still in the journal — the next push retries.
    lastPush = { at: Date.now(), ok: false, status: null, count: segments.length, keepalive, error: String(err) };
  } finally {
    if (timer) clearTimeout(timer);
    if (!keepalive) flushing = false;
  }
}

function flush(keepalive: boolean) {
  if (entries.size === 0 || !credentials) return;
  if (flushing && !keepalive) return;

  try {
    const now = Date.now();
    rollover(now);
    // Closed segments first: they are final and must not wait behind open ones.
    const batch = [...entries.values()]
      .sort((a, b) => Number(a.endedAt === null) - Number(b.endedAt === null))
      .slice(0, keepalive ? MAX_PER_KEEPALIVE : MAX_PER_REQUEST);
    batch.filter((e) => e.endedAt === null).forEach((e) => patch(e, { lastSeenAt: now }));
    persistNow();
    if (batch.length === 0) return;
    if (!keepalive) flushing = true;
    void push(credentials, batch, now, keepalive);
  } catch {
    flushing = false;
  }
}
