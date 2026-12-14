/**
 * TALKING needs a live link (usage-probe.tsx: `speak` and the mic's talking time).
 *
 * LiveKit's localParticipant.isSpeaking comes from the server. While the room is Reconnecting /
 * SignalReconnecting / Disconnected nothing updates it, so a `true` from before the outage is
 * stale: the manager may have stopped long ago, and the station hears nothing anyway. So:
 *  - the moment the room leaves Connected, talking stops there (`cutAt`), whatever the flag says;
 *  - a Disconnected that follows ends it at that same moment, not at the disconnect;
 *  - after the link comes back (or after a sleep / frozen page), talking restarts only from a
 *    FRESH speaking-start event: the isSpeaking flag read on its own is not trusted.
 * Pure: no React, no LiveKit (talk-link.test.ts).
 */

export interface TalkLink {
  /** The room is Connected now. */
  up: boolean;
  /** When the room last left Connected; null while up. */
  downSince: number | null;
  /** Since the link (or the page) was down, no speaking-start event came: isSpeaking alone is stale. */
  needFreshStart: boolean;
}

/** The link at mount: the room's state then, nothing seen before it. */
export function initialLink(connected: boolean, now: number): TalkLink {
  return { up: connected, downSince: connected ? null : now, needFreshStart: false };
}

/**
 * The room's connection state changed (`connected` = exactly Connected). Leaving Connected cuts
 * talking at `now` (cutAt); coming back reopens nothing until a fresh speaking event.
 */
export function linkStep(link: TalkLink, connected: boolean, now: number): { link: TalkLink; cutAt: number | null } {
  if (connected === link.up) return { link, cutAt: null };
  if (connected) return { link: { up: true, downSince: null, needFreshStart: true }, cutAt: null };
  return { link: { up: false, downSince: now, needFreshStart: true }, cutAt: now };
}

/** After a sleep / frozen page: a speaking flag from before it proves nothing now. */
export function linkAfterGap(link: TalkLink): TalkLink {
  return link.needFreshStart ? link : { ...link, needFreshStart: true };
}

/**
 * A speaking event. A stop always stops. A start counts only while the link is up, and it is
 * the fresh evidence that lets the flag be trusted again.
 */
export function speakingEvent(link: TalkLink, speaking: boolean): { link: TalkLink; start: boolean } {
  if (!speaking || !link.up) return { link, start: false };
  return { link: link.needFreshStart ? { ...link, needFreshStart: false } : link, start: true };
}

/** May isSpeaking, read without an event (a segment opening now), be taken as speaking? */
export function canCarrySpeaking(link: TalkLink): boolean {
  return link.up && !link.needFreshStart;
}

/** Where talking ends on a Disconnected: when the link was lost, never after the page was last alive. */
export function disconnectCutAt(link: TalkLink, aliveUntil: number): number {
  return Math.min(link.downSince ?? aliveUntil, aliveUntil);
}
