"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarRange, Camera, Loader2, User } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatWireDateTime } from "@/lib/utils/date-display";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import type { HistoryEntry } from "@/types/cleaning.types";
import { isDoneStatus } from "@/lib/cleaning/status";
import { processingIds } from "@/lib/cleaning/media";
import { useMediaPolling } from "@/lib/hooks/use-cleaning-media-polling";
import { DeclaredReason, StatusPill } from "./cleaning-ui";
import { DeadlineLabel } from "./deadline-label";
import { MediaThumbs } from "./media-thumbs";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  taskId: number;
  taskLabel: string;
}

function HistorySkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-xl border p-4">
          <div className="h-4 w-40 animate-pulse rounded bg-muted" />
          <div className="mt-3 h-3 w-56 animate-pulse rounded bg-muted" />
        </div>
      ))}
    </div>
  );
}

export function HistoryDrawer({ open, onOpenChange, storeId, taskId, taskLabel }: Props) {
  const t = useTranslations("cleaningChart.historyDrawer");
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped by "Try again" to ask once more without closing the drawer.
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setEntries(null);
    cleaningService
      .getHistory(storeId, taskId, undefined, controller.signal)
      .then((rows) => {
        if (!cancelled) setEntries(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof CleaningError ? err.message : t("loadFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [open, storeId, taskId, loadKey]);

  // While proof from a recent completion is still being compressed, quietly
  // re-ask (no skeleton, errors ignored) until it is ready.
  const reloadSilently = useCallback(async () => {
    try {
      setEntries(await cleaningService.getHistory(storeId, taskId));
    } catch {
      /* keep what is on screen */
    }
  }, [storeId, taskId]);
  const mediaIds = useMemo(
    () => processingIds(...(entries ?? []).map((e) => e.media)),
    [entries]
  );
  const { stalled: mediaStalled, retry: retryMedia } = useMediaPolling(
    open ? mediaIds : [],
    reloadSilently
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle className="text-lg">{taskLabel}</SheetTitle>
          <SheetDescription>{t("description")}</SheetDescription>
        </SheetHeader>

        <div className="px-6 py-5">
          {loading && <HistorySkeleton />}
          {error && (
            <div className="flex flex-col items-start gap-3" role="alert">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={() => setLoadKey((n) => n + 1)}>
                {t("retry")}
              </Button>
            </div>
          )}
          {entries && entries.length === 0 && (
            <div className="rounded-lg border p-10 text-center text-sm text-muted-foreground">
              {t("empty")}
            </div>
          )}

          {entries && entries.length > 0 && (
            <ol className="relative space-y-5 border-s ps-6">
              {entries.map((e) => (
                // One entry per period, so the period is a stable key — an index
                // would hand a re-ordered row another row's proof tiles.
                <li key={`${e.period[0]}_${e.period[1]}`} className="relative">
                  {/* timeline dot */}
                  <span
                    className={cn(
                      "absolute -start-[29px] top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full ring-4 ring-background",
                      e.status === "done" && "bg-green-500",
                      e.status === "done_late" && "bg-amber-500",
                      e.status === "overdue" && "bg-red-500",
                      e.status === "not_done" && "bg-orange-600 dark:bg-orange-500",
                      e.status === "pending" && "bg-muted-foreground/50"
                    )}
                  />

                  <div className="rounded-xl border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                        <CalendarRange className="h-3.5 w-3.5 text-muted-foreground" />
                        {e.period[0]} → {e.period[1]}
                      </span>
                      <StatusPill status={e.status} />
                    </div>

                    <DeadlineLabel item={e} className="mt-1.5" />

                    {e.status === "not_done" ? (
                      // Declared "Can't do": nothing was carried out, so no "completed
                      // by" / proof — just what the manager said, and when.
                      <div className="mt-2 space-y-1 text-sm">
                        {e.reasonCode || e.reasonNote ? (
                          <DeclaredReason
                            code={e.reasonCode}
                            note={e.reasonNote}
                            className="text-sm text-foreground"
                          />
                        ) : (
                          <p className="text-muted-foreground">{t("declaredNoReason")}</p>
                        )}
                        {e.declaredAt && (
                          <p className="text-xs text-muted-foreground">
                            {t("declaredAt", {
                              date: formatWireDateTime(e.declaredAt, {
                                dateTimePattern: "MMM d, yyyy h:mm a",
                              }),
                            })}
                          </p>
                        )}
                      </div>
                    ) : isDoneStatus(e.status) ? (
                      <div className="mt-3 space-y-2.5 text-sm">
                        {e.doneBy.length > 0 && (
                          <p className="flex items-center gap-1.5 text-muted-foreground">
                            <User className="h-3.5 w-3.5" />
                            <span className="text-foreground">{e.doneBy.join(", ")}</span>
                          </p>
                        )}
                        {e.doneAt && (
                          <p className="text-xs text-muted-foreground">
                            {t("completedAt", {
                              date: formatWireDateTime(e.doneAt, {
                                dateTimePattern: "MMM d, yyyy h:mm a",
                              }),
                            })}
                          </p>
                        )}
                        {e.note && (
                          <p className="rounded-md bg-muted/50 p-2.5 text-sm italic text-muted-foreground">
                            “{e.note}”
                          </p>
                        )}
                        {e.media.length > 0 && (
                          <div className="space-y-1.5">
                            <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                              <Camera className="h-3.5 w-3.5" /> {t("photoEvidence")}
                            </p>
                            <MediaThumbs
                              media={e.media}
                              stalled={mediaStalled}
                              onRetry={retryMedia}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {/* A period that is still open was not "missed" — say so. */}
                        {e.status === "pending" ? t("notCompletedYet") : t("notCompleted")}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
