"use client";

/* eslint-disable @next/next/no-img-element -- thumbnails and the lightbox are
   served via the same-origin /cleaning-storage rewrite; next/image remote
   config is unnecessary here. */

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  Film,
  Hourglass,
  ImageIcon,
  ImageOff,
  Loader2,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  formatBytes,
  formatDuration,
  isOriginalPreview,
  isVideoFile,
  isPlayableVideo,
  isProcessing,
  isViewable,
  mediaSummary,
  posterUrl,
  processingIds,
  resolvePhotoUrl,
  videoFrameSource,
} from "@/lib/cleaning/media";
import {
  GIVE_UP_MS,
  SLOW_AFTER_MS,
  formatWaited,
  noteWaiting,
  waitedByMedia,
} from "@/lib/cleaning/media-wait";
import type { CleaningMedia } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Rendering proof attachments (`media[]`, Dec 2026 guide §3).               */
/*                                                                            */
/*  One state machine, used by every screen that shows proof:                 */
/*   pending | processing → the file is safely stored and being shrunk. NEVER */
/*                          an error, never a BROKEN <video>. When the original*/
/*                          is already saved (photo OR video) it is shown right*/
/*                          away with a small badge — nobody waits for the     */
/*                          shrink just to review what was uploaded; if it     */
/*                          can't be loaded the tile shows a calm "processing" */
/*                          tile instead. After a long wait (`stalled`) the    */
/*                          spinners stop and the tile says it is taking       */
/*                          longer than usual — never an endless animation.   */
/*   ready                → image, or a poster that opens a <video> player.   */
/*   failed               → drawn exactly like ready: compression failed, the */
/*                          original in `url` still works.                    */
/*   archived (any)       → the heavy file aged out. Show the poster, or a    */
/*                          "file archived" tile. Not an error — the record   */
/*                          is intact.                                        */
/*                                                                            */
/*  Whatever the state, a tile is never a blank or broken box: a placeholder  */
/*  shows while the image loads, and an icon replaces it if it can't be.      */
/* ────────────────────────────────────────────────────────────────────────── */

type TileSize = "sm" | "md";

const TILE_SIZE: Record<TileSize, string> = {
  sm: "h-8 w-8",
  md: "h-16 w-16",
};

const ICON_SIZE: Record<TileSize, string> = {
  sm: "h-3.5 w-3.5",
  md: "h-5 w-5",
};

function isRtl(): boolean {
  return typeof document !== "undefined" && document.documentElement.dir === "rtl";
}

/* ── Small building blocks ────────────────────────────────────────────────── */

/**
 * An <img> that fades in once loaded, with a soft placeholder until then and
 * `fallback` if the file can't be loaded (a 404, an expired link, a format this
 * browser can't draw). Give it `key={src}` so a changed source starts afresh.
 */
function ThumbImage({
  src,
  fallback,
  onFail,
}: {
  src: string;
  fallback: ReactNode;
  /** Told once when the file can't be loaded (so the tile can stop being clickable). */
  onFail?: () => void;
}) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const ref = useRef<HTMLImageElement>(null);

  // A cached image can finish before React attaches `onLoad`. Only ever read
  // "loaded" from here — an unfinished lazy image must not be mistaken for a
  // broken one.
  useEffect(() => {
    const el = ref.current;
    if (el?.complete && el.naturalWidth > 0) setState("loaded");
  }, []);

  useEffect(() => {
    if (state === "error") onFail?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (state === "error") return <>{fallback}</>;

  return (
    <>
      {state === "loading" && (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-muted-foreground/10" />
      )}
      <img
        ref={ref}
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
        className={cn(
          "h-full w-full object-cover transition-opacity duration-300",
          state === "loaded" ? "opacity-100" : "opacity-0"
        )}
      />
    </>
  );
}

/**
 * A video's first frame, read from the file itself — for a video the server has
 * made no poster for yet. Metadata only (`preload="metadata"`), so it costs a
 * range request, not the whole file. Falls back (and tells the tile) if the file
 * can't be loaded or decoded here; never an endless pulse — the placeholder
 * settles to a still one after a few seconds.
 */
function VideoFrame({
  src,
  fallback,
  onFail,
}: {
  src: string;
  fallback: ReactNode;
  onFail?: () => void;
}) {
  const [state, setState] = useState<"loading" | "loaded" | "settled" | "error">("loading");

  useEffect(() => {
    const id = setTimeout(() => setState((s) => (s === "loading" ? "settled" : s)), 8_000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (state === "error") onFail?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (state === "error") return <>{fallback}</>;

  return (
    <>
      {state === "loading" && (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-muted-foreground/10" />
      )}
      <video
        // `#t=0.1` asks for a frame just after the start, not a black first one.
        src={`${src}#t=0.1`}
        preload="metadata"
        muted
        playsInline
        tabIndex={-1}
        aria-hidden="true"
        onLoadedMetadata={() => setState("loaded")}
        onError={() => setState("error")}
        className={cn(
          "h-full w-full bg-black object-cover transition-opacity duration-300",
          state === "loaded" ? "opacity-100" : "opacity-0"
        )}
      />
    </>
  );
}

/** The small badge every "still being optimised" tile wears in its corner. */
function OptimisingBadge({ stalled = false }: { stalled?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="absolute bottom-0.5 end-0.5 flex items-center justify-center rounded-full bg-black/60 p-0.5 text-white"
    >
      {stalled ? <Hourglass className="h-2.5 w-2.5" /> : <Loader2 className="h-2.5 w-2.5 animate-spin" />}
    </span>
  );
}

/**
 * A "processing" tile with nothing to show yet (the original isn't saved or
 * can't be loaded). While it waits it breathes; once the wait is `stalled` it
 * goes still — a static hourglass — so an overdue file never looks like it is
 * spinning forever.
 */
function ProcessingFill({
  media,
  size,
  stalled,
}: {
  media: CleaningMedia;
  size: TileSize;
  stalled: boolean;
}) {
  if (size === "sm") {
    return (
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center bg-muted-foreground/10 text-muted-foreground",
          !stalled && "animate-pulse"
        )}
      >
        {stalled ? (
          <Hourglass className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        )}
      </span>
    );
  }
  const Icon = media.kind === "video" ? Film : ImageIcon;
  // Just the length, like a ready tile — the size rides in the tooltip.
  const length = media.kind === "video" ? formatDuration(media.durationSeconds) : "";
  return (
    <>
      <span
        className={cn(
          "absolute inset-0 flex items-center justify-center bg-muted-foreground/10 text-muted-foreground/70",
          !stalled && "animate-pulse"
        )}
      >
        <Icon className={ICON_SIZE[size]} aria-hidden="true" />
      </span>
      {length && (
        <span className="absolute inset-x-0 bottom-0 bg-black/50 px-1 text-center text-[9px] tabular-nums text-white">
          {length}
        </span>
      )}
      <OptimisingBadge stalled={stalled} />
    </>
  );
}

/* ── One tile ─────────────────────────────────────────────────────────────── */

function MediaTile({
  item,
  position,
  size,
  stalled,
  onOpen,
}: {
  item: CleaningMedia;
  /** 1-based position in the whole attachment list (for the accessible name). */
  position: number;
  size: TileSize;
  /** Processing has taken longer than usual — stop animating. */
  stalled: boolean;
  /** Present only when the tile can be opened. */
  onOpen?: () => void;
}) {
  const t = useTranslations("cleaningChart.media");
  const box = cn(TILE_SIZE[size], "relative shrink-0 overflow-hidden rounded-md border bg-muted");
  // The original of a still-processing file couldn't be loaded or decoded here.
  const [previewFailed, setPreviewFailed] = useState(false);

  const processing = isProcessing(item);
  const showingOriginal = isOriginalPreview(item) && !previewFailed;

  // Still being optimised and nothing to show (yet, or at all).
  if (processing && !showingOriginal) {
    return (
      <span
        role="img"
        aria-label={stalled ? t("stalledShort") : t("processing")}
        title={[stalled ? t("stalled") : t("processingHint"), mediaSummary(item)]
          .filter(Boolean)
          .join(" — ")}
        className={cn(box, "border-dashed")}
      >
        <ProcessingFill media={item} size={size} stalled={stalled} />
      </span>
    );
  }

  const poster = posterUrl(item);
  const frame = poster ? null : videoFrameSource(item);
  const duration = item.kind === "video" ? formatDuration(item.durationSeconds) : "";

  const content = (
    <>
      {poster ? (
        <ThumbImage
          key={poster}
          src={resolvePhotoUrl(poster)}
          onFail={processing ? () => setPreviewFailed(true) : undefined}
          fallback={
            processing ? (
              // The original isn't loadable yet — fall back to the calm tile.
              <ProcessingFill media={item} size={size} stalled={stalled} />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                <ImageOff className={ICON_SIZE[size]} aria-hidden="true" />
              </span>
            )
          }
        />
      ) : frame ? (
        // A video with no poster: its own first frame, so it is a picture and
        // not an anonymous icon (compressed or not).
        <VideoFrame
          key={frame}
          src={frame}
          onFail={processing ? () => setPreviewFailed(true) : undefined}
          fallback={
            processing ? (
              <ProcessingFill media={item} size={size} stalled={stalled} />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                <Film className={ICON_SIZE[size]} aria-hidden="true" />
              </span>
            )
          }
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-muted-foreground">
          {item.archived ? (
            <Archive className={ICON_SIZE[size]} aria-hidden="true" />
          ) : (
            <Film className={ICON_SIZE[size]} aria-hidden="true" />
          )}
        </span>
      )}

      {/* A video says so: play glyph, plus its length on the bigger tile. */}
      {item.kind === "video" && !item.archived && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/25">
          <Play className={cn(ICON_SIZE[size], "fill-white text-white")} aria-hidden="true" />
        </span>
      )}
      {size === "md" && duration && !item.archived && (
        <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 text-center text-[9px] tabular-nums text-white">
          {duration}
        </span>
      )}
      {item.archived && poster && (
        <span className="absolute end-0.5 top-0.5 rounded bg-black/60 p-0.5 text-white">
          <Archive className="h-2.5 w-2.5" aria-hidden="true" />
        </span>
      )}
      {showingOriginal && <OptimisingBadge stalled={stalled} />}
    </>
  );

  if (!onOpen) {
    // Nothing left to open (archived with no poster) — an explained placeholder.
    return (
      <span
        role="img"
        aria-label={t("archived")}
        title={t("archivedHint")}
        className={cn(box, "border-dashed")}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t(item.kind === "video" ? "openVideo" : "openPhoto", { n: position })}
      title={showingOriginal ? t("processingHint") : undefined}
      className={cn(box, "group focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none")}
    >
      {content}
      <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/20" />
    </button>
  );
}

/* ── Thumbnail row ────────────────────────────────────────────────────────── */

export function MediaThumbs({
  media,
  size = "md",
  max,
  stalled = false,
  onRetry,
  className,
}: {
  media: CleaningMedia[];
  size?: TileSize;
  /** Show at most this many tiles, then a "+N" tile that opens the rest. */
  max?: number;
  /** The wait has gone on longer than usual (the polling hook's verdict). */
  stalled?: boolean;
  /**
   * Offered next to the "still processing" note once the wait is long. May
   * return a promise — the button shows it is working until it settles.
   */
  onRetry?: () => void | Promise<unknown>;
  className?: string;
}) {
  const t = useTranslations("cleaningChart.media");
  const locale = useLocale();
  const [openAt, setOpenAt] = useState<number | null>(null);
  const [checking, setChecking] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // The viewer pages through what can actually be opened, in order.
  const viewable = useMemo(() => media.filter(isViewable), [media]);
  const anyProcessing = media.some(isProcessing);

  // How long each waiting file has been waiting — remembered across reloads, so
  // a file stuck for an hour doesn't start spinning again every time the page
  // opens, and screens that don't poll (Manager Hub, My Store) get it too. Each
  // file is judged on ITS OWN wait: `stalled` is the polling hook's verdict on
  // the oldest one, so a fresh upload sitting next to a stuck one still gets a
  // spinner instead of an unearned "taking longer than usual". A file with no
  // record (storage blocked) follows `stalled`.
  const waitingIds = useMemo(() => processingIds(media), [media]);
  const [waited, setWaited] = useState<Map<number, number>>(() => waitedByMedia(waitingIds));
  useEffect(() => {
    // Nothing waiting (the usual case): no storage read, no extra render.
    if (waitingIds.length === 0) return;
    noteWaiting(waitingIds);
    setWaited(waitedByMedia(waitingIds));
    // `stalled` flips as time passes with no new data — read the clock again then.
  }, [waitingIds, stalled]);
  const itemStalled = (item: CleaningMedia): boolean => {
    const ms = waited.get(item.id);
    return ms != null ? ms >= SLOW_AFTER_MS : stalled;
  };
  const anyStalled = media.some((m) => isProcessing(m) && itemStalled(m));
  const longestWait = Math.max(0, ...media.filter(isProcessing).map((m) => waited.get(m.id) ?? 0));
  const stuck = anyStalled && longestWait >= GIVE_UP_MS;
  const waitLabel = !anyStalled
    ? t("processing")
    : longestWait > 0
      ? t(stuck ? "stuck" : "stalledFor", { duration: formatWaited(longestWait, locale) })
      : t("stalled");

  const checkAgain = async () => {
    if (!onRetry || checking) return;
    setChecking(true);
    try {
      // Show the work for at least a beat — a fast "still not ready" answer
      // would otherwise look like the click did nothing.
      await Promise.all([Promise.resolve(onRetry()), new Promise((r) => setTimeout(r, 700))]);
    } catch {
      /* the hook swallows failed checks; nothing to report here */
    } finally {
      if (mountedRef.current) setChecking(false);
    }
  };

  if (media.length === 0) return null;

  const shown = max != null && media.length > max ? media.slice(0, max) : media;
  const hidden = media.length - shown.length;
  const firstHiddenViewable = media.slice(shown.length).find(isViewable);

  return (
    <>
      <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
        {shown.map((item, i) => {
          const viewIndex = viewable.indexOf(item);
          return (
            <MediaTile
              key={`${item.id}-${i}`}
              item={item}
              position={i + 1}
              size={size}
              stalled={itemStalled(item)}
              onOpen={viewIndex >= 0 ? () => setOpenAt(viewIndex) : undefined}
            />
          );
        })}

        {hidden > 0 && (
          <button
            type="button"
            disabled={!firstHiddenViewable}
            onClick={() => firstHiddenViewable && setOpenAt(viewable.indexOf(firstHiddenViewable))}
            className={cn(
              TILE_SIZE[size],
              "flex shrink-0 items-center justify-center rounded-md border bg-muted text-[11px] font-medium tabular-nums text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default disabled:hover:text-muted-foreground"
            )}
          >
            +{hidden}
          </button>
        )}

        {anyProcessing && (
          <span
            role="status"
            title={stuck ? t("stuckHint") : undefined}
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
          >
            {anyStalled ? (
              <Hourglass className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <Loader2 className="h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
            )}
            {waitLabel}
          </span>
        )}
        {anyProcessing && anyStalled && onRetry && (
          <button
            type="button"
            onClick={() => void checkAgain()}
            disabled={checking}
            aria-busy={checking}
            className="inline-flex items-center gap-1 rounded text-[11px] font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none disabled:cursor-default disabled:no-underline disabled:opacity-70"
          >
            <RefreshCw
              className={cn("h-3 w-3 shrink-0", checking && "animate-spin")}
              aria-hidden="true"
            />
            {t("checkAgain")}
          </button>
        )}
      </div>

      {openAt != null && viewable.length > 0 && (
        <MediaLightbox
          items={viewable}
          startIndex={Math.min(openAt, viewable.length - 1)}
          onClose={() => setOpenAt(null)}
        />
      )}
    </>
  );
}

/* ── Gallery lightbox (photo + real video player) ─────────────────────────── */

/**
 * Shown in place of a file the browser could not load. `local` = a file the user
 * is about to upload (a blob URL): this browser just can't draw it (e.g. an
 * iPhone HEIC photo or an HEVC video), which says nothing about the upload — the
 * server takes the original — and a link to the blob would open nothing useful.
 */
function LoadFailed({
  href,
  notReady = false,
  local = false,
}: {
  href: string;
  notReady?: boolean;
  local?: boolean;
}) {
  const t = useTranslations("cleaningChart.media");
  return (
    <div
      role="alert"
      className="flex max-w-sm flex-col items-center gap-2 rounded-2xl bg-background p-6 text-center shadow-2xl"
    >
      {notReady ? (
        <Hourglass className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      ) : (
        <ImageOff className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
      )}
      {/* A file that is still being prepared isn't "broken" — say what is going on. */}
      <p className="text-sm font-medium">
        {local ? t("localCantPreview") : notReady ? t("notReadyYet") : t("loadFailed")}
      </p>
      {!local && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-medium text-primary underline-offset-2 hover:underline"
        >
          {t("openInNewTab")}
        </a>
      )}
    </div>
  );
}

/** A photo in the viewer: a spinner while it loads, a clear message if it can't. */
function LightboxStill({ src, alt, local = false }: { src: string; alt: string; local?: boolean }) {
  const t = useTranslations("cleaningChart.media");
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el?.complete && el.naturalWidth > 0) setState("loaded");
  }, []);

  if (state === "error") return <LoadFailed href={src} local={local} />;

  return (
    // Reserves room while loading, so the dialog doesn't collapse to nothing.
    <div className="relative flex min-h-40 min-w-[min(90vw,20rem)] items-center justify-center">
      {state === "loading" && (
        <Loader2
          className="absolute h-8 w-8 animate-spin text-white/80"
          role="status"
          aria-label={t("loading")}
        />
      )}
      <img
        ref={ref}
        src={src}
        alt={alt}
        onLoad={() => setState("loaded")}
        onError={() => setState("error")}
        className={cn(
          "max-h-[80vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl transition-opacity duration-200",
          state === "loaded" ? "opacity-100" : "opacity-0"
        )}
      />
    </div>
  );
}

/** A video in the viewer, with a clear message if the file can't be played. */
function LightboxVideo({
  src,
  poster,
  processing = false,
  local = false,
}: {
  src: string;
  poster?: string;
  /** Still being compressed: the original is shown, and if it can't be played
   *  the message says it isn't ready — not that it is broken. */
  processing?: boolean;
  /** A file picked on this device, not yet uploaded. */
  local?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <LoadFailed href={src} notReady={processing} local={local} />;
  return (
    <video
      src={src}
      poster={poster}
      controls
      playsInline
      // Metadata only until Play is pressed — the original can be very large.
      preload="metadata"
      onError={() => setFailed(true)}
      className="max-h-[80vh] max-w-[90vw] rounded-2xl bg-black shadow-2xl"
    />
  );
}

/**
 * Built on the real Dialog primitive (not a hand-rolled overlay) so it nests
 * correctly inside a Sheet's own dismissable-layer stack. Unmounting the
 * dialog unmounts the <video>, which stops playback.
 *
 * It follows the attachment BY ID, so a background refresh that adds or removes
 * a viewable file never silently swaps the one being looked at.
 */
export function MediaLightbox({
  items,
  startIndex = 0,
  onClose,
}: {
  items: CleaningMedia[];
  startIndex?: number;
  onClose: () => void;
}) {
  const t = useTranslations("cleaningChart.media");
  const [currentId, setCurrentId] = useState<number | undefined>(items[startIndex]?.id);
  const count = items.length;
  const index = Math.max(0, items.findIndex((m) => m.id === currentId));
  const current = items[index];

  // Fetch the photos either side of this one ahead of time, so paging is instant.
  useEffect(() => {
    if (count < 2) return;
    for (const delta of [1, -1]) {
      const neighbour = items[(index + delta + count) % count];
      const still = neighbour && !isPlayableVideo(neighbour) ? posterUrl(neighbour) : null;
      if (still) new Image().src = resolvePhotoUrl(still);
    }
  }, [items, index, count]);

  if (!current) return null;

  const go = (delta: number) => setCurrentId(items[(index + delta + count) % count]?.id);
  const stillUrl = posterUrl(current);

  return (
    <LightboxFrame
      title={current.kind === "video" ? t("videoTitle") : t("photoTitle")}
      index={index}
      count={count}
      onGo={go}
      onClose={onClose}
    >
      {isPlayableVideo(current) ? (
        <LightboxVideo
          // A new element per attachment, so paging never keeps playing the old one.
          key={current.id}
          src={resolvePhotoUrl(current.url as string)}
          poster={current.thumbnailUrl ? resolvePhotoUrl(current.thumbnailUrl) : undefined}
          processing={isProcessing(current)}
        />
      ) : (
        stillUrl && (
          <LightboxStill
            key={`${current.id}-${stillUrl}`}
            src={resolvePhotoUrl(stillUrl)}
            alt={t("photoTitle")}
          />
        )
      )}

      {current.archived && (
        <p className="mt-2 text-center text-xs text-white/80">{t("archivedNote")}</p>
      )}
      {isProcessing(current) && (
        <p className="mt-2 text-center text-xs text-white/80">{t("originalNote")}</p>
      )}
    </LightboxFrame>
  );
}

/**
 * The viewer's shell, shared by saved proof (`MediaLightbox`) and files still on
 * this device (`FileLightbox`): the dialog, the close button, ← / → paging
 * (direction follows the page's) and the "n / total" strip.
 */
function LightboxFrame({
  title,
  index,
  count,
  onGo,
  onClose,
  children,
}: {
  title: string;
  index: number;
  count: number;
  onGo: (delta: number) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("cleaningChart.media");

  // Always call the latest `onGo`, without re-subscribing the key listener.
  const goRef = useRef(onGo);
  useEffect(() => {
    goRef.current = onGo;
  });
  useEffect(() => {
    if (count < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      goRef.current((e.key === "ArrowRight") !== isRtl() ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="w-fit max-w-none border-0 bg-transparent p-0 shadow-none sm:max-w-none"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogClose className="absolute -top-11 end-0 rounded-full bg-white/20 p-1.5 text-white transition-colors hover:bg-white/30">
          <X className="h-5 w-5" />
          <span className="sr-only">{t("close")}</span>
        </DialogClose>

        {children}

        {count > 1 && (
          <div className="mt-3 flex items-center justify-center gap-3 text-white">
            <button
              type="button"
              onClick={() => onGo(-1)}
              aria-label={t("previous")}
              className="rounded-full bg-white/20 p-2 transition-colors hover:bg-white/30"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <span className="text-sm tabular-nums">
              {index + 1} / {count}
            </span>
            <button
              type="button"
              onClick={() => onGo(1)}
              aria-label={t("next")}
              className="rounded-full bg-white/20 p-2 transition-colors hover:bg-white/30"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ── Files picked on this device, before they are uploaded ────────────────── */

/**
 * One picked file as a tile that opens the viewer: a photo, or a video's own
 * first frame with a play glyph and its length. Read from a local object URL —
 * nothing is sent anywhere. If this browser can't draw the file, the tile falls
 * back to an icon (the file is still uploaded as it is) and stays clickable, so
 * the viewer can say so.
 */
export function LocalFileTile({
  file,
  url,
  durationSeconds,
  onOpen,
}: {
  file: File;
  url: string;
  durationSeconds?: number | null;
  onOpen: () => void;
}) {
  const t = useTranslations("cleaningChart.photoPicker");
  const video = isVideoFile(file);
  const fallback = (
    <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
      {video ? <Film className="h-5 w-5" aria-hidden="true" /> : <ImageIcon className="h-5 w-5" aria-hidden="true" />}
    </span>
  );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("preview", { name: file.name })}
      title={file.name}
      className="group relative h-16 w-16 overflow-hidden rounded-md border bg-muted focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      {video ? (
        <VideoFrame key={url} src={url} fallback={fallback} />
      ) : (
        <ThumbImage key={url} src={url} fallback={fallback} />
      )}
      {video && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/25">
          <Play className="h-5 w-5 fill-white text-white" aria-hidden="true" />
        </span>
      )}
      {video && durationSeconds != null && (
        <span className="absolute inset-x-0 bottom-0 bg-black/60 px-1 text-center text-[9px] tabular-nums text-white">
          {formatDuration(durationSeconds)}
        </span>
      )}
      <span className="pointer-events-none absolute inset-0 bg-black/0 transition-colors group-hover:bg-black/20" />
    </button>
  );
}

/**
 * Full-size look at the files chosen so far (photos, and videos that play), with
 * ← / → across them — the same viewer the saved proof uses. Paging by position
 * is safe here: the dialog is modal, so the list can't change while it is open.
 */
export function FileLightbox({
  files,
  urlFor,
  startIndex = 0,
  onClose,
}: {
  files: File[];
  urlFor: (file: File) => string;
  startIndex?: number;
  onClose: () => void;
}) {
  const t = useTranslations("cleaningChart.media");
  const count = files.length;
  const [index, setIndex] = useState(Math.min(Math.max(0, startIndex), Math.max(0, count - 1)));
  const current = files[index];
  if (!current) return null;

  const src = urlFor(current);
  const video = isVideoFile(current);

  return (
    <LightboxFrame
      title={video ? t("videoTitle") : t("photoTitle")}
      index={index}
      count={count}
      onGo={(delta) => setIndex((i) => (i + delta + count) % count)}
      onClose={onClose}
    >
      {video ? (
        <LightboxVideo key={src} src={src} local />
      ) : (
        <LightboxStill key={src} src={src} alt={current.name} local />
      )}
      <p className="mt-2 truncate text-center text-xs text-white/80">
        {current.name} · {formatBytes(current.size)}
      </p>
    </LightboxFrame>
  );
}
