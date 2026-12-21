"use client";

import { useState } from "react";
import { AlertCircle, MessageSquareText, Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RatingStars, formatRatingAverage } from "@/components/shared/rating-stars";
import { RATINGS_RANGE_DAYS, useEmployeeRatings } from "@/lib/hooks/use-employee-ratings";
import type { EmployeeRatingItem } from "@/types/ratings.types";

/** Ratings and notes listed before "Show all". */
const PREVIEW_COUNT = 10;
const SKELETON_ROWS = 3;

function formatDay(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function RatingRow({ item }: { item: EmployeeRatingItem }) {
  const t = useTranslations("shiftRatings");
  const isNote = item.kind === "employee_note";

  return (
    <li className="space-y-1 py-2.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-xs tabular-nums text-muted-foreground">{formatDay(item.at)}</span>
        {isNote ? (
          <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
            {t("employeeNote")}
          </Badge>
        ) : (
          <RatingStars value={item.rating} size="sm" />
        )}
        {item.by && <span className="text-xs text-muted-foreground">{t("by", { name: item.by })}</span>}
      </div>
      {item.note && <p className="whitespace-pre-wrap break-words text-sm">{item.note}</p>}
    </li>
  );
}

function SectionSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-8 w-48" />
      {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

/**
 * "Ratings & notes" on the employee page: the average stars and count over the
 * last 90 days, then every rating and "Employee note", newest first. A 403
 * hides the whole section; any other failure is one small retry line.
 */
export function EmployeeRatingsSection({ storeId, employeeId }: { storeId: string | null; employeeId: number | null }) {
  const t = useTranslations("shiftRatings");
  const { data, isLoading, forbidden, failed, refetch } = useEmployeeRatings(storeId, employeeId);
  const [showAll, setShowAll] = useState(false);

  if (forbidden) return null;

  const items = data?.items ?? [];
  const visible = showAll ? items : items.slice(0, PREVIEW_COUNT);
  const hiddenCount = items.length - visible.length;

  return (
    <Card className="border-border/50">
      <CardHeader className="gap-1 pb-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <Star className="size-4 text-amber-500 dark:text-amber-300" />
          {t("profile.title")}
          <span className="text-xs font-normal text-muted-foreground">{t("profile.range", { days: RATINGS_RANGE_DAYS })}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-3">
        {isLoading && !data && <SectionSkeleton />}

        {failed && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <AlertCircle className="size-4 shrink-0" />
            <span>{t("profile.loadError")}</span>
            <Button variant="outline" size="sm" onClick={refetch}>
              {t("profile.retry")}
            </Button>
          </div>
        )}

        {data && items.length === 0 && (
          <div className="flex flex-col items-center gap-1.5 py-6 text-center text-muted-foreground">
            <MessageSquareText className="size-5 opacity-50" />
            <p className="text-sm font-medium">{t("profile.empty")}</p>
            <p className="text-xs">{t("profile.emptyHint")}</p>
          </div>
        )}

        {data && items.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-2xl font-bold tabular-nums">{formatRatingAverage(data.average)}</span>
              <RatingStars value={data.average} size="md" />
              <span className="text-sm text-muted-foreground">{t("count", { count: data.count })}</span>
            </div>
            <ul className="divide-y divide-border/50">
              {visible.map((item, index) => (
                <RatingRow key={`${item.task_id ?? "note"}-${item.at}-${index}`} item={item} />
              ))}
            </ul>
            {items.length > PREVIEW_COUNT && (
              <Button variant="ghost" size="sm" onClick={() => setShowAll((open) => !open)}>
                {showAll ? t("profile.showFewer") : t("profile.showAll", { count: hiddenCount })}
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
