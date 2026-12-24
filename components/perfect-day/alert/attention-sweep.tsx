"use client";

import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./attention-sweep.module.css";

/** One run every 30 seconds (start to start, so ten seconds on and twenty off) while the button has a number on it. */
const EVERY_MS = 30_000;
/** The first one waits for the page to settle. */
const FIRST_DELAY_MS = 2_000;

/** When the next sweep may run. Module-wide, so closing the panel or changing page does not start the wait again. */
let nextSweepAt = 0;

/** The announcements' shining border in the badge's own rose, turning into a light one so it glints. A pixel outside the button, over its dark edge. */
const RING = "ann-ring ann-ring--animated pointer-events-none absolute -inset-0.5 rounded-full [--ann-start:var(--color-rose-500)] [--ann-end:var(--color-rose-200)]";

/**
 * Ten seconds of attention on the floating button: the announcements' shining border lights up, a gradient in the
 * badge's red washes across from start to end carrying the same label in white, holds, drains away, and the border
 * fades. Mounted only while the button has a number on it. Decorative: the badge already says the number.
 * It never takes the pointer, so dragging and clicking the button are untouched.
 */
export function AttentionSweep({ children, className }: { children: ReactNode; className?: string }) {
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(sweep, Math.max(FIRST_DELAY_MS, nextSweepAt - Date.now()));
    };
    const sweep = () => {
      // Nobody is looking: it waits for the tab to come back.
      if (document.hidden) return;
      nextSweepAt = Date.now() + EVERY_MS;
      setPlaying(true);
      schedule();
    };
    const onVisible = () => !document.hidden && schedule();
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!playing) return null;
  return (
    <>
      {/* The glow, behind the button so it only shows around it. */}
      <span aria-hidden="true" data-accent="gradient" className={cn(RING, "-z-10", styles.frame)} />
      <span
        aria-hidden="true"
        data-slot="attention-sweep"
        className={cn(
          "pointer-events-none absolute -inset-px flex items-center justify-center rounded-full bg-linear-to-r from-rose-500 via-rose-700 to-rose-500 text-white",
          styles.wash,
          className,
        )}
      >
        {children}
      </span>
      {/* The border, on top; `isolate` keeps its layer under the number. Its end is the end of the run. */}
      <span
        aria-hidden="true"
        data-accent="gradient"
        data-glow="off"
        className={cn(RING, "isolate", styles.frame)}
        onAnimationEnd={(e) => e.target === e.currentTarget && setPlaying(false)}
      />
    </>
  );
}
