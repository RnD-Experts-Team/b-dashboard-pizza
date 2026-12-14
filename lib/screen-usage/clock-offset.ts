/**
 * The server's clock minus this page's, sent with a usage or witness push as `clock_offset_ms`.
 * ScreensPizza shifts a push by it when the page's clock is wrong, instead of by (arrival -
 * sent_at), which a push that waited in a stalled server misreads as skew.
 *
 *  - Manager page: measured from GET /usage/mine (`now` against the request's midpoint) and
 *    handed to the usage recorder; sent only while that measurement is younger than 10 minutes.
 *  - Station page: measured from each witness push's `Date` response header (whole seconds,
 *    so +500 ms puts it mid-second) against the request's midpoint; of the last 10 pushes, the
 *    one with the shortest round trip is sent (its midpoint is closest to when the server
 *    stamped the header).
 *
 * Pure. Run the tests: `npm test`.
 */

/** A measured offset older than this (10 minutes) is not sent. */
export const CLOCK_OFFSET_MAX_AGE_MS = 600_000;
/** How many witness pushes the station keeps measurements of. */
export const CLOCK_OFFSET_SAMPLES = 10;
/** A `Date` header is whole seconds: the server's clock was, on average, half a second past it. */
export const DATE_HEADER_HALF_SECOND_MS = 500;
/** The midpoint of a round trip. */
const HALF = 0.5;

export interface ClockOffset {
  /** Server clock minus this page's clock. */
  ms: number;
  /** This page's clock when it was measured. */
  measuredAt: number;
}

/** The offset to send now: rounded, and only while younger than CLOCK_OFFSET_MAX_AGE_MS; undefined otherwise. */
export function freshClockOffset(offset: ClockOffset | null, now: number): number | undefined {
  if (!offset || !Number.isFinite(offset.ms)) return undefined;
  const age = now - offset.measuredAt;
  return age >= 0 && age <= CLOCK_OFFSET_MAX_AGE_MS ? Math.round(offset.ms) : undefined;
}

export interface RoundTripSample {
  offsetMs: number;
  roundTripMs: number;
  measuredAt: number;
}

/**
 * One measurement from a response's `Date` header: offset ≈ Date + 500 ms - (start + end) / 2.
 * null when the header is missing or unreadable, or the times are not a round trip.
 */
export function offsetFromDateHeader(dateHeader: string | null, requestStart: number, responseEnd: number): RoundTripSample | null {
  if (!dateHeader) return null;
  const serverAt = Date.parse(dateHeader);
  if (!Number.isFinite(serverAt) || !(responseEnd >= requestStart)) return null;
  const midpoint = requestStart + (responseEnd - requestStart) * HALF;
  return { offsetMs: serverAt + DATE_HEADER_HALF_SECOND_MS - midpoint, roundTripMs: responseEnd - requestStart, measuredAt: responseEnd };
}

/** Keeps the last CLOCK_OFFSET_SAMPLES measurements, the newest last. */
export function withSample(samples: readonly RoundTripSample[], sample: RoundTripSample): RoundTripSample[] {
  return [...samples, sample].slice(-CLOCK_OFFSET_SAMPLES);
}

/** The measurement with the shortest round trip (the newest of equals); null when there is none. */
export function bestSample(samples: readonly RoundTripSample[]): RoundTripSample | null {
  return samples.reduce<RoundTripSample | null>((best, s) => (!best || s.roundTripMs <= best.roundTripMs ? s : best), null);
}
