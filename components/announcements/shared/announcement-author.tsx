"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { AnnouncementAuthor as Author } from "@/types/announcement.types";

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

export interface AnnouncementAuthorProps {
  author: Author | null | undefined;
  /** "line": initials + "Posted by Dana" (a post). "text": just "Dana" (a table cell). */
  variant?: "line" | "text";
  className?: string;
}

/**
 * Who wrote an announcement. Renders nothing when the post has no author
 * (posts from before the backend kept it, and ones made by another system).
 */
export function AnnouncementAuthor({ author, variant = "line", className }: AnnouncementAuthorProps) {
  const t = useTranslations("announcements.post");
  if (!author) return null;

  if (variant === "text") {
    return <span className={cn("min-w-0 truncate", className)}>{author.name}</span>;
  }

  return (
    <span
      data-slot="announcement-author"
      className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}
    >
      <span
        className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-semibold"
        aria-hidden
      >
        {initialsOf(author.name)}
      </span>
      <span className="min-w-0 truncate">{t("postedBy", { name: author.name })}</span>
    </span>
  );
}
