/**
 * The manager's shares, one list for every station (components/screen-project/screen-project-view.tsx). Pure, unit tested
 * (shares.test.ts).
 *
 *  - Several shares run at once, at most one per station: a new share on a station replaces
 *    the one it had.
 *  - A share stays on its station while the manager moves between stations, unless it is set
 *    to follow them: then it moves to the station they open, when nothing is pinned there.
 *  - Screen and audio come from a capture made once on this device (components/screen-project/share-captures.ts): the
 *    same capture can play on several stations, and moving a share never opens the picker.
 *    A link is played by the station itself.
 */

import type { SharedLink } from "@/components/screen-project/link-share/shared-link";

export type ShareMode = "screen" | "audio" | "link";

export interface ShareItem {
  /** Stable while the share lives, also when it moves to another station. */
  id: string;
  /** The station room it plays on. */
  room: string;
  mode: ShareMode;
  /** mode "link": what the station plays. */
  link: SharedLink | null;
  /** mode "screen" / "audio": the capture it sends. */
  captureId: string | null;
  /** Moves with the manager to the station they open. Off: it stays where it is. */
  follow: boolean;
  /** The station confirmed it plays (the tile reported it started on this room). */
  started: boolean;
}

/** Adds a share; the station's previous share, if any, is replaced. */
export function addShare(list: readonly ShareItem[], item: ShareItem): ShareItem[] {
  return [...list.filter((s) => s.room !== item.room), item];
}

export function removeShare(list: readonly ShareItem[], id: string): ShareItem[] {
  return list.filter((s) => s.id !== id);
}

/** Every share that sends the given capture ends with it (the browser's own "Stop sharing"). */
export function removeCapture(list: readonly ShareItem[], captureId: string): ShareItem[] {
  return list.filter((s) => s.captureId !== captureId);
}

export function setFollow(list: readonly ShareItem[], id: string, follow: boolean): ShareItem[] {
  return list.map((s) => (s.id === id ? { ...s, follow } : s));
}

export function markStarted(list: readonly ShareItem[], room: string): ShareItem[] {
  return list.map((s) => (s.room === room ? { ...s, started: true } : s));
}

/** The shares whose station is no longer on screen end: they could not be stopped otherwise. */
export function keepRooms(list: readonly ShareItem[], rooms: ReadonlySet<string>): ShareItem[] {
  const kept = list.filter((s) => rooms.has(s.room));
  return kept.length === list.length ? [...list] : kept;
}

export interface FollowResult {
  list: ShareItem[];
  /** Following shares that could not move: the station opened has a pinned share. */
  blocked: ShareItem[];
}

/**
 * The manager opened `room`: a following share moves there, unless a share that does not follow
 * is pinned there. Of several following shares the most recently started one moves (the list
 * keeps the order shares were added); the others stay where they are.
 */
export function followTo(list: readonly ShareItem[], room: string): FollowResult {
  const occupant = list.find((s) => s.room === room);
  const followers = list.filter((s) => s.follow && s.room !== room);
  if (followers.length === 0 || occupant?.follow) return { list: [...list], blocked: [] };
  if (occupant) return { list: [...list], blocked: followers };
  const mover = followers[followers.length - 1];
  return { list: list.map((s) => (s.id === mover.id ? { ...s, room, started: false } : s)), blocked: [] };
}

/** The captures still sent somewhere. */
export const capturesInUse = (list: readonly ShareItem[]) =>
  new Set(list.flatMap((s) => (s.captureId === null ? [] : [s.captureId])));
