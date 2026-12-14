/**
 * `speak`: the manager is speaking (their own LiveKit speaking detection) while this tile
 * publishes their microphone, unmuted, into its room. State null, room = the tile's room,
 * surface = the probe's (page | pip). Talk to All publishes into every room, so each room
 * gets its own `speak` row.
 */
import type { UsageKind } from "./types";

/** Every kind the manager page records (UsageKind lists them all). */
export type RecordedUsageKind = UsageKind;

export const SPEAK_KIND = "speak" satisfies RecordedUsageKind;
