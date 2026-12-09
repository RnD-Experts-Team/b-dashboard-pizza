/* ────────────────────────────────────────────────────────────────────────── */
/*  Screen Project API types                                                */
/* ────────────────────────────────────────────────────────────────────────── */

export interface Station {
  id: number;
  store_id: number;
  name: string;
  room_name: string;
  /** Station category — "drive_through" stations are excluded from the
   * supervisor and observer views; they get their own dedicated UI elsewhere. */
  type?: string;
  created_at: string;
  updated_at: string;
}

export interface TokenEntry {
  room: string;
  token: string;
}

export interface ScreenProjectPermissions {
  room_admin: boolean;
  room_join: boolean;
  room_list: boolean;
  room_record: boolean;
  ingress_admin: boolean;
  can_subscribe: boolean;
  can_publish: boolean;
  can_publish_data: boolean;
  can_update_own_metadata: boolean;
  can_subscribe_metrics: boolean;
}

export interface SupervisorTokensResponse {
  server_url: string;
  storeId: string;
  store_id: number;
  identity: string;
  rooms: string[];
  tokens: TokenEntry[];
  permissions: ScreenProjectPermissions;
}

export interface StationTokenResponse {
  token: string;
  server_url: string;
  media?: import("./screen-project-media.types").StationMedia[];
}

export interface ObserverTokenEntry {
  room: string;
  token: string;
  media?: import("./screen-project-media.types").StationMedia[];
}

export interface ObserverTokensResponse {
  server_url: string;
  storeId: string;
  store_id: number;
  identity: string;
  rooms: string[];
  tokens: ObserverTokenEntry[];
  permissions: Record<string, boolean>;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Drive-thru permission: the Drive Thru and timed visits (SCREEN-PROJECT §18) */
/* ────────────────────────────────────────────────────────────────────────── */

/** A timed visit to a store's stations, as ScreensPizza returns it. */
export interface ScreenVisitInfo {
  id: number;
  started_at: string;
  expires_at: string;
  /** Seconds left when the server answered — count down from this, not from expires_at. */
  expires_in: number;
  extensions: number;
  /** Minutes one extension adds (SCREENS_VISIT_EXTEND_MINUTES). */
  extend_minutes: number;
  /** Extending is allowed only in this many last seconds (SCREENS_VISIT_EXTEND_WINDOW_SECONDS). */
  extend_window: number;
}

/** POST /{storeId}/tokens/visit — supervisor-style tokens inside a timed visit. */
export interface VisitTokensResponse extends SupervisorTokensResponse {
  visit: ScreenVisitInfo;
}

/** POST /{storeId}/tokens/drive-thru — the store's Drive Thru station. */
export interface DriveThruTokenResponse extends SupervisorTokensResponse {
  station: { id: number; name: string; room_name: string };
}
