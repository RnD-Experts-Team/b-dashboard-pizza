/**
 * "Won't count" notices on the manager's own tiles (contract 2 §E): while it is happening, what
 * will not be counted for them and why. Built only from proven causes: the station's own
 * decisions (its witness message: display, audio and their reasons, and whether it receives this
 * manager's video) and this page's camera state after the face hold. Unknown is never a cause.
 * Pure, unit tested (wont-count.test.ts); shown by station-witness-badges.tsx.
 */

import type { AudioReason, DisplayReason } from "./decisions";

/** What the station said, as the manager page parsed it (StationWitnessMsg). */
export interface StationReport {
  display: "shown" | "hidden";
  displayReason: DisplayReason | null;
  audio: "heard" | "silent" | "unknown";
  audioReason?: AudioReason | null;
  /** Per manager user id: the station receives their video. Absent from an older station page. */
  video?: Record<string, boolean>;
}

/**
 * This tile's camera as the usage probe counts it: `no_face` only once the 60 s face hold has
 * run out; `off` when the camera is not on; null when not known (no probe, not connected).
 */
export type OwnCamera = "visible" | "no_face" | "covered" | "unverified" | "off" | null;

export type TalkNotice = "speaker_muted" | "speaker_low" | "no_speaker" | "no_output";
export type PresentNotice =
  | "screen_covered"
  | "screen_off"
  | "screen_windowed"
  | "no_face"
  | "camera_covered"
  | "camera_off"
  | "video_not_reaching";

export type WontCount = { kind: "talk"; reason: TalkNotice } | { kind: "present"; reason: PresentNotice };

const TALK_BY_AUDIO: Record<AudioReason, TalkNotice> = {
  page_muted: "speaker_muted",
  speaker_muted: "speaker_muted",
  page_low: "speaker_low",
  speaker_low: "speaker_low",
  too_quiet: "speaker_low",
  no_speaker: "no_speaker",
  no_output: "no_output",
};

const PRESENT_BY_DISPLAY: Record<DisplayReason, PresentNotice> = {
  tab_hidden: "screen_covered",
  unfocused: "screen_covered",
  windowed: "screen_windowed",
  no_monitor: "screen_off",
  display_off: "screen_off",
};

const PRESENT_BY_CAMERA: Partial<Record<NonNullable<OwnCamera>, PresentNotice>> = {
  no_face: "no_face",
  covered: "camera_covered",
  off: "camera_off",
};

export interface WontCountInput {
  report: StationReport | null;
  /** This manager's user id (digits); null when unknown. */
  userId: string | null;
  camera: OwnCamera;
  /**
   * Present is counted for the main tile's station only: the manager's own camera and video
   * notices are shown there. Station faults show on every tile.
   */
  isMain: boolean;
}

/** Every proven reason something won't count right now, present first, then talking. */
export function wontCountNotices({ report, userId, camera, isMain }: WontCountInput): WontCount[] {
  const present: PresentNotice[] = [];
  if (report?.display === "hidden") {
    // Hidden is proven; an older station that gives no reason still means "not on screen".
    present.push(report.displayReason ? PRESENT_BY_DISPLAY[report.displayReason] : "screen_covered");
  }
  const own = camera ? PRESENT_BY_CAMERA[camera] : undefined;
  if (isMain && own) present.push(own);
  // Only while the camera is on: a camera that is off is its own notice, not a delivery problem.
  const cameraOn = camera !== null && camera !== "off";
  if (isMain && cameraOn && userId !== null && report?.video?.[userId] === false) present.push("video_not_reaching");

  // Silent without a reason (an older station page): the cause is not proven, so nothing is said.
  const talk = report?.audio === "silent" && report.audioReason ? TALK_BY_AUDIO[report.audioReason] : null;

  return [
    ...present.map((reason): WontCount => ({ kind: "present", reason })),
    ...(talk ? [{ kind: "talk", reason: talk } as const] : []),
  ];
}
