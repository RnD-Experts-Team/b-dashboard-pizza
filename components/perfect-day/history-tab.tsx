"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useTaskHistory } from "@/lib/hooks/use-task-history";
import {
  areasOf,
  countOutcomes,
  groupByDay,
  hasFilters,
  matchesScope,
  matchesStatus,
  NO_FILTERS,
  orderedRange,
  previousRange,
  rangeDays,
  statusCounts,
  toItems,
  worstTasks,
  type HistoryFilters,
} from "@/lib/perfect-day/history";
import { cn } from "@/lib/utils";
import { DayCard, dayAnchor } from "./history/day-card";
import { DetailPane, PaneHint } from "./history/detail-pane";
import { HistoryFiltersRow } from "./history/filters";
import { EmptyRange, HistoryError, HistorySkeleton, NoMatch } from "./history/states";
import { HistorySummary } from "./history/summary";
import { useHistoryUrl } from "./history/use-history-url";
import { useNow } from "./history/use-now";
import { usePaneFit } from "./history/use-pane-fit";

/** The day a jump from the summary lights up lasts this long. */
const FLASH_MS = 1_200;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * History tab: how the chosen days went (four figures against the days before, one bar per day),
 * then every task grouped by day, newest first. A click opens the task read only in the pane on the right.
 * The range and the open task live in the URL (`from`, `to`, `task`).
 */
export function HistoryTab({ store }: { store: string }) {
  const tArea = useTranslations("perfectDayAdmin.category");
  const url = useHistoryUrl();
  const { from, to } = orderedRange(url.from, url.to);
  const before = useMemo(() => previousRange({ from, to }), [from, to]);
  const days = useMemo(() => rangeDays({ from, to }), [from, to]);
  const history = useTaskHistory(store, from, to);
  const previous = useTaskHistory(store, before.from, before.to);
  const nowMs = useNow();

  const [filters, setFilters] = useState<HistoryFilters>(NO_FILTERS);
  const [flashDay, setFlashDay] = useState<string | null>(null);
  const [paneEl, setPaneEl] = useState<HTMLDivElement | null>(null);
  const paneMaxHeight = usePaneFit(paneEl);

  const items = useMemo(() => toItems(history.tasks, nowMs), [history.tasks, nowMs]);
  // The summary follows the area, the task and the search, never the status chip: the chips are how you look at it.
  const previousCounts = useMemo(() => {
    const usable = !previous.loading && !previous.error && previous.tasks.length > 0;
    return usable ? countOutcomes(toItems(previous.tasks, nowMs).filter((item) => matchesScope(item, filters))) : null;
  }, [previous.loading, previous.error, previous.tasks, nowMs, filters]);

  const scoped = useMemo(() => items.filter((item) => matchesScope(item, filters)), [items, filters]);
  const groups = useMemo(() => groupByDay(scoped.filter((item) => matchesStatus(item, filters.status)), scoped), [scoped, filters.status]);
  const counts = useMemo(() => statusCounts(scoped), [scoped]);
  const areas = useMemo(() => areasOf(items), [items]);
  // The worst tasks ignore the one-task filter, so another can be picked while one is on.
  const worst = useMemo(() => worstTasks(items.filter((item) => matchesScope(item, { ...filters, templateId: null }))), [items, filters]);
  const jumpable = useMemo(() => new Set(groups.map((group) => group.date)), [groups]);
  const taskName = useMemo(() => items.find((item) => item.task.template.id === filters.templateId)?.task.template.name ?? null, [items, filters.templateId]);

  useEffect(() => {
    if (!flashDay) return undefined;
    const timer = window.setTimeout(() => setFlashDay(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flashDay]);

  const jump = useCallback((date: string) => {
    const card = document.getElementById(dayAnchor(date));
    if (!card) return;
    card.scrollIntoView({ behavior: window.matchMedia(REDUCED_MOTION_QUERY).matches ? "auto" : "smooth", block: "start" });
    setFlashDay(date);
  }, []);

  const { taskId, setTask } = url;
  // The open task belongs to one store: another store has no such task, so switching stores closes it.
  const storeRef = useRef(store);
  useEffect(() => {
    if (storeRef.current === store) return;
    storeRef.current = store;
    setTask(null);
  }, [store, setTask]);
  const toggleTask = useCallback((id: number) => setTask(id === taskId ? null : id), [setTask, taskId]);
  const clearFilters = () => setFilters(NO_FILTERS);

  const body = () => {
    if (history.loading) return <HistorySkeleton />;
    if (history.error) return <HistoryError message={history.error.message} onRetry={history.reload} />;
    if (history.tasks.length === 0) return <EmptyRange />;
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,28.75rem)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <HistorySummary items={scoped} range={{ from, to }} before={before} days={days} previous={previousCounts} previousLoading={previous.loading} jumpable={jumpable} onJump={jump} />
          {groups.length === 0 && hasFilters(filters) && <NoMatch onClear={clearFilters} />}
          {groups.map((group) => (
            <DayCard key={group.date} day={group} selectedId={taskId} flash={flashDay === group.date} areaName={tArea} onSelect={toggleTask} />
          ))}
        </div>
        <div
          ref={setPaneEl}
          style={{ maxHeight: paneMaxHeight }}
          className={cn("min-w-0 lg:sticky lg:top-2 lg:self-start lg:overflow-y-auto", taskId === null ? "max-lg:hidden" : "max-lg:order-first")}
        >
          {taskId === null ? (
            <PaneHint worst={worst} onPick={(templateId) => setFilters({ ...filters, templateId })} />
          ) : (
            <DetailPane key={taskId} store={store} id={taskId} nowMs={nowMs} onClose={() => setTask(null)} onOpen={setTask} />
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <HistoryFiltersRow from={from} to={to} onRange={url.setRange} filters={filters} onFilters={setFilters} counts={counts} areas={areas} taskName={taskName} />
      {body()}
    </div>
  );
}
