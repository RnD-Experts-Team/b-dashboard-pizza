/**
 * A new announcement reaching someone who is ALREADY in the dashboard.
 *
 * Only the very first load of the dashboard (per signed-in user, per page
 * session) opens the popup directly. Every other time an announcement is about
 * to open over the page, a heads-up comes first:
 *
 *   0:00  the notification toast (as for every notification) AND the heads-up
 *         card: "A new announcement opens in 5:42", a countdown bar, Open now
 *   5:xx  the unseen list is asked again; the popup opens with whatever is still
 *         unseen. Read it already (feed page, another device)? Nothing opens.
 *
 * Several arriving close together share ONE card and ONE countdown (the first
 * one's time stays; the card says "+2 more").
 *
 * Where an arrival comes from:
 *  - the realtime `announcement.created` / `announcement.updated` notification
 *    (targeted ones too: they carry the same type and `data.announcement_id`);
 *  - a catch-up (`reconcileArrival`) of the unseen list when the dashboard shell
 *    mounts again, when the WebSocket reconnects, and when the tab comes back
 *    after a long time hidden: notifications sent while the socket was down
 *    (sleep, network drop, frozen tab) are never replayed, so without it the
 *    popup only showed after a refresh.
 *
 * A short random spread is added to the 5 minutes, so a whole company that got
 * the same notification at the same second doesn't load the video at the same second.
 * While the tab is hidden nothing counts down to an opening; when the time is up
 * and the card was on screen for less than LATE_HEADS_UP_MS, it gets that much
 * more first: never a sudden popup.
 */

const SECOND_MS = 1000;
const SECONDS_PER_MINUTE = 60;
const MINUTE_MS = SECONDS_PER_MINUTE * SECOND_MS;
const ARRIVAL_DELAY_MINUTES = 5;
const TWO_DIGITS = 2;

export const ARRIVAL_DELAY_MS = ARRIVAL_DELAY_MINUTES * MINUTE_MS;
export const ARRIVAL_SPREAD_MS = MINUTE_MS;
export const LATE_HEADS_UP_MS = 10_000;

const ARRIVAL_TYPES = new Set(["announcement.created", "announcement.updated"]);

export function isArrivalNotification(type: string | null | undefined): boolean {
  return ARRIVAL_TYPES.has(type ?? "");
}

export interface ArrivalItem {
  id: number;
  title: string;
  colorStart: string | null;
  colorEnd: string | null;
}

export interface ArrivalState {
  /** When the countdown on screen started (epoch ms), for its bar. */
  startedAt: number;
  /** When the popup is due (epoch ms). */
  dueAt: number;
  /** The announcements waiting. */
  ids: number[];
  /** The newest one's title, for the heads-up. */
  title: string;
  colorStart: string | null;
  colorEnd: string | null;
  /** Visible time the heads-up has been on screen (ms). */
  headsUpShownMs: number;
}

export type ArrivalStep =
  | { kind: "wait" }
  | { kind: "headsUp"; msLeft: number }
  | { kind: "postpone"; dueAt: number }
  | { kind: "open" };

/**
 * What to do now. Pure: the caller keeps the state and the clock.
 *  - hidden tab: nothing counts down to an opening, nothing opens;
 *  - time left: the heads-up with its countdown (from the first second);
 *  - time is up but the heads-up was on screen for less than LATE_HEADS_UP_MS
 *    (the tab was hidden): give it LATE_HEADS_UP_MS more first;
 *  - otherwise: open.
 */
export function arrivalStep(state: ArrivalState, now: number, visible: boolean): ArrivalStep {
  if (!visible) return { kind: "wait" };
  const msLeft = state.dueAt - now;
  if (msLeft > 0) return { kind: "headsUp", msLeft };
  if (state.headsUpShownMs < LATE_HEADS_UP_MS) return { kind: "postpone", dueAt: now + LATE_HEADS_UP_MS };
  return { kind: "open" };
}

/** How far the countdown bar is filled, 0..1. */
export function arrivalProgress(state: ArrivalState, now: number): number {
  const total = state.dueAt - state.startedAt;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, (now - state.startedAt) / total));
}

/** A new arrival: starts the wait, or joins the one already running (its time stays). */
export function addArrival(
  state: ArrivalState | null,
  arrival: ArrivalItem,
  now: number,
  random: number = Math.random(),
): ArrivalState {
  if (state) {
    return {
      ...state,
      ids: state.ids.includes(arrival.id) ? state.ids : [...state.ids, arrival.id],
      title: arrival.title || state.title,
      colorStart: arrival.colorStart ?? state.colorStart,
      colorEnd: arrival.colorEnd ?? state.colorEnd,
    };
  }
  return {
    startedAt: now,
    dueAt: now + ARRIVAL_DELAY_MS + Math.floor(random * ARRIVAL_SPREAD_MS),
    ids: [arrival.id],
    title: arrival.title,
    colorStart: arrival.colorStart,
    colorEnd: arrival.colorEnd,
    headsUpShownMs: 0,
  };
}

/** The state after a postpone: a fresh short countdown on screen. */
export function postponeArrival(state: ArrivalState, dueAt: number, now: number): ArrivalState {
  return { ...state, startedAt: now, dueAt };
}

function positiveId(value: unknown): number | null {
  const id = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

interface NotificationLike {
  type?: string | null;
  title?: string | null;
  action_url?: string | null;
  data?: Record<string, unknown> | null;
}

/**
 * The announcement a realtime notification is about, or null when it is not a
 * new / changed announcement. The id is `data.announcement_id`; when a payload
 * lacks it, the `/announcements/{id}` action link still names it.
 */
export function arrivalFromNotification(notification: NotificationLike): ArrivalItem | null {
  if (!isArrivalNotification(notification.type)) return null;
  const data = notification.data ?? {};
  // The id in an action link: matches "/announcements/42" and "/x/announcements/42?y=1",
  // rejects "/announcements/42abc" and "/announcements/". https://regex101.com/?regex=%5C%2Fannouncements%5C%2F(%5Cd%2B)(%3F%3A%5B%2F%3F%23%5D%7C%24)&testString=%2Fannouncements%2F42
  const fromLink = /\/announcements\/(\d+)(?:[/?#]|$)/.exec(notification.action_url ?? "")?.[1];
  const id = positiveId(data.announcement_id) ?? positiveId(fromLink);
  if (id === null) return null;
  return {
    id,
    title: notification.title || textOrNull(data.title) || "",
    colorStart: textOrNull(data.color_start),
    colorEnd: textOrNull(data.color_end),
  };
}

interface UnseenLike {
  id: number;
  title: string;
  seen?: boolean;
  color_start: string | null;
  color_end: string | null;
}

/**
 * The arrival after a fresh look at the server's unseen list:
 *  - unseen ones nobody was told about (not waiting, not in `known`, i.e. the
 *    popup's queue) join it, oldest first, so the newest names the card;
 *  - waiting ones the server no longer lists (read elsewhere) leave it.
 * Null when nothing is left waiting.
 */
export function reconcileArrival(
  state: ArrivalState | null,
  unseen: UnseenLike[],
  known: ReadonlySet<number>,
  now: number,
  random: number = Math.random(),
): ArrivalState | null {
  const live = unseen.filter((a) => a.seen !== true);
  const liveIds = new Set(live.map((a) => a.id));
  const kept: ArrivalState | null = state ? dropArrivalIds(state, state.ids.filter((id) => !liveIds.has(id))) : null;
  return live.reduce<ArrivalState | null>(
    (next, a) =>
      known.has(a.id) || next?.ids.includes(a.id)
        ? next
        : addArrival(next, { id: a.id, title: a.title, colorStart: a.color_start, colorEnd: a.color_end }, now, random),
    kept,
  );
}

/** Without these ids (read already); null when none is left. */
export function dropArrivalIds(state: ArrivalState, ids: Iterable<number>): ArrivalState | null {
  const gone = new Set(ids);
  if (gone.size === 0) return state;
  const left = state.ids.filter((id) => !gone.has(id));
  if (left.length === 0) return null;
  return left.length === state.ids.length ? state : { ...state, ids: left };
}

/** "0:42" */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / SECOND_MS));
  const seconds = String(total % SECONDS_PER_MINUTE).padStart(TWO_DIGITS, "0");
  return `${Math.floor(total / SECONDS_PER_MINUTE)}:${seconds}`;
}
