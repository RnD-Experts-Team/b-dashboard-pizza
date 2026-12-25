/**
 * "In the call but sending nothing" (Store 20 Register, 2026-12-24): the station's LiveKit signal
 * connection stays up, so the page counts itself in the call and its camera live, while its media
 * path is dead — no audio or video packets leave the PC (measured: ~8 kbps total upload before a
 * browser restart, ~2.6 Mbps after). LiveKit does not notice, and neither did the kit.
 *
 * The station looks at its own senders every few seconds: the packets sent so far over all its
 * published tracks. Judged only while connected, publishing something unmuted, and with someone
 * else in the room (with nobody subscribed, LiveKit may pause video on purpose). Packets that do
 * not move for STALL_MS under those conditions = stalled.
 *
 * No proof of sending counts as not sending (Store 20 Register, 2026-12-25): after a Wi-Fi drop the
 * page re-joined still holding its camera and microphone publications, but the server listed the
 * station with no tracks at all, and the tracks had no sender stats to read. So unreadable stats,
 * or a published track the server does not list, keep the stall clock running instead of
 * resetting it.
 *
 * Pure, so it is unit tested.
 */

/** No packets leaving for this long, while they should, is a stall. */
export const SEND_STALL_MS = 30_000;
/** How often the station reads its sender stats. */
export const SEND_CHECK_MS = 5_000;

export interface SendLook {
  now: number;
  /** Connected to the room (not reconnecting). */
  connected: boolean;
  /** At least one own track published and not muted. */
  publishing: boolean;
  /** Anyone else in the room. */
  watched: boolean;
  /** Packets sent so far over all own published tracks; null = stats unreadable (no sender). */
  packets: number | null;
  /** An own published track the server does not list for this station (true = not really published). */
  unknownToServer: boolean;
}

export interface SendState {
  /** Last packet count seen and when it last moved (or judging began). */
  packets: number | null;
  movedAt: number | null;
  /** Since when the station has been stalled; null = not stalled. */
  stalledSince: number | null;
}

export const NO_SEND_STATE: SendState = { packets: null, movedAt: null, stalledSince: null };

export function nextSendState(prev: SendState, look: SendLook): SendState {
  // Nothing to judge: start over (a new track or a new connection starts its own count).
  if (!look.connected || !look.publishing || !look.watched) return NO_SEND_STATE;
  // A count only proves something when the server also knows the tracks it is counting.
  const count = look.unknownToServer ? null : look.packets;
  // First look: the clock starts.
  if (prev.movedAt === null) return { packets: count, movedAt: look.now, stalledSince: null };
  // The count changed: a rise is sending (clears a stall); a drop (track replaced) or a first
  // readable count restarts the clock without clearing a stall.
  if (count !== null && count !== prev.packets) {
    const moved = prev.packets !== null && count > prev.packets;
    return { packets: count, movedAt: look.now, stalledSince: moved ? null : prev.stalledSince };
  }
  // Flat, unreadable or unknown to the server: no proof of sending.
  if (look.now - prev.movedAt >= SEND_STALL_MS) {
    return { ...prev, stalledSince: prev.stalledSince ?? look.now };
  }
  return prev;
}

/** Sum of packetsSent over the outbound RTP entries of the given stats reports. */
export function packetsSentOf(reports: ReadonlyArray<{ forEach(cb: (value: unknown) => void): void } | undefined>): number | null {
  const counts = reports.flatMap((report) => {
    const found: number[] = [];
    report?.forEach((value) => {
      if (typeof value !== "object" || value === null) return;
      const entry = value as { type?: unknown; packetsSent?: unknown };
      if (entry.type === "outbound-rtp" && typeof entry.packetsSent === "number") found.push(entry.packetsSent);
    });
    return found;
  });
  return counts.length ? counts.reduce((sum, n) => sum + n, 0) : null;
}

/**
 * Own published track ids the server does not list for this participant. `serverSids` null = the
 * server's view is not known yet: nothing is judged unknown.
 */
export function unknownToServer(ownSids: ReadonlyArray<string>, serverSids: ReadonlyArray<string> | null): boolean {
  if (serverSids === null) return false;
  return ownSids.some((sid) => sid !== "" && !serverSids.includes(sid));
}
