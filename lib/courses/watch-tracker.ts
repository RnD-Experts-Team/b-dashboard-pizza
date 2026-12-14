import type { ProgressSegment } from "@/types/courses.types";

/**
 * Which stretches of a video the learner has actually PLAYED since the last
 * report. Pure bookkeeping: no React, no video element, no clock.
 *
 *   play(pos)      a stretch starts here (play, or after a seek while playing)
 *   advance(pos)   the playhead moved on (timeupdate); a jump is never "watched"
 *   close(pos)     the stretch ends (pause, a seek, the end)
 *   flush(pos)     hand over everything not yet reported; a stretch still
 *                  running continues from where it stopped
 *   restore(segs)  a report failed: put its stretches back so the next one
 *                  carries them (nothing the learner watched is lost)
 *
 * The server caps what it credits by wall-clock time and by `seek_limit`, so
 * over-reporting is harmless but under-reporting costs the learner progress:
 * every uncertain case here keeps the stretch rather than dropping it.
 */

export const MAX_SEGMENTS = 50;
/** A playhead step bigger than this between two timeupdates is a jump, not playback. */
export const MAX_PLAYBACK_STEP = 3;
/** Stretches closer than this are one stretch. */
const JOIN_GAP = 0.25;
/** Anything shorter is noise (a click on the seek bar). */
const MIN_SEGMENT = 0.05;

const r2 = (n: number) => Math.round(n * 100) / 100;

export class WatchTracker {
  private open: { from: number; to: number } | null = null;
  private pending: ProgressSegment[] = [];

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Start a stretch at `position` (closing one that is still open). */
  play(position: number): void {
    if (this.open) this.close();
    if (Number.isFinite(position) && position >= 0) this.open = { from: position, to: position };
  }

  /** The playhead is now at `position`. Only normal forward playback extends the stretch. */
  advance(position: number): void {
    const open = this.open;
    if (!open || !Number.isFinite(position)) return;
    if (position < open.to) return; // went back: the seek handler closes the stretch
    if (position - open.to > MAX_PLAYBACK_STEP) {
      // A jump the seek events did not announce: don't credit the gap.
      this.close();
      this.open = { from: position, to: position };
      return;
    }
    open.to = position;
  }

  /** End the current stretch (optionally at a known final position). */
  close(position?: number): void {
    const open = this.open;
    if (!open) return;
    if (position !== undefined && Number.isFinite(position) && position >= open.to) {
      if (position - open.to <= MAX_PLAYBACK_STEP) open.to = position;
    }
    this.open = null;
    this.pushPending(open.from, open.to);
  }

  /** Everything not reported yet (merged, at most 50). An open stretch carries on. */
  flush(): ProgressSegment[] {
    const open = this.open;
    if (open && open.to - open.from >= MIN_SEGMENT) {
      this.pushPending(open.from, open.to);
      this.open = { from: open.to, to: open.to };
    }
    const out = mergeSegments(this.pending);
    this.pending = [];
    return out;
  }

  /** A report failed: take its stretches back. */
  restore(segments: ProgressSegment[]): void {
    this.pending = mergeSegments([...segments, ...this.pending]);
  }

  /** Forget everything (a new lesson). */
  reset(): void {
    this.open = null;
    this.pending = [];
  }

  /** Is there anything worth sending? */
  hasUnreported(): boolean {
    return this.pending.length > 0 || (this.open !== null && this.open.to - this.open.from >= MIN_SEGMENT);
  }

  private pushPending(from: number, to: number): void {
    if (to - from < MIN_SEGMENT) return;
    this.pending = mergeSegments([...this.pending, [from, to]]);
  }
}

/** Sort, join touching stretches, round to 10 ms, and keep at most 50 (the longest). */
export function mergeSegments(input: ProgressSegment[]): ProgressSegment[] {
  const sorted = input
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a && a >= 0)
    .map(([a, b]) => [a, b] as ProgressSegment)
    .sort((x, y) => x[0] - y[0]);

  const merged: ProgressSegment[] = [];
  for (const seg of sorted) {
    const last = merged[merged.length - 1];
    if (last && seg[0] <= last[1] + JOIN_GAP) last[1] = Math.max(last[1], seg[1]);
    else merged.push(seg);
  }

  const kept =
    merged.length > MAX_SEGMENTS
      ? [...merged].sort((x, y) => y[1] - y[0] - (x[1] - x[0])).slice(0, MAX_SEGMENTS).sort((x, y) => x[0] - y[0])
      : merged;

  return kept.map(([a, b]) => [r2(a), r2(b)] as ProgressSegment);
}

/**
 * How far the player lets the playhead go FORWARD while the course is not
 * completed: the furthest point actually watched (`credited` = what the server
 * has, `playedTo` = what played in this visit), with NO slack ahead.
 *
 * The server's `seek_limit` is `max_position + 5` and it credits the furthest
 * second reached, so a learner who hops 5 s ahead, plays a moment and hops again
 * reaches the end of a 59 s video in seconds (seen 2026-12-14: 93 % and "done" in
 * under 10 s). The server's tolerance exists for drift, not for skipping, so the
 * player never offers it. Going back is always allowed. `null` = free mode.
 */
export function forwardSeekLimit(
  seekLimit: number | null,
  credited: number,
  playedTo: number,
  duration: number,
): number {
  if (seekLimit === null) return duration;
  return Math.min(duration, Math.max(0, credited, playedTo));
}

/** A video lesson counts as done at this share watched (the server's rule, system-wide; shown to the learner only). */
export const COMPLETE_AT_PERCENT = 90;
