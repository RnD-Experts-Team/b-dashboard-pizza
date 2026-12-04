"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CircleDashed, CloudOff, Loader2, Send } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UnpublishedChanges } from "@/types/scheduling.types";

/**
 * Where the week stands with Humanity, with the one action that changes it.
 *
 * Nothing reaches Humanity until the week is published, so an unpublished week,
 * or a change made since the last publish, is one staff cannot see. Publishing
 * lives in the Actions menu, which is easy to forget; this says so on the page.
 *
 * Shown only for a week that has not ended, and only when something waits.
 */
export function PublishStatusNotice({
  isPublished,
  hasShifts,
  unpublished,
  canPublish,
  isPublishing,
  onPublish,
}: {
  isPublished: boolean;
  hasShifts: boolean;
  unpublished: UnpublishedChanges;
  canPublish: boolean;
  isPublishing: boolean;
  onPublish: () => void;
}) {
  const notice = noticeFor(isPublished, hasShifts, unpublished);
  if (!notice) return null;
  const Icon = notice.failed ? CloudOff : CircleDashed;

  return (
    <Alert
      className={cn(
        "py-2.5 text-start",
        notice.failed
          ? "border-rose-500/40 text-rose-700 dark:text-rose-300"
          : "border-amber-500/40 text-amber-700 dark:text-amber-300",
      )}
    >
      <Icon className="h-4 w-4" />
      <AlertTitle>{notice.title}</AlertTitle>
      <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="text-foreground/80">{notice.body}</p>
        {canPublish && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={isPublishing}
            onClick={onPublish}
          >
            {isPublishing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            {notice.action}
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function noticeFor(
  isPublished: boolean,
  hasShifts: boolean,
  unpublished: UnpublishedChanges,
): { title: string; body: string; action: string; failed: boolean } | null {
  if (unpublished.failed > 0) {
    return {
      title: `${plural(unpublished.failed, "shift", "shifts")} did not reach Humanity`,
      body: "They are saved here, but staff do not see them. Publishing again retries them.",
      action: "Publish again",
      failed: true,
    };
  }
  if (!isPublished && hasShifts) {
    return {
      title: "This week is not published",
      body: "Staff cannot see it in Humanity until you publish it.",
      action: "Publish Week",
      failed: false,
    };
  }
  if (isPublished && unpublished.changes > 0) {
    const removed = unpublished.removed > 0 ? `, ${plural(unpublished.removed, "removal", "removals")} included` : "";
    return {
      title: `${plural(unpublished.changes, "change is", "changes are")} not published`,
      body: `Staff still see the last published week${removed}. Publish to send ${unpublished.changes === 1 ? "it" : "them"} to Humanity.`,
      action: `Publish ${plural(unpublished.changes, "change", "changes")}`,
      failed: false,
    };
  }
  return null;
}
