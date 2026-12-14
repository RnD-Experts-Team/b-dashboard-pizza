/**
 * A new announcement reaching someone who is ALREADY in the dashboard.
 *
 * The on-load popup only runs when the dashboard opens. For people already in
 * it, the realtime `announcement.created` / `announcement.updated` notification
 * starts a wait instead of an instant popup:
 *
 *   0:00  the notification toast (as for every notification)
 *   4:00  a heads-up card: "A new announcement opens in 0:59", Open now
 *   5:00  the unseen list is asked again; the popup opens with whatever is still
 *         unseen. Read it already (feed page, another device, Open now)? Nothing opens.
 *
 * A short random spread is added to the 5 minutes, so a whole company that got
 * the same notification at the same second doesn't load the video at the same second.
 * If the tab is hidden when the time is up, it waits until it is visible again
 * and then gives a short heads-up first, never a sudden popup.
 */

export const ARRIVAL_DELAY_MS = 5 * 60_000;
export const ARRIVAL_SPREAD_MS = 60_000;
export const HEADS_UP_MS = 60_000;
export const LATE_HEADS_UP_MS = 10_000;

const ARRIVAL_TYPES = new Set(["announcement.created", "announcement.updated"]);

export function isArrivalNotification(type: string | null | undefined): boolean {
  return ARRIVAL_TYPES.has(type ?? "");
}

export interface ArrivalState {
  /** When the popup is due (epoch ms). */
  dueAt: number;
  /** The announcements waiting (ids from the notifications). */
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
 *  - hidden tab: nothing shows, nothing opens;
 *  - more than a minute left: wait;
 *  - inside the last minute: the heads-up with its countdown;
 *  - time is up but the heads-up was on screen for less than LATE_HEADS_UP_MS
 *    (the tab was hidden): give it LATE_HEADS_UP_MS more first;
 *  - otherwise: open.
 */
export function arrivalStep(state: ArrivalState, now: number, visible: boolean): ArrivalStep {
  if (!visible) return { kind: "wait" };
  const msLeft = state.dueAt - now;
  if (msLeft > HEADS_UP_MS) return { kind: "wait" };
  if (msLeft > 0) return { kind: "headsUp", msLeft };
  if (state.headsUpShownMs < LATE_HEADS_UP_MS) return { kind: "postpone", dueAt: now + LATE_HEADS_UP_MS };
  return { kind: "open" };
}

/** A new arrival: starts the wait, or joins the one already running (its time stays). */
export function addArrival(
  state: ArrivalState | null,
  arrival: { id: number; title: string; colorStart: string | null; colorEnd: string | null },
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
    dueAt: now + ARRIVAL_DELAY_MS + Math.floor(random * ARRIVAL_SPREAD_MS),
    ids: [arrival.id],
    title: arrival.title,
    colorStart: arrival.colorStart,
    colorEnd: arrival.colorEnd,
    headsUpShownMs: 0,
  };
}

/** "0:42" */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
