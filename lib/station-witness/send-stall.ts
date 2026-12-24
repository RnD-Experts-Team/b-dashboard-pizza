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
  /** Packets sent so far over all own published tracks; null = stats unreadable. */
  packets: number | null;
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
  if (!look.connected || !look.publishing || !look.watched || look.packets === null) return NO_SEND_STATE;
  // First look, packets moved, or the count went down (track replaced): sending.
  if (prev.packets === null || prev.movedAt === null || look.packets !== prev.packets) {
    const moved = prev.packets !== null && look.packets > prev.packets;
    return {
      packets: look.packets,
      movedAt: look.now,
      // Only real movement clears a stall; a reset count alone is a fresh start.
      stalledSince: moved || prev.packets === null ? null : prev.stalledSince,
    };
  }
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
