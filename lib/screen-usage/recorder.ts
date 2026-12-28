/**
 * Screen Project usage recorder — a module singleton, no React.
 *
 * Probes open/close segments; the recorder keeps every one of them, with exact
 * timestamps, in a journal that is also saved to localStorage — so nothing
 * between two pushes is lost if the tab crashes, is killed or the browser
 * closes. The whole journal is pushed to ScreensPizza in one request:
 *   - every 5 minutes,
 *   - shortly after a station disconnects (a session segment closes),
 *   - when the page is closed, reloaded or left (`pagehide`).
 * Open segments are pushed with `ended_at` = the moment of the push (what was
 * actually observed so far) and the server extends the same row on the next
 * push, so a segment is one row however long it lasts.
 *
 * Exactness rules:
 *   - every change carries the time it actually happened (`at`), so a state
 *     detected a few samples late is back-dated to when it started;
 *   - talking time comes from LiveKit's speaking events (start/stop
 *     timestamps), never from periodic sampling — background tabs throttle
 *     timers to once a minute, which made sampled counts useless;
 *   - a journal left behind by a closed/crashed tab is adopted on the next
 *     page load: its open segments end at the last moment they were seen
 *     alive, and it is pushed;
 *   - no time across a sleep / frozen page counts (lib/screen-usage/page-gap.ts):
 *     a 1 s watchdog tick (and visibilitychange / resume / pageshow, and every
 *     call into this recorder) notices when the page stood still for more than
 *     5 s, ends every open segment at the last tick + 1 s and reopens from now
 *     only what is still true (the camera as `unverified`); callers' ids follow
 *     to the continuation (`successors`), and probes are told (onPageGap) so they
 *     drop what they had seen before the gap.
 *
 * Must never affect the call: every entry point swallows its own errors and
 * nothing is awaited by callers.
 */

import { screenUsageService } from "@/lib/api/services/screen-usage.service";
import type { FaceDetectorStatus } from "./face-detector";
import type { ControlAction, UsageKind, UsageSegmentReport, UsageState, UsageSurface } from "./types";
import type { RecordedUsageKind } from "./recorded-kind";
import { PAGE_TICK_MS, aliveUntil, continuationAfterGap, gapStep } from "./page-gap";
import { latestSuccessor } from "./successors";
import { freshClockOffset, type ClockOffset } from "./clock-offset";

const FLUSH_INTERVAL_MS = 5 * 60_000;
/** After a station disconnects, wait for its sibling tiles to close too, then push once. */
const DISCONNECT_FLUSH_DELAY_MS = 1_500;
/** How often an open segment's "still alive" time is saved. */
const HEARTBEAT_MS = 30_000;
/** A journal whose tab hasn't saved a heartbeat for this long belongs to a dead tab. */
const ORPHAN_AFTER_MS = 3 * 60_000;
/** The backend keeps at most this many characters of a control value (a device label, a link). */
const CONTROL_VALUE_MAX = 120;

/** Open segments longer than this are split so no single row grows unbounded. */
const ROLLOVER_MS = 6 * 60 * 60_000;
const MAX_PER_REQUEST = 500;
const MAX_PER_KEEPALIVE = 120; // keepalive bodies are limited to 64 KB
const MAX_ENTRIES = 3000;
const STORAGE_PREFIX = "screen-usage:journal:";
/** A session cut by a sleep / frozen page ends with this reason; its continuation starts at the wake. */
const GAP_END_REASON = "page_gap";

interface Entry {
  id: string;
  storeId: string;
  room: string | null;
  kind: RecordedUsageKind;
  state: UsageState;
  surface: UsageSurface;
  startedAt: number;
  /** null while open */
  endedAt: number | null;
  /** Last moment the segment was known to be open (crash recovery). */
  lastSeenAt: number;
  talkingMs: number;
  /** Set while the manager is speaking into this (mic / talk_all) segment. */
  speakingSince: number | null;
  endReason: string | null;
  /** kind `control` only: what was changed on the station, and to what. */
  action?: ControlAction;
  value?: string | null;
}

// Declared before anything that builds an id at module load (tabId below).
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const tabId = randomId(12);
const entries = new Map<string, Entry>();
/** Segments split internally (rollover, page gap) → their continuation, so callers' old ids keep working. */
const successors = new Map<string, string>();
let started = false;
/** The watchdog's last tick (null until the recorder starts). */
let lastTickAt: number | null = null;
const gapListeners = new Set<(gap: { cutAt: number; at: number }) => void>();
let disconnectFlushTimer: ReturnType<typeof setTimeout> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let flushing = false;
let intervalStartedAt = 0;
let disconnectPushAt: number | null = null;
/** Server clock minus this page's, as last measured (usageRecorder.setClockOffset); null: never. */
let clockOffset: ClockOffset | null = null;

/* ── Ids (ULID: 10 time chars + 16 random chars, Crockford base32) ────── */


function randomId(length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += B32[b % 32];
  return out;
}

function ulid(at = Date.now()): string {
  let time = at;
  let head = "";
  for (let i = 0; i < 10; i++) {
    head = B32[time % 32] + head;
    time = Math.floor(time / 32);
  }
  return head + randomId(16);
}

/* ── Persistence (per-tab localStorage journal) ─────────────────────────── */

function storageKey(id = tabId) {
  return STORAGE_PREFIX + id;
}

function persistNow() {
  notify();
  try {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    if (entries.size === 0) {
      localStorage.removeItem(storageKey());
      return;
    }
    localStorage.setItem(storageKey(), JSON.stringify({ heartbeatAt: Date.now(), entries: [...entries.values()] }));
  } catch {
    /* storage full / blocked — the in-memory journal still works */
  }
}

function persistSoon() {
  notify();
  if (persistTimer) return;
  persistTimer = setTimeout(persistNow, 1_000);
}

/** Close what a dead tab left open at the last moment it was seen, and take its journal over. */
function adoptOrphans() {
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(STORAGE_PREFIX) || key === storageKey()) continue;
      const saved = JSON.parse(localStorage.getItem(key) ?? "null") as { heartbeatAt: number; entries: Entry[] } | null;
      const tabEnded = saved?.entries.every((e) => e.endedAt !== null) ?? true;
      if (saved && !tabEnded && now - saved.heartbeatAt < ORPHAN_AFTER_MS) continue; // that tab is alive
      for (const e of saved?.entries ?? []) {
        if (e.endedAt === null) {
          e.endedAt = Math.max(e.startedAt, e.lastSeenAt);
          if (e.speakingSince !== null) e.talkingMs += Math.max(0, e.endedAt - e.speakingSince);
          e.speakingSince = null;
          if (e.kind === "session") e.endReason ??= "page_closed";
        }
        entries.set(e.id, e);
      }
      localStorage.removeItem(key);
    }
  } catch {
    /* ignore a corrupt journal */
  }
}

/* ── Lifecycle ─────────────────────────────────────────────────────────── */

function heartbeat() {
  checkPageGap();
  const now = Date.now();
  for (const e of entries.values()) if (e.endedAt === null) e.lastSeenAt = now;
  persistNow();
}

function onPageHide(event: PageTransitionEvent) {
  try {
    if (!event.persisted) {
      // The page is going away for good: everything ends now, or at the last moment the
      // page was alive if it is closed straight out of a sleep. The journal is saved
      // first, so whatever the keepalive push doesn't deliver is pushed by the next page load.
      const end = aliveUntil(lastTickAt, Date.now());
      for (const e of entries.values()) {
        if (e.endedAt !== null) continue;
        const at = Math.max(end, e.startedAt);
        endSpeaking(e, at);
        e.endedAt = at;
        e.lastSeenAt = at;
        if (e.kind === "session") e.endReason ??= "page_closed";
      }
    }
    heartbeat();
  } catch {
    /* ignore */
  }
  flush(true);
}

function ensureStarted() {
  if (started || typeof window === "undefined") return;
  started = true;
  adoptOrphans();
  // Module-lifetime timers: the recorder lives as long as the page.
  intervalStartedAt = Date.now();
  lastTickAt = intervalStartedAt;
  setInterval(() => flush(false), FLUSH_INTERVAL_MS);
  setInterval(heartbeat, HEARTBEAT_MS);
  setInterval(checkPageGap, PAGE_TICK_MS);
  // A woken or restored page checks at once, before any sampler or LiveKit event runs on stale state.
  document.addEventListener("visibilitychange", checkPageGap);
  document.addEventListener("resume", checkPageGap);
  window.addEventListener("pageshow", checkPageGap);
  window.addEventListener("pagehide", onPageHide);
  // Push whatever an earlier tab left behind.
  if (entries.size > 0) setTimeout(() => flush(false), 5_000);
}

function trim() {
  if (entries.size <= MAX_ENTRIES) return;
  for (const [id, e] of entries) {
    if (entries.size <= MAX_ENTRIES) break;
    if (e.endedAt !== null) entries.delete(id);
  }
}

/**
 * Disconnect pushes at most this often: on a bad connection tiles drop and come back again and
 * again, and each push is a request the auth server must check. What is not pushed now goes with
 * the next push (nothing is lost: the journal keeps it).
 */
const DISCONNECT_PUSH_MIN_GAP_MS = 30_000;
let lastDisconnectPushAt = 0;

function scheduleDisconnectFlush() {
  if (disconnectFlushTimer) clearTimeout(disconnectFlushTimer);
  const delay = Math.max(DISCONNECT_FLUSH_DELAY_MS, lastDisconnectPushAt + DISCONNECT_PUSH_MIN_GAP_MS - Date.now());
  disconnectPushAt = Date.now() + delay;
  disconnectFlushTimer = setTimeout(() => {
    disconnectFlushTimer = null;
    disconnectPushAt = null;
    lastDisconnectPushAt = Date.now();
    flush(false);
  }, delay);
}

/** The entry an id stands for now: the end of its successor chain, any length (successors.ts compresses it). */
function resolve(id: string | null): Entry | undefined {
  return id ? entries.get(latestSuccessor(successors, id)) : undefined;
}

function endSpeaking(e: Entry, at: number) {
  if (e.speakingSince === null) return;
  e.talkingMs += Math.max(0, at - e.speakingSince);
  e.speakingSince = null;
}

/**
 * The page stood still from `cutAt` to `now`: every open segment ends at `cutAt` (its talking
 * time too) and only what is still true reopens at `now`, not speaking (the next speaking
 * event starts that again). The old id leads to the continuation.
 */
function splitAtGap(cutAt: number, now: number) {
  [...entries.values()]
    .filter((e) => e.endedAt === null)
    .forEach((e) => {
      const end = Math.min(Math.max(cutAt, e.startedAt), now);
      endSpeaking(e, end);
      e.endedAt = end;
      e.lastSeenAt = end;
      if (e.kind === "session") e.endReason ??= GAP_END_REASON;
      const next = continuationAfterGap(e.kind, e.state);
      if (!next.reopen) return;
      const id = usageRecorder.open({ storeId: e.storeId, room: e.room, kind: e.kind, state: next.state, surface: e.surface, at: now });
      if (id) successors.set(e.id, id);
    });
  persistNow();
}

/**
 * The watchdog: any tick, page event or recorder call proves the page is running now. Ticks
 * further apart than PAGE_GAP_MS mean it was not, in between: split there and tell the probes.
 */
function checkPageGap() {
  try {
    if (!started) return;
    const now = Date.now();
    const step = gapStep(lastTickAt, now);
    // Moved first: the split below calls open(), which checks again.
    lastTickAt = now;
    if (!step.gap) return;
    splitAtGap(step.cutAt, now);
    gapListeners.forEach((listener) => {
      try {
        listener({ cutAt: step.cutAt, at: now });
      } catch {
        /* a broken probe never breaks recording */
      }
    });
  } catch {
    /* never break the call */
  }
}

/* ── Public API ─────────────────────────────────────────────────────────── */

export interface OpenSegment {
  storeId: string;
  room: string | null;
  kind: RecordedUsageKind;
  state?: UsageState;
  surface: UsageSurface;
  /** When it actually started (default: now). */
  at?: number;
  /** For mic segments: the manager is already speaking. */
  speaking?: boolean;
}

export const usageRecorder = {
  /** Opens a segment and returns its id (null if anything went wrong). */
  open(seg: OpenSegment): string | null {
    try {
      if (!seg.storeId) return null;
      ensureStarted();
      checkPageGap();
      const at = Math.min(seg.at ?? Date.now(), Date.now());
      const id = ulid(at);
      entries.set(id, {
        id,
        storeId: seg.storeId,
        room: seg.room,
        kind: seg.kind,
        state: seg.state ?? null,
        surface: seg.surface,
        startedAt: at,
        endedAt: null,
        lastSeenAt: Date.now(),
        talkingMs: 0,
        speakingSince: seg.speaking ? at : null,
        endReason: null,
      });
      trim();
      persistSoon();
      return id;
    } catch {
      return null;
    }
  },

  /**
   * The segment's state changed at `at` (e.g. camera visible → covered): closes
   * it there and opens its continuation in the new state from the same moment.
   * Returns the new segment's id (the old id if nothing changed).
   */
  transition(id: string | null, state: UsageState, at = Date.now()): string | null {
    try {
      checkPageGap();
      const e = resolve(id);
      if (!e || e.endedAt !== null || e.state === state) return e?.id ?? id;
      const cut = Math.min(Math.max(at, e.startedAt), Date.now());
      const speaking = e.speakingSince !== null;
      endSpeaking(e, cut);
      e.endedAt = cut;
      return usageRecorder.open({ storeId: e.storeId, room: e.room, kind: e.kind, state, surface: e.surface, at: cut, speaking });
    } catch {
      return id;
    }
  },

  /** Exact talking time: call on every speaking start/stop event. */
  setSpeaking(id: string | null, speaking: boolean, at = Date.now()) {
    try {
      checkPageGap();
      const e = resolve(id);
      if (!e || e.endedAt !== null) return;
      if (speaking) e.speakingSince ??= Math.max(at, e.startedAt);
      else endSpeaking(e, at);
      persistSoon();
    } catch {
      /* never break the call */
    }
  },

  /**
   * A remote change the manager made to a station (the control log): a moment, sent with the
   * segments and kept by the backend in its own table. Never throws.
   */
  control(storeId: string, room: string, action: ControlAction, value: string | null = null) {
    try {
      if (!storeId || !room) return;
      ensureStarted();
      const at = Date.now();
      const id = ulid(at);
      entries.set(id, {
        id,
        storeId,
        room,
        kind: "control",
        state: null,
        surface: "page",
        startedAt: at,
        endedAt: at,
        lastSeenAt: at,
        talkingMs: 0,
        speakingSince: null,
        endReason: null,
        action,
        value: value === null ? null : value.slice(0, CONTROL_VALUE_MAX),
      });
      trim();
      persistSoon();
    } catch {
      /* never break the call */
    }
  },

  /** Idempotent: closing an already-closed (or unknown) id does nothing. */
  close(id: string | null, opts: { endReason?: string; at?: number } = {}) {
    try {
      checkPageGap();
      const e = resolve(id);
      if (!e || e.endedAt !== null) return;
      const at = Math.min(Math.max(opts.at ?? Date.now(), e.startedAt), Date.now());
      endSpeaking(e, at);
      e.endedAt = at;
      e.lastSeenAt = at;
      if (opts.endReason) e.endReason = opts.endReason;
      persistSoon();
      // A station disconnected (or the manager left): push right away.
      if (e.kind === "session") scheduleDisconnectFlush();
    } catch {
      /* never break the call */
    }
  },

  /** Checks for a sleep / frozen page now (samplers call it before reading anything). */
  checkPageGap,

  /** The last moment the page is known to have been alive: now, unless it has just woken from a gap. */
  aliveUntil(): number {
    return aliveUntil(lastTickAt, Date.now());
  },

  /**
   * Called after a sleep / frozen page was found and the open segments were split (the
   * camera is `unverified` again, `speak` and `liveness` are closed). Returns the unsubscribe.
   */
  onPageGap(listener: (gap: { cutAt: number; at: number }) => void): () => void {
    gapListeners.add(listener);
    return () => {
      gapListeners.delete(listener);
    };
  },

  /**
   * The server's clock minus this page's (ms), measured at `measuredAt` (this page's clock, ms),
   * e.g. from GET /usage/mine `now` against the request's midpoint. Each push sends it as
   * `clock_offset_ms` while the measurement is younger than 10 minutes. A non-finite value clears it.
   */
  setClockOffset(ms: number, measuredAt: number = Date.now()) {
    clockOffset = Number.isFinite(ms) && Number.isFinite(measuredAt) ? { ms, measuredAt } : null;
  },

  /** The offset a push would send now (undefined: none fresh enough), for other reports of this page. */
  clockOffsetMs(now: number = Date.now()): number | undefined {
    return freshClockOffset(clockOffset, now);
  },

  /** A new id as the segments get (ULID), for other records this page reports. */
  newId(at: number = Date.now()): string {
    return ulid(at);
  },
};

/* ── Push ──────────────────────────────────────────────────────────────── */

/** Split open segments that have run too long, so each row stays bounded. */
function rollover(now: number) {
  for (const e of [...entries.values()]) {
    if (e.endedAt !== null || now - e.startedAt < ROLLOVER_MS) continue;
    const speaking = e.speakingSince !== null;
    endSpeaking(e, now);
    e.endedAt = now;
    e.endReason ??= e.kind === "session" ? "rollover" : null;
    const next = usageRecorder.open({ storeId: e.storeId, room: e.room, kind: e.kind, state: e.state, surface: e.surface, at: now, speaking });
    if (next) successors.set(e.id, next);
  }
}

function report(e: Entry, now: number): UsageSegmentReport {
  const end = e.endedAt ?? now;
  const talking = e.talkingMs + (e.speakingSince !== null ? Math.max(0, end - e.speakingSince) : 0);
  return {
    id: e.id,
    room: e.room,
    kind: e.kind,
    state: e.state,
    surface: e.surface,
    started_at: new Date(e.startedAt).toISOString(),
    ended_at: new Date(end).toISOString(),
    talking_seconds: Math.min(Math.round((end - e.startedAt) / 1000), Math.round(talking / 1000)),
    end_reason: e.endReason,
    ...(e.kind === "control" ? { action: e.action, value: e.value ?? null } : {}),
  };
}

/**
 * Kinds an older ScreensPizza refuses: the flag kinds and the `unverified` camera state
 * (2026-12-02, docs/SCREEN-PROJECT.md §17), shares and the control log (2026-12-08), speak (2026-12-14).
 */
const FLAG_KINDS: readonly RecordedUsageKind[] = ["tab", "device", "liveness", "share", "control", "speak"];
const isAntiCheatSegment = (r: UsageSegmentReport) => FLAG_KINDS.includes(r.kind) || r.state === "unverified";
const UNPROCESSABLE = 422;

/**
 * Sends one store's batch. A ScreensPizza that predates the anti-cheat kinds refuses the
 * WHOLE batch (422) because of them, and a refused batch is dropped: so on a 422 the batch
 * is sent once more without them, and the ordinary segments are not lost with the flags.
 */
async function sendBatch(
  storeId: string,
  reports: UsageSegmentReport[],
  sentAt: string,
  keepalive: boolean,
  clockOffsetMs: number | undefined,
): Promise<number> {
  const status = await screenUsageService.reportSegments(storeId, reports, sentAt, keepalive, clockOffsetMs);
  if (status !== UNPROCESSABLE) return status;
  const ordinary = reports.filter((r) => !isAntiCheatSegment(r));
  if (ordinary.length === 0 || ordinary.length === reports.length) return status;
  return screenUsageService.reportSegments(storeId, ordinary, sentAt, keepalive, clockOffsetMs);
}

function flush(keepalive: boolean) {
  if (entries.size === 0) return;
  if (flushing && !keepalive) return;

  try {
    // A push right after a wake must not report the open rows as running across the sleep.
    if (!keepalive) checkPageGap();
    const now = Date.now();
    rollover(now);
    const limit = keepalive ? MAX_PER_KEEPALIVE : MAX_PER_REQUEST;
    const byStore = new Map<string, { sent: Map<string, number | null>; reports: UsageSegmentReport[] }>();
    // Closed segments first: they are final and must not wait behind open ones.
    const ordered = [...entries.values()].sort((a, b) => Number(a.endedAt === null) - Number(b.endedAt === null));
    for (const e of ordered) {
      let group = byStore.get(e.storeId);
      if (!group) byStore.set(e.storeId, (group = { sent: new Map(), reports: [] }));
      if (group.reports.length >= limit) continue;
      group.sent.set(e.id, e.endedAt);
      group.reports.push(report(e, now));
      if (e.endedAt === null) e.lastSeenAt = now;
    }
    persistNow();

    flushing = true;
    // Sent only while measured in the last 10 minutes (clock-offset.ts); else the server falls back to arrival - sent_at.
    const clockOffsetMs = freshClockOffset(clockOffset, now);
    const sends = [...byStore].map(([storeId, group]) =>
      sendBatch(storeId, group.reports, new Date(now).toISOString(), keepalive, clockOffsetMs)
        .then((status) => {
          lastPush = { at: Date.now(), ok: status < 300, status, count: group.reports.length, keepalive };
          // Delivered: closed segments are done; open ones stay and are extended next time.
          for (const [id, endedAt] of group.sent) {
            const e = entries.get(id);
            if (endedAt !== null && e?.endedAt === endedAt) {
              rememberDelivered(e, storeId);
              entries.delete(id);
            }
          }
          persistNow();
        })
        .catch((err: unknown) => {
          // Still in the journal — the next push retries.
          lastPush = { at: Date.now(), ok: false, status: null, count: group.reports.length, keepalive, error: String(err) };
          notify();
        }),
    );
    notify();
    Promise.allSettled(sends).finally(() => {
      flushing = false;
      notify();
    });
  } catch {
    flushing = false;
  }
}

/* ── Live debug feed (read-only) ────────────────────────────────────────
 * For the Screen Project debug panel: what is recorded right now and what
 * the next push will send. Costs nothing unless a panel is subscribed.
 */

export interface DebugSegment extends UsageSegmentReport {
  storeId: string;
  open: boolean;
  speaking: boolean;
  /** Already saved by ScreensPizza (closed and delivered from this page). */
  delivered: boolean;
}

/** How still the detected face has been, for the "static face" (photo) flag. Moves are fractions of the frame width. */
export interface LivenessDiagnostics {
  /** Since when the face has not moved (null: no face being followed). */
  stillSince: number | null;
  samples: number;
  /** How far the face's centre has moved, and how much its size has changed, since `stillSince`. */
  dx: number;
  dy: number;
  dSize: number;
  /** Flagged: still for the whole window. */
  isStatic: boolean;
}

export interface CameraDiagnostics {
  on: boolean;
  state: "visible" | "no_face" | "covered" | "unverified";
  /** The last sample's frame was live and fresh (frame-fresh.ts); a stale one gives no verdict. */
  fresh?: boolean;
  /** Mean brightness 0-255 of the last sample, and its spread (contrast). */
  mean: number | null;
  stddev: number | null;
  /** Best face score 0-1 of the last sample (null: not checked). */
  faceScore: number | null;
  detector: FaceDetectorStatus;
  /** Since when no verdict could be made (no frame, detector still loading or erroring); null when it can tell. */
  cantTellSince: number | null;
  /** The camera device's name, and whether it looks like a virtual camera. */
  label: string;
  virtual: boolean;
  liveness: LivenessDiagnostics | null;
  /**
   * The start of the CURRENT still window whenever one exists, whatever the camera state: exactly the
   * moment a `liveness` / `static` row would be back-dated to if this window lasts LIVENESS_WINDOW_MS
   * (usage-probe.tsx). A one-sample flicker of the camera state does not touch it. null only when the
   * window is reset: a verdict without a face, "can't tell" in a hidden tab (stale frames, no picture),
   * the camera off, or a page gap. A move (or a gap between face samples longer than the window allows)
   * restarts the window at that sample, so the value only ever moves forward while a face is followed;
   * it can precede the visible segment's start when the window survived a short "can't tell" stretch
   * in a visible tab. Updated every camera sample (1 s).
   */
  stillSince?: number | null;
  /** The reading waiting for confirmation, and how many in a row so far. */
  pending: string | null;
  streak: number;
  sampledAt: number | null;
}

export interface MicDiagnostics {
  on: boolean;
  state: "open" | "dead";
  /** RMS level 0-1 of the last sample. */
  rms: number | null;
  silentSince: number | null;
  audio: string;
  sampledAt: number | null;
}

/** What one tile's probe is measuring right now. */
export interface ProbeDiagnostics {
  key: string;
  room: string;
  surface: UsageSurface;
  isMain: boolean;
  connected: boolean;
  talkAll: boolean;
  speaking: boolean;
  /** The browser tab is hidden (document.visibilityState). */
  tabHidden: boolean;
  camera?: CameraDiagnostics;
  mic?: MicDiagnostics;
}

export interface RecorderSnapshot {
  tabId: string;
  now: number;
  nextPushAt: number | null;
  disconnectPushAt: number | null;
  pushing: boolean;
  lastPush: { at: number; ok: boolean; status: number | null; count: number; keepalive: boolean; error?: string } | null;
  pending: DebugSegment[];
  delivered: DebugSegment[];
  probes: ProbeDiagnostics[];
}

const listeners = new Set<() => void>();
const delivered: DebugSegment[] = [];
const probes = new Map<string, ProbeDiagnostics>();
let lastPush: RecorderSnapshot["lastPush"] = null;
const MAX_DELIVERED = 500;

function notify() {
  for (const l of listeners) {
    try {
      l();
    } catch {
      /* a broken listener never breaks recording */
    }
  }
}

function rememberDelivered(e: Entry, storeId: string) {
  delivered.push({ ...report(e, Date.now()), storeId, open: false, speaking: false, delivered: true });
  if (delivered.length > MAX_DELIVERED) delivered.splice(0, delivered.length - MAX_DELIVERED);
}

export const usageDebug = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  snapshot(): RecorderSnapshot {
    const now = Date.now();
    return {
      tabId,
      now,
      nextPushAt: intervalStartedAt
        ? intervalStartedAt + Math.ceil((now - intervalStartedAt + 1) / FLUSH_INTERVAL_MS) * FLUSH_INTERVAL_MS
        : null,
      disconnectPushAt,
      pushing: flushing,
      lastPush,
      pending: [...entries.values()].map((e) => ({
        ...report(e, now),
        storeId: e.storeId,
        open: e.endedAt === null,
        speaking: e.speakingSince !== null,
        delivered: false,
      })),
      delivered: [...delivered],
      probes: [...probes.values()],
    };
  },

  /** One tile's latest measurements (cheap, unlike snapshot()); undefined when the tile has no probe. */
  probe(key: string): ProbeDiagnostics | undefined {
    return probes.get(key);
  },

  /** Probes call this with what they just measured (merged into the tile's entry). */
  setProbe(key: string, patch: Partial<Omit<ProbeDiagnostics, "camera" | "mic">> & { camera?: Partial<CameraDiagnostics>; mic?: Partial<MicDiagnostics> }) {
    try {
      const prev = probes.get(key) ?? ({ key } as ProbeDiagnostics);
      const { camera, mic, ...rest } = patch;
      probes.set(key, {
        ...prev,
        ...rest,
        camera: camera ? ({ ...prev.camera, ...camera } as CameraDiagnostics) : prev.camera,
        mic: mic ? ({ ...prev.mic, ...mic } as MicDiagnostics) : prev.mic,
        key,
      });
      if (listeners.size > 0) notify();
    } catch {
      /* never break the call */
    }
  },

  removeProbe(key: string) {
    probes.delete(key);
    if (listeners.size > 0) notify();
  },

  /** Push the journal now (the debug panel's button). */
  pushNow() {
    flush(false);
  },
};
