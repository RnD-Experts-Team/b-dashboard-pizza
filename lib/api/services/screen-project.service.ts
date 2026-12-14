import axios from "axios";
import type {
  Station,
  SupervisorTokensResponse,
  ObserverTokensResponse,
  VisitTokensResponse,
  DriveThruTokenResponse,
  ScreenVisitInfo,
} from "@/types/screen-project.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Auth helper — reads the Zustand-persisted token from localStorage       */
/* ────────────────────────────────────────────────────────────────────────── */

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed?.state?.token ?? null;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const token = getToken();
  if (!token) throw new Error("Not logged in.");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Station links (HQ only) — docs/SCREEN-PROJECT.md §17                     */
/* ────────────────────────────────────────────────────────────────────────── */

/** What the device that opened a station link said about itself (plus the IP the server saw). */
export interface StationDeviceInfo {
  ua?: string;
  screen_w?: number;
  screen_h?: number;
  touch?: number;
  mobile?: boolean;
  ip?: string;
}

/** One station's secret link: whether it exists, the device it is bound to, and joins it refused. */
export interface StationLinkStatus {
  id: number;
  name: string;
  room_name: string;
  type: "standard" | "drive_through";
  has_link: boolean;
  link_created_at: string | null;
  /** When the link was bound to the first device that opened it (null: no device yet). */
  device_bound_at: string | null;
  device_info: StationDeviceInfo | null;
  /** Last successful join or witness push. */
  last_seen_at: string | null;
  /** Joins refused because another device tried the link. */
  rejected_joins: number;
  last_rejected_at: string | null;
  last_rejected_info: StationDeviceInfo | null;
}

const STATION_LINK_TIMEOUT_MS = 15_000;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Service                                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

export const screenProjectService = {
  /**
   * Fetch all stations for a store.
   * Proxied through GET /api/screen-project/{storeId}/stations
   */
  async getStations(storeId: string, signal?: AbortSignal): Promise<Station[]> {
    const { data } = await axios.get<Station[]>(
      `/api/screen-project/${storeId}/stations`,
      { headers: buildHeaders(), timeout: 15_000, signal },
    );
    return data;
  },

  /**
   * Fetch supervisor tokens for a store, optionally scoped to specific station IDs.
   * Proxied through POST /api/screen-project/{storeId}/tokens
   */
  async getSupervisorTokens(
    storeId: string,
    signal?: AbortSignal,
    stationIds?: number[],
  ): Promise<SupervisorTokensResponse> {
    const params = new URLSearchParams();
    stationIds?.forEach(id => params.append("stations[]", String(id)));
    const qs = params.toString();
    const { data } = await axios.post<SupervisorTokensResponse>(
      `/api/screen-project/${storeId}/tokens${qs ? `?${qs}` : ""}`,
      undefined,
      { headers: buildHeaders(), timeout: 15_000, signal },
    );
    return data;
  },

  /**
   * The store's Drive Thru (holders of the drive-thru permission only).
   * Proxied through POST /api/screen-project/{storeId}/tokens/drive-thru
   */
  async getDriveThruToken(storeId: string, signal?: AbortSignal): Promise<DriveThruTokenResponse> {
    const { data } = await axios.post<DriveThruTokenResponse>(
      `/api/screen-project/${storeId}/tokens/drive-thru`,
      undefined,
      { headers: buildHeaders(), timeout: 15_000, signal },
    );
    return data;
  },

  /**
   * Tokens for the chosen stations inside the caller's timed visit (holders of the
   * drive-thru permission). A visit still running at the store is reused with its own
   * deadline, so calling again never restarts the clock.
   * Proxied through POST /api/screen-project/{storeId}/tokens/visit
   */
  async startVisit(
    storeId: string,
    signal?: AbortSignal,
    stationIds?: number[],
  ): Promise<VisitTokensResponse> {
    const params = new URLSearchParams();
    stationIds?.forEach(id => params.append("stations[]", String(id)));
    const qs = params.toString();
    const { data } = await axios.post<VisitTokensResponse>(
      `/api/screen-project/${storeId}/tokens/visit${qs ? `?${qs}` : ""}`,
      undefined,
      { headers: buildHeaders(), timeout: 15_000, signal },
    );
    return data;
  },

  /**
   * Adds the extension to a visit's deadline. The server refuses (409 `too_early`) outside
   * the last extend window and (410 `ended`) once the visit is over.
   * Proxied through POST /api/screen-project/{storeId}/tokens/visit/{visitId}/extend
   */
  async extendVisit(storeId: string, visitId: number): Promise<ScreenVisitInfo> {
    const { data } = await axios.post<{ visit: ScreenVisitInfo }>(
      `/api/screen-project/${storeId}/tokens/visit/${visitId}/extend`,
      undefined,
      { headers: buildHeaders(), timeout: 15_000 },
    );
    return data.visit;
  },

  /**
   * Fetch observer tokens for all rooms in a store.
   * Proxied through POST /api/screen-project/{storeId}/tokens/observer
   */
  async getObserverTokens(
    storeId: string,
    signal?: AbortSignal,
  ): Promise<ObserverTokensResponse> {
    const { data } = await axios.post<ObserverTokensResponse>(
      `/api/screen-project/${storeId}/tokens/observer`,
      undefined,
      { headers: buildHeaders(), timeout: 15_000, signal },
    );
    return data;
  },

  /**
   * Create a new station for a store.
   * Proxied through POST /api/screen-project/{storeId}/stations
   */
  async createStation(
    storeId: string,
    body: { name: string; room_name: string },
  ): Promise<Station> {
    const { data } = await axios.post<Station>(
      `/api/screen-project/${storeId}/stations`,
      body,
      { headers: buildHeaders(), timeout: 15_000 },
    );
    return data;
  },

  /**
   * Delete a station by ID.
   * Proxied through DELETE /api/screen-project/{storeId}/stations/{stationId}
   */
  async deleteStation(storeId: string, stationId: number): Promise<void> {
    await axios.delete(
      `/api/screen-project/${storeId}/stations/${stationId}`,
      { headers: buildHeaders(), timeout: 15_000 },
    );
  },

  /**
   * Set the shared station password for a store.
   * Proxied through POST /api/screen-project/{storeId}/stations/password
   */
  async setStationPassword(storeId: string, password: string): Promise<void> {
    await axios.post(
      `/api/screen-project/${storeId}/stations/password`,
      { password },
      { headers: buildHeaders(), timeout: 15_000 },
    );
  },

  /**
   * The link status of every station of a store (HQ only: anyone else gets 403).
   * Proxied through GET /api/screen-project/station-links?store={storeNumber}
   */
  async getStationLinks(storeNumber: string, signal?: AbortSignal): Promise<StationLinkStatus[]> {
    const { data } = await axios.get<{ stations: StationLinkStatus[] }>("/api/screen-project/station-links", {
      params: { store: storeNumber },
      headers: buildHeaders(),
      timeout: STATION_LINK_TIMEOUT_MS,
      signal,
    });
    return data.stations ?? [];
  },

  /**
   * Create a station's link, or replace it: the old link stops working and the
   * device binding is cleared. Returns the secret key, which the server shows
   * only this once (it keeps a hash) — never store it.
   * Proxied through POST /api/screen-project/station-links/{stationId}
   */
  async createStationLink(stationId: number): Promise<string> {
    const { data } = await axios.post<{ key: string }>(
      `/api/screen-project/station-links/${stationId}`,
      undefined,
      { headers: buildHeaders(), timeout: STATION_LINK_TIMEOUT_MS },
    );
    return data.key;
  },

  /**
   * Keep the link but forget its device: the next device to open it becomes the station.
   * Proxied through POST /api/screen-project/station-links/{stationId}/reset-device
   */
  async resetStationDevice(stationId: number): Promise<void> {
    await axios.post(
      `/api/screen-project/station-links/${stationId}/reset-device`,
      undefined,
      { headers: buildHeaders(), timeout: STATION_LINK_TIMEOUT_MS },
    );
  },
};
