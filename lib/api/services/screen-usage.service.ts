import axios from "axios";
import type {
  BootsOnTheGround,
  KioskStationRow,
  KioskStations,
  MyUsage,
  PlaybackFlagReport,
  PlaybackFlags,
  UsageReport,
  UsageReportParams,
  UsageSegmentReport,
  UsageTimeline,
} from "@/lib/screen-usage/types";

/* Reads the Zustand-persisted token, same as screen-project.service.ts */
function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.state?.token ?? null;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const token = getToken();
  if (!token) throw new Error("Not logged in.");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

/** The answer of GET /kiosk/stations: `{ stations, current_version }` (a bare list is accepted too). */
function kioskStationsOf(data: unknown): KioskStations {
  if (Array.isArray(data)) return { stations: data as KioskStationRow[], current_version: null };
  const body = (data ?? {}) as { stations?: unknown; data?: unknown; current_version?: unknown };
  const list = [body.stations, body.data].find(Array.isArray) ?? [];
  return {
    stations: list as KioskStationRow[],
    current_version: typeof body.current_version === "string" ? body.current_version : null,
  };
}

/** Statuses retrying can't fix — the recorder drops those segments instead of resending them forever. */
const PERMANENT_REJECTIONS = new Set([400, 403, 404, 413, 422]);

export const screenUsageService = {
  /**
   * Report usage segments of the logged-in manager.
   * Proxied through POST /api/screen-project/{storeId}/usage/segments
   *
   * Plain fetch (not axios) so it can use `keepalive` while the page unloads —
   * sendBeacon can't carry the Authorization header. Resolves (with the HTTP
   * status) when the segments are recorded or permanently rejected; rejects
   * when worth retrying.
   */
  async reportSegments(
    storeId: string,
    segments: UsageSegmentReport[],
    /** The browser's clock when the batch was built — the server corrects for a wrong client clock. */
    sentAt: string,
    keepalive = false,
    /**
     * Server clock minus the browser's, measured from a round trip (lib/screen-usage/clock-offset.ts).
     * When given, the server corrects the times by it instead of by (arrival - sent_at). Omitted when unknown.
     */
    clockOffsetMs?: number,
  ): Promise<number> {
    const res = await fetch(`/api/screen-project/${encodeURIComponent(storeId)}/usage/segments`, {
      method: "POST",
      headers: { ...buildHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ sent_at: sentAt, ...(clockOffsetMs === undefined ? {} : { clock_offset_ms: clockOffsetMs }), segments }),
      keepalive,
    });
    if (res.ok || PERMANENT_REJECTIONS.has(res.status)) return res.status;
    throw new Error(`Usage report failed (${res.status})`);
  },

  /**
   * The monitoring report across stores, aggregated upstream.
   * Proxied through GET /api/screen-project/usage/report
   */
  async getReport(params: UsageReportParams, signal?: AbortSignal): Promise<UsageReport> {
    const query = new URLSearchParams({ from: params.from, to: params.to, tz: params.tz });
    params.stores.forEach((s) => query.append("stores[]", s));
    params.users?.forEach((u) => query.append("users[]", String(u)));
    const { data } = await axios.get<UsageReport>(`/api/screen-project/usage/report?${query}`, {
      headers: buildHeaders(),
      timeout: 60_000,
      signal,
    });
    return data;
  },

  /**
   * One manager's raw segments over a day — the timeline.
   * Proxied through GET /api/screen-project/usage/timeline
   */
  async getTimeline(
    params: { stores: string[]; userId: number; from: string; to: string },
    signal?: AbortSignal,
  ): Promise<UsageTimeline> {
    const query = new URLSearchParams({ user_id: String(params.userId), from: params.from, to: params.to });
    params.stores.forEach((s) => query.append("stores[]", s));
    const { data } = await axios.get<UsageTimeline>(`/api/screen-project/usage/timeline?${query}`, {
      headers: buildHeaders(),
      timeout: 30_000,
      signal,
    });
    return { segments: data.segments ?? [], controls: data.controls ?? [] };
  },

  /**
   * The signed-in person's own segments over [from, to) — the live "Today" view.
   * Proxied through GET /api/screen-project/usage/mine
   */
  async getMine(params: { from: string; to: string }, signal?: AbortSignal): Promise<MyUsage> {
    const query = new URLSearchParams({ from: params.from, to: params.to });
    const { data } = await axios.get<MyUsage>(`/api/screen-project/usage/mine?${query}`, {
      headers: buildHeaders(),
      timeout: 30_000,
      signal,
    });
    return data;
  },

  /**
   * Report a suspected-playback flag of the logged-in manager (lib/screen-usage/playback.ts), with a
   * short clip of the mic the first time. Proxied through POST /api/screen-project/{storeId}/usage/playback.
   * Resolves with the HTTP status; a network failure rejects.
   */
  async reportPlayback(storeId: string, flag: PlaybackFlagReport, clip?: Blob): Promise<number> {
    const form = new FormData();
    form.set("id", flag.id);
    if (flag.room !== null) form.set("room", flag.room);
    form.set("started_at", flag.started_at);
    form.set("ended_at", flag.ended_at);
    form.set("quiet_permille", String(flag.quiet_permille));
    form.set("sent_at", flag.sent_at);
    if (flag.clock_offset_ms !== undefined) form.set("clock_offset_ms", String(flag.clock_offset_ms));
    // Named `file`: the name ScreensPizza's auth check leaves out of what it forwards.
    if (clip) form.set("file", clip, "clip");
    const res = await fetch(`/api/screen-project/${encodeURIComponent(storeId)}/usage/playback`, {
      method: "POST",
      headers: buildHeaders(),
      body: form,
    });
    return res.status;
  },

  /**
   * The suspected-playback flags of these stores over [from, to), newest first.
   * Proxied through GET /api/screen-project/usage/playback
   */
  async getPlaybackFlags(
    params: { stores: string[]; from: string; to: string; users?: number[] },
    signal?: AbortSignal,
  ): Promise<PlaybackFlags> {
    const query = new URLSearchParams({ from: params.from, to: params.to });
    params.stores.forEach((s) => query.append("stores[]", s));
    params.users?.forEach((u) => query.append("users[]", String(u)));
    const { data } = await axios.get<PlaybackFlags>(`/api/screen-project/usage/playback?${query}`, {
      headers: buildHeaders(),
      timeout: 30_000,
      signal,
    });
    return { flags: data.flags ?? [], clip_days: data.clip_days ?? null };
  },

  /** One flag's clip as a blob (the request needs the token, so an <audio src> cannot fetch it itself). */
  async getPlaybackClip(id: string, store: string, signal?: AbortSignal): Promise<Blob> {
    const query = new URLSearchParams({ id });
    query.append("stores[]", store);
    const { data } = await axios.get<Blob>(`/api/screen-project/usage/playback/clip?${query}`, {
      headers: buildHeaders(),
      responseType: "blob",
      timeout: 30_000,
      signal,
    });
    return data;
  },

  /**
   * The station kit of every station of these stores (HQ only: 403 for anyone else).
   * Proxied through GET /api/screen-project/kiosk/stations
   */
  async getKioskStations(stores: string[], signal?: AbortSignal): Promise<KioskStations> {
    const query = new URLSearchParams();
    stores.forEach((s) => query.append("stores[]", s));
    const { data } = await axios.get<unknown>(`/api/screen-project/kiosk/stations?${query}`, {
      headers: buildHeaders(),
      timeout: 30_000,
      signal,
    });
    return kioskStationsOf(data);
  },

  /**
   * Boots on the Ground for the store dashboards: the stores' managers, per station.
   * Proxied through GET /api/screen-project/usage/boots-on-the-ground
   */
  async getBootsOnTheGround(
    params: { stores: string[]; from: string; to: string; tz: string },
    signal?: AbortSignal,
  ): Promise<BootsOnTheGround> {
    const query = new URLSearchParams({ from: params.from, to: params.to, tz: params.tz });
    params.stores.forEach((s) => query.append("stores[]", s));
    const { data } = await axios.get<BootsOnTheGround>(`/api/screen-project/usage/boots-on-the-ground?${query}`, {
      headers: buildHeaders(),
      timeout: 60_000,
      signal,
    });
    return data;
  },
};
