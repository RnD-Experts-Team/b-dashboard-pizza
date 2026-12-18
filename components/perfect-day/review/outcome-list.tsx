"use client";

import { useMemo, useState } from "react";
import { CalendarX2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useOversightTasks } from "@/lib/hooks/use-task-review";
import { GROUP_ROW_LIMIT } from "@/lib/perfect-day/constants";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import { groupByDay, outcomeCountOf } from "@/lib/perfect-day/review";
import type { OutcomeCounts, OversightOutcome, OversightTask, OversightTasksQuery } from "@/types/perfect-day-review.types";
import { DayHeading, FilterChip, GridSkeleton, ReviewEmpty, ReviewError, TONE_TEXT } from "./kit";
import { SlipRow } from "./slip-row";

/* ────────────────────────────────────────────────────────────────────────── */
/*  A person's list (and any list the store view does not group): chips for   */
/*  what to look at over the tasks, by day, 7 rows then "Show all N".         */
/* ────────────────────────────────────────────────────────────────────────── */

const CHIP_ORDER: readonly OversightOutcome[] = ["overdue", "late", "missed", "skipped", "rejected", "waiting", "on_time"];
/** The list opens on everything that needs a look; on time is off until asked for. */
const DEFAULT_OUTCOMES: readonly OversightOutcome[] = ["overdue", "late", "missed", "skipped", "rejected", "waiting"];
const CHIP_KEY: Record<OversightOutcome, string> = {
  overdue: "overdue",
  late: "late",
  missed: "missed",
  skipped: "skipped",
  rejected: "rejected",
  waiting: "waiting",
  on_time: "onTime",
};

interface OutcomeListProps {
  /** Memoised by the caller; the outcomes are added here. */
  query: Omit<OversightTasksQuery, "outcomes">;
  /** The scope's counts: they label the chips. */
  counts: OutcomeCounts;
  /** The server clock (ms) the counts were taken at. */
  asOfMs: number;
  showStore: boolean;
  onOpenTask: (task: OversightTask) => void;
}

export function OutcomeList({ query, counts, asOfMs, showStore, onOpenTask }: OutcomeListProps) {
  const t = useTranslations("perfectDayReview");
  const [active, setActive] = useState<readonly OversightOutcome[]>(DEFAULT_OUTCOMES);
  const [expanded, setExpanded] = useState(false);
  const listQuery = useMemo<OversightTasksQuery>(() => ({ ...query, outcomes: [...active] }), [query, active]);
  const list = useOversightTasks(listQuery);

  const toggle = (outcome: OversightOutcome) => {
    const on = active.includes(outcome);
    // One chip always stays on: an empty filter would fall back to the server's default.
    if (on && active.length === 1) return;
    setActive(CHIP_ORDER.filter((o) => (o === outcome ? !on : active.includes(o))));
    setExpanded(false);
  };

  const shown = expanded ? list.tasks : list.tasks.slice(0, GROUP_ROW_LIMIT);
  const groups = groupByDay(shown);
  const moreToShow = !expanded && list.total > GROUP_ROW_LIMIT;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {CHIP_ORDER.filter((o) => outcomeCountOf(counts, o) > 0 || active.includes(o)).map((outcome) => (
          <FilterChip
            key={outcome}
            active={active.includes(outcome)}
            onClick={() => toggle(outcome)}
            icon={outcome === "overdue" ? STATUS_ICON.late : undefined}
            iconClassName={TONE_TEXT.bad}
          >
            {t(`chip.${CHIP_KEY[outcome]}`, { n: outcomeCountOf(counts, outcome) })}
          </FilterChip>
        ))}
      </div>

      {list.loading && <GridSkeleton rows={3} />}
      {!list.loading && list.error && <ReviewError onRetry={list.reload} />}
      {!list.loading && !list.error && list.tasks.length === 0 && (
        <ReviewEmpty icon={CalendarX2} title={t("store.empty", { n: counts.on_time })} />
      )}
      {!list.loading &&
        !list.error &&
        groups.map((group) => (
          <section key={group.date}>
            <DayHeading date={group.date} />
            <ul>
              {group.items.map((task) => (
                <SlipRow key={task.id} task={task} asOfMs={asOfMs} showStore={showStore} showTemplate onOpen={onOpenTask} />
              ))}
            </ul>
          </section>
        ))}

      {moreToShow && (
        <Button type="button" variant="ghost" size="sm" className="h-8 px-1 text-xs" onClick={() => setExpanded(true)}>
          {t("store.showAll", { count: list.total })}
        </Button>
      )}
      {expanded && list.hasMore && (
        <Button type="button" variant="ghost" size="sm" className="h-8 px-1 text-xs" disabled={list.loadingMore} onClick={() => void list.loadMore()}>
          {t("store.loadMore")}
        </Button>
      )}
    </div>
  );
}
