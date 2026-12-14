/**
 * Sleep / frozen-page watchdog: the pure rules (the timer and the page events are in
 * lib/screen-usage/recorder.ts).
 *
 * A laptop that sleeps, a tab the browser froze or suspended, a page stuck in a long task:
 * its timers stop, and every segment left open would otherwise count the whole gap as
 * present or talking. The recorder ticks every PAGE_TICK_MS; when two ticks are more than
 * PAGE_GAP_MS apart the page was not running in between, so nothing across the gap counts:
 * every open segment ends at the last tick + PAGE_TICK_MS (the last moment the page was
 * known to be alive) and only what is still true now is reopened, from now.
 */
import type { UsageState } from "./types";
import type { RecordedUsageKind } from "./recorded-kind";

/** The watchdog's timer period. */
export const PAGE_TICK_MS = 1_000;
/**
 * Two ticks further apart than this: the page's timers did not run. Hidden tabs with a live
 * call are throttled to one wake-up per second, which stays well under it.
 */
export const PAGE_GAP_MS = 5_000;

export type GapStep = { gap: false } | { gap: true; cutAt: number };

/** Whether the page stood still between the last tick and now, and where open segments end if so. */
export function gapStep(lastTickAt: number | null, now: number): GapStep {
  if (lastTickAt === null || now - lastTickAt <= PAGE_GAP_MS) return { gap: false };
  return { gap: true, cutAt: lastTickAt + PAGE_TICK_MS };
}

/** The last moment the page is known to have been alive: now, unless its timers stood still. */
export function aliveUntil(lastTickAt: number | null, now: number): number {
  const step = gapStep(lastTickAt, now);
  return step.gap ? step.cutAt : now;
}

export type GapContinuation = { reopen: false } | { reopen: true; state: UsageState };

/**
 * What an open segment becomes after a gap.
 *  - camera: reopens `unverified`; only fresh face readings make it `visible` again;
 *  - speak, liveness: not reopened; the next speaking event / a new still window decides;
 *  - control is a moment, never open;
 *  - everything else (session, main, mic, talk_all, tab, device, share) is still what it was.
 */
export function continuationAfterGap(kind: RecordedUsageKind, state: UsageState): GapContinuation {
  if (kind === "camera") return { reopen: true, state: "unverified" };
  if (kind === "speak" || kind === "liveness" || kind === "control") return { reopen: false };
  return { reopen: true, state };
}
