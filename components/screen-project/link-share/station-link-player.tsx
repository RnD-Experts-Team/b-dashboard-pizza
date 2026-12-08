"use client";

import { useCallback, useEffect, useRef } from "react";
import { type SharedLink, YOUTUBE_EMBED_ORIGIN, YOUTUBE_STALL_MS, youtubeEmbedUrl } from "./shared-link";

const YOUTUBE_STALLED =
  "YouTube did not start the video on the station. It is most likely asking the station to sign in to confirm it is not a bot.";

/** YouTube player error codes (onError), in words the manager can act on. */
const NOT_EMBEDDABLE = "The owner does not allow this video to be played outside YouTube.";
const YOUTUBE_ERRORS: Record<string, string> = {
  "2": "The YouTube link is not valid.",
  "5": "YouTube could not play this video here.",
  "100": "The video was removed or is private.",
  "101": NOT_EMBEDDABLE,
  "150": NOT_EMBEDDABLE,
};
const YOUTUBE_PLAYING = 1;
const PERCENT = 100;

interface StationLinkPlayerProps {
  link: SharedLink;
  /** Playback level 0..1: the station's voice level, like a screen share's audio. */
  level: number;
  muted: boolean;
  onStatus: (state: "playing" | "failed", reason?: string) => void;
}

/**
 * Plays a shared link full screen on the station. YouTube is embedded from
 * youtube.com and driven over postMessage (volume, errors) without
 * loading YouTube's script; any other link plays in a <video>.
 */
export function StationLinkPlayer({ link, level, muted, onStatus }: StationLinkPlayerProps) {
  const onStatusRef = useRef(onStatus);
  useEffect(() => { onStatusRef.current = onStatus; });
  const reportedRef = useRef<"playing" | "failed" | null>(null);
  const report = useCallback((state: "playing" | "failed", reason?: string) => {
    if (reportedRef.current === state) return;
    reportedRef.current = state;
    onStatusRef.current(state, reason);
  }, []);

  const levelRef = useRef({ level, muted });
  useEffect(() => { levelRef.current = { level, muted }; });

  /* ── YouTube ── */
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const command = useCallback((func: string, args: unknown[] = []) => {
    frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YOUTUBE_EMBED_ORIGIN);
  }, []);
  const applyYoutubeLevel = useCallback(() => {
    const { level: l, muted: m } = levelRef.current;
    command("setVolume", [Math.round(Math.min(1, Math.max(0, l)) * PERCENT)]);
    command(m ? "mute" : "unMute");
  }, [command]);

  useEffect(() => {
    if (link.kind !== "youtube") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE_EMBED_ORIGIN || e.source !== frameRef.current?.contentWindow) return;
      let msg: { event?: string; info?: unknown };
      try { msg = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
      if (msg.event === "onReady" || msg.event === "initialDelivery") applyYoutubeLevel();
      if (msg.event === "onError") {
        // One unplayable video in a playlist that already plays: skip it, keep the share.
        if (link.listId && reportedRef.current === "playing") command("nextVideo");
        else report("failed", YOUTUBE_ERRORS[String(msg.info)] ?? "YouTube could not play this link.");
      }
      const info = msg.info as { playerState?: number } | undefined;
      if ((msg.event === "infoDelivery" || msg.event === "onStateChange") &&
          (info?.playerState === YOUTUBE_PLAYING || msg.info === YOUTUBE_PLAYING)) {
        report("playing");
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [link, applyYoutubeLevel, report, command]);

  useEffect(() => {
    if (link.kind === "youtube") applyYoutubeLevel();
  }, [link.kind, level, muted, applyYoutubeLevel]);

  // YouTube's sign-in (bot) check sends no error: the player simply never plays.
  useEffect(() => {
    if (link.kind !== "youtube") return;
    const stall = setTimeout(() => {
      if (reportedRef.current !== "playing") report("failed", YOUTUBE_STALLED);
    }, YOUTUBE_STALL_MS);
    return () => clearTimeout(stall);
  }, [link, report]);

  /* ── Video file ── */
  const applyVideoLevel = useCallback((el: HTMLVideoElement | null) => {
    if (!el) return;
    const video = el;
    video.volume = Math.min(1, Math.max(0, level));
    video.muted = muted;
  }, [level, muted]);

  if (link.kind === "youtube") {
    return (
      <iframe
        ref={frameRef}
        key={link.url}
        src={youtubeEmbedUrl(link, window.location.origin)}
        title="Shared video"
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerPolicy="strict-origin-when-cross-origin"
        // Start listening for the player's events once it has loaded.
        onLoad={(e) => e.currentTarget.contentWindow?.postMessage(
          JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YOUTUBE_EMBED_ORIGIN,
        )}
        className="absolute inset-0 h-full w-full border-0"
      />
    );
  }

  return (
    <video
      ref={applyVideoLevel}
      key={link.url}
      src={link.url}
      autoPlay
      loop
      playsInline
      preload="auto"
      onPlaying={() => report("playing")}
      onError={() => report("failed", "The station could not play this video link. It must be a direct link to a video file (for example .mp4).")}
      onPause={(e) => {
        // Autoplay refused with sound: keep it moving muted rather than frozen.
        const video = e.currentTarget;
        if (video.ended) return;
        video.muted = true;
        void (async () => { try { await video.play(); } catch { /* stays paused */ } })();
      }}
      className="absolute inset-0 h-full w-full bg-black object-contain"
    />
  );
}
