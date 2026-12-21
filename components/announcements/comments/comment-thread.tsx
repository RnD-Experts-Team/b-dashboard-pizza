"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Loader2, MessageCircle, MessageCircleOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth/auth.store";
import {
  selectThread,
  useAnnouncementCommentsStore,
} from "@/lib/store/announcement-comments.store";
import {
  DEFAULT_ANNOUNCEMENT_SETTINGS,
  type AnnouncementComment,
  type AnnouncementSettings,
} from "@/types/announcement.types";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";
import { CommentReplies, type ReplyTarget } from "./comment-replies";

/**
 * Deleting other people's comments: allowed by pizzasys for this route (a super
 * admin). The id is a sample; the rule matches any comment id.
 */
const MODERATE_ROUTE = { service: "Notifications", method: "DELETE", path: "/announcements/admin/comments/1" } as const;

export interface CommentThreadProps {
  announcementId: number;
  /** The post's settings: comments off hides the box, likes off hides the hearts, mentions off the @ picker. */
  settings?: AnnouncementSettings;
  /**
   * A notification pointed at this comment: load pages until it shows up
   * (a few at most), scroll it into view and ring it once.
   */
  focusCommentId?: number | null;
  /**
   * With `focusCommentId` (then the reply's parent comment): open that
   * comment's replies on this reply (a reply / mention-in-a-reply notification).
   */
  focusReplyId?: number | null;
  /**
   * A height cap for the LIST (a Tailwind class such as `max-h-[40dvh]`); it
   * scrolls inside while the composer stays in reach. The popup uses it.
   */
  listClassName?: string;
  /** Hide the "Comments · N" row (the post already has a Comments toggle). */
  hideHeader?: boolean;
  autoFocusComposer?: boolean;
  className?: string;
}

function CommentSkeletons() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1].map((i) => (
        <div key={i} className="flex gap-2.5">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3.5 w-11/12" />
            <Skeleton className="h-3.5 w-7/12" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The comments of one announcement, wired to `announcement-comments.store`:
 * loaded when it mounts, ten at a time (oldest first, "View more" asks for the
 * next ten), a new comment slides in, and a delete is optimistic with a
 * rollback in the store. Open it inline under a post.
 */
/** How many extra pages a deep link may load while looking for its comment. */
const FOCUS_MAX_PAGES = 10;
const FOCUS_RING_MS = 2600;

export function CommentThread({
  announcementId,
  settings = DEFAULT_ANNOUNCEMENT_SETTINGS,
  focusCommentId = null,
  focusReplyId = null,
  listClassName,
  hideHeader = false,
  autoFocusComposer = false,
  className,
}: CommentThreadProps) {
  const t = useTranslations("announcements.comments");
  const locale = useLocale();
  const reduceMotion = useReducedMotion();

  const thread = useAnnouncementCommentsStore(selectThread(announcementId));
  const load = useAnnouncementCommentsStore((s) => s.load);
  const loadMore = useAnnouncementCommentsStore((s) => s.loadMore);
  const remove = useAnnouncementCommentsStore((s) => s.remove);
  const toggleLike = useAnnouncementCommentsStore((s) => s.toggleLike);
  const meId = useAuthStore((s) => s.user?.id);
  const canModerate = useAuthStore((s) => s.canAccessRoute(MODERATE_ROUTE));
  const listRef = useRef<HTMLDivElement>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);

  // After you post, the list scrolls to the end so your new comment is in view.
  // (Two frames: the comment has to be drawn before the end can be measured.)
  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const list = listRef.current;
        if (!list) return;
        list.scrollTo({ top: list.scrollHeight, behavior: reduceMotion ? "auto" : "smooth" });
      }),
    );
  }, [reduceMotion]);

  // No AbortSignal on purpose: `load` skips a thread that is already loading,
  // so cancelling and re-calling (React StrictMode does exactly that in dev)
  // would leave the thread idle forever. A late answer is harmless; the store
  // keeps only the newest.
  useEffect(() => {
    void load(announcementId);
  }, [announcementId, load]);

  const { items, status, total } = thread;

  /* ── Deep link to one comment ───────────────────────────────────────── */
  const [ringId, setRingId] = useState<number | null>(null);
  const [focusMissing, setFocusMissing] = useState(false);
  const focusPages = useRef(0);
  const focusDone = useRef<number | null>(null);

  useEffect(() => {
    if (focusCommentId === null || focusDone.current === focusCommentId) return;
    if (status !== "success" || thread.loadingMore) return;
    if (items.some((c) => c.id === focusCommentId)) {
      focusDone.current = focusCommentId;
      // A reply link rings the reply itself (CommentReplies), not its comment.
      if (focusReplyId === null) setRingId(focusCommentId);
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>(`[data-comment-id="${focusCommentId}"]`)
          ?.scrollIntoView({ block: "center", behavior: reduceMotion ? "auto" : "smooth" }),
      );
      return;
    }
    if (thread.page < thread.lastPage && focusPages.current < FOCUS_MAX_PAGES) {
      focusPages.current += 1;
      void loadMore(announcementId);
      return;
    }
    focusDone.current = focusCommentId;
    setFocusMissing(true);
  }, [focusCommentId, focusReplyId, status, items, thread.page, thread.lastPage, thread.loadingMore, loadMore, announcementId, reduceMotion]);

  useEffect(() => {
    if (ringId === null) return;
    const timer = window.setTimeout(() => setRingId(null), FOCUS_RING_MS);
    return () => window.clearTimeout(timer);
  }, [ringId]);
  const remaining = Math.max(0, total - items.length);
  const canLoadMore = status === "success" && thread.page < thread.lastPage;
  const isMine = (comment: AnnouncementComment) =>
    meId !== undefined &&
    meId !== null &&
    (String(comment.user_id) === String(meId) || String(comment.user?.id) === String(meId));
  const closeReply = useCallback(() => setReplyTarget(null), []);
  const replyFocusSettled = useCallback((found: boolean) => {
    if (!found) setFocusMissing(true);
  }, []);

  const count = new Intl.NumberFormat(locale).format(total);

  return (
    <section
      data-slot="comment-thread"
      aria-label={t("title")}
      className={cn("flex min-w-0 flex-col gap-3", className)}
    >
      {!hideHeader && (
        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
          <MessageCircle className="size-3.5" aria-hidden />
          {t("title")}
          {status === "success" && total > 0 && <span className="tabular-nums">· {count}</span>}
        </h3>
      )}

      <div
        ref={listRef}
        // The fixed height is for a list with comments in it. With none (or while
        // loading, or after an error) the box is only as tall as its message.
        className={cn(
          "min-h-0 overflow-y-auto overscroll-contain",
          items.length > 0 && listClassName,
        )}
      >
        {(status === "idle" || status === "loading") && <CommentSkeletons />}

        {status === "error" && (
          <AnnouncementErrorAlert
            error={thread.error}
            title={t("loadError")}
            onRetry={() => void load(announcementId, { force: true })}
            compact
          />
        )}

        {status === "success" && items.length === 0 && (
          <div className="flex flex-col items-center gap-1 py-5 text-center">
            <MessageCircle className="size-6 text-muted-foreground/60" aria-hidden />
            <p className="text-sm font-medium">{t("empty")}</p>
            <p className="text-xs text-muted-foreground">{t("emptyHint")}</p>
          </div>
        )}

        {items.length > 0 && (
          <ol className="relative space-y-3 pe-1">
            <AnimatePresence initial={false} mode="popLayout">
              {items.map((comment) => (
                <motion.li
                  key={comment.id}
                  data-comment-id={comment.id}
                  className={cn(
                    "rounded-2xl transition-shadow duration-500",
                    ringId === comment.id && "ring-2 ring-ring/70 ring-offset-2 ring-offset-background",
                  )}
                  layout={reduceMotion ? false : "position"}
                  initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0.15 : 0.25, ease: "easeOut" }}
                >
                  <CommentItem
                    comment={comment}
                    likesEnabled={settings.likes_enabled}
                    isMine={isMine(comment)}
                    canModerate={canModerate}
                    onReply={
                      settings.comments_enabled
                        ? () =>
                            setReplyTarget({
                              parentId: comment.id,
                              name: comment.user?.name ?? "",
                              mention: null,
                            })
                        : undefined
                    }
                    onToggleLike={(id) => toggleLike(announcementId, id)}
                    onDelete={(id, options) => void remove(announcementId, id, options)}
                  />
                  <CommentReplies
                    announcementId={announcementId}
                    parent={comment}
                    settings={settings}
                    isMine={isMine}
                    canModerate={canModerate}
                    replyTarget={replyTarget?.parentId === comment.id ? replyTarget : null}
                    onReply={setReplyTarget}
                    onCloseReply={closeReply}
                    focusReplyId={comment.id === focusCommentId ? focusReplyId : null}
                    onFocusSettled={replyFocusSettled}
                  />
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        )}

        {canLoadMore && (
          <div className="mt-2 flex justify-center">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={thread.loadingMore}
              onClick={() => void loadMore(announcementId)}
              className="h-8 gap-1.5 text-xs text-muted-foreground"
            >
              {thread.loadingMore && (
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
              )}
              {t("viewMore", { count: Math.max(1, remaining) })}
            </Button>
          </div>
        )}

        {thread.loadMoreError && (
          <AnnouncementErrorAlert
            error={thread.loadMoreError}
            onRetry={() => void loadMore(announcementId)}
            compact
            className="mt-2"
          />
        )}
      </div>

      {focusMissing && (
        <p role="status" className="text-xs text-muted-foreground">
          {t("focusMissing")}
        </p>
      )}

      {settings.comments_enabled ? (
        <CommentComposer
          announcementId={announcementId}
          mentionsEnabled={settings.mentions_enabled}
          autoFocus={autoFocusComposer}
          onPosted={scrollToEnd}
        />
      ) : (
        <p className="flex items-center gap-1.5 rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground">
          <MessageCircleOff className="size-3.5 shrink-0" aria-hidden />
          {t("turnedOff")}
        </p>
      )}
    </section>
  );
}
