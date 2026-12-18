"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { AdminVideo } from "@/types/courses.types";

interface LessonVideoPlayerProps {
  video: AdminVideo;
  title: string;
  /** Re-reads the course: the signed link lives 4 h, a fresh one comes with a fresh read. */
  onRefresh: () => Promise<unknown> | void;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Warm-up queue                                                              */
/*                                                                            */
/*  A lesson row shows its first frame (`preload="metadata"`), but only when   */
/*  it is on screen and only TWO rows at a time ask the server — a course with */
/*  many lessons must never start every download at once (user-reported        */
/*  2026-12-16). Hovering a row skips the queue: the press is probably next.   */
/* ────────────────────────────────────────────────────────────────────────── */

const MAX_WARMUPS = 2;
let activeWarmups = 0;
const waitingWarmups: Array<() => void> = [];

interface WarmupSlot {
  release: () => void;
}

function requestWarmup(onGrant: () => void): WarmupSlot {
  let state: "waiting" | "active" | "done" = "waiting";
  const run = () => {
    if (state !== "waiting") return;
    state = "active";
    activeWarmups += 1;
    onGrant();
  };
  if (activeWarmups < MAX_WARMUPS) run();
  else waitingWarmups.push(run);

  return {
    release: () => {
      if (state === "waiting") {
        const i = waitingWarmups.indexOf(run);
        if (i >= 0) waitingWarmups.splice(i, 1);
      } else if (state === "active") {
        activeWarmups -= 1;
        waitingWarmups.shift()?.();
      }
      state = "done";
    },
  };
}

/** A link that never answers must not hold a slot forever. */
const WARMUP_TIMEOUT_MS = 8000;

/**
 * HQ's own look at a video, right in the lesson row. Nothing heavy is fetched until
 * the editor presses Play on THAT lesson: until then the row only asks for the first
 * frame (a small range request) once it is on screen, through the queue above, so the
 * box shows a picture instead of black. The press unlocks full buffering and starts it;
 * hovering the box warms it a moment earlier. The admin `stream_url` has NO seek limit
 * and no speed lock (learners get a different, limited one) and needs no Authorization
 * header: the signature in the URL is the permission. A link that has expired fails to
 * load; "Try again" reads the course for a fresh one.
 */
export function LessonVideoPlayer({ video, title, onRefresh }: LessonVideoPlayerProps) {
  const t = useTranslations("courses.builder.preview");
  const boxRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const slotRef = useRef<WarmupSlot | null>(null);

  const [inView, setInView] = useState(false);
  const [warm, setWarm] = useState(false); // allowed to ask for the first frame
  const [started, setStarted] = useState(false); // Play was pressed
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // On screen? (once is enough — a row that scrolled away keeps its frame)
  useEffect(() => {
    const el = boxRef.current;
    if (!el || inView) return;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "120px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [inView]);

  // Once visible, take a place in the queue; the slot is given back when the frame
  // is there (`freeSlot`), on an error, after a timeout, or on unmount.
  useEffect(() => {
    if (!inView) return;
    let timer: number | undefined;
    const slot: WarmupSlot = requestWarmup(() => {
      setWarm(true);
      timer = window.setTimeout(() => slot.release(), WARMUP_TIMEOUT_MS);
    });
    slotRef.current = slot;
    return () => {
      window.clearTimeout(timer);
      slot.release();
      if (slotRef.current === slot) slotRef.current = null;
    };
  }, [inView]);

  const freeSlot = () => {
    slotRef.current?.release();
    slotRef.current = null;
  };

  // Play pressed → start as soon as the element exists.
  useEffect(() => {
    if (!started) return;
    const el = videoRef.current;
    if (!el) return;
    el.preload = "auto";
    void el.play().catch(() => {
      /* autoplay refused: the native controls are on, one more press does it */
    });
  }, [started, warm]);

  const mounted = warm || started;

  return (
    <div className="space-y-1.5" data-slot="lesson-video-player">
      <div
        ref={boxRef}
        className="relative aspect-video w-full overflow-hidden rounded-lg border bg-black"
        onPointerEnter={() => setWarm(true)}
      >
        {mounted && (
          // key: a refreshed link is a new element, so the browser tries again
          <video
            ref={videoRef}
            key={video.stream_url}
            controls={started}
            playsInline
            preload={started ? "auto" : "metadata"}
            src={`${video.stream_url}#t=0.1`}
            aria-label={title}
            onError={() => {
              setFailed(true);
              freeSlot();
            }}
            onLoadedMetadata={() => setFailed(false)}
            onLoadedData={freeSlot}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            className="absolute inset-0 h-full w-full bg-black object-contain"
          />
        )}

        {!started && (
          <button
            type="button"
            onClick={() => {
              setStarted(true);
              setBuffering(true);
            }}
            aria-label={`${t("play")}: ${title}`}
            title={t("tapToLoad")}
            className="group absolute inset-0 flex items-center justify-center bg-black/20 transition-colors hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-black shadow-md transition-transform group-hover:scale-105">
              <Play className="ms-0.5 h-6 w-6 fill-current rtl:-scale-x-100" />
            </span>
          </button>
        )}

        {started && buffering && !failed && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/30">
            <Loader2 className="h-9 w-9 animate-spin text-white" aria-hidden />
            <span className="sr-only">{t("loading")}</span>
          </div>
        )}
      </div>

      {failed && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs text-destructive">
          <span>{t("failed")}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              try {
                await onRefresh();
                setFailed(false);
              } finally {
                setRefreshing(false);
              }
            }}
          >
            {refreshing && <Loader2 className="me-1.5 h-3 w-3 animate-spin" />}
            {t("tryAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}
