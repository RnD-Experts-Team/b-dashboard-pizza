"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { Skeleton } from "@/components/ui/skeleton";
import { announcementService } from "@/lib/api/services/announcement.service";
import { parseAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import type { AnnouncementPoll, PollVoter } from "@/types/announcement.types";
import { AnnouncementErrorAlert } from "../shared/announcement-error-alert";

export interface PollVotersDialogProps {
  announcementId: number;
  poll: AnnouncementPoll;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ALL = "all";

/**
 * Who voted, by name (users only see this when the poll shows voters and they
 * may see results; the server answers 403 otherwise). Filter by option; more
 * names load in pages.
 */
export function PollVotersDialog({ announcementId, poll, open, onOpenChange }: PollVotersDialogProps) {
  const t = useTranslations("announcements.poll.voters");
  const [option, setOption] = useState<string>(ALL);
  const [items, setItems] = useState<PollVoter[]>([]);
  const [page, setPage] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<AnnouncementError | null>(null);
  const request = useRef(0);

  const load = useCallback(
    async (nextPage: number, optionValue: string, signal?: AbortSignal) => {
      const id = ++request.current;
      if (nextPage === 1) setStatus("loading");
      else setLoadingMore(true);
      setError(null);
      try {
        const result = await announcementService.listVoters(
          announcementId,
          { optionId: optionValue === ALL ? null : Number(optionValue), page: nextPage },
          signal,
        );
        if (id !== request.current) return;
        setItems((current) => {
          if (nextPage === 1) return result.items;
          const ids = new Set(current.map((v) => v.id));
          return [...current, ...result.items.filter((v) => !ids.has(v.id))];
        });
        setPage(result.page);
        setLastPage(result.lastPage);
        setTotal(result.total);
        setStatus("ready");
      } catch (err) {
        const parsed = parseAnnouncementError(err, t("loadError"));
        if (parsed.kind === "cancelled" || id !== request.current) return;
        setError(parsed);
        if (nextPage === 1) setStatus("error");
      } finally {
        if (id === request.current) setLoadingMore(false);
      }
    },
    [announcementId, t],
  );

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void load(1, option, controller.signal);
    return () => controller.abort();
  }, [open, option, load]);

  const forbidden = error?.kind === "forbidden";
  const options = useMemo<SearchableSelectOption[]>(
    () => [
      { value: ALL, label: t("allOptions") },
      ...poll.options.map((o) => ({ value: String(o.id), label: o.label })),
    ],
    [poll.options, t],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(36rem,calc(100dvh-2rem))] flex-col gap-4 sm:max-w-md">
        <DialogHeader className="min-w-0">
          <DialogTitle className="flex items-center gap-2">
            <Users className="size-4 shrink-0" aria-hidden />
            {t("title")}
          </DialogTitle>
          <DialogDescription className="break-words [overflow-wrap:anywhere]">
            {poll.question}
          </DialogDescription>
        </DialogHeader>

        <SearchableSelect
          ariaLabel={t("filter")}
          options={options}
          value={option}
          onChange={setOption}
          searchPlaceholder={t("searchOption")}
          emptyText={t("noOption")}
        />

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-lg border">
          {status === "loading" && (
            <div className="space-y-2 p-3" aria-busy="true">
              {Array.from({ length: 5 }, (_, i) => (
                <Skeleton key={i} className="h-5 w-2/3" />
              ))}
            </div>
          )}

          {status === "error" && (
            <div className="p-3">
              {forbidden ? (
                <p className="text-sm text-muted-foreground">{t("forbidden")}</p>
              ) : (
                <AnnouncementErrorAlert
                  error={error}
                  onRetry={() => void load(1, option)}
                  compact
                />
              )}
            </div>
          )}

          {status === "ready" && items.length === 0 && (
            <p className="p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
          )}

          {status === "ready" && items.length > 0 && (
            <ul className="divide-y">
              {items.map((voter) => (
                <li key={voter.id} className="flex min-w-0 items-center gap-2.5 px-3 py-2">
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold uppercase"
                  >
                    {voter.name.trim().charAt(0) || "?"}
                  </span>
                  <span className="min-w-0 truncate text-sm">{voter.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {status === "ready" && (
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">{t("count", { count: total })}</span>
            {page < lastPage && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={loadingMore}
                onClick={() => void load(page + 1, option)}
              >
                {loadingMore && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
                {t("loadMore")}
              </Button>
            )}
          </div>
        )}
        {status === "ready" && error && !forbidden && (
          <AnnouncementErrorAlert error={error} onRetry={() => void load(page + 1, option)} compact />
        )}
      </DialogContent>
    </Dialog>
  );
}
