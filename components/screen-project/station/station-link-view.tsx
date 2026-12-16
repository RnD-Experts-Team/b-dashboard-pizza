"use client";

/**
 * The station page behind a secret link: `/{locale}/station/{key}`.
 *
 * Station PCs run as locked Windows kiosks with keyboard, mouse and touch
 * disabled, so this page needs ZERO interaction: it joins by itself, recovers
 * from everything by itself and never shows a control that needs a click.
 *
 *  - The link binds to the first device that opens it. The device proves who
 *    it is with a secret generated once and kept in localStorage.
 *  - Any failure to join is retried forever (5 s → 60 s). A dropped LiveKit
 *    session is re-joined automatically — including after a duplicate-identity
 *    kick: the real station waits 15 s and takes its room back.
 *  - An unknown link or a link registered to another device shows a full-screen
 *    message and is re-checked every 60 s (HQ can fix both without a visit).
 *  - It asks `/api/build` every 10 minutes; on a new deploy it reloads at the first
 *    moment no manager is connected, or 60 minutes later whatever happens (and still
 *    once a day, at a quiet moment, as a safety net).
 *  - It tells the station kit's watchdog how many managers are connected and whether it is in
 *    its call (kit-link.ts),
 *    so the kit's updater applies a new kit only while the station is idle.
 *  - The LiveKit token lives in memory only.
 *
 * Standard stations also act as a witness (station-witness-probe.tsx).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { DisconnectReason, VideoQuality } from "livekit-client";
import { Link2Off, Loader2, MonitorSmartphone, WifiOff, type LucideIcon } from "lucide-react";

import { useNetworkStatus } from "@/lib/hooks/use-network-status";
import { NetworkBadge } from "../network-badge";
import { ScreenTile } from "../screen-tile";
import { MicTestPanel } from "../drive-thru/mic/mic-test-panel";
import { quietly } from "./speaker-check";
import { readMonitor, startMonitorWatch } from "./monitor";
import { useKitPageReport } from "./kit-link";
import {
  BUILD_POLL_MS,
  BUILD_URL,
  buildReloadDue,
  observeBuild,
  type BuildReloadState,
} from "@/lib/station-witness/build-reload";
import type { StationMedia } from "@/types/screen-project-media.types";

/* ── Constants ─────────────────────────────────────────────────────────── */

const JOIN_URL = "/api/public/screen-project/station-link/join";
const JOIN_TIMEOUT_MS = 20_000;
/** The first join waits this long, at most, for the browser to describe its screens. */
const MONITOR_WAIT_MS = 1_500;
const DEVICE_SECRET_KEY = "station-device-secret";
const DEVICE_SECRET_BYTES = 32;
const HEX_RADIX = 16;
const HEX_BYTE_CHARS = 2;
/**
 * A stored device secret: exactly 64 lowercase hex characters.
 * Matches "0123456789abcdef" repeated 4 times.
 * Rejects "abc123" (too short) and anything with a letter past "f".
 * Tester: https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24
 */
const DEVICE_SECRET_PATTERN = /^[0-9a-f]{64}$/;

/**
 * A phone or tablet user agent (only used when the browser gives no `userAgentData.mobile` hint).
 * Matches "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)" and "… Android 14; Mobile …".
 * Rejects "Mozilla/5.0 (Windows NT 10.0; Win64; x64) … Chrome/131.0.0.0 Safari/537.36".
 * Tester: https://regex101.com/?regex=Mobi%7CAndroid%7CiPhone%7CiPad%7CiPod&flags=i
 */
const MOBILE_UA_PATTERN = /Mobi|Android|iPhone|iPad|iPod/i;

const HTTP_NOT_FOUND = 404;
const HTTP_LOCKED = 423;

/** Join failures: 5 s, 10 s, 20 s, 40 s, then every 60 s, forever. */
const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 60_000;
/** Unknown link / registered to another device: re-checked at this pace. */
const BLOCKED_RETRY_MS = 60_000;
/** Kicked by a duplicate identity: wait, then take the room back (15 s, 30 s, then every 60 s). */
const DUPLICATE_REJOIN_MS = 15_000;
const DUPLICATE_REJOIN_MAX_MS = 60_000;
/** A session that lasted this long was stable: the duplicate back-off starts over. */
const STABLE_SESSION_MS = 120_000;
/** The room was closed / deleted, or this side was removed or left: re-join after this. */
const ENDED_REJOIN_MS = 10_000;
/** A plain network drop (LiveKit already retried on its own): re-join almost at once. */
const DROPPED_REJOIN_MS = 2_000;
/** Not connected for this long with no retry planned = stuck: re-join. */
const WATCHDOG_AFTER_MS = 120_000;
const WATCHDOG_CHECK_MS = 30_000;

/** Reload the whole page once a day (new deploys), when nobody else is in the room. */
const RELOAD_AFTER_MS = 86_400_000;
/** If the room is never empty, reload anyway this long after that (6 h). */
const RELOAD_GRACE_MS = 21_600_000;
const RELOAD_CHECK_MS = 60_000;
/** The wake lock is dropped by the system now and then: asked for again at this pace. */
const WAKE_LOCK_RECHECK_MS = 60_000;

const BACKOFF_FACTOR = 2;

/* ── Types ─────────────────────────────────────────────────────────────── */

export interface StationLinkViewProps {
  /** The secret from the URL. */
  linkKey: string;
  /** `?debug=1`: show the witness's live readings. */
  debug?: boolean;
}

interface LinkedStation {
  id: number;
  name: string;
  room_name: string;
  type: string;
}

interface Session {
  station: LinkedStation;
  storeId: string;
  token: string;
  serverUrl: string;
  media: StationMedia[];
  device: string;
}

type JoinOutcome =
  | { kind: "ok"; session: Session }
  | { kind: "invalid" }
  | { kind: "mismatch" }
  | { kind: "failed" };

type Phase = "connecting" | "retrying" | "invalid" | "mismatch";

interface DeviceSecret {
  device: string;
  /** false: this browser can't keep it (storage blocked, private window). */
  persisted: boolean;
}

/** Mutable bookkeeping of the self-healing loop (never rendered). */
interface Control {
  disposed: boolean;
  joining: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** Bumped on every successful join; events from an older tile are ignored. */
  epoch: number;
  failures: number;
  duplicates: number;
  /** 0 while not connected. */
  connectedSince: number;
  /** 0 while connected. */
  offlineSince: number;
  lastSessionMs: number;
  remoteParticipants: number;
  /** Managers (`supervisor:` with a user id) among them. */
  managers: number;
  reloading: boolean;
  build: BuildReloadState;
}

/* ── Device secret + join request ──────────────────────────────────────── */

function generateDeviceSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(DEVICE_SECRET_BYTES)), (b) =>
    b.toString(HEX_RADIX).padStart(HEX_BYTE_CHARS, "0"),
  ).join("");
}

/**
 * Asks the browser never to evict this site's storage when the disk runs low: losing the
 * secret makes the link refuse this very PC. Best effort; the browser may say no.
 */
async function keepStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* not supported or refused: the secret is still stored, just not protected from eviction */
  }
}

/** The secret that makes this browser "the station": generated once, kept in localStorage. */
function loadDeviceSecret(): DeviceSecret {
  try {
    const saved = localStorage.getItem(DEVICE_SECRET_KEY);
    if (saved && DEVICE_SECRET_PATTERN.test(saved)) return { device: saved, persisted: true };
    const fresh = generateDeviceSecret();
    localStorage.setItem(DEVICE_SECRET_KEY, fresh);
    void keepStorage();
    return { device: fresh, persisted: localStorage.getItem(DEVICE_SECRET_KEY) === fresh };
  } catch {
    return { device: generateDeviceSecret(), persisted: false };
  }
}

/** What HQ sees about the device that opened the link (to spot a phone). */
function deviceInfo() {
  try {
    const ua = navigator.userAgent;
    const hinted = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
    const monitor = readMonitor();
    return {
      ua,
      screen_w: monitor.current.width || window.screen.width,
      screen_h: monitor.current.height || window.screen.height,
      screens: monitor.screens ?? undefined,
      screen_label: monitor.current.label ?? undefined,
      touch: navigator.maxTouchPoints,
      mobile: typeof hinted === "boolean" ? hinted : MOBILE_UA_PATTERN.test(ua),
    };
  } catch {
    return undefined;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    return asRecord(await res.json());
  } catch {
    return null;
  }
}

/** A usable session from the join answer; null when anything essential is missing. */
function toSession(data: Record<string, unknown> | null, device: string): Session | null {
  const station = asRecord(data?.station);
  if (!data || !station) return null;
  const { token, server_url: serverUrl, media, storeId } = data;
  const { id, name, room_name: roomName, type } = station;
  if (typeof token !== "string" || !token || typeof serverUrl !== "string" || !serverUrl) return null;
  if (typeof id !== "number" || typeof name !== "string" || typeof roomName !== "string") return null;
  return {
    station: { id, name, room_name: roomName, type: typeof type === "string" ? type : "standard" },
    storeId: typeof storeId === "string" || typeof storeId === "number" ? String(storeId) : "",
    token,
    serverUrl,
    media: Array.isArray(media) ? (media as StationMedia[]) : [],
    device,
  };
}

/** Asks the backend to let this device in. Never throws. */
async function requestJoin(key: string, device: string): Promise<JoinOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JOIN_TIMEOUT_MS);
  try {
    const res = await fetch(JOIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, device, info: deviceInfo() }),
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await readJson(res);
    if (res.status === HTTP_NOT_FOUND && data?.error === "unknown_link") return { kind: "invalid" };
    if (res.status === HTTP_LOCKED) return { kind: "mismatch" };
    if (!res.ok) return { kind: "failed" };
    const session = toSession(data, device);
    return session ? { kind: "ok", session } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  } finally {
    clearTimeout(timer);
  }
}

function backoff(attempt: number, base: number, max: number): number {
  return Math.min(max, base * BACKOFF_FACTOR ** Math.max(0, attempt - 1));
}

/** The room ended, or this side was removed or left: nothing LiveKit would have retried itself. */
const ENDED_REASONS = new Set<DisconnectReason | undefined>([
  DisconnectReason.CLIENT_INITIATED,
  DisconnectReason.PARTICIPANT_REMOVED,
  DisconnectReason.ROOM_DELETED,
  DisconnectReason.ROOM_CLOSED,
]);

/* ── Hooks ─────────────────────────────────────────────────────────────── */

const subscribeToNothing = () => () => undefined;

/** false on the server and during hydration, true after: for content only the browser knows. */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
}

/** Keeps the screen awake while the page is visible. Failures are swallowed. */
function useScreenWakeLock() {
  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null;
    let disposed = false;
    const acquire = async () => {
      try {
        if (disposed || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
        if (sentinel && !sentinel.released) return;
        const lock = await navigator.wakeLock.request("screen");
        if (disposed) void quietly(lock.release());
        else sentinel = lock;
      } catch {
        /* not allowed / not supported: the kiosk's power settings decide */
      }
    };
    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    const timer = setInterval(onVisibility, WAKE_LOCK_RECHECK_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      void quietly(sentinel?.release());
    };
  }, []);
}

/** Reloads the page only when the server really answers: a reload while offline would strand the kiosk. */
async function reloadIfReachable(): Promise<boolean> {
  try {
    if (!navigator.onLine) return false;
    const res = await fetch(window.location.href, { cache: "no-store" });
    if (!res.ok) return false;
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/** The server's current build id; null when it can't be read (offline, old server). */
async function fetchBuildId(): Promise<string | null> {
  try {
    const res = await fetch(BUILD_URL, { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { build?: unknown };
    return typeof data.build === "string" ? data.build : null;
  } catch {
    return null;
  }
}

/**
 * The self-healing join loop. Returns the current session (null while there is
 * none), what to show instead, and the callbacks the tile needs.
 */
function useStationSession(linkKey: string) {
  const [session, setSession] = useState<Session | null>(null);
  const [epoch, setEpoch] = useState(0);
  const [phase, setPhase] = useState<Phase>("connecting");
  const [storageBlocked, setStorageBlocked] = useState(false);

  const control = useRef<Control>({
    disposed: false,
    joining: false,
    timer: null,
    epoch: 0,
    failures: 0,
    duplicates: 0,
    connectedSince: 0,
    offlineSince: 0,
    lastSessionMs: 0,
    remoteParticipants: 0,
    managers: 0,
    reloading: false,
    build: { running: null, latest: null, newSince: 0 },
  });
  const [managers, setManagers] = useState(0);
  /** The current tile's LiveKit room is Connected (for the kit's page-health guard). */
  const [roomConnected, setRoomConnected] = useState(false);
  const secret = useRef<DeviceSecret | null>(null);
  const joinRef = useRef<() => Promise<void>>(async () => undefined);

  const schedule = useCallback((delayMs: number) => {
    const c = control.current;
    if (c.disposed) return;
    if (c.timer) clearTimeout(c.timer);
    c.timer = setTimeout(() => {
      c.timer = null;
      void joinRef.current();
    }, delayMs);
  }, []);

  const join = useCallback(async () => {
    const c = control.current;
    if (c.disposed || c.joining) return;
    c.joining = true;
    if (c.timer) {
      clearTimeout(c.timer);
      c.timer = null;
    }
    secret.current ??= loadDeviceSecret();
    const { device, persisted } = secret.current;
    // Let the browser describe its screens first (sent with the join), without ever waiting on it for long.
    await Promise.race([
      quietly(startMonitorWatch()),
      new Promise<void>((resolve) => {
        setTimeout(resolve, MONITOR_WAIT_MS);
      }),
    ]);
    const outcome = await requestJoin(linkKey, device);
    c.joining = false;
    if (c.disposed) return;
    setStorageBlocked(!persisted);

    if (outcome.kind === "ok") {
      // `failures` is NOT reset here: a token that LiveKit then refuses must
      // keep backing off. Only a session that stayed up resets it.
      c.epoch += 1;
      c.connectedSince = 0;
      c.lastSessionMs = 0;
      c.offlineSince = Date.now();
      setRoomConnected(false);
      setSession(outcome.session);
      setEpoch(c.epoch);
      setPhase("connecting");
      return;
    }
    if (outcome.kind === "failed") {
      // Server or network trouble: whatever is on screen stays, and it is tried again.
      c.failures += 1;
      setPhase((prev) => (prev === "connecting" ? "retrying" : prev));
      schedule(backoff(c.failures, RETRY_BASE_MS, RETRY_MAX_MS));
      return;
    }
    // The link is dead, or it belongs to another device: this page must stop
    // being the station, and keep asking (HQ can fix either from the dashboard).
    setSession(null);
    setRoomConnected(false);
    setPhase(outcome.kind);
    schedule(BLOCKED_RETRY_MS);
  }, [linkKey, schedule]);

  useEffect(() => {
    joinRef.current = join;
  }, [join]);

  // First join, and a clean stop on unmount.
  useEffect(() => {
    const c = control.current;
    c.disposed = false;
    void join();
    return () => {
      c.disposed = true;
      if (c.timer) clearTimeout(c.timer);
      c.timer = null;
    };
  }, [join]);

  /** The LiveKit session ended for good (LiveKit's own reconnects gave up, or it was kicked). */
  const onDisconnected = useCallback(
    (tileEpoch: number, reason?: DisconnectReason) => {
      const c = control.current;
      // An older tile being torn down, or a re-join already under way.
      if (c.disposed || tileEpoch !== c.epoch || c.timer || c.joining) return;
      // A session that stayed up was healthy: every back-off starts over.
      const lasted = c.connectedSince > 0 ? Date.now() - c.connectedSince : c.lastSessionMs;
      if (lasted >= STABLE_SESSION_MS) {
        c.failures = 0;
        c.duplicates = 0;
      }
      if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
        // Something else joined as this station. The real station wins its room
        // back — after a pause, and more slowly if it keeps happening.
        c.duplicates += 1;
        schedule(backoff(c.duplicates, DUPLICATE_REJOIN_MS, DUPLICATE_REJOIN_MAX_MS));
        return;
      }
      // The first drop is re-joined almost at once; a session that keeps
      // failing (or never connects) backs off like a failed join.
      const floor = ENDED_REASONS.has(reason) ? ENDED_REJOIN_MS : DROPPED_REJOIN_MS;
      const delay = c.failures === 0 ? floor : Math.max(floor, backoff(c.failures, RETRY_BASE_MS, RETRY_MAX_MS));
      c.failures += 1;
      schedule(delay);
    },
    [schedule],
  );

  /** LiveKit could not connect at all (bad or expired token, server unreachable). */
  const onConnectError = useCallback(
    (tileEpoch: number) => {
      const c = control.current;
      if (c.disposed || tileEpoch !== c.epoch || c.timer || c.joining) return;
      c.failures += 1;
      schedule(backoff(c.failures, RETRY_BASE_MS, RETRY_MAX_MS));
    },
    [schedule],
  );

  const onConnection = useCallback((tileEpoch: number, connected: boolean) => {
    const c = control.current;
    if (tileEpoch !== c.epoch) return;
    setRoomConnected(connected);
    if (connected) {
      c.connectedSince = Date.now();
      c.offlineSince = 0;
      return;
    }
    if (c.connectedSince > 0) c.lastSessionMs = Date.now() - c.connectedSince;
    c.connectedSince = 0;
    if (c.offlineSince === 0) c.offlineSince = Date.now();
  }, []);

  const onRemoteParticipants = useCallback((count: number, managerCount: number) => {
    control.current.remoteParticipants = count;
    control.current.managers = managerCount;
    setManagers(managerCount);
  }, []);

  // Watchdog: a tile that stays disconnected with nothing planned is re-joined.
  const hasSession = session !== null;
  useEffect(() => {
    if (!hasSession) return;
    const timer = setInterval(() => {
      const c = control.current;
      const stuck = c.offlineSince > 0 && Date.now() - c.offlineSince > WATCHDOG_AFTER_MS;
      if (stuck && !c.timer && !c.joining) void joinRef.current();
    }, WATCHDOG_CHECK_MS);
    return () => clearInterval(timer);
  }, [hasSession]);

  // Once a day, when nobody else is in the room, reload to pick up new deploys.
  useEffect(() => {
    const loadedAt = Date.now();
    const check = async () => {
      const c = control.current;
      const age = Date.now() - loadedAt;
      const quiet = c.remoteParticipants === 0 || age >= RELOAD_AFTER_MS + RELOAD_GRACE_MS;
      if (c.reloading || age < RELOAD_AFTER_MS || !quiet) return;
      c.reloading = true;
      c.reloading = await reloadIfReachable();
    };
    const timer = setInterval(() => void check(), RELOAD_CHECK_MS);
    return () => clearInterval(timer);
  }, []);

  // A new deploy: reload when no manager is connected, or 60 minutes after it was first seen.
  useEffect(() => {
    const poll = async () => {
      const c = control.current;
      c.build = observeBuild(c.build, await fetchBuildId(), Date.now());
    };
    const check = async () => {
      const c = control.current;
      if (c.reloading || !buildReloadDue(c.build, c.managers, Date.now())) return;
      c.reloading = true;
      c.reloading = await reloadIfReachable();
    };
    void poll();
    const pollTimer = setInterval(() => void poll(), BUILD_POLL_MS);
    const checkTimer = setInterval(() => void check(), RELOAD_CHECK_MS);
    return () => {
      clearInterval(pollTimer);
      clearInterval(checkTimer);
    };
  }, []);

  // No session: nobody can be connected to this station.
  const reportedManagers = session ? managers : 0;
  // In the call = in its station session with the room Connected. A link that is invalid or
  // registered to another device is not something a browser restart fixes: unknown (null).
  const inCall = phase === "invalid" || phase === "mismatch" ? null : session !== null && roomConnected;
  useKitPageReport(reportedManagers, inCall);

  return { session, epoch, phase, storageBlocked, onDisconnected, onConnectError, onConnection, onRemoteParticipants };
}

/* ── Full-screen messages (nothing to click) ───────────────────────────── */

interface NoticeContent {
  Icon: LucideIcon;
  title: string;
  detail: string;
  spin?: boolean;
}

const NOTICES: Record<Phase, NoticeContent> = {
  connecting: { Icon: Loader2, title: "Connecting this station…", detail: "This takes a few seconds.", spin: true },
  retrying: {
    Icon: WifiOff,
    title: "Can't reach the server",
    detail: "Trying again automatically. Check this station's internet connection.",
  },
  invalid: {
    Icon: Link2Off,
    title: "This station link is not valid",
    detail: "Ask your office for the station's current link. This page checks again every minute.",
  },
  mismatch: {
    Icon: MonitorSmartphone,
    title: "This link is registered to another device",
    detail: "A station link works on one device only. This page checks again every minute.",
  },
};

const STORAGE_BLOCKED_NOTE =
  "This browser cannot remember its registration (storage is blocked or the window is private), so it looks like a new device every time it starts.";

function StationNotice({ phase, storageBlocked }: { phase: Phase; storageBlocked: boolean }) {
  const networkStatus = useNetworkStatus();
  const hydrated = useHydrated();
  const { Icon, title, detail, spin } = NOTICES[phase];
  return (
    <div
      data-slot="station-notice"
      role="status"
      aria-live="polite"
      className="relative flex h-full select-none flex-col items-center justify-center gap-4 bg-background p-6 text-center"
    >
      {/* The network state is only known in the browser. */}
      {hydrated && (
        <div className="absolute end-3 top-3">
          <NetworkBadge status={networkStatus} />
        </div>
      )}
      <Icon className={spin ? "h-12 w-12 animate-spin text-muted-foreground" : "h-12 w-12 text-muted-foreground"} />
      <h1 className="font-heading text-3xl font-semibold text-foreground">{title}</h1>
      <p className="max-w-xl text-base text-muted-foreground">{detail}</p>
      {phase === "mismatch" && storageBlocked && (
        <p className="max-w-xl text-sm text-muted-foreground">{STORAGE_BLOCKED_NOTE}</p>
      )}
    </div>
  );
}

/* ── The page ──────────────────────────────────────────────────────────── */

const noop = () => undefined;

export function StationLinkView({ linkKey, debug = false }: StationLinkViewProps) {
  const { session, epoch, phase, storageBlocked, onDisconnected, onConnectError, onConnection, onRemoteParticipants } =
    useStationSession(linkKey);
  const networkStatus = useNetworkStatus();
  useScreenWakeLock();

  // The device the supervisor last switched this station to — kept so a
  // re-join starts on the same camera / microphone.
  const [selectedVideoId, setSelectedVideoId] = useState("");
  const [selectedAudioId, setSelectedAudioId] = useState("");
  /** Real hardware names bound to the live tracks: ground truth for whoever looks at the screen. */
  const [activeVideoLabel, setActiveVideoLabel] = useState("");
  const [activeAudioLabel, setActiveAudioLabel] = useState("");

  const handleActiveDeviceChange = useCallback(
    (kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string, label?: string) => {
      if (kind === "videoinput") {
        setSelectedVideoId(deviceId);
        if (label) setActiveVideoLabel(label);
      }
      if (kind === "audioinput") {
        setSelectedAudioId(deviceId);
        if (label) setActiveAudioLabel(label);
      }
    },
    [],
  );

  // Bound to this tile's epoch: whatever an older tile still reports is ignored.
  const tile = useMemo(
    () => ({
      onDisconnected: (reason?: DisconnectReason) => onDisconnected(epoch, reason),
      onConnectError: () => onConnectError(epoch),
      onConnection: (connected: boolean) => onConnection(epoch, connected),
    }),
    [epoch, onDisconnected, onConnectError, onConnection],
  );

  const device = session?.device;
  const stationWitness = useMemo(
    () => (device ? { key: linkKey, device, debug } : undefined),
    [linkKey, device, debug],
  );

  if (!session) return <StationNotice phase={phase} storageBlocked={storageBlocked} />;

  const isDriveThru = session.station.type === "drive_through";
  const deviceLine = [activeAudioLabel && `🎤 ${activeAudioLabel}`, activeVideoLabel && `📷 ${activeVideoLabel}`]
    .filter(Boolean)
    .join("  ·  ");

  return (
    <div data-slot="station-link-view" className="flex h-full select-none flex-col bg-background">
      {/* Full-height tile area */}
      <div className="relative min-h-0 flex-1">
        <ScreenTile
          key={epoch}
          name={session.station.name}
          roomName={session.station.room_name}
          token={session.token}
          serverUrl={session.serverUrl}
          isMain={true}
          myMicEnabled={true}
          myCamEnabled={true}
          isVideoEnabled={true}
          isAudioEnabled={true}
          onToggleVideo={noop}
          onToggleAudio={noop}
          volume={1}
          videoQuality={VideoQuality.HIGH}
          viewerOnly={true}
          publishNetworkStatus={true}
          selectedAudioDeviceId={selectedAudioId || undefined}
          selectedVideoDeviceId={selectedVideoId || undefined}
          stationNumber={session.station.id}
          storeId={session.storeId || undefined}
          initialMedia={session.media}
          onActiveDeviceChange={handleActiveDeviceChange}
          showSelfView={!isDriveThru}
          driveThruMic={isDriveThru}
          onUnrecoverableDisconnect={tile.onDisconnected}
          onConnectError={tile.onConnectError}
          onConnectionStateChange={tile.onConnection}
          onRemoteParticipantsChange={onRemoteParticipants}
          stationWitness={isDriveThru ? undefined : stationWitness}
          className="h-full w-full rounded-none"
        />
        {/* TEST ONLY — shown while the manager's "Show test panel" switch is on */}
        {isDriveThru && <MicTestPanel />}
      </div>

      {/* Status strip — station name, live devices, network. Nothing to click. */}
      <div className="pointer-events-none flex shrink-0 items-center justify-between gap-3 border-t bg-card px-3 py-1.5">
        <div className="flex min-w-0 items-baseline gap-3">
          <p className="truncate text-sm font-medium text-foreground">{session.station.name}</p>
          {deviceLine && <p className="truncate text-[0.7rem] text-muted-foreground">{deviceLine}</p>}
        </div>
        <NetworkBadge status={networkStatus} className="shrink-0" />
      </div>
    </div>
  );
}
