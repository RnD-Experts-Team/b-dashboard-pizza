"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Gauge, Loader2, Maximize, Minimize, Pause, Play, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDuration } from "@/lib/courses/format";
import type { CourseError } from "@/lib/courses/errors";
import { forwardSeekLimit } from "@/lib/courses/watch-tracker";
import { useLessonProgress } from "@/lib/hooks/use-lesson-progress";
import type { LearnerVideo, ProgressReply } from "@/types/courses.types";

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
const KEY_STEP = 5;

interface CoursePlayerProps {
  lessonId: number;
  title: string;
  video: LearnerVideo;
  /** Every progress answer (the page shows "lesson complete" and unlocks the next one). */
  onReply: (reply: ProgressReply) => void;
  /** A report that failed (offline, the lesson got locked…). The player keeps going. */
  onProgressError: (error: CourseError) => void;
  /** The video could not be loaded or decoded: the page re-reads the course for a fresh link. */
  onMediaError: (position: number, manual: boolean) => void;
  /** Extra classes for the outer frame (the lesson console drops the border and corners). */
  className?: string;
}

/**
 * The lesson video, with the server's rules made visible:
 *  - the seek bar never goes past the furthest point actually watched (NOT the
 *    server's `seek_limit`, which adds 5 s: hopping 5 s at a time skips a whole
 *    video), the shaded part shows how far it may go; a forward seek snaps back,
 *  - speed stays 1× (reset on `ratechange`) until the course is completed
 *    (`seek_limit === null`, free mode: any position, speed menu appears),
 *  - going back is always fine,
 *  - what is watched is reported by `useLessonProgress`.
 *
 * The src is the signed `stream_url` (no bearer). The controls sit under the
 * picture, dark in every theme like any video player; the timeline stays LTR in
 * Arabic because time runs left to right.
 */
export function CoursePlayer({
  lessonId,
  title,
  video,
  onReply,
  onProgressError,
  onMediaError,
  className,
}: CoursePlayerProps) {
  const t = useTranslations("courses.player");
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [duration, setDuration] = useState(video.duration_seconds);
  const [current, setCurrent] = useState(video.resume_at);
  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [seekLimit, setSeekLimit] = useState<number | null>(video.seek_limit);
  const [playedTo, setPlayedTo] = useState(0);
  // The furthest second the SERVER has credited (the forward limit is this, not its +5 s tolerance).
  const [credited, setCredited] = useState(video.max_position);

  const playedToRef = useRef(0);
  const seekLimitRef = useRef<number | null>(video.seek_limit);
  const creditedRef = useRef(video.max_position);
  const startAtRef = useRef(video.resume_at);
  const durationRef = useRef(video.duration_seconds);

  // The page re-read the course (a fresh link, a completed course): follow its limit.
  useEffect(() => {
    seekLimitRef.current = video.seek_limit;
    setSeekLimit(video.seek_limit);
  }, [video.seek_limit]);

  useEffect(() => {
    creditedRef.current = Math.max(creditedRef.current, video.max_position);
    setCredited(creditedRef.current);
  }, [video.max_position]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  const free = seekLimit === null;
  const limit = forwardSeekLimit(seekLimit, credited, playedTo, duration);

  const limitNow = useCallback(
    () => forwardSeekLimit(seekLimitRef.current, creditedRef.current, playedToRef.current, durationRef.current),
    [],
  );

  const progress = useLessonProgress({
    lessonId,
    duration,
    onReply: (reply) => {
      seekLimitRef.current = reply.seek_limit;
      setSeekLimit(reply.seek_limit);
      creditedRef.current = Math.max(creditedRef.current, reply.max_position);
      setCredited(creditedRef.current);
      const el = videoRef.current;
      // Part of the report was refused and the playhead is beyond what the server credited:
      // the server's position is the truth.
      if (el && reply.ignored_seconds > 0 && reply.seek_limit !== null && el.currentTime > reply.seek_limit + 1) {
        playedToRef.current = reply.max_position;
        setPlayedTo(reply.max_position);
        el.currentTime = reply.resume_at;
      }
      onReply(reply);
    },
    onError: onProgressError,
  });

  /* ── Video events ─────────────────────────────────────────────────────── */

  const handleLoadedMetadata = () => {
    const el = videoRef.current;
    if (!el) return;
    setFailed(false);
    if (Number.isFinite(el.duration) && el.duration > 0) setDuration(el.duration);
    const total = Number.isFinite(el.duration) ? el.duration : durationRef.current;
    const start = startAtRef.current;
    // Resuming a video that was watched to the very end starts it again.
    el.currentTime = start > 0 && start < total - 1 ? start : 0;
    setCurrent(el.currentTime);
    el.playbackRate = seekLimitRef.current === null ? rate : 1;
  };

  const handlePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    setPlaying(true);
    progress.notePlay(el.currentTime);
  };

  const handlePause = () => {
    const el = videoRef.current;
    if (!el || el.ended) return;
    setPlaying(false);
    progress.notePause(el.currentTime);
  };

  const handleEnded = () => {
    setPlaying(false);
    progress.noteEnded(durationRef.current);
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    setCurrent(el.currentTime);
    progress.noteTime(el.currentTime);
    if (!el.paused && el.currentTime > playedToRef.current) {
      playedToRef.current = el.currentTime;
      setPlayedTo(el.currentTime);
    }
  };

  const handleSeeking = () => {
    const el = videoRef.current;
    if (!el) return;
    const max = limitNow();
    if (el.currentTime > max + 0.05) {
      // Past what the server allows: back to the edge. This fires `seeking` again, which lands here.
      el.currentTime = max;
      return;
    }
    progress.noteSeeking();
  };

  const handleSeeked = () => {
    const el = videoRef.current;
    if (!el) return;
    setCurrent(el.currentTime);
    progress.noteSeeked(el.currentTime, !el.paused);
  };

  const handleRateChange = () => {
    const el = videoRef.current;
    if (!el) return;
    if (seekLimitRef.current !== null && el.playbackRate !== 1) {
      el.playbackRate = 1; // 1× only until the course is completed
      return;
    }
    setRate(el.playbackRate);
  };

  const handleError = () => {
    const el = videoRef.current;
    startAtRef.current = el?.currentTime ?? current;
    setFailed(true);
    setPlaying(false);
    onMediaError(startAtRef.current, false);
  };

  // A new link (after a re-read): load it and come back to where the learner was.
  useEffect(() => {
    setBuffering(true);
  }, [video.stream_url]);

  /* ── Controls ─────────────────────────────────────────────────────────── */

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused || el.ended) void el.play().catch(() => {});
    else el.pause();
  }, []);

  const seekTo = useCallback(
    (to: number) => {
      const el = videoRef.current;
      if (!el) return;
      el.currentTime = Math.max(0, Math.min(to, limitNow()));
    },
    [limitNow],
  );

  const toggleMute = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setMuted(el.muted);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void wrap.requestFullscreen?.().catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrapRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const chooseRate = (value: string) => {
    const next = Number(value);
    const el = videoRef.current;
    if (!el || !SPEEDS.includes(next as (typeof SPEEDS)[number])) return;
    el.playbackRate = next;
    setRate(next);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = videoRef.current;
    if (!el) return;
    const onButton =
      e.target instanceof HTMLButtonElement ||
      (e.target instanceof HTMLElement && e.target.getAttribute("role") === "menuitemradio");
    switch (e.key) {
      case " ":
      case "k":
      case "K":
        if (onButton) return;
        e.preventDefault();
        togglePlay();
        break;
      case "ArrowLeft":
        e.preventDefault();
        seekTo(el.currentTime - KEY_STEP);
        break;
      case "ArrowRight":
        e.preventDefault();
        seekTo(el.currentTime + KEY_STEP);
        break;
      case "f":
      case "F":
        e.preventDefault();
        toggleFullscreen();
        break;
      case "m":
      case "M":
        e.preventDefault();
        toggleMute();
        break;
    }
  };

  const total = duration > 0 ? duration : 1;
  const playedPct = Math.min(100, (current / total) * 100);
  const allowedPct = Math.min(100, (limit / total) * 100);

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      role="group"
      aria-label={t("label", { title })}
      onKeyDown={onKeyDown}
      className={cn(
        "overflow-hidden rounded-xl border bg-black text-white outline-none focus-visible:ring-2 focus-visible:ring-ring",
        fullscreen ? "flex h-full flex-col rounded-none border-0" : className,
      )}
    >
      <div className={cn("relative bg-black", fullscreen ? "min-h-0 flex-1" : "aspect-video")}>
        <video
          ref={videoRef}
          src={video.stream_url}
          playsInline
          preload="metadata"
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          onContextMenu={(e) => e.preventDefault()}
          onLoadedMetadata={handleLoadedMetadata}
          onCanPlay={() => setBuffering(false)}
          onWaiting={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onPlay={handlePlay}
          onPause={handlePause}
          onEnded={handleEnded}
          onTimeUpdate={handleTimeUpdate}
          onSeeking={handleSeeking}
          onSeeked={handleSeeked}
          onRateChange={handleRateChange}
          onVolumeChange={() => setMuted(videoRef.current?.muted ?? false)}
          onError={handleError}
          onClick={togglePlay}
          className="h-full w-full cursor-pointer object-contain"
        />

        {failed ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 p-4 text-center">
            <p className="text-sm font-medium">{t("failed.title")}</p>
            <p className="max-w-xs text-xs text-white/70">{t("failed.body")}</p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onMediaError(startAtRef.current, true)}
            >
              <RotateCw className="h-4 w-4" aria-hidden />
              {t("failed.retry")}
            </Button>
          </div>
        ) : buffering ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-white/80" aria-label={t("loading")} />
          </div>
        ) : !playing ? (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={t("play")}
            className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <Play className="ms-0.5 h-6 w-6 fill-current" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="flex items-center gap-2 bg-neutral-950 px-3 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={togglePlay}
          aria-label={playing ? t("pause") : t("play")}
          className="h-8 w-8 shrink-0 text-white hover:bg-white/10 hover:text-white"
        >
          {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
        </Button>

        <span dir="ltr" className="shrink-0 text-xs tabular-nums text-white/80">
          {formatDuration(current) || "0:00"} / {formatDuration(duration) || "0:00"}
        </span>

        {/* Timeline: LTR always. Light = played, grey = how far the server lets you go. */}
        <div dir="ltr" className="relative mx-1 flex h-6 min-w-0 flex-1 items-center">
          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div className="absolute inset-y-0 start-0 bg-white/30" style={{ width: `${allowedPct}%` }} />
            <div className="absolute inset-y-0 start-0 bg-white" style={{ width: `${playedPct}%` }} />
          </div>
          <div
            aria-hidden
            className="pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
            style={{ left: `${playedPct}%` }}
          />
          <input
            type="range"
            min={0}
            max={duration}
            step={0.1}
            value={Math.min(current, duration)}
            onChange={(e) => seekTo(Number(e.target.value))}
            aria-label={t("seek")}
            aria-valuetext={t("seekValue", {
              current: formatDuration(current) || "0:00",
              total: formatDuration(duration) || "0:00",
            })}
            className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
          <div className="pointer-events-none absolute inset-0 rounded ring-white peer-focus-visible:ring-2" />
        </div>

        {free && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={t("speed")}
                className="h-8 shrink-0 gap-1 px-2 text-xs text-white hover:bg-white/10 hover:text-white"
              >
                <Gauge className="h-4 w-4" aria-hidden />
                <span className="tabular-nums">{rate}×</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuRadioGroup value={String(rate)} onValueChange={chooseRate}>
                {SPEEDS.map((s) => (
                  <DropdownMenuRadioItem key={s} value={String(s)}>
                    {s}×
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleMute}
          aria-label={muted ? t("unmute") : t("mute")}
          className="h-8 w-8 shrink-0 text-white hover:bg-white/10 hover:text-white"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleFullscreen}
          aria-label={fullscreen ? t("exitFullscreen") : t("fullscreen")}
          className="h-8 w-8 shrink-0 text-white hover:bg-white/10 hover:text-white"
        >
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}
