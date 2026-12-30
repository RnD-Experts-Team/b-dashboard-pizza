"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, CalendarDays, ChevronUp, EyeOff, Pin, UserCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { accentOf } from "@/lib/announcements/colors";
import { formatWindow } from "@/lib/announcements/status";
import { pollNeedsVote } from "@/lib/announcements/poll-form";
import { questionNeedsAnswer } from "@/lib/announcements/question-form";
import { useCanWriteAnnouncements } from "@/lib/hooks/use-can-write-announcements";
import { useAnnouncementCommentSummary } from "@/lib/hooks/use-announcement-comment-summary";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import type { Announcement } from "@/types/announcement.types";
import { AccentFrame } from "../display/accent-frame";
import { AccentTitle } from "../display/accent-title";
import { AnnouncementActionButton } from "../display/announcement-action";
import { AnnouncementAttachments } from "../display/announcement-attachments";
import { AnnouncementBody } from "../display/announcement-body";
import { AnnouncementMedia } from "../display/announcement-media";
import { PollCard } from "../display/poll-card";
import { QuestionCard } from "../display/question-card";
import { ReactionsBar } from "../display/reactions-bar";
import { CommentPreview } from "../comments/comment-preview";
import { CommentThread } from "../comments/comment-thread";
import { RelativeTime } from "../shared/relative-time";
import { typeLabel, typeMetaOf } from "../shared/type-meta";
import { AnnouncementAuthor } from "../shared/announcement-author";

/**
 * What a post needs to draw itself. A real `Announcement` fits, and so does the
 * composer's draft (it builds one of these from the form, with no server fields).
 */
export type AnnouncementPostData = Pick<
  Announcement,
  | "id"
  | "type"
  | "title"
  | "body"
  | "is_pinned"
  | "starts_at"
  | "ends_at"
  | "media_url"
  | "media_poster_url"
  | "media_type"
  | "media_width"
  | "media_height"
  | "media_duration_seconds"
  | "color_start"
  | "color_end"
  | "action_label"
  | "action_url"
  | "created_at"
  | "settings"
  | "poll"
  | "question"
  | "mentions"
  | "attachments"
> &
  Partial<Pick<Announcement, "likes_count" | "liked_by_me" | "seen" | "comments_count" | "targeted" | "author" | "audience" | "audience_locked" | "include_author">>;

export interface AnnouncementPostProps {
  announcement: AnnouncementPostData;
  /**
   * The composer's live preview: nothing is sent to the server, like and
   * comment are switched off, and the accent ring turns (animated).
   */
  preview?: boolean;
  /** The deep-link ring: a notification brought the reader straight here. */
  highlight?: boolean;
  /** A mention notification: open the comments on this comment. */
  focusCommentId?: number | null;
  /** With `focusCommentId` (its parent): the reply to open on. */
  focusReplyId?: number | null;
  /** Position in the list. The first six posts fade up one after another. */
  index?: number;
  /** Adds a round up-arrow in the top corner (a read post that was opened from its compact row). */
  onCollapse?: () => void;
  className?: string;
}

/** Posts at or below this position fade up on arrival; the rest just appear. */
const STAGGER_COUNT = 6;
const STAGGER_STEP = 0.05;

/**
 * One announcement in the feed: an accent-coloured frame, the media full-bleed
 * on top, then type / pinned / time, the title, the clamped body, the visible
 * window, and the like / comment / read row. Comments open inline under the
 * post (height animated).
 */
function AnnouncementPostBase({
  announcement,
  preview = false,
  highlight = false,
  focusCommentId = null,
  focusReplyId = null,
  index,
  onCollapse,
  className,
}: AnnouncementPostProps) {
  const t = useTranslations("announcements");
  const tPost = useTranslations("announcements.post");
  const tWindow = useTranslations("announcements.window");
  const locale = useLocale();
  const reduceMotion = useReducedMotion();

  const toggleLike = useAnnouncementStore((s) => s.toggleLike);
  const markSeen = useAnnouncementStore((s) => s.markSeen);
  const isMarkingSeen = useAnnouncementStore((s) => s.isMarkingSeen);

  const [commentsOpen, setCommentsOpen] = useState(focusCommentId !== null);
  useEffect(() => {
    if (focusCommentId !== null && !preview) setCommentsOpen(true);
  }, [focusCommentId, preview]);
  // The newest comment and the count, fetched once this post is on screen.
  const summary = useAnnouncementCommentSummary(announcement.id, !preview);
  const commentsTotal = announcement.comments_count ?? summary.total;
  const { settings } = announcement;
  // Comments off: the button stays only while there are old comments to read.
  const showComments = settings.comments_enabled || (commentsTotal ?? 0) > 0;

  const accent = useMemo(
    () => accentOf({ color_start: announcement.color_start, color_end: announcement.color_end }),
    [announcement.color_start, announcement.color_end],
  );
  const meta = typeMetaOf(announcement.type);

  const windowText = formatWindow(announcement, locale, {
    noStart: tWindow("noStart"),
    noEnd: tWindow("noEnd"),
  });

  const staggered = !preview && index !== undefined && index < STAGGER_COUNT;
  const unread = !preview && announcement.seen === false;
  // Composer preview only: a post (any audience, Everyone too since 2026-12-29) the author left
  // themselves out of. A real feed never holds one for its author, and the others must not read
  // the flag as theirs. A Courses post has no checkbox (read-only audience), so no badge either.
  const notInFeed = preview && announcement.include_author === false && !announcement.audience_locked;
  // An open poll must be voted on, and a question answered, before the post can be marked as read.
  const voteFirst = unread && pollNeedsVote(announcement.poll);
  // Someone who may write announcements can answer, but never owes an answer (2026-12-30).
  const canWrite = useCanWriteAnnouncements();
  const answerFirst =
    unread && !voteFirst && !preview && questionNeedsAnswer(announcement, { exempt: canWrite });

  // "Mark as read" pressed too early: bring what is missing into view and ring it once.
  const pollRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLDivElement>(null);
  const [nudge, setNudge] = useState<"poll" | "question" | null>(null);
  useEffect(() => {
    if (!nudge) return;
    const timer = window.setTimeout(() => setNudge(null), 1600);
    return () => window.clearTimeout(timer);
  }, [nudge]);
  const nudgeMissing = () => {
    const target = voteFirst ? "poll" : "question";
    const box = target === "poll" ? pollRef.current : questionRef.current;
    box?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" });
    box?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
    setNudge(target);
  };

  return (
    <motion.article
      ref={summary.ref}
      id={preview ? undefined : `announcement-${announcement.id}`}
      data-slot="announcement-post"
      data-announcement-id={preview ? undefined : announcement.id}
      aria-label={announcement.title}
      initial={staggered ? { opacity: 0, y: reduceMotion ? 0 : 14 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0.15 : 0.35,
        ease: "easeOut",
        delay: staggered ? (index ?? 0) * STAGGER_STEP : 0,
      }}
      className={cn("scroll-mt-24 min-w-0", className)}
    >
      <AccentFrame
        accent={accent}
        animated
        glow="soft"
        className={cn(
          "shadow-xs transition-shadow duration-500",
          highlight && "ring-2 ring-ring/70 ring-offset-2 ring-offset-background",
        )}
      >
        {onCollapse && !preview && (
          <button
            type="button"
            onClick={onCollapse}
            aria-label={tPost("collapse")}
            title={tPost("collapse")}
            className="absolute end-2 top-2 z-10 flex size-8 items-center justify-center rounded-full bg-muted/90 text-foreground shadow-sm ring-1 ring-border backdrop-blur-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden motion-reduce:transition-none"
          >
            <ChevronUp className="size-4" aria-hidden />
          </button>
        )}

        {announcement.media_url && announcement.media_type && (
          <AnnouncementMedia
            src={announcement.media_url}
            poster={announcement.media_poster_url}
            type={announcement.media_type}
            width={announcement.media_width}
            height={announcement.media_height}
            durationSeconds={announcement.media_duration_seconds}
            alt={announcement.title}
            variant="feed"
          />
        )}

        <div className="min-w-0 space-y-3 p-4 sm:p-5">
          {(announcement.is_pinned || unread || announcement.targeted || notInFeed) && (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              {announcement.is_pinned && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                  <Pin className="size-3" aria-hidden />
                  {tPost("pinned")}
                </span>
              )}

              {notInFeed ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  <EyeOff className="size-3" aria-hidden />
                  {tPost("notInYourFeed")}
                </span>
              ) : (
                announcement.targeted && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    <UserCheck className="size-3" aria-hidden />
                    {tPost("forYou")}
                  </span>
                )
              )}

              {unread && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                  <span className="size-1.5 rounded-full bg-blue-500" aria-hidden />
                  {tPost("unread")}
                </span>
              )}
            </div>
          )}

          {/* The title and "General - 4 days ago" share one row. */}
          <div
            className={cn(
              "flex min-w-0 items-start justify-between gap-3",
              onCollapse && !preview && !announcement.media_url && "pe-8",
            )}
          >
            <AccentTitle accent={accent} as="h2" className="min-w-0 text-lg sm:text-xl">
              {announcement.title}
            </AccentTitle>

            <span className="mt-1 flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-foreground/70 sm:mt-1.5">
              {meta.known === "urgent" && <AlertTriangle className="size-3.5" aria-hidden />}
              <span>{typeLabel(meta, t)}</span>
              <span aria-hidden>-</span>
              <RelativeTime value={announcement.created_at} />
            </span>
          </div>

          <AnnouncementAuthor author={announcement.author} className="-mt-1.5" />

          <AnnouncementBody html={announcement.body} maxLines={6} mentions={announcement.mentions} />

          {announcement.poll && (
            <div
              ref={pollRef}
              className={cn(
                "scroll-mt-24 rounded-xl transition-shadow duration-300 motion-reduce:transition-none",
                nudge === "poll" && "ring-2 ring-ring/70 ring-offset-2 ring-offset-background",
              )}
            >
              <PollCard announcementId={announcement.id} poll={announcement.poll} preview={preview} />
            </div>
          )}

          {announcement.question && (
            <div
              ref={questionRef}
              className={cn(
                "scroll-mt-24 rounded-xl transition-shadow duration-300 motion-reduce:transition-none",
                nudge === "question" && "ring-2 ring-ring/70 ring-offset-2 ring-offset-background",
              )}
            >
              <QuestionCard
                announcementId={announcement.id}
                question={announcement.question}
                preview={preview}
              />
            </div>
          )}

          <AnnouncementAttachments attachments={announcement.attachments} preview={preview} />

          {announcement.action_url && (
            <div className="flex">
              <AnnouncementActionButton announcement={announcement} preview={preview} />
            </div>
          )}

          <p className="flex min-w-0 items-start gap-1.5 text-xs text-muted-foreground">
            <CalendarDays className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">
              <span className="sr-only">{tPost("window")}: </span>
              {windowText}
            </span>
          </p>
        </div>

        {/* In the preview nothing can be pressed: it only shows how the row looks. */}
        <div className="border-t px-2 py-1.5 sm:px-3" inert={preview || undefined}>
          <ReactionsBar
            liked={announcement.liked_by_me ?? false}
            likesCount={settings.show_likes_count ? announcement.likes_count : null}
            onToggleLike={() => toggleLike(announcement.id)}
            likeDisabled={preview}
            showLike={settings.likes_enabled}
            commentsCount={commentsTotal ?? undefined}
            onToggleComments={showComments ? () => setCommentsOpen((open) => !open) : undefined}
            commentsOpen={commentsOpen && !preview}
            seen={preview ? undefined : announcement.seen}
            onMarkSeen={() => void markSeen([announcement.id])}
            markingSeen={isMarkingSeen}
            markSeenBlocked={voteFirst ? tPost("voteFirst") : answerFirst ? tPost("answerFirst") : null}
            onMarkSeenBlocked={nudgeMissing}
          />
        </div>

        {!preview && !commentsOpen && showComments && summary.latest && (
          <CommentPreview
            comment={summary.latest}
            total={commentsTotal ?? null}
            onOpen={() => setCommentsOpen(true)}
          />
        )}

        <AnimatePresence initial={false}>
          {commentsOpen && !preview && (
            <motion.div
              key="thread"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduceMotion ? 0.12 : 0.25, ease: "easeInOut" }}
              className="overflow-hidden border-t"
            >
              <div className="p-4 sm:p-5">
                <CommentThread
                  announcementId={announcement.id}
                  settings={settings}
                  focusCommentId={focusCommentId}
                  focusReplyId={focusReplyId}
                  hideHeader
                  listClassName="h-[min(20rem,50dvh)]"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </AccentFrame>
    </motion.article>
  );
}

export const AnnouncementPost = memo(AnnouncementPostBase);
