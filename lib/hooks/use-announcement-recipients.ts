"use client";

import { useCallback, useEffect, useState } from "react";
import { announcementService } from "@/lib/api/services/announcement.service";
import { cleanRecipients, sortRecipients } from "@/lib/announcements/audience";
import { parseAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import type { AnnouncementMention } from "@/types/announcement.types";

export type RecipientsStatus = "idle" | "loading" | "ready" | "error";

export interface RecipientsLoad {
  status: RecipientsStatus;
  /** A–Z, the author NOT among them. Empty until `ready`. */
  people: AnnouncementMention[];
  error: AnnouncementError | null;
  /** Ask again after an error. */
  retry: () => void;
}

/**
 * The names of a "specific people" post, for the composer's edit form (the
 * announcement itself carries only a count). `announcementId` null = nothing to
 * load ("idle": a post for everyone, a new post, a Courses post). The author is
 * taken out because the server adds them on its own: sending them back would
 * be asking for a person who is already there.
 */
export function useAnnouncementRecipients(
  announcementId: number | null,
  authorId: number | null,
  fallbackMessage: string,
): RecipientsLoad {
  const [state, setState] = useState<{ status: RecipientsStatus; people: AnnouncementMention[]; error: AnnouncementError | null }>({
    status: announcementId === null ? "idle" : "loading",
    people: [],
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (announcementId === null) {
      setState({ status: "idle", people: [], error: null });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading", people: [], error: null });
    announcementService
      .listRecipients(announcementId, controller.signal)
      .then((list) => {
        setState({
          status: "ready",
          people: sortRecipients(cleanRecipients(list, authorId)),
          error: null,
        });
      })
      .catch((err: unknown) => {
        const error = parseAnnouncementError(err, fallbackMessage);
        if (error.kind === "cancelled") return;
        setState({ status: "error", people: [], error });
      });
    return () => controller.abort();
  }, [announcementId, authorId, attempt, fallbackMessage]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, retry };
}
