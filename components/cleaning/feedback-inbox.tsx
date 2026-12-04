"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Check, CheckCheck, ClipboardList, Loader2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  authorInitials,
  canMarkAsRead,
  groupFeedbackByDay,
  isUnread,
  type FeedbackDayGroup,
} from "@/lib/cleaning/feedback";
import { formatTimestamp } from "@/lib/utils/date-display";
import { cn } from "@/lib/utils";
import type { CleaningFeedback } from "@/types/cleaning.types";

/**
 * One message in the list: who wrote it, when, what it is about, and whether the
 * manager has read it — the things that used to be lost in a WhatsApp thread.
 * Unread is a soft tint plus a dot beside the name (never a coloured border),
 * so a long list stays calm and the few that need attention stand out.
 */
function FeedbackItem({
  feedback,
  viewerId,
  marking,
  onMarkRead,
}: {
  feedback: CleaningFeedback;
  viewerId: string | number | null | undefined;
  marking: boolean;
  onMarkRead: (feedback: CleaningFeedback) => void;
}) {
  const t = useTranslations("cleaningChart.feedback.inbox");
  const unread = isUnread(feedback);
  const authorName = feedback.author?.name ?? t("unknownAuthor");

  return (
    <li className={cn("flex gap-3 px-4 py-3.5 sm:px-5", unread && "bg-primary/[0.04]")}>
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold",
          unread ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
        )}
      >
        {authorInitials(feedback.author?.name)}
      </span>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
            <span className="truncate">{authorName}</span>
            {unread && (
              <>
                <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span className="sr-only">{t("unreadBadge")}</span>
              </>
            )}
          </p>
          <time
            dateTime={feedback.createdAt}
            className="shrink-0 text-xs tabular-nums text-muted-foreground"
          >
            {formatTimestamp(feedback.createdAt, "h:mm a")}
          </time>
        </div>

        {feedback.task ? (
          <span className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground/80">
            <ClipboardList className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("aboutTask", { task: feedback.task.name })}</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <MessageSquare className="size-3 shrink-0" aria-hidden="true" />
            {t("general")}
          </span>
        )}

        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{feedback.body}</p>

        <div className="flex min-h-7 items-center pt-0.5">
          {unread ? (
            canMarkAsRead(feedback, viewerId) ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs"
                disabled={marking}
                onClick={() => onMarkRead(feedback)}
              >
                {marking ? (
                  <Loader2 className="me-1.5 size-3.5 animate-spin" />
                ) : (
                  <Check className="me-1.5 size-3.5" />
                )}
                {t("markRead")}
              </Button>
            ) : (
              // Your own message, still waiting for the manager.
              <span className="text-xs text-muted-foreground">{t("notReadYet")}</span>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <CheckCheck className="size-3.5" aria-hidden="true" />
              {t("readOn", { date: formatTimestamp(feedback.readAt as string, "MMM d, h:mm a") })}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

/** The same silhouette as a message, so the list doesn't jump when it arrives. */
export function FeedbackListSkeleton() {
  return (
    <div className="divide-y overflow-hidden rounded-xl border bg-card" aria-hidden="true">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="flex gap-3 px-4 py-3.5 sm:px-5">
          <Skeleton className="mt-0.5 size-9 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-10 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function dayLabel(
  group: FeedbackDayGroup,
  t: ReturnType<typeof useTranslations>
): string | null {
  switch (group.kind) {
    case "today":
      return t("today");
    case "yesterday":
      return t("yesterday");
    case "date":
      return formatTimestamp(group.items[0].createdAt, "EEEE, MMM d");
    default:
      return null;
  }
}

export function FeedbackList({
  items,
  unreadOnly,
  viewerId,
  markingId,
  onMarkRead,
}: {
  items: CleaningFeedback[];
  /** The list is the "unread only" view — changes what an empty list says. */
  unreadOnly: boolean;
  viewerId: string | number | null | undefined;
  markingId: number | null;
  onMarkRead: (feedback: CleaningFeedback) => void;
}) {
  const t = useTranslations("cleaningChart.feedback.inbox");
  const groups = useMemo(() => groupFeedbackByDay(items), [items]);

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border bg-card px-6 py-14 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
          {unreadOnly ? (
            <CheckCheck className="size-5" aria-hidden="true" />
          ) : (
            <MessageSquare className="size-5" aria-hidden="true" />
          )}
        </span>
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {unreadOnly ? t("emptyUnreadTitle") : t("emptyTitle")}
          </p>
          <p className="max-w-sm text-xs text-muted-foreground">
            {unreadOnly ? t("emptyUnreadBody") : t("emptyBody")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {groups.map((group) => {
        const label = dayLabel(group, t);
        return (
          <section key={group.key} className="border-t first:border-t-0">
            {label && (
              <h4 className="border-b bg-muted/40 px-4 py-1.5 text-xs font-medium text-muted-foreground sm:px-5">
                {label}
              </h4>
            )}
            <ul className="divide-y">
              {group.items.map((feedback) => (
                <FeedbackItem
                  key={feedback.id}
                  feedback={feedback}
                  viewerId={viewerId}
                  marking={markingId === feedback.id}
                  onMarkRead={onMarkRead}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
