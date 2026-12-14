"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import { WatchTracker } from "@/lib/courses/watch-tracker";
import type { ProgressReply } from "@/types/courses.types";

/** While the video plays, a report goes out this often (guide §11). */
export const REPORT_EVERY_MS = 30_000;
/** A burst of seeks (dragging the bar) becomes one report. */
const SEEK_SETTLE_MS = 500;
/** When the server gives no `Retry-After`. */
const DEFAULT_BACKOFF_S = 5;

interface Options {
  lessonId: number;
  /** Seconds. Positions are clamped to it. */
  duration: number;
  onReply: (reply: ProgressReply) => void;
  /** Any failure of a report. The unsent stretches are kept for the next one. */
  onError: (error: CourseError) => void;
}

/**
 * Reports what the learner watched to `POST lessons/{id}/progress`.
 *
 * Rules (docs/COURSES.md §2, guide §11):
 *  - an EMPTY report when play starts (it starts the server's clock; without it
 *    only the first 60 s of the first report would count),
 *  - one every 30 s while playing,
 *  - one on pause, on a seek, at the end,
 *  - one when the page is left, with `fetch(..., { keepalive })` — never
 *    `sendBeacon`, which cannot send the bearer.
 *
 * One request at a time: a report asked for while one is in flight runs right
 * after it. A failed report puts its stretches back (nothing watched is lost);
 * a 429 waits what the server asked. The caller feeds it the player's events;
 * the server stays the referee on what counts.
 */
export function useLessonProgress({ lessonId, duration, onReply, onError }: Options) {
  const tracker = useRef(new WatchTracker()).current;
  const lastPos = useRef(0);
  const playing = useRef(false);
  const inFlight = useRef(false);
  const queued = useRef(false);
  const backoffUntil = useRef(0);
  const backoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const alive = useRef(true);

  const cb = useRef({ onReply, onError, lessonId, duration });
  cb.current = { onReply, onError, lessonId, duration };

  const clampPos = useCallback(
    (p: number) => Math.max(0, Math.min(cb.current.duration || p, Number.isFinite(p) ? p : 0)),
    [],
  );

  const send = useCallback(async (): Promise<void> => {
    if (!alive.current) return;
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    const wait = backoffUntil.current - Date.now();
    if (wait > 0) {
      if (!backoffTimer.current) {
        backoffTimer.current = setTimeout(() => {
          backoffTimer.current = null;
          void send();
        }, wait);
      }
      return;
    }

    const segments = tracker.flush();
    const position = clampPos(lastPos.current);
    inFlight.current = true;
    try {
      const reply = await courseLearningService.reportProgress(cb.current.lessonId, {
        segments,
        position,
      });
      if (alive.current) cb.current.onReply(reply);
    } catch (e) {
      tracker.restore(segments);
      const err = parseCourseError(e);
      if (err.code === "RATE_LIMITED") {
        backoffUntil.current = Date.now() + (err.retryAfterSeconds ?? DEFAULT_BACKOFF_S) * 1000;
      } else if (alive.current) {
        cb.current.onError(err);
      }
    } finally {
      inFlight.current = false;
      if (queued.current) {
        queued.current = false;
        void send();
      }
    }
  }, [clampPos, tracker]);

  const stopInterval = useCallback(() => {
    if (interval.current) clearInterval(interval.current);
    interval.current = null;
  }, []);

  /* ── Player events ─────────────────────────────────────────────────────── */

  /** The video started (or resumed) playing at `position`. */
  const notePlay = useCallback(
    (position: number) => {
      playing.current = true;
      lastPos.current = position;
      tracker.play(position);
      stopInterval();
      interval.current = setInterval(() => void send(), REPORT_EVERY_MS);
      void send(); // the empty "play" report
    },
    [send, stopInterval, tracker],
  );

  /** `timeupdate`. */
  const noteTime = useCallback(
    (position: number) => {
      lastPos.current = position;
      if (playing.current) tracker.advance(position);
    },
    [tracker],
  );

  /** Paused (the stretch ends here). */
  const notePause = useCallback(
    (position: number) => {
      playing.current = false;
      lastPos.current = position;
      tracker.close(position);
      stopInterval();
      void send();
    },
    [send, stopInterval, tracker],
  );

  /** The playhead is being moved: what played so far is closed. Reported once it settles. */
  const noteSeeking = useCallback(() => {
    tracker.close(lastPos.current);
    if (seekTimer.current) clearTimeout(seekTimer.current);
    seekTimer.current = setTimeout(() => {
      seekTimer.current = null;
      void send();
    }, SEEK_SETTLE_MS);
  }, [send, tracker]);

  /** The seek landed at `position`; if the video is playing, a new stretch starts there. */
  const noteSeeked = useCallback(
    (position: number, isPlaying: boolean) => {
      lastPos.current = position;
      if (isPlaying) tracker.play(position);
    },
    [tracker],
  );

  /** The video reached its end. */
  const noteEnded = useCallback(
    (position: number) => {
      playing.current = false;
      lastPos.current = position;
      tracker.close(position);
      stopInterval();
      void send();
    },
    [send, stopInterval, tracker],
  );

  /** The page is going away (or hidden): last report, fire and forget. */
  const flushOnLeave = useCallback(() => {
    if (!alive.current) return;
    tracker.close(playing.current ? lastPos.current : undefined);
    const segments = tracker.flush();
    // Nothing new and not mid-play: the server already has the last position.
    if (segments.length === 0 && !playing.current) return;
    courseLearningService.reportProgressOnLeave(cb.current.lessonId, {
      segments,
      position: clampPos(lastPos.current),
    });
    // Playing on (a hidden tab): a new stretch continues from here.
    if (playing.current) tracker.play(lastPos.current);
  }, [clampPos, tracker]);

  useEffect(() => {
    alive.current = true;
    const onPageHide = () => flushOnLeave();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushOnLeave();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      // Leaving the lesson inside the app: same last report.
      flushOnLeave();
      alive.current = false;
      stopInterval();
      if (seekTimer.current) clearTimeout(seekTimer.current);
      if (backoffTimer.current) clearTimeout(backoffTimer.current);
    };
  }, [flushOnLeave, stopInterval]);

  return useMemo(
    () => ({ notePlay, noteTime, notePause, noteSeeking, noteSeeked, noteEnded }),
    [notePause, notePlay, noteEnded, noteSeeked, noteSeeking, noteTime],
  );
}
