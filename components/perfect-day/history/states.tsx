"use client";

import { CalendarOff, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const SUMMARY_TILES = 4;
const SUMMARY_DAYS = 7;
const SKELETON_DAYS = 2;
const SKELETON_ROWS = 4;

/** The loading shape of the tab: the summary card, two day cards, and the pane. */
export function HistorySkeleton() {
  const t = useTranslations("perfectDay.history");
  return (
    <div aria-busy="true" aria-label={t("loading")} className="grid gap-4 lg:grid-cols-[minmax(0,28.75rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-3">
        <div className="rounded-xl border border-border bg-card">
          <div className="border-b border-border px-3 py-2">
            <Skeleton className="h-3 w-44" />
          </div>
          <div className="grid grid-cols-4 divide-x divide-border">
            {Array.from({ length: SUMMARY_TILES }, (_, index) => (
              <div key={index} className="space-y-1.5 px-3 py-2.5">
                <Skeleton className="h-2.5 w-12" />
                <Skeleton className="h-6 w-10" />
                <Skeleton className="h-3 w-14" />
                <Skeleton className="h-3 w-10" />
              </div>
            ))}
          </div>
          <div className="space-y-1 border-t border-border px-2.5 pb-2 pt-2">
            <Skeleton className="h-3 w-full" />
            <div className="flex gap-0.5">
              {Array.from({ length: SUMMARY_DAYS }, (_, index) => (
                <div key={index} className="flex flex-1 flex-col items-center gap-1 py-1">
                  <Skeleton className="h-10 w-4" />
                  <Skeleton className="h-5 w-5" />
                </div>
              ))}
            </div>
          </div>
        </div>
        {Array.from({ length: SKELETON_DAYS }, (_, day) => (
          <div key={day} className="overflow-clip rounded-xl border border-border bg-card">
            <div className="space-y-1.5 border-b border-border bg-muted px-3 py-2">
              <Skeleton className="h-3 w-40" shimmer={false} />
              <Skeleton className="h-1 w-full" shimmer={false} />
            </div>
            <div className="divide-y divide-border/60">
              {Array.from({ length: SKELETON_ROWS }, (_, row) => (
                <div key={row} className="grid min-h-11 grid-cols-[2.5rem_1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 px-3 py-1.5">
                  <Skeleton className="h-3 w-8" />
                  <Skeleton className="size-3.5" />
                  <div className="space-y-1">
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="h-2.5 w-1/3" />
                  </div>
                  <Skeleton className="h-3 w-16" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="hidden space-y-3 rounded-xl border border-border bg-card p-4 lg:block">
        <Skeleton className="h-3 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-14 w-full" />
      </div>
    </div>
  );
}

/** The range could not be loaded. */
export function HistoryError({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations("perfectDay.history");
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-14 text-center">
      <p role="alert" className="text-xs text-destructive">
        {message}
      </p>
      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onRetry}>
        {t("retry")}
      </Button>
    </div>
  );
}

/** Nothing at all happened in the range. */
export function EmptyRange() {
  const t = useTranslations("perfectDay.history");
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-16 text-center">
      <CalendarOff className="size-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm font-medium">{t("empty")}</p>
      <p className="text-xs text-muted-foreground">{t("emptyHint")}</p>
    </div>
  );
}

/** The range has tasks, the filters keep none of them. */
export function NoMatch({ onClear }: { onClear: () => void }) {
  const t = useTranslations("perfectDay.history");
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border py-12 text-center">
      <SearchX className="size-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-xs text-muted-foreground">{t("noMatch")}</p>
      <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onClear}>
        {t("clearFilters")}
      </Button>
    </div>
  );
}
