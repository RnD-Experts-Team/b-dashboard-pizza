"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type RefObject,
} from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowDown,
  CalendarDays,
  Check,
  CircleHelp,
  Download,
  Hourglass,
  Loader2,
  Pin,
  PlayCircle,
  Vote,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { accentOf } from "@/lib/announcements/colors";
import { formatWindow } from "@/lib/announcements/status";
import { pollNeedsVote } from "@/lib/announcements/poll-form";
import { questionNeedsAnswer } from "@/lib/announcements/question-form";
import { requiredAttachmentIds } from "@/lib/announcements/attachments";
import { readingRulesApply } from "@/lib/announcements/reading-rules";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import { useAuthStore } from "@/lib/auth/auth.store";
import type { Announcement } from "@/types/announcement.types";
import { AccentFrame } from "../display/accent-frame";
import { AccentTitle } from "../display/accent-title";
import { AnnouncementAuthor } from "../shared/announcement-author";
import { AnnouncementActionButton } from "../display/announcement-action";
import { AnnouncementAttachments } from "../display/announcement-attachments";
import { AnnouncementBody } from "../display/announcement-body";
import { AnnouncementMedia } from "../display/announcement-media";
import { PollCard } from "../display/poll-card";
import { QuestionCard } from "../display/question-card";
import { ReactionsBar } from "../display/reactions-bar";
import { CommentThread } from "../comments/comment-thread";
import { typeLabel, typeMetaOf } from "../shared/type-meta";

/**
 * The announcement popup.
 *
 *  - `mode="queue"` (the default): the forced on-load popup. It shows every
 *    unseen announcement one after another (oldest first) with a "1 / 3"
 *    counter and dots. It cannot be dismissed: Esc and clicks outside are
 *    blocked, and "Got it" is the only way on. "Got it" marks the item seen
 *    and slides to the next; on the last one the popup closes. It unlocks
 *    only once (in this order) an open poll has been answered, a video has
 *    been watched, the post has been scrolled to its end, every file marked
 *    "must download" has been opened, and it has been on screen for 10
 *    seconds (`useGotItLock`). A post with `settings.require_reading` off, or
 *    a targeted one (a course / meeting, `readingRulesApply`), has none of
 *    these: "Got it" and its button work at once.
 *  - `mode="preview"`: the same card for the admin's Preview action. One
 *    announcement, dismissible, nothing is marked seen, like and comment are off.
 *
 * Layout: the card is a flex column capped at `100dvh - 2rem`. The header and
 * footer never shrink; only the middle (media, title, text, comments) scrolls,
 * so "Got it" is always reachable on a short phone.
 *
 * Entrance choreography (reduced motion: plain fades): a blank card with faint
 * shimmer lines and the ring already turning, then (from 250 ms) the type pill
 * drops in, the title de-blurs and shines once, the media fades in when loaded,
 * the text blocks rise 40 ms apart, and the footer comes last. Moving on to the
 * next item is a short slide.
 *
 * This file is loaded with `next/dynamic` (see `announcement-onload-popup.tsx`),
 * and so is the preview, so it must not import the `kit.ts` barrel (that pulls
 * in the editor).
 */

export interface AnnouncementPopupCardProps {
  mode?: "queue" | "preview";
  /** preview mode: what to show. */
  announcement?: Announcement | null;
  /** preview mode: whether the dialog is open. */
  open?: boolean;
  /** preview mode: called when it is dismissed. */
  onOpenChange?: (open: boolean) => void;
}

/** Past this many items the dots are left out; the counter still tells the position. */
const MAX_DOTS = 7;

/** How long an announcement must be on screen before "Got it" unlocks. */
const LOCK_MS = 10_000;
const LOCK_TICK_MS = 250;
/** "At the end" allows this much slack (sub-pixel scroll positions, rounding). */
const END_SLACK_PX = 8;

type LockReason = "sending" | "vote" | "answer" | "watch" | "scroll" | "download" | "wait";

/**
 * The rules "Got it" waits for, one item at a time (the frame is keyed by the
 * item, so all of this starts over for the next one):
 *  0. sending: the reader's answer (or poll vote) is on its way to the server.
 *     First of all and for EVERYONE, whatever the reading rules say: an OPTIONAL
 *     question holds nothing else, so without this a reader could press "Got it"
 *     in the middle of "Send answer" and leave before it was saved;
 *  1. vote: an open poll this user hasn't answered (`pollNeedsVote`). A vote
 *     the server refuses for good (422 / 403) clears it, and so does a removed
 *     poll, so a poll nobody can answer never traps anyone in a forced popup;
 *  2. answer: the post's REQUIRED question has no answer from this user yet.
 *     Unlike the rest this is NOT a reading rule: it holds even when
 *     `require_reading` is off or the post is targeted. The only free ones are
 *     the admin's preview and `exempt` readers, people who may write announcements
 *     (2026-12-30, like the vote: they can answer, they owe nothing). `!exempt`
 *     and NOT `enabled`: `enabled` is also off for those other cases, which must
 *     still hold a normal reader. Rejected for good (403) clears it, like a poll;
 *  3. watch: a video is played through to its end;
 *  4. scroll: the scroll box has been at its end. Scrolling there counts at
 *     once and is kept; a post that fits (or has grown to fit) counts once the
 *     10 seconds are over and is then kept too, so opening the comments later
 *     doesn't lock it again;
 *  5. download: every attachment marked `download_required` has been clicked
 *     (opened) in this popup (`requiredAttachmentIds`; a file with no usable
 *     link doesn't count);
 *  6. wait: 10 seconds of the page being VISIBLE (a hidden tab doesn't count).
 */
function useGotItLock({
  enabled,
  exempt,
  sending,
  poll,
  question,
  questionActive,
  hasVideo,
  requiredFileIds,
  scrollRef,
}: {
  enabled: boolean;
  /** The reader may write announcements: a required question holds nothing back for them. */
  exempt: boolean;
  /** An answer or a vote for this post is being sent right now (never in the admin's preview). */
  sending: boolean;
  poll: Announcement["poll"];
  question: Announcement["question"];
  /** The question blocks (false only in the admin's preview). */
  questionActive: boolean;
  /** The post has a video: it must be played through to its end (no skipping, see AnnouncementMedia `noSkip`). */
  hasVideo: boolean;
  /** Ids of the attachments that must be opened first. */
  requiredFileIds: readonly number[];
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const [videoWatched, setVideoWatched] = useState(false);
  const [openedFileIds, setOpenedFileIds] = useState<ReadonlySet<number>>(() => new Set());
  const [elapsed, setElapsed] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const [endReached, setEndReached] = useState(false);
  const [voteRejected, setVoteRejected] = useState(false);
  const [answerRejected, setAnswerRejected] = useState(false);
  const timeDone = !enabled || elapsed >= LOCK_MS;

  // The clock: only visible time counts; a long gap (a throttled tab) counts as one tick.
  useEffect(() => {
    if (timeDone) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const step = Math.min(now - last, LOCK_TICK_MS * 2);
      last = now;
      if (document.visibilityState === "visible") {
        setElapsed((value) => Math.min(LOCK_MS, value + step));
      }
    }, LOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, [timeDone]);

  const check = useCallback((fromScroll: boolean) => {
    const box = scrollRef.current;
    if (!box) return;
    const bottom = box.scrollHeight - box.scrollTop - box.clientHeight <= END_SLACK_PX;
    setAtEnd(bottom);
    // Only a real scroll to the bottom is kept right away (see 2. above).
    if (bottom && fromScroll && box.scrollHeight > box.clientHeight) setEndReached(true);
  }, [scrollRef]);

  // Re-check whenever the box or anything in it changes size (media loading, comments opening).
  useEffect(() => {
    if (!enabled) return;
    const box = scrollRef.current;
    if (!box) return;
    const observer = new ResizeObserver(() => check(false));
    observer.observe(box);
    Array.from(box.children).forEach((child) => observer.observe(child));
    const frame = requestAnimationFrame(() => check(false));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [enabled, check, scrollRef]);

  useEffect(() => {
    if (timeDone && atEnd) setEndReached(true);
  }, [timeDone, atEnd]);

  const needsVote = enabled && !voteRejected && pollNeedsVote(poll);
  const needsAnswer = questionActive && !answerRejected && questionNeedsAnswer({ question }, { exempt });
  const scrollOk = !enabled || endReached || atEnd;
  const needsWatch = enabled && hasVideo && !videoWatched;
  const needsDownload = enabled && requiredFileIds.some((id) => !openedFileIds.has(id));
  const reason: LockReason | null = sending
    ? "sending"
    : needsVote
      ? "vote"
      : needsAnswer
        ? "answer"
        : needsWatch
          ? "watch"
          : !scrollOk
            ? "scroll"
            : needsDownload
              ? "download"
              : !timeDone
                ? "wait"
                : null;

  return {
    reason,
    // Every other reason is off when the reading rules are, so this is only ever the answer
    // (or "sending", which holds for everyone) then.
    locked: reason !== null,
    secondsLeft: Math.max(0, Math.ceil((LOCK_MS - elapsed) / 1000)),
    progress: enabled ? Math.min(1, elapsed / LOCK_MS) : 1,
    onScroll: () => check(true),
    onVoteRejected: () => setVoteRejected(true),
    onAnswerRejected: () => setAnswerRejected(true),
    onVideoWatched: useCallback(() => setVideoWatched(true), []),
    openedFileIds,
    onFileOpened: useCallback(
      (id: number) => setOpenedFileIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id))),
      [],
    ),
  };
}

const nf = (locale: string, n: number) => new Intl.NumberFormat(locale).format(n);

function readIsRtl(): boolean {
  return typeof document !== "undefined" && document.documentElement.dir === "rtl";
}

/** A playing video must stop when the card moves on (it would keep sounding for the exit animation). */
function pauseVideos(root: HTMLElement | null) {
  root?.querySelectorAll("video").forEach((video) => video.pause());
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Entry point                                                               */
/* ────────────────────────────────────────────────────────────────────────── */

export function AnnouncementPopupCard(props: AnnouncementPopupCardProps) {
  if (props.mode === "preview") {
    return (
      <PreviewPopup
        announcement={props.announcement ?? null}
        open={props.open ?? false}
        onOpenChange={props.onOpenChange}
      />
    );
  }
  return <QueuePopup />;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  The dialog shell                                                          */
/* ────────────────────────────────────────────────────────────────────────── */

function PopupShell({
  open,
  onOpenChange,
  forced,
  title,
  description,
  contentRef,
  wide = false,
  children,
}: {
  /** A video post: the card is wider so the video has room. */
  wide?: boolean;
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Cannot be dismissed. */
  forced: boolean;
  title: string;
  description: string;
  contentRef: RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}) {
  const block = forced ? (event: Event) => event.preventDefault() : undefined;

  return (
    <Dialog open={open} onOpenChange={forced ? undefined : onOpenChange}>
      <DialogContent
        ref={contentRef}
        showCloseButton={false}
        onInteractOutside={block}
        onPointerDownOutside={block}
        onEscapeKeyDown={block}
        // Focus the dialog itself, not a button: someone typing when it appears
        // must not dismiss it with a stray Enter.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus({ preventScroll: true });
        }}
        className={cn(
          "max-w-none gap-0 rounded-2xl border-0 bg-transparent p-0 shadow-none transition-[width] duration-300 motion-reduce:transition-none sm:max-w-none",
          // The Core DialogContent is a one-column `grid`, and an `auto` column grows to
          // its widest unbreakable content (a long file name, a long link): the card then
          // ran wider than the dialog and was cut off. `minmax(0, 1fr)` pins the column to
          // the dialog's own width, and `min-w-0` lets the children shrink to it.
          "grid-cols-[minmax(0,1fr)] *:min-w-0",
          // `globals.css` makes every dialog scroll (`overflow-y: auto`, which also turns on
          // overflow-x). This card caps its own height (`max-h-[calc(100dvh-2rem)]`, only the
          // middle scrolls) and its glowing ring sticks out 1px, which made scrollbars show
          // beside the card and clipped the glow. Leave the dialog itself unclipped.
          "overflow-visible",
          wide ? "w-[min(56rem,calc(100vw-1.5rem))]" : "w-[min(36rem,calc(100vw-1.5rem))]",
        )}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">{description}</DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Queue mode                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

function QueuePopup() {
  const t = useTranslations("announcements.popup");
  const locale = useLocale();
  const reduceMotion = useReducedMotion();

  const queue = useAnnouncementStore((s) => s.unseen.queue);
  // Whoever may post announcements reads them on their own terms: Got it works at once.
  // The whole store on purpose: the answer changes when the auth rules arrive.
  const { canAccessRoute } = useAuthStore();
  const exempt = canAccessRoute({ service: "Notifications", method: "POST", path: "/announcements" });
  const acknowledgeCurrent = useAnnouncementStore((s) => s.acknowledgeCurrent);

  const current = queue[0];

  // After the last "Got it" the queue is empty but the card is still fading
  // out: keep drawing the last item until it is gone.
  const [held, setHeld] = useState<Announcement | null>(null);
  if (current && current !== held) setHeld(current);
  const item = current ?? held;

  // How many were acknowledged in this session, for "2 / 3".
  const [done, setDone] = useState(0);
  const total = done + queue.length;
  const position = Math.min(done + 1, Math.max(total, 1));

  // The item whose "Got it" was pressed: disables the button until the next one shows.
  const [leavingId, setLeavingId] = useState<number | null>(null);
  const leaving = item !== null && leavingId === item.id;

  const contentRef = useRef<HTMLDivElement>(null);
  const [rtl] = useState(readIsRtl);

  const handleGotIt = () => {
    if (!current || leavingId === current.id) return;
    pauseVideos(contentRef.current);
    setLeavingId(current.id);
    setDone((n) => n + 1);
    // Advances at once; a failed mark-seen is reported (quietly) by the store.
    void acknowledgeCurrent();
  };

  const slide = reduceMotion ? 0 : rtl ? -28 : 28;

  return (
    <PopupShell
      open={queue.length > 0}
      forced
      wide={item?.media_type === "video"}
      title={item?.title ?? ""}
      description={t("description")}
      contentRef={contentRef}
    >
      {/* Read out when the item changes; the visible counter is aria-hidden. */}
      <span className="sr-only" role="status" aria-live="polite">
        {t("position", { current: nf(locale, position), total: nf(locale, total) })}
      </span>

      <AnimatePresence mode="wait" initial={false}>
        {item && (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, x: slide }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -slide }}
            transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: "easeOut" }}
          >
            <PopupFrame
              item={item}
              preview={false}
              intro={done === 0}
              position={position}
              total={total}
              leaving={leaving}
              exempt={exempt}
              onGotIt={handleGotIt}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </PopupShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Preview mode                                                              */
/* ────────────────────────────────────────────────────────────────────────── */

function PreviewPopup({
  announcement,
  open,
  onOpenChange,
}: {
  announcement: Announcement | null;
  open: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const t = useTranslations("announcements.popup");
  const contentRef = useRef<HTMLDivElement>(null);

  // Keep the last announcement drawn while the dialog fades out.
  const [held, setHeld] = useState<Announcement | null>(null);
  if (announcement && announcement !== held) setHeld(announcement);
  const item = announcement ?? held;

  return (
    <PopupShell
      open={open && item !== null}
      onOpenChange={onOpenChange}
      forced={false}
      wide={item?.media_type === "video"}
      title={item?.title ?? ""}
      description={t("previewDescription")}
      contentRef={contentRef}
    >
      {item && (
        <PopupFrame
          item={item}
          preview
          intro
          position={1}
          total={1}
          leaving={false}
          onGotIt={() => onOpenChange?.(false)}
        />
      )}
    </PopupShell>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  The card                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

interface PopupFrameProps {
  item: Announcement;
  preview: boolean;
  /** The first card of the session gets the whole entrance; later ones a short one. */
  intro: boolean;
  position: number;
  total: number;
  leaving: boolean;
  /** Can post announcements: no reading rules (forced popup, but Got it works at once). */
  exempt?: boolean;
  onGotIt: () => void;
}

function PopupFrame({
  item,
  preview,
  intro,
  position,
  total,
  leaving,
  exempt = false,
  onGotIt,
}: PopupFrameProps) {
  const t = useTranslations("announcements");
  const tPopup = useTranslations("announcements.popup");
  const tPost = useTranslations("announcements.post");
  const tWindow = useTranslations("announcements.window");
  const locale = useLocale();
  const reduceMotion = useReducedMotion();

  const toggleLike = useAnnouncementStore((s) => s.toggleLike);
  // The store marks a post's answer / vote as pending from the moment the request starts
  // until the server has replied (it also keeps a second request from starting).
  const sending = useAnnouncementStore(
    (s) => !preview && (!!s.questionPending[item.id] || !!s.pollPending[item.id]),
  );

  const [commentsOpen, setCommentsOpen] = useState(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);

  // Only the forced queue is locked; the admin's preview closes freely.
  const hasVideo = item.media_type === "video";
  // Off for a targeted post (course / meeting), or when the author switched `require_reading` off.
  const rules = readingRulesApply(item, { preview, exempt });
  const requiredFileIds = useMemo(() => requiredAttachmentIds(item.attachments ?? []), [item.attachments]);
  const lock = useGotItLock({
    enabled: rules,
    exempt,
    sending,
    poll: item.poll,
    question: item.question,
    questionActive: !preview,
    hasVideo,
    requiredFileIds,
    scrollRef,
  });
  const filesRef = useRef<HTMLDivElement>(null);
  const [filesNudge, setFilesNudge] = useState(false);
  useEffect(() => {
    if (!filesNudge) return;
    const timer = window.setTimeout(() => setFilesNudge(false), 1600);
    return () => window.clearTimeout(timer);
  }, [filesNudge]);
  const [pollNudge, setPollNudge] = useState(false);
  useEffect(() => {
    if (!pollNudge) return;
    const timer = window.setTimeout(() => setPollNudge(false), 1600);
    return () => window.clearTimeout(timer);
  }, [pollNudge]);
  const [questionNudge, setQuestionNudge] = useState(false);
  useEffect(() => {
    if (!questionNudge) return;
    const timer = window.setTimeout(() => setQuestionNudge(false), 1600);
    return () => window.clearTimeout(timer);
  }, [questionNudge]);

  /** "Got it" pressed while locked: show what is still missing. */
  const showWhatIsMissing = () => {
    const behavior: ScrollBehavior = reduceMotion ? "auto" : "smooth";
    if (lock.reason === "sending") {
      // Nothing is missing: just wait. Keep what is being sent in view.
      (questionRef.current ?? pollRef.current)?.scrollIntoView({ block: "nearest", behavior });
    } else if (lock.reason === "vote") {
      pollRef.current?.scrollIntoView({ block: "center", behavior });
      setPollNudge(true);
    } else if (lock.reason === "answer") {
      questionRef.current?.scrollIntoView({ block: "center", behavior });
      questionRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
      setQuestionNudge(true);
    } else if (lock.reason === "watch") {
      // A click is a user gesture, so the browser lets it start the video.
      const video = scrollRef.current?.querySelector("video");
      video?.scrollIntoView({ block: "nearest", behavior });
      void video?.play().catch(() => undefined);
    } else if (lock.reason === "scroll") {
      const box = scrollRef.current;
      box?.scrollTo({ top: box.scrollHeight, behavior });
    } else if (lock.reason === "download") {
      filesRef.current?.scrollIntoView({ block: "center", behavior });
      setFilesNudge(true);
    }
  };

  const accent = useMemo(
    () => accentOf({ color_start: item.color_start, color_end: item.color_end }),
    [item.color_start, item.color_end],
  );
  const meta = typeMetaOf(item.type);

  const windowText = formatWindow(item, locale, {
    noStart: tWindow("noStart"),
    noEnd: tWindow("noEnd"),
  });

  // When things start: after the blank, shimmering card on the first showing.
  const base = intro && !reduceMotion ? 0.25 : 0.05;
  const showDots = total > 1 && total <= MAX_DOTS;

  return (
    <AccentFrame
      accent={accent}
      animated
      rounded="rounded-2xl"
      innerClassName="flex max-h-[calc(100dvh-2rem)] min-h-0 flex-col"
    >
      {/* Header: type, pinned, and where we are in the queue */}
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-4 pt-4 pb-2 sm:px-5">
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, delay: base }}
          className="text-xs font-medium text-muted-foreground"
        >
          {typeLabel(meta, t)}
        </motion.span>

        {item.is_pinned && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
            <Pin className="size-3" aria-hidden />
            {tPost("pinned")}
          </span>
        )}

        <div className="ms-auto flex items-center gap-2">
          {preview ? (
            <>
              <span className="rounded-full border px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {tPopup("previewBadge")}
              </span>
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="-me-1.5 size-7 text-muted-foreground"
                >
                  <X aria-hidden />
                  <span className="sr-only">{tPopup("close")}</span>
                </Button>
              </DialogClose>
            </>
          ) : (
            total > 1 && (
              <div className="flex items-center gap-2" aria-hidden>
                {showDots && (
                  <span className="flex items-center gap-1">
                    {Array.from({ length: total }, (_, i) => (
                      <span
                        key={i}
                        className={cn(
                          "h-1.5 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none",
                          i + 1 === position
                            ? "w-4 bg-foreground/70"
                            : "w-1.5 bg-muted-foreground/30",
                        )}
                      />
                    ))}
                  </span>
                )}
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                  {nf(locale, position)} / {nf(locale, total)}
                </span>
              </div>
            )
          )}
        </div>
      </div>

      {/* The only part that scrolls */}
      <div
        ref={scrollRef}
        data-slot="popup-scroll"
        onScroll={rules ? lock.onScroll : undefined}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        {item.media_url && item.media_type && (
          <AnnouncementMedia
            src={item.media_url}
            poster={item.media_poster_url}
            type={item.media_type}
            width={item.media_width}
            height={item.media_height}
            durationSeconds={item.media_duration_seconds}
            alt={item.title}
            variant="popup"
            delay={base + 0.1}
            noSkip={rules}
            onWatched={rules ? lock.onVideoWatched : undefined}
          />
        )}

        <div className="relative min-w-0 space-y-3 px-4 py-4 sm:px-5">
          {intro && !reduceMotion && <ShimmerLines />}

          {/* The dialog's own (sr-only) title carries the name; this one is for the eyes. */}
          <div aria-hidden>
            <AccentTitle
              accent={accent}
              as="p"
              animateIn
              shine
              delay={base + 0.05}
              className="text-xl sm:text-2xl"
            >
              {item.title}
            </AccentTitle>
          </div>

          <AnnouncementAuthor author={item.author} />

          <div
            className="ann-stagger"
            style={{ "--ann-stagger-base": `${base + 0.15}s` } as CSSProperties}
          >
            <AnnouncementBody html={item.body} maxLines={null} size="md" mentions={item.mentions} />
          </div>

          {item.poll && (
            <div
              ref={pollRef}
              className={cn(
                "rounded-xl transition-shadow duration-300 motion-reduce:transition-none",
                pollNudge && "ring-2 ring-ring/70 ring-offset-2 ring-offset-card",
              )}
            >
              <PollCard
                announcementId={item.id}
                poll={item.poll}
                preview={preview}
                onVoteRejected={lock.onVoteRejected}
              />
            </div>
          )}

          {item.question && (
            <div
              ref={questionRef}
              className={cn(
                "rounded-xl transition-shadow duration-300 motion-reduce:transition-none",
                questionNudge && "ring-2 ring-ring/70 ring-offset-2 ring-offset-card",
              )}
            >
              <QuestionCard
                announcementId={item.id}
                question={item.question}
                preview={preview}
                onRejected={lock.onAnswerRejected}
              />
            </div>
          )}

          {item.attachments && item.attachments.length > 0 && (
            <div
              ref={filesRef}
              className={cn(
                "rounded-xl transition-shadow duration-300 motion-reduce:transition-none",
                filesNudge && "ring-2 ring-ring/70 ring-offset-2 ring-offset-card",
              )}
            >
              <AnnouncementAttachments
                attachments={item.attachments}
                gate={rules}
                downloadedIds={lock.openedFileIds}
                onDownload={rules ? lock.onFileOpened : undefined}
              />
            </div>
          )}

          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.3, delay: base + 0.3 }}
            className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground"
          >
            <CalendarDays className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
              <span className="sr-only">{tPost("window")}: </span>
              {windowText}
            </span>
          </motion.p>

          <AnimatePresence initial={false}>
            {commentsOpen && !preview && (
              <motion.div
                ref={threadRef}
                key="thread"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0.12 : 0.25, ease: "easeInOut" }}
                onAnimationComplete={(definition) => {
                  // Bring the thread (and its box) into view once it has OPENED
                  // (the same callback also fires when it has closed).
                  if ((definition as { opacity?: number }).opacity !== 1) return;
                  threadRef.current?.scrollIntoView({
                    block: "nearest",
                    behavior: reduceMotion ? "auto" : "smooth",
                  });
                }}
                className="overflow-hidden border-t"
              >
                <div className="pt-3">
                  <CommentThread
                    announcementId={item.id}
                    settings={item.settings}
                    hideHeader
                    listClassName="h-[min(18rem,40dvh)]"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Footer: like / comments, and the one way forward */}
      <motion.div
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: "easeOut", delay: base + 0.35 }}
        className="shrink-0 border-t bg-card"
      >
        {/* A required question has its own hint (before AND after it is answered: "ready"); an optional one holds nothing. */}
        {(rules || lock.reason === "sending" || (!preview && item.question?.required)) && (
          <LockHint reason={lock.reason} secondsLeft={lock.secondsLeft} />
        )}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2 px-3 py-2.5 sm:px-4">
          <div className="min-w-0 flex-1" inert={preview || undefined}>
            <ReactionsBar
              liked={item.liked_by_me ?? false}
              likesCount={item.settings.show_likes_count ? item.likes_count : null}
              onToggleLike={() => toggleLike(item.id)}
              likeDisabled={preview}
              showLike={item.settings.likes_enabled}
              commentsCount={item.comments_count}
              onToggleComments={() => setCommentsOpen((open) => !open)}
              commentsOpen={commentsOpen && !preview}
            />
          </div>

          {preview ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <DialogClose asChild>
                <Button type="button" variant="outline" size="sm">
                  {tPopup("close")}
                </Button>
              </DialogClose>
              <AnnouncementActionButton announcement={item} preview />
            </div>
          ) : (
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant={item.action_url ? "outline" : "default"}
                disabled={leaving}
                // Locked: still focusable and clickable, so a press can show what is missing.
                aria-disabled={lock.locked || undefined}
                onClick={(event: MouseEvent<HTMLButtonElement>) => {
                  if (lock.locked) {
                    showWhatIsMissing();
                    return;
                  }
                  event.currentTarget.blur();
                  onGotIt();
                }}
                className={cn(
                  "relative shrink-0 gap-1.5 overflow-hidden transition-opacity duration-300 motion-reduce:transition-none",
                  lock.locked && "cursor-not-allowed opacity-70",
                )}
              >
                {/* The 10 seconds fill the button from the start edge. */}
                {rules && lock.locked && !reduceMotion && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 start-0 bg-primary-foreground/20 transition-[width] duration-300 ease-linear"
                    style={{ width: `${lock.progress * 100}%` }}
                  />
                )}
                <span className="relative inline-flex items-center gap-1.5">
                  {leaving ? (
                    <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />
                  ) : (
                    <Check aria-hidden />
                  )}
                  {tPopup("gotIt")}
                </span>
              </Button>
              {/* The button the post carries: same lock as "Got it", then it counts as read and opens. */}
              <AnnouncementActionButton
                announcement={item}
                disabled={leaving}
                ariaDisabled={lock.locked}
                className={cn(lock.locked && "cursor-not-allowed opacity-70")}
                onPress={(open) => {
                  if (lock.locked) {
                    showWhatIsMissing();
                    return;
                  }
                  onGotIt();
                  open();
                }}
              />
            </div>
          )}
        </div>
      </motion.div>
    </AccentFrame>
  );
}

/**
 * One quiet line over the footer saying what "Got it" waits for. The seconds
 * are drawn but not read out every second: screen readers hear the reason
 * once, and "You can continue now" when it unlocks.
 */
function LockHint({ reason, secondsLeft }: { reason: LockReason | null; secondsLeft: number }) {
  const t = useTranslations("announcements.popup.lock");
  const reduceMotion = useReducedMotion();
  const [wasLocked, setWasLocked] = useState(reason !== null);
  if (reason !== null && !wasLocked) setWasLocked(true);

  const Icon =
    reason === "sending"
      ? Loader2
      : reason === "vote"
        ? Vote
        : reason === "answer"
          ? CircleHelp
          : reason === "watch"
            ? PlayCircle
            : reason === "scroll"
              ? ArrowDown
              : reason === "download"
                ? Download
                : Hourglass;
  const spoken = reason === null ? (wasLocked ? t("ready") : "") : reason === "wait" ? t("waitSr") : t(reason);

  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {spoken}
      </span>
      <AnimatePresence initial={false}>
        {reason && (
          <motion.div
            key="lock-hint"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.2, ease: "easeOut" }}
            className="overflow-hidden"
            aria-hidden
          >
            <p className="flex min-w-0 items-center gap-1.5 px-3 pt-2 text-[11px] font-medium text-muted-foreground sm:px-4">
              <Icon
                className={cn(
                  "size-3.5 shrink-0",
                  reason === "sending" && "animate-spin motion-reduce:animate-none",
                )}
              />
              <span className="min-w-0 break-words">
                {reason === "wait" ? t("wait", { seconds: secondsLeft }) : t(reason)}
              </span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** The faint placeholder lines the blank card shows while the content is still arriving. */
function ShimmerLines() {
  return (
    <motion.div
      aria-hidden
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ delay: 0.25, duration: 0.25 }}
      className="pointer-events-none absolute inset-x-4 top-4 z-10 space-y-3 sm:inset-x-5"
    >
      <div className="h-6 w-2/3 animate-pulse rounded bg-muted/70" />
      <div className="space-y-2">
        <div className="h-3.5 w-full animate-pulse rounded bg-muted/60" />
        <div className="h-3.5 w-11/12 animate-pulse rounded bg-muted/60" />
        <div className="h-3.5 w-7/12 animate-pulse rounded bg-muted/60" />
      </div>
    </motion.div>
  );
}
