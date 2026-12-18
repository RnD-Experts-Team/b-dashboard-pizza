"use client";

import { Suspense, useMemo, useRef, useState } from "react";
import { CalendarX2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { useStoreOptions } from "@/components/perfect-day-admin/store-multi-select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useReviewAccess,
  useReviewFilters,
  useTaskReview,
  useTemplateChoices,
  type ReviewAccess,
} from "@/lib/hooks/use-task-review";
import { localDayOf } from "@/lib/perfect-day/dates";
import { timeMs } from "@/lib/perfect-day/status";
import { buildKpis, buildStory, isLive, storeRows, sumCounts, type Pattern, type ReviewView } from "@/lib/perfect-day/review";
import { clockTime } from "@/lib/perfect-day/when";
import type { OversightQuery } from "@/types/perfect-day-review.types";
import { FilterRow } from "./filter-row";
import { KpiTiles, KpiTilesSkeleton } from "./kpi-tiles";
import { RefreshNotice, ReviewEmpty, ReviewError, ReviewNoAccess, usePeriodText, type ReviewContext } from "./kit";
import { LegendLine, TotalsLine } from "./quiet-lines";
import { ReviewSheet } from "./review-sheet";
import { ReviewTableSkeleton } from "./review-table";
import { ReviewTabs } from "./review-tabs";
import { StoryLine, StoryLineSkeleton } from "./story-line";

function PageSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

/** The page's shape while the first answer loads: story, four tiles, the tabs and the table. */
function ReviewSkeleton() {
  return (
    <div className="space-y-3">
      <StoryLineSkeleton />
      <KpiTilesSkeleton />
      <Skeleton className="h-3.5 w-96 max-w-full" />
      <Skeleton className="h-9 w-64 rounded-lg" />
      <ReviewTableSkeleton />
    </div>
  );
}

/**
 * Task review: how the stores did on their tasks, for overseers. A story with three bullets and one action,
 * four tiles, then a worst-first table (Stores, Tasks, People), and one sheet that goes from a store or person
 * to a task to its steps. Overdue (open past its late time) drives all of it.
 */
export function ReviewPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ReviewGate />
    </Suspense>
  );
}

function ReviewGate() {
  const access = useReviewAccess();
  return access.allowed ? <ReviewScreen access={access} /> : <ReviewNoAccess />;
}

function ReviewScreen({ access }: { access: ReviewAccess }) {
  const t = useTranslations("perfectDayReview");
  const filters = useReviewFilters();
  const everyStore = useStoreOptions();
  const [stack, setStack] = useState<ReviewView[]>([]);
  const tableRef = useRef<HTMLDivElement>(null);

  // Only the stores the user may review; the head, with the unscoped rule, may review every store.
  const storeOptions = useMemo(() => (access.all ? everyStore : everyStore.filter((s) => access.stores.includes(s.id))), [access, everyStore]);
  const allIds = useMemo(() => storeOptions.map((s) => s.id), [storeOptions]);

  // Undefined asks the `/all` twin for every store; the scoped endpoint always gets the list.
  const stores = useMemo(() => {
    const picked = filters.stores.filter((id) => allIds.includes(id));
    if (picked.length > 0 && picked.length < allIds.length) return picked;
    return access.all ? undefined : allIds;
  }, [filters.stores, allIds, access.all]);

  const { range, templates: templateIds } = filters;
  const query = useMemo<OversightQuery>(
    () => ({ stores, from: range.from, to: range.to, templates: templateIds.length > 0 ? templateIds : undefined, all: access.all }),
    [stores, range, templateIds, access.all],
  );
  const live = isLive(range);
  const review = useTaskReview(query, live);
  const choices = useTemplateChoices(review.current, review.previous);
  const { sentence, title } = usePeriodText(range);

  const { current, previous } = review;
  // "Overdue" is judged against the server's clock, never the browser's.
  const clock = useMemo(() => (current ? { ms: timeMs(current.as_of) ?? 0, today: localDayOf(current.as_of) ?? range.to } : null), [current, range.to]);
  const today = clock?.today ?? range.to;

  const rows = useMemo(() => (current ? storeRows(current, previous, range, today) : []), [current, previous, range, today]);
  const kpis = useMemo(() => (current ? buildKpis(rows, previous, range, today) : null), [current, rows, previous, range, today]);
  const story = useMemo(() => (current && kpis ? buildStory(rows, current, kpis) : null), [current, rows, kpis]);
  const empty = current !== null && sumCounts(rows.map((r) => r.counts)).total === 0;
  const soFar = isLive(range, today);

  const ctx = useMemo<ReviewContext | null>(
    () =>
      current && clock
        ? { counts: current, previous, range, period: { sentence, title }, stores, templates: templateIds, all: access.all, asOfMs: clock.ms, today: clock.today }
        : null,
    [current, previous, range, sentence, title, stores, templateIds, access.all, clock],
  );

  const open = (view: ReviewView) => setStack([view]);
  const push = (view: ReviewView) => setStack((s) => [...s, view]);
  const openStore = (store: string) => open({ kind: "store", store, name: rows.find((r) => r.id === store)?.subtitle ?? null, template: null });
  const openPattern = (pattern: Pattern) => open({ kind: "template", templateId: pattern.templateId, name: pattern.name });
  const showTable = () => {
    filters.set({ tab: "stores" });
    tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-4">
      <PageHeader title={t("title")} description={t("description")} />
      <FilterRow filters={filters} storeOptions={storeOptions} templates={choices} asOf={current?.as_of ?? null} live={live} />

      {review.error && <ReviewError onRetry={review.reload} />}
      {!review.error && !current && <ReviewSkeleton />}
      {!review.error && empty && <ReviewEmpty icon={CalendarX2} title={t("empty")} />}

      {!review.error && current && !empty && story && kpis && (
        <div className="space-y-3">
          {review.refreshFailed && <RefreshNotice time={clockTime(current.as_of)} onRetry={review.refresh} />}
          <StoryLine
            story={story}
            label={soFar ? t("story.soFar", { period: title }) : title}
            words={soFar ? t("story.soFarShort") : sentence}
            baselineDays={kpis.baselineDays}
            today={today}
            onOpenStore={openStore}
            onOpenPattern={openPattern}
            onShowTable={showTable}
          />
          <KpiTiles kpis={kpis} soFar={soFar} today={today} />
          <TotalsLine totals={story.totals} />
          <div ref={tableRef} className="scroll-mt-4 pt-1">
            <ReviewTabs tab={filters.tab} onTab={(tab) => filters.set({ tab })} counts={current} previous={previous} range={range} today={today} stores={rows} period={title} onOpen={open} />
          </div>
          <LegendLine />
        </div>
      )}

      {ctx && <ReviewSheet stack={stack} ctx={ctx} onPush={push} onBack={() => setStack((s) => s.slice(0, -1))} onClose={() => setStack([])} />}
    </div>
  );
}
