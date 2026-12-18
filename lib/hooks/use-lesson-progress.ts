"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { courseLearningService } from "@/lib/api/services/course-learning.service";
import { CourseError, parseCourseError } from "@/lib/courses/errors";
import {
  WatchTracker,
  backoffDelayMs,
  classifyFailure,
  loadUnsent,
  mergeSegments,
  progressStorageKey,
  saveUnsent,
} from "@/lib/courses/watch-tracker";
import type { ProgressReply, ProgressSegment } from "@/types/courses.types";

/** While the video plays, a report goes out this often (guide §11). */
export const REPORT_EVERY_MS = 30_000;
/** A burst of seeks (dragging the bar) becomes one report. */
const SEEK_SETTLE_MS = 500;
/** A page-leave report is skipped when one succeeded this recently. */
const LEAVE_MIN_GAP_MS = 5_000;

interface Options {
  lessonId: number;
  /** Seconds. Positions are clamped to it. */
  duration: number;
  onReply: (reply: ProgressReply) => void;
  /** Any failure of a report. The unsent stretches are kept for the next one. */
  onError: (error: CourseError) => void;
}

/** Monotonic: a clock change (or a laptop's wall clock jumping) never stretches a backoff. */
const now = () => performance.now();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The signed-in user's id, so two people on one browser never share unsent progress. */
function currentUserId(): string {
  try {
    const raw = storage()?.getItem("auth-user");
    const id = raw ? (JSON.parse(raw) as { id?: string | number } | null)?.id : null;
    return id === undefined || id === null ? "anon" : String(id);
  } catch {
    return "anon";
  }
}

/**
 * Reports what the learner watched to `POST lessons/{id}/progress`.
 *
 * Rules (docs/COURSES.md §2, guide §11):
 *  - an EMPTY report when play starts (it starts the server's clock; without it
 *    only the first 60 s of the first report would count),
 *  - one every 30 s while playing (not while the tab is hidden and paused),
 *  - one on pause, on a seek, at the end,
 *  - one when the page is hidden or left, with `fetch(..., { keepalive })` —
 *    never `sendBeacon`, which cannot send the bearer.
 *
 * It must never hurt the servers behind it, so:
 *  - ONE request at a time, the page-leave one included,
 *  - a failure (network, timeout, 5xx, 503, 429) backs off 5 s → 60 s with
 *    jitter, honouring `Retry-After`; while backing off, events only mark
 *    "something is waiting" and exactly one request goes when it ends,
 *  - 401/403/404 stop reporting for the lesson; other 4xx drop those stretches,
 *  - every request gives up after 10 s,
 *  - what could not be sent is kept in localStorage (per user and lesson) and goes
 *    out with the first report of the next visit.
 * The caller feeds it the player's events; the server stays the referee on what counts.
 */
export function useLessonProgress({ lessonId, duration, onReply, onError }: Options) {
  const tracker = useRef(new WatchTracker()).current;
  const lastPos = useRef(0);
  const playing = useRef(false);
  const inFlight = useRef(false);
  /** The stretches of the request in flight (not in the tracker meanwhile). */
  const flying = useRef<ProgressSegment[]>([]);
  const queued = useRef(false);
  const failures = useRef(0);
  const backoffUntil = useRef(0);
  const lastOkAt = useRef(-Infinity);
  const stopped = useRef(false);
  const backoffTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interval = useRef<ReturnType<typeof setInterval> | null>(null);
  const alive = useRef(true);
  const sendRef = useRef<() => void>(() => {});

  const cb = useRef({ onReply, onError, lessonId, duration });
  cb.current = { onReply, onError, lessonId, duration };

  const clampPos = useCallback(
    (p: number) => Math.max(0, Math.min(cb.current.duration || p, Number.isFinite(p) ? p : 0)),
    [],
  );

  const storageKey = useCallback(() => progressStorageKey(currentUserId(), cb.current.lessonId), []);

  /** Mirror what is not yet on the server (plus `extra`) into localStorage; nothing left = cleared. */
  const persist = useCallback(
    (extra: ProgressSegment[] = []) => {
      saveUnsent(
        storage(),
        storageKey(),
        mergeSegments([...tracker.snapshot(), ...extra]),
        clampPos(lastPos.current),
      );
    },
    [clampPos, storageKey, tracker],
  );

  const stopInterval = useCallback(() => {
    if (interval.current) clearInterval(interval.current);
    interval.current = null;
  }, []);

  const clearBackoffTimer = useCallback(() => {
    if (backoffTimer.current) clearTimeout(backoffTimer.current);
    backoffTimer.current = null;
  }, []);

  /** The one place a request leaves from. */
  const dispatch = useCallback(
    async (via: "xhr" | "leave", segments: ProgressSegment[], position: number): Promise<void> => {
      inFlight.current = true;
      flying.current = segments;
      const payload = { segments, position };
      let reply: ProgressReply | null = null;
      let error: CourseError | null = null;
      try {
        reply =
          via === "leave"
            ? await courseLearningService.reportProgressOnLeave(cb.current.lessonId, payload)
            : await courseLearningService.reportProgress(cb.current.lessonId, payload);
      } catch (e) {
        error = parseCourseError(e);
      }
      inFlight.current = false;
      flying.current = [];

      // The lesson was closed meanwhile: a late answer must not touch its storage or its page.
      // (What could not be sent was already mirrored to localStorage when the page was left.)
      if (!alive.current) return;

      if (reply) {
        failures.current = 0;
        backoffUntil.current = 0;
        lastOkAt.current = now();
        persist();
        cb.current.onReply(reply);
        if (queued.current) {
          queued.current = false;
          sendRef.current();
        }
        return;
      }

      queued.current = false; // the backoff timer carries the wish
      const failure = error as CourseError;
      const kind = classifyFailure(failure.status, failure.code);
      if (kind === "drop") {
        persist();
        cb.current.onError(failure);
        return;
      }
      tracker.restore(segments);
      persist();
      if (kind === "stop") {
        stopped.current = true;
        stopInterval();
        clearBackoffTimer();
        cb.current.onError(failure);
        return;
      }
      failures.current += 1;
      const delay = backoffDelayMs(failures.current, failure.retryAfterSeconds);
      backoffUntil.current = now() + delay;
      clearBackoffTimer();
      // Nothing left to report and the video is not playing: retrying would only hit the
      // server for nothing. The next event (play, pause, seek...) asks again, after the backoff.
      if (tracker.hasUnreported() || playing.current) {
        backoffTimer.current = setTimeout(() => {
          backoffTimer.current = null;
          sendRef.current();
        }, delay);
      }
      if (failure.code !== "RATE_LIMITED") cb.current.onError(failure);
    },
    [clearBackoffTimer, persist, stopInterval, tracker],
  );

  /** Ask for a report. Goes now, or is remembered: after the request in flight, or when the backoff ends. */
  const send = useCallback((): void => {
    if (!alive.current || stopped.current) return;
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    const wait = backoffUntil.current - now();
    if (wait > 0) {
      if (!backoffTimer.current) {
        backoffTimer.current = setTimeout(() => {
          backoffTimer.current = null;
          sendRef.current();
        }, wait);
      }
      return;
    }
    void dispatch("xhr", tracker.flush(), clampPos(lastPos.current));
  }, [clampPos, dispatch, tracker]);

  sendRef.current = send;

  /* ── Player events ─────────────────────────────────────────────────────── */

  /** The 30 s beat. A hidden tab whose video is not playing has nothing to beat for. */
  const tick = useCallback(() => {
    if (document.visibilityState === "hidden" && !playing.current) {
      stopInterval();
      return;
    }
    send();
  }, [send, stopInterval]);

  /** The video started (or resumed) playing at `position`. */
  const notePlay = useCallback(
    (position: number) => {
      playing.current = true;
      lastPos.current = position;
      tracker.play(position);
      stopInterval();
      interval.current = setInterval(tick, REPORT_EVERY_MS);
      send(); // the empty "play" report
    },
    [send, stopInterval, tick, tracker],
  );

  /** `timeupdate` (the player skips it while no media is loaded: the playhead reads 0 then). */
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
      send();
    },
    [send, stopInterval, tracker],
  );

  /**
   * The playhead is being moved to `position`: what played so far is closed, and a report
   * sent before `seeked` already carries where it is going. Reported once it settles.
   */
  const noteSeeking = useCallback(
    (position: number) => {
      tracker.close(lastPos.current);
      if (Number.isFinite(position)) lastPos.current = position;
      if (seekTimer.current) clearTimeout(seekTimer.current);
      seekTimer.current = setTimeout(() => {
        seekTimer.current = null;
        send();
      }, SEEK_SETTLE_MS);
    },
    [send, tracker],
  );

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
      send();
    },
    [send, stopInterval, tracker],
  );

  /**
   * The page is going away (or the lesson is closed inside the app), or only hidden.
   * Always keeps the unsent work on the device. Sends it only when actually leaving
   * (`send`), and only when that is safe: nothing in flight, not backing off, no
   * recent success, still allowed to report. Merely hiding the tab (Alt+Tab, another
   * tab) never sends: the 30 s beat carries on, and a tab the browser later kills
   * hands its saved work to the next visit.
   */
  const flushOnLeave = useCallback((send: boolean) => {
    const wasPlaying = playing.current;
    tracker.close(wasPlaying ? lastPos.current : undefined);
    // Playing on (a hidden tab): a new stretch continues from here.
    if (wasPlaying) tracker.play(lastPos.current);
    const unsent = tracker.snapshot().length > 0;
    if (!unsent && flying.current.length === 0) return;
    persist(flying.current);

    const canSend =
      send &&
      alive.current &&
      unsent &&
      !stopped.current &&
      !inFlight.current &&
      failures.current === 0 &&
      backoffUntil.current <= now() &&
      now() - lastOkAt.current > LEAVE_MIN_GAP_MS;
    if (canSend) void dispatch("leave", tracker.flush(), clampPos(lastPos.current));
  }, [clampPos, dispatch, persist, tracker]);

  useEffect(() => {
    alive.current = true;
    stopped.current = false;
    // Progress that could not be sent last time goes out with the first report.
    tracker.restore(loadUnsent(storage(), storageKey()));
    const onPageHide = () => flushOnLeave(true);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flushOnLeave(false);
      else if (playing.current && !interval.current && !stopped.current) {
        interval.current = setInterval(tick, REPORT_EVERY_MS);
      }
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      // Leaving the lesson inside the app: the same rules as a page leave.
      flushOnLeave(true);
      alive.current = false;
      stopInterval();
      if (seekTimer.current) clearTimeout(seekTimer.current);
      clearBackoffTimer();
    };
  }, [clearBackoffTimer, flushOnLeave, stopInterval, storageKey, tick, tracker]);

  return useMemo(
    () => ({ notePlay, noteTime, notePause, noteSeeking, noteSeeked, noteEnded }),
    [notePause, notePlay, noteEnded, noteSeeked, noteSeeking, noteTime],
  );
}
