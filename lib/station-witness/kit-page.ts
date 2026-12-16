/**
 * Page health between the station page and the station kit (kit 2026.12.16.1, kiosk/README.md "Page health").
 *
 *  - `kitPageReport`  the body the station page POSTs to the kit's `/page` every 10 s;
 *  - `parseKitPage`   the kit's view of that page as its heartbeat sends it (`facts.page`), read for the
 *                     HQ Stations kit list. An older kit sends no `page`: "unknown".
 *
 * Pure, so both are unit tested.
 */

/** What the station page tells the kit. `null` = the page cannot tell (never counts as stuck). */
export interface KitPageReport {
  managers: number;
  at: string;
  /** In its station's LiveKit room and connected; null when a restart cannot help (link invalid / other device). */
  inCall: boolean | null;
  /** Its own published camera track is live; null out of the call, or when no camera is expected. */
  cameraLive: boolean | null;
}

export function kitPageReport(managers: number, inCall: boolean | null, cameraLive: boolean | null, now: Date): KitPageReport {
  return {
    managers,
    at: now.toISOString(),
    inCall,
    // Out of the call there is no camera to publish: only "not in call" speaks then.
    cameraLive: inCall === true ? cameraLive : null,
  };
}

/** The page-health guard's states (kit side), worst first for sorting. */
export const KIT_PAGE_STATES = ["silent", "not_in_call", "camera_off", "unknown", "ok"] as const;
export type KitPageState = (typeof KIT_PAGE_STATES)[number];

export interface KitPage {
  state: KitPageState;
  /** When that state started (ISO), for every state but ok / unknown. */
  since: string | null;
  /** The last guard restart of the browser (page health or full screen), if any. */
  lastRestart: { at: string; reason: string } | null;
}

/** For a kit that sends no page state (older than 2026.12.16.1) or no facts at all. */
export const UNKNOWN_KIT_PAGE: KitPage = { state: "unknown", since: null, lastRestart: null };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isoOrNull = (value: unknown): string | null =>
  typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;

/** `facts.page` from the kit's last heartbeat; anything missing or unreadable is "unknown". */
export function parseKitPage(facts: unknown): KitPage {
  const page = isRecord(facts) ? facts.page : null;
  if (!isRecord(page)) return UNKNOWN_KIT_PAGE;
  const state = KIT_PAGE_STATES.find((s) => s === page.state) ?? "unknown";
  const restart = isRecord(page.lastRestart) ? page.lastRestart : null;
  const restartAt = restart ? isoOrNull(restart.at) : null;
  return {
    state,
    since: state === "ok" || state === "unknown" ? null : isoOrNull(page.since),
    lastRestart: restartAt ? { at: restartAt, reason: typeof restart?.reason === "string" ? restart.reason : "" } : null,
  };
}

/** Larger than any epoch time in ms (year 5000+): one state's whole range of "since" values. */
const RANK_SPAN_MS = 1e14;

/** Sort value: higher = more of a problem, and within a problem the longer it lasts the higher. */
export function kitPageSortOf(page: KitPage): number {
  const rank = KIT_PAGE_STATES.length - 1 - KIT_PAGE_STATES.indexOf(page.state);
  const since = page.since ? Date.parse(page.since) : Number.NaN;
  // Within the same state an earlier start sorts higher.
  return rank * RANK_SPAN_MS - (Number.isNaN(since) ? 0 : since);
}
