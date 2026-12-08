"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GIVE_UP_MS, SLOW_AFTER_MS, noteWaiting } from "@/lib/cleaning/media-wait";

/**
 * Gaps between checks, in order. A photo is usually ready within a few seconds,
 * so the first checks come quickly; a long video needs about a minute, so the
 * gap then widens and holds steady instead of hammering the server.
 */
const CHECK_GAPS_MS = [2_000, 2_000, 3_000, 3_000, 4_000, 5_000];
/** The gap once the schedule above is used up. */
const STEADY_GAP_MS = 6_000;
/** The gap between checks once the wait has been declared slow. */
const SLOW_GAP_MS = 30_000;

/**
 * Re-fetch while proof media is still `pending` / `processing`.
 *
 * Uploads return at once with `media[].status = "pending"` and the server
 * finishes compressing in the background — there is no websocket, so the
 * screen has to ask again (Dec 2026 guide §3).
 *
 *  - `ids` are the attachments still being compressed (`processingIds()`); an
 *    empty list means "nothing to wait for" and the hook stays quiet, so it stops
 *    by itself once everything is ready.
 *  - Checks often at first and then less often (see `CHECK_GAPS_MS`), so a photo
 *    appears within a couple of seconds without a long wait costing a request
 *    every second.
 *  - The wait is measured from the moment each file was FIRST SEEN waiting, and
 *    that is remembered across page loads (`lib/cleaning/media-wait.ts`) — so a
 *    reload doesn't restart the fast "Processing…" phase for a file that has been
 *    stuck for an hour.
 *  - After `slowAfterMs` it reports `stalled` (so the UI can stop its spinners
 *    and explain) and drops to one check every 30 s; after `giveUpMs` it stops.
 *    `retry()` does one check right away and starts a fresh, fast round — and
 *    resolves when that check is done, so a button can show it is working.
 *  - Pauses while the tab is hidden and catches up the moment it is shown again.
 *  - Never overlaps: a slow request is waited for, not stacked on.
 *
 * `refetch` should be a SILENT refresh (no loading skeleton, errors swallowed):
 * a background poll must never flash the screen or replace data with an error.
 */
export function useMediaPolling(
  ids: readonly number[],
  refetch: () => void | Promise<unknown>,
  { slowAfterMs = SLOW_AFTER_MS, giveUpMs = GIVE_UP_MS } = {}
): { stalled: boolean; retry: () => Promise<void> } {
  // The latest callback, without restarting the timer every render.
  const refetchRef = useRef(refetch);
  useEffect(() => {
    refetchRef.current = refetch;
  });

  // A stable key, so a new array with the same ids doesn't restart the timer.
  const key = ids.join(",");

  const [stalled, setStalled] = useState(false);
  // Bumped by `retry()` so the effect below starts over after it slowed or stopped.
  const [round, setRound] = useState(0);
  const handledRound = useRef(0);
  // When the current stretch of waiting began — kept while files finish one by
  // one, cleared once nothing is left to wait for.
  const roundStartRef = useRef<number | null>(null);
  // Settles the promise `retry()` handed out once its check has finished.
  const retryDone = useRef<(() => void) | null>(null);
  const retry = useCallback(
    () =>
      new Promise<void>((resolve) => {
        retryDone.current?.();
        retryDone.current = resolve;
        setRound((n) => n + 1);
      }),
    []
  );
  useEffect(
    () => () => {
      retryDone.current?.();
      retryDone.current = null;
    },
    []
  );

  useEffect(() => {
    const settleRetry = () => {
      const done = retryDone.current;
      retryDone.current = null;
      done?.();
    };

    // Was this run caused by "Check again" (a new `round`), as opposed to the
    // set of waiting files changing while a round is already going?
    const manual = round !== handledRound.current;
    handledRound.current = round;

    if (!key) {
      roundStartRef.current = null;
      setStalled(false);
      settleRetry();
      return;
    }

    const startedAt = Date.now();
    // How long the oldest file has already been waiting (0 when first seen now).
    const waitedAtStart = noteWaiting(key.split(",").map(Number), startedAt);
    const waitingSince = startedAt - waitedAtStart;
    // A manual retry starts a fresh, fast round; opening the page carries on
    // from the remembered wait instead of starting over; and one file finishing
    // while others still wait doesn't reset the round either.
    if (manual || roundStartRef.current == null) {
      roundStartRef.current = manual ? startedAt : waitingSince;
    }
    const roundStart = roundStartRef.current;
    setStalled(waitedAtStart > slowAfterMs);

    let attempt = 0;
    let inFlight = false;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const scheduleNext = () => {
      const slow = Date.now() - roundStart > slowAfterMs;
      const gap = slow ? SLOW_GAP_MS : (CHECK_GAPS_MS[attempt] ?? STEADY_GAP_MS);
      timer = setTimeout(() => void check(), gap);
    };

    const check = async () => {
      if (stopped || inFlight) return;
      // Hidden tab: stay quiet. `onVisible` runs the missed check on return.
      if (document.hidden) return;
      const now = Date.now();
      if (now - waitingSince > slowAfterMs) setStalled(true);
      // Given up: no more requests until "Check again".
      if (now - roundStart > giveUpMs) return;
      inFlight = true;
      try {
        await refetchRef.current();
      } catch {
        // A failed check is just a missed one — keep going.
      } finally {
        inFlight = false;
      }
      attempt += 1;
      if (!stopped) scheduleNext();
    };

    const onVisible = () => {
      if (stopped || document.hidden || inFlight) return;
      clearTimeout(timer);
      void check();
    };

    if (manual) {
      // "Check again": ask right now, and let the button know when it is done.
      void check().finally(settleRetry);
    } else if (startedAt - roundStart <= giveUpMs) {
      scheduleNext();
    }
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [key, slowAfterMs, giveUpMs, round]);

  return { stalled, retry };
}
