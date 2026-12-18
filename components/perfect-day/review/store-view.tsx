"use client";

import { useMemo, useState } from "react";
import { CalendarX2, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useOversightTasks } from "@/lib/hooks/use-task-review";
import {
  behindDays,
  deltaPoints,
  doneCount,
  FINISHED_PREVIEW,
  groupTasks,
  judged,
  markWindow,
  onTimePercent,
  storeMarks,
  storeScopeCounts,
  sumCounts,
  templateStores,
  toComeCount,
  type ReviewView,
} from "@/lib/perfect-day/review";
import { cn } from "@/lib/utils";
import type { OutcomeCounts, OversightOutcome, OversightTask, OversightTasksQuery } from "@/types/perfect-day-review.types";
import { Delta, LABEL, ReviewEmpty, ReviewError, Swatch, TONE_TEXT, type ReviewContext } from "./kit";
import { DayMarks, OutcomeBar, SEGMENT } from "./marks";
import { SlipGroup } from "./slip-group";
import { SlipRow } from "./slip-row";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Store view: the bar, the last seven days, then "What is wrong, by task",  */
/*  one framed group per template, worst first; what finished on time; and a   */
/*  quiet note on what is not counted. The template view is a list of stores. */
/* ────────────────────────────────────────────────────────────────────────── */

type StoreViewState = Extract<ReviewView, { kind: "store" }>;
type TemplateViewState = Extract<ReviewView, { kind: "template" }>;

/** What the store view lists as wrong: everything except on time. */
const SLIP_OUTCOMES: readonly OversightOutcome[] = ["overdue", "late", "missed", "skipped", "rejected", "waiting"];
const FINISHED_OUTCOMES: readonly OversightOutcome[] = ["on_time"];
const SKELETON_GROUPS = ["a", "b", "c"] as const;
const SUMMARY_JOIN = " · ";
const percentText = (percent: number | null): string => (percent === null ? "—" : `${percent}%`);

/* ── Store: header ───────────────────────────────────────────────────────── */

/** "11 overdue · 18 of 50 done · 4 done late". */
function SummaryLine({ counts }: { counts: OutcomeCounts }) {
  const t = useTranslations("perfectDayReview.store");
  const rest = [
    t("doneOf", { done: doneCount(counts), total: counts.total }),
    counts.late_done > 0 ? t("doneLate", { n: counts.late_done }) : null,
    counts.missed > 0 ? t("missedCount", { n: counts.missed }) : null,
    counts.waiting > 0 ? t("waitingCount", { n: counts.waiting }) : null,
  ].filter((part): part is string => part !== null);
  return (
    <p className="text-xs text-muted-foreground">
      {counts.overdue > 0 && (
        <>
          <span className={cn("font-semibold", TONE_TEXT.bad)}>{t("overdueCount", { n: counts.overdue })}</span>
          {SUMMARY_JOIN}
        </>
      )}
      {rest.join(SUMMARY_JOIN)}
    </p>
  );
}

/** What each colour of the bar stands for, with its number; only what is there. */
function BarLegend({ counts }: { counts: OutcomeCounts }) {
  const t = useTranslations("perfectDayReview.store.legend");
  const items = [
    { key: "onTime", n: counts.on_time, swatch: SEGMENT.onTime },
    { key: "late", n: counts.late_done, swatch: SEGMENT.late },
    { key: "overdue", n: counts.overdue, swatch: SEGMENT.bad },
    { key: "missed", n: counts.missed, swatch: SEGMENT.bad },
    { key: "waiting", n: counts.waiting, swatch: "bg-muted-foreground/60" },
    { key: "toCome", n: toComeCount(counts), swatch: "bg-muted-foreground/25" },
  ].filter((item) => item.n > 0);
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
      {items.map((item) => (
        <li key={item.key}>
          <Swatch className={item.swatch} />
          {t(item.key, { n: item.n })}
        </li>
      ))}
    </ul>
  );
}

export function StoreHeading({ view, ctx }: { view: StoreViewState; ctx: ReviewContext }) {
  const t = useTranslations("perfectDayReview.store");
  const counts = useMemo(() => storeScopeCounts(ctx.counts, view.store, view.template), [ctx.counts, view.store, view.template]);
  // The seven days are the store's as a whole: a template-scoped view has no such counts.
  const marks = useMemo(
    () => (view.template === null ? storeMarks(ctx.counts, ctx.previous, view.store, ctx.range, ctx.today) : null),
    [ctx.counts, ctx.previous, ctx.range, ctx.today, view.store, view.template],
  );
  const title = view.name ? t("header", { store: view.store, name: view.name }) : view.store;
  const behind = marks ? behindDays(marks) : 0;
  return (
    <div className="space-y-2 pe-8">
      <div className="flex items-center gap-2">
        <span className={LABEL}>{t("kind")}</span>
        <span className="text-[11px] text-muted-foreground">· {ctx.period.title}</span>
      </div>
      <SheetTitle className="text-base">{title}</SheetTitle>
      <SummaryLine counts={counts} />
      <OutcomeBar counts={counts} tall />
      <BarLegend counts={counts} />
      {marks && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border bg-muted/20 px-2.5 py-2 text-[11.5px]">
          <span className="text-muted-foreground">{t("last7")}</span>
          <DayMarks marks={marks} size="md" letters />
          {behind > 0 && <span className={TONE_TEXT.bad}>{t("behindDays", { n: behind, total: marks.length })}</span>}
        </div>
      )}
    </div>
  );
}

/* ── Store: body ─────────────────────────────────────────────────────────── */

function GroupsSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      {SKELETON_GROUPS.map((key) => (
        <div key={key} className="overflow-hidden rounded-[10px] border">
          <div className="space-y-1.5 bg-muted/50 px-3 py-2.5">
            <Skeleton className="h-3.5 w-44" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <div className="space-y-2 p-3">
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-5/6" />
          </div>
        </div>
      ))}
    </div>
  );
}

interface FinishedProps {
  /** Memoised by the caller. */
  query: OversightTasksQuery;
  count: number;
  asOfMs: number;
  onOpenTask: (task: OversightTask) => void;
}

/** What was done on time: a few rows, then "Show all N". */
function Finished({ query, count, asOfMs, onOpenTask }: FinishedProps) {
  const t = useTranslations("perfectDayReview.store");
  const list = useOversightTasks(query);
  const [expanded, setExpanded] = useState(false);
  if (count === 0) return null;
  const shown = expanded ? list.tasks : list.tasks.slice(0, FINISHED_PREVIEW);
  const more = !expanded && count > FINISHED_PREVIEW;

  return (
    <section className="space-y-2">
      <h4 className={LABEL}>{t("finished", { n: count })}</h4>
      {list.loading && <Skeleton className="h-24 w-full rounded-[10px]" />}
      {!list.loading && list.error && <ReviewError onRetry={list.reload} />}
      {!list.loading && !list.error && (
        <div className="overflow-clip rounded-[10px] border bg-card">
          <ul className={cn("divide-y divide-border/60", expanded && "max-h-80 overflow-y-auto")}>
            {shown.map((task) => (
              <SlipRow key={task.id} task={task} asOfMs={asOfMs} showTemplate onOpen={onOpenTask} />
            ))}
          </ul>
          {more && (
            <button type="button" onClick={() => setExpanded(true)} className="block w-full border-t px-3 py-2 text-start text-[11.5px] text-muted-foreground hover:text-foreground">
              {t("showAll", { count })}
            </button>
          )}
          {expanded && list.hasMore && (
            <Button type="button" variant="ghost" size="sm" className="h-8 w-full justify-start rounded-none border-t px-3 text-xs" disabled={list.loadingMore} onClick={() => void list.loadMore()}>
              {t("loadMore")}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

export function StoreBody({ view, ctx, onOpenTask }: { view: StoreViewState; ctx: ReviewContext; onOpenTask: (task: OversightTask) => void }) {
  const t = useTranslations("perfectDayReview.store");
  const counts = useMemo(() => storeScopeCounts(ctx.counts, view.store, view.template), [ctx.counts, view.store, view.template]);
  // One request covers the range and the seven days the marks of each group need.
  const slipQuery = useMemo<OversightTasksQuery>(() => {
    const templates = view.template !== null ? [view.template] : ctx.templates;
    const marksFrom = markWindow(ctx.range).from;
    return {
      stores: [view.store],
      from: marksFrom < ctx.range.from ? marksFrom : ctx.range.from,
      to: ctx.range.to,
      templates: templates.length > 0 ? templates : undefined,
      all: ctx.all,
      outcomes: [...SLIP_OUTCOMES],
    };
  }, [view.store, view.template, ctx.range, ctx.templates, ctx.all]);
  const finishedQuery = useMemo<OversightTasksQuery>(
    () => ({ ...slipQuery, from: ctx.range.from, outcomes: [...FINISHED_OUTCOMES] }),
    [slipQuery, ctx.range.from],
  );
  const slips = useOversightTasks(slipQuery, true);
  const groups = useMemo(() => groupTasks(slips.tasks, ctx.range, ctx.asOfMs, ctx.today), [slips.tasks, ctx.range, ctx.asOfMs, ctx.today]);
  const pending = slips.loading || slips.loadingMore || slips.hasMore;

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <h4 className={LABEL}>{t("wrongByTask")}</h4>
        {slips.loading && <GroupsSkeleton />}
        {!slips.loading && slips.error && <ReviewError onRetry={slips.reload} />}
        {!slips.loading && !slips.error && groups.length === 0 && !pending && (
          <ReviewEmpty icon={CalendarX2} title={t("empty", { n: counts.on_time })} />
        )}
        {!slips.loading && !slips.error && (
          <div className="space-y-3">
            {groups.map((group) => (
              <SlipGroup key={group.templateId} group={group} asOfMs={ctx.asOfMs} onOpenTask={onOpenTask} />
            ))}
            {pending && <Skeleton className="h-3 w-28" aria-hidden="true" />}
          </div>
        )}
      </section>
      <Finished query={finishedQuery} count={counts.on_time} asOfMs={ctx.asOfMs} onOpenTask={onOpenTask} />
      <p className="flex items-start gap-2 rounded-lg border border-dashed px-2.5 py-2 text-[11.5px] text-muted-foreground">
        <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        {t("cleaningNotice")}
      </p>
    </div>
  );
}

/* ── Template: its stores, worst first ───────────────────────────────────── */

function useTemplateCounts(view: TemplateViewState, ctx: ReviewContext): { counts: OutcomeCounts; previous: OutcomeCounts | null } {
  const { counts: all, previous: before } = ctx;
  return useMemo(() => {
    const total = (source: typeof all) => sumCounts(source.by_store_template.filter((r) => r.template_id === view.templateId));
    const previous = before ? total(before) : null;
    return { counts: total(all), previous: previous && previous.total > 0 ? previous : null };
  }, [all, before, view.templateId]);
}

/** "18 of 24 on time · ▼6 pts". */
function OnTimeLine({ counts, previous }: { counts: OutcomeCounts; previous: OutcomeCounts | null }) {
  const t = useTranslations("perfectDayReview.store");
  if (judged(counts) === 0) return null;
  return (
    <p className="text-sm text-muted-foreground">
      {t("onTimeOf", { onTime: counts.on_time, total: judged(counts) })}
      {previous && <span> · </span>}
      <Delta points={deltaPoints(counts, previous)} withUnit />
    </p>
  );
}

export function TemplateHeading({ view, ctx }: { view: TemplateViewState; ctx: ReviewContext }) {
  const { counts, previous } = useTemplateCounts(view, ctx);
  return (
    <div className="space-y-0.5 pe-8">
      <SheetTitle className="text-base">
        {view.name} · {ctx.period.title}
      </SheetTitle>
      <OnTimeLine counts={counts} previous={previous} />
    </div>
  );
}

export function TemplateBody({ view, ctx, onPush }: { view: TemplateViewState; ctx: ReviewContext; onPush: (view: ReviewView) => void }) {
  const t = useTranslations("perfectDayReview");
  const rows = useMemo(() => templateStores(ctx.counts, ctx.previous, view.templateId), [ctx.counts, ctx.previous, view.templateId]);
  return (
    <ul className="divide-y divide-border/60">
      {rows.map((row) => (
        <li key={row.store}>
          <button
            type="button"
            onClick={() => onPush({ kind: "store", store: row.store, name: row.name, template: view.templateId })}
            className="flex w-full items-center gap-3 px-1 py-2.5 text-start hover:bg-muted/60"
          >
            <span className="min-w-0 flex-1 truncate text-sm">
              <span className="font-medium">{row.store}</span> {row.name && <span className="text-muted-foreground">{row.name}</span>}
            </span>
            <span className="shrink-0 text-xs tabular-nums">
              {percentText(onTimePercent(row.counts))} <Delta points={deltaPoints(row.counts, row.previous)} />
            </span>
            <span className={cn("w-20 shrink-0 text-end text-xs tabular-nums", row.counts.overdue > 0 ? TONE_TEXT.bad : "text-muted-foreground")}>
              {t("chip.overdue", { n: row.counts.overdue })}
            </span>
            <span className={cn("w-16 shrink-0 text-end text-xs tabular-nums", row.counts.missed > 0 ? TONE_TEXT.bad : "text-muted-foreground")}>
              {t("chip.missed", { n: row.counts.missed })}
            </span>
            <span className={cn("w-16 shrink-0 text-end text-xs tabular-nums", row.counts.late_done > 0 ? TONE_TEXT.warn : "text-muted-foreground")}>
              {t("chip.late", { n: row.counts.late_done })}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
