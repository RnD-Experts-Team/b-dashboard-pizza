"use client";

import { useEffect, useRef, useState } from "react";
import { CornerDownRight, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  selectReplies,
  useAnnouncementCommentsStore,
} from "@/lib/store/announcement-comments.store";
import type {
  AnnouncementComment,
  AnnouncementMention,
  AnnouncementSettings,
} from "@/types/announcement.types";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";
import { CommentComposer } from "./comment-composer";
import { CommentItem } from "./comment-item";

/** What the reply box under a comment is answering. */
export interface ReplyTarget {
  /** Always the top-level comment: replies are one level deep. */
  parentId: number;
  name: string;
  /** Answering a reply: its writer, @mentioned at the start of the box. */
  mention: AnnouncementMention | null;
}

export interface CommentRepliesProps {
  announcementId: number;
  parent: AnnouncementComment;
  settings: AnnouncementSettings;
  isMine: (comment: AnnouncementComment) => boolean;
  canModerate: boolean;
  /** The open reply box, when it belongs to this comment. */
  replyTarget: ReplyTarget | null;
  onReply: (target: ReplyTarget) => void;
  onCloseReply: () => void;
  /** A notification pointed at one of these replies: open, find it, ring it. */
  focusReplyId?: number | null;
  /** Called once the deep-linked reply is in view, or can't be found. */
  onFocusSettled?: (found: boolean) => void;
}

const FOCUS_MAX_PAGES = 10;
const FOCUS_RING_MS = 2600;

/**
 * A comment's replies, under it: closed behind "View N replies" until asked
 * (or a reply box / deep link opens them), then loaded a page at a time,
 * oldest first. Replies are one level deep: Reply on a reply answers the same
 * comment and @mentions that reply's writer.
 */
export function CommentReplies({
  announcementId,
  parent,
  settings,
  isMine,
  canModerate,
  replyTarget,
  onReply,
  onCloseReply,
  focusReplyId = null,
  onFocusSettled,
}: CommentRepliesProps) {
  const t = useTranslations("announcements.comments");
  const replies = useAnnouncementCommentsStore(selectReplies(parent.id));
  const loadReplies = useAnnouncementCommentsStore((s) => s.loadReplies);
  const loadMoreReplies = useAnnouncementCommentsStore((s) => s.loadMoreReplies);
  const remove = useAnnouncementCommentsStore((s) => s.remove);
  const toggleLike = useAnnouncementCommentsStore((s) => s.toggleLike);

  const [open, setOpen] = useState(focusReplyId !== null);
  const listRef = useRef<HTMLOListElement>(null);

  // A reply box or a deep link opens the list.
  useEffect(() => {
    if (replyTarget || focusReplyId !== null) setOpen(true);
  }, [replyTarget, focusReplyId]);

  useEffect(() => {
    if (open && parent.replies_count > 0) void loadReplies(announcementId, parent.id);
  }, [open, parent.replies_count, parent.id, announcementId, loadReplies]);

  /* ── Deep link to one reply ─────────────────────────────────────────── */
  const [ringId, setRingId] = useState<number | null>(null);
  const focusPages = useRef(0);
  const focusDone = useRef<number | null>(null);

  useEffect(() => {
    if (focusReplyId === null || focusDone.current === focusReplyId) return;
    if (replies.status === "error") {
      focusDone.current = focusReplyId;
      onFocusSettled?.(false);
      return;
    }
    if (replies.status !== "success" || replies.loadingMore) return;
    if (replies.items.some((c) => c.id === focusReplyId)) {
      focusDone.current = focusReplyId;
      setRingId(focusReplyId);
      requestAnimationFrame(() =>
        listRef.current
          ?.querySelector<HTMLElement>(`[data-comment-id="${focusReplyId}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" }),
      );
      onFocusSettled?.(true);
      return;
    }
    if (replies.page < replies.lastPage && focusPages.current < FOCUS_MAX_PAGES) {
      focusPages.current += 1;
      void loadMoreReplies(announcementId, parent.id);
      return;
    }
    focusDone.current = focusReplyId;
    onFocusSettled?.(false);
  }, [focusReplyId, replies, loadMoreReplies, announcementId, parent.id, onFocusSettled]);

  useEffect(() => {
    if (ringId === null) return;
    const timer = window.setTimeout(() => setRingId(null), FOCUS_RING_MS);
    return () => window.clearTimeout(timer);
  }, [ringId]);

  const shown = open ? replies.items : [];
  const hidden = Math.max(0, parent.replies_count - shown.length);
  const loading = replies.status === "loading" || replies.loadingMore;
  const canReply = settings.comments_enabled;

  const showMore = () => {
    if (!open) {
      setOpen(true);
      return;
    }
    if (replies.status === "success") void loadMoreReplies(announcementId, parent.id);
    else void loadReplies(announcementId, parent.id, { force: true });
  };

  if (parent.replies_count === 0 && shown.length === 0 && !replyTarget) return null;

  return (
    <div data-slot="comment-replies" className="mt-2 space-y-2 ps-10">
      {shown.length > 0 && (
        <ol ref={listRef} className="space-y-2" aria-label={t("repliesTo", { name: parent.user?.name ?? "" })}>
          {shown.map((reply) => (
            <li
              key={reply.id}
              data-comment-id={reply.id}
              className={cn(
                "rounded-2xl transition-shadow duration-500",
                ringId === reply.id && "ring-2 ring-ring/70 ring-offset-2 ring-offset-background",
              )}
            >
              <CommentItem
                comment={reply}
                nested
                likesEnabled={settings.likes_enabled}
                isMine={isMine(reply)}
                canModerate={canModerate}
                onReply={
                  canReply
                    ? () =>
                        onReply({
                          parentId: parent.id,
                          name: reply.user?.name ?? "",
                          mention: reply.user ? { id: Number(reply.user.id), name: reply.user.name } : null,
                        })
                    : undefined
                }
                onToggleLike={(id) => toggleLike(announcementId, id)}
                onDelete={(id, options) => void remove(announcementId, id, options)}
              />
            </li>
          ))}
        </ol>
      )}

      {hidden > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={showMore}
          className="h-7 gap-1.5 px-2 text-xs font-medium text-muted-foreground"
        >
          {loading ? (
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <CornerDownRight className="size-3.5 rtl:-scale-x-100" aria-hidden />
          )}
          {shown.length === 0 ? t("viewReplies", { count: hidden }) : t("viewMoreReplies", { count: hidden })}
        </Button>
      )}

      {open && replies.status === "error" && (
        <AnnouncementErrorAlert
          error={replies.error}
          title={t("repliesLoadError")}
          onRetry={() => void loadReplies(announcementId, parent.id, { force: true })}
          compact
        />
      )}

      {replyTarget && canReply && (
        <CommentComposer
          // A new target is a new, pre-filled box.
          key={`${replyTarget.parentId}:${replyTarget.mention?.id ?? "comment"}`}
          announcementId={announcementId}
          mentionsEnabled={settings.mentions_enabled}
          parentId={replyTarget.parentId}
          replyToName={replyTarget.name}
          replyMention={replyTarget.mention}
          onCancel={onCloseReply}
          onPosted={onCloseReply}
          autoFocus
        />
      )}
    </div>
  );
}
