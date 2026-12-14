/**
 * Screen Project monitoring: the station-witness numbers and the manager-side
 * flags of the report (docs/SCREEN-PROJECT.md §17), read safely.
 *
 * Every field here is optional on the wire: days stored before the station
 * witness existed, and an older ScreensPizza, lack them. A missing number is 0.
 * Every duration is in SECONDS.
 */
import { share } from "./format";
import type { UsageScreenRow, UsageWitnessFields } from "./types";

/** A number the report may not carry. */
export const orZero = (value: number | null | undefined): number => value ?? 0;

/** How much of the managers' present and talking time the watched stations confirmed. */
export interface DeliveryTimes {
  /** Present while the station's page was really shown. */
  delivered: number;
  /** A face on camera while the station's page was hidden or covered by another window: not counted as present. */
  blocked: number;
  /** Present with no station report either way: not confirmed, not refuted. */
  presentNotVerified: number;
  /** Talking while the station's speaker was verified audible / verified silent. */
  heard: number;
  unheard: number;
  talkingNotVerified: number;
}

export function deliveryOf(row: UsageWitnessFields & { present: number; talking: number }): DeliveryTimes {
  const delivered = orZero(row.present_delivered);
  const blocked = orZero(row.present_blocked);
  const heard = orZero(row.talking_heard);
  const unheard = orZero(row.talking_unheard);
  return {
    delivered,
    blocked,
    // `present` and `talking` already leave blocked and unheard time out (the backend nets them).
    presentNotVerified: Math.max(0, row.present - delivered),
    heard,
    unheard,
    talkingNotVerified: Math.max(0, row.talking - heard),
  };
}

/** The manager-side flags, in the order they are shown. */
export const FLAG_KEYS = ["unverified", "tabHidden", "virtualCam", "staticFace"] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];
export type FlagTimes = Record<FlagKey, number>;

export function flagsOf(row: UsageWitnessFields): FlagTimes {
  return {
    unverified: orZero(row.unverified),
    tabHidden: orZero(row.present_tab_hidden),
    virtualCam: orZero(row.virtual_cam),
    staticFace: orZero(row.static_face),
  };
}

export const flagTotal = (flags: FlagTimes): number => FLAG_KEYS.reduce((sum, key) => sum + flags[key], 0);

/** One station's own witness figures. */
export interface StationWitness {
  online: number;
  shown: number;
  hidden: number;
  heard: number;
  silent: number;
  covered: number;
  /** The station's camera / microphone was unplugged (the mic: unplugged or dead). */
  cameraMissing: number;
  micMissing: number;
  /** Switched off from the dashboard by a manager (who: the control log in the manager sheet). */
  cameraSwitchedOff: number;
  micSwitchedOff: number;
  /** Online, but the page check / speaker check gave no verdict. */
  uncheckedDisplay: number;
  uncheckedAudio: number;
  /** Shares (0 to 100) of the time online. */
  shownShare: number;
  hiddenShare: number;
  silentShare: number;
  deviceBoundAt: string | null;
  rejectedJoins: number;
  lastRejectedAt: string | null;
}

export function stationWitnessOf(row: UsageScreenRow): StationWitness {
  const online = orZero(row.online);
  const shown = orZero(row.shown);
  const hidden = orZero(row.hidden);
  const silent = orZero(row.silent);
  return {
    online,
    shown,
    hidden,
    heard: orZero(row.heard),
    silent,
    covered: orZero(row.covered),
    cameraMissing: orZero(row.camera_missing),
    micMissing: orZero(row.mic_missing),
    cameraSwitchedOff: orZero(row.camera_switched_off),
    micSwitchedOff: orZero(row.mic_switched_off),
    uncheckedDisplay: orZero(row.unchecked_display),
    uncheckedAudio: orZero(row.unchecked_audio),
    shownShare: share(shown, online),
    hiddenShare: share(hidden, online),
    silentShare: share(silent, online),
    deviceBoundAt: row.device_bound_at ?? null,
    rejectedJoins: orZero(row.rejected_joins),
    lastRejectedAt: row.last_rejected_at ?? null,
  };
}
