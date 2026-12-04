"use client";

import { Fragment, type ReactNode } from "react";
import { splitMentions } from "@/lib/announcements/mentions";
import { linkifyToNodes } from "@/lib/announcements/sanitize";
import type { AnnouncementMention } from "@/types/announcement.types";

/**
 * Plain text (a comment) with its `@Name` mentions as chips and URLs as links,
 * all React nodes: never HTML. A `@word` that isn't in `mentions` stays text.
 */
export function MentionText({
  text,
  mentions,
}: {
  text: string;
  mentions: readonly AnnouncementMention[];
}): ReactNode {
  const parts = splitMentions(text, mentions);
  return parts.map((part, index) =>
    typeof part === "string" ? (
      <Fragment key={index}>{linkifyToNodes(part)}</Fragment>
    ) : (
      <span key={index} className="ann-mention" data-user-id={part.mention.id}>
        {part.text}
      </span>
    ),
  );
}
