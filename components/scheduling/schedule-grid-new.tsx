"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Plus,
  AlertTriangle,
  User,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./delayed-tooltip";
import { cn } from "@/lib/utils";
import { calcHours, formatTime } from "@/lib/scheduling/constants";
import { todayIndexIn } from "@/lib/scheduling/week";
import {
  businessMinutes,
  nextSort,
  sortDirFor,
  sortRoster,
  type RosterSort,
  type RosterSortKey,
} from "@/lib/scheduling/roster-sort";
import { EmployeeSyncBadge } from "./employee-sync-notice";
import { EmployeeSkillsChip } from "./employee-skills-summary";
import type { Skill, SkillsOverviewEmployee } from "@/types/skills.types";
import { DraftShiftCard } from "./draft-shift-card";
import type { DraftShift } from "@/lib/scheduling/draft.store";

/** Stable empty array — a fresh `[]` each render would invalidate the memos. */
const NO_DRAFTS: DraftShift[] = [];
import {
  actualForPlanned,
  groupClockInsByPlan,
  worksDuringHour,
} from "@/lib/scheduling/utils";
import {
  blockReasonFor as describeBlock,
  checkDropTarget,
  type DropTargetCheck,
  type ShiftDragSource,
  type ShiftDropTarget,
} from "@/lib/scheduling/shift-drag";
import {
  DragDropCell,
  DraggableShift,
  ShiftDragProvider,
} from "./shift-drag-dnd";
import { ShiftCard } from "./shift-card";
import { ActualShiftCard } from "./actual-shift-card";
import { TimeclockReviewCard } from "./timeclock-review-card";
import { pendingActualKey, pendingShiftKey } from "./shift-pending";
import { ComparisonShiftCard } from "./comparison-shift-card";
import { EmployeeProfileDialog } from "./employee-profile-dialog";
import { PlanRow } from "./day-plan-cell";
import type { WeekPlan } from "@/lib/scheduling/day-plan";
import type {
  ScheduleEmployee,
  Shift,
  WeekInfo,
  AvailabilityRule,
  TimeOffEntry,
  ActualShift,
  ScheduleMode,
} from "@/types/scheduling.types";

export interface ScheduleGridProps {
  employees: ScheduleEmployee[];
  shifts: Shift[];
  week: WeekInfo;
  /** Whether the week has a publish; shift cards only flag unpublished changes after one. */
  weekPublished?: boolean;
  conflictIds: Set<string>;
  overtimeEmpIds: Set<string>;
  overtimeThreshold: number;
  availability: AvailabilityRule[];
  timeOff: TimeOffEntry[];
  onAddShift: (employeeId: string, dayIndex: number) => void;
  onEditShift: (shift: Shift) => void;
  onDeleteShift: (shiftId: string) => void;
  onEmployeeClick?: (employee: ScheduleEmployee) => void;
  /** When true, hides hours column, daily-totals row, time-off & availability blocks (employee-facing screenshot) */
  employeeView?: boolean;
  /** Planned vs actual toggle state — defaults to "planned" when omitted */
  scheduleMode?: ScheduleMode;
  /** When true, renders the side-by-side planned/actual diff view instead of scheduleMode */
  comparisonMode?: boolean;
  /** This week's actual-schedule entries */
  actualShifts?: ActualShift[];
  /** Reviewed-only merged shifts, used for hours/totals when not in pure planned mode */
  displayShifts?: Shift[];
  onConfirmActual?: (plannedShift: Shift) => void;
  /** Accept an unlinked clock-in as the actual for its planned shift. */
  onAgreeClockIn?: (plannedShift: Shift, clockIn: ActualShift) => void;
  /** Accept a record as reviewed without changing it. */
  onMarkReviewed?: (actual: ActualShift) => void;
  /**
   * Show only what the server flagged as warranting a look. Actual view only.
   *
   * The week's other two filters are applied by the SERVER, which narrows the
   * roster and the shifts together. This one cannot be — `needs_attention` is
   * per shift, not per person — so it has to drop the emptied rows itself or
   * the grid fills with employees who have nothing in them.
   */
  attentionOnly?: boolean;
  /** Open the split/merge dialog for a recorded shift. */
  onAdjustActual?: (actual: ActualShift) => void;
  /**
   * Namespaced ids with an action in flight. A set rather than a single id
   * because a grouped card covers a plan AND its punches at once.
   */
  pendingIds?: ReadonlySet<string>;
  onEditActual?: (plannedShift: Shift | undefined, actual: ActualShift | undefined) => void;
  onDeleteActual?: (actual: ActualShift) => void;
  onAddCoverage?: (employeeId: string, dayIndex: number) => void;
  /** Unsaved shifts, rendered alongside the saved ones in planned mode. */
  draftShifts?: DraftShift[];
  onEditDraft?: (draft: DraftShift) => void;
  onDeleteDraft?: (draftId: string) => void;
  /**
   * A shift was dragged onto another cell. Planned view only; the caller moves
   * it, or copies it when `copy` is true (Ctrl/⌘ held at the drop). `check` says
   * whether the target person can take it: fine, blocked (warn, still do it) or
   * not yet set up (refuse).
   */
  onDropShift?: (
    source: ShiftDragSource,
    target: ShiftDropTarget,
    check: DropTargetCheck,
    copy: boolean,
  ) => void;
  /**
   * Past weeks against the plan being built, shown as a row under the day
   * headers. Planned view only; never in the employee-facing image.
   */
  weekPlan?: WeekPlan | null;
  weekPlanLoading?: boolean;
  /**
   * Skill ratings by employee id, when the viewer may read them. Shown as a
   * chip by the name; never in the employee-facing image.
   */
  skillsByEmployee?: Map<string, SkillsOverviewEmployee>;
  skills?: Skill[];
  /**
   * The row order, when the page owns it (so the colored screenshot can follow
   * it). Left out, the grid keeps its own.
   */
  sort?: RosterSort;
  onSortChange?: (sort: RosterSort) => void;
  /**
   * "focus" is the full-screen planning view: a fixed table at full width so
   * the seven days fit a laptop without sideways scrolling, a header that sticks
   * to the overlay's own scroller, and day headers that SELECT a day (sorting by
   * a day moves to a small arrow). "default" is the page as it has always been.
   */
  layout?: "default" | "focus";
  /** The day the full-screen view's panel shows; its column is tinted. */
  selectedDay?: number | null;
  onSelectDay?: (dayIndex: number) => void;
  /**
   * Hours lit in the full-screen day chart (a hovered hour, a gap such as
   * "Short 2 · 5–7 PM", or a legend status): shifts in the selected day's column
   * that work in none of them fade, so the eye finds who is on then.
   */
  focusHours?: number[] | null;
}

/**
 * The compact day-state pill: time off, all-day unavailable, or a partial block.
 *
 * All three were previously styled differently — two tall bordered boxes with
 * centred icons, and one small one-line pill for partial blocks. Size ended up
 * carrying meaning it was never meant to: a fully blocked day looked far more
 * serious than a partially blocked one purely because its box was bigger, and
 * the two tall boxes ate most of a cell that also has to hold shift cards. They
 * are the same class of information, so they share one shape and one muted
 * treatment, with the detail moved into the tooltip.
 *
 * The leave variant used to be purple. The label already reads "Vacation" or
 * "PTO", so the colour repeated what the words said while adding a sixth hue to
 * a grid that had too many — none of these states is a problem to be flagged,
 * they are just facts about the day.
 */
function DayBlockPill({
  label,
  title,
  detail,
}: {
  label: string;
  title: string;
  detail?: string | null;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="rounded bg-muted px-1 py-0.5 text-center">
          <p className="truncate text-[9px] font-medium leading-tight text-muted-foreground">
            {label}
          </p>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        <p className="font-semibold">{title}</p>
        {detail && <p>{detail}</p>}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * `ScheduleEmployee.avatar` has always held initials, and this grid never
 * imported `AvatarImage` — so a profile picture has never rendered here at all.
 * Treat the field as an image only when it looks like one, so photos work if
 * the API starts sending URLs and the neutral icon shows otherwise.
 */
function avatarImageUrl(avatar: string | undefined): string | undefined {
  if (!avatar) return undefined;
  return /^(https?:\/\/|\/)/.test(avatar) ? avatar : undefined;
}

/**
 * A column header that sorts the rows. The arrow says which way; a faint
 * double arrow on hover says it can. Arrows are left out of every screenshot.
 */
function SortButton({
  dir,
  title,
  onClick,
  stacked,
  alwaysShow,
  iconClassName,
  className,
  children,
}: {
  dir: "asc" | "desc" | null;
  title: string;
  onClick: () => void;
  /** Keep a faint arrow visible at rest (for an arrow-only button). */
  alwaysShow?: boolean;
  iconClassName?: string;
  /** Day headers stack day over date; the arrow then sits in the corner so the header keeps its height. */
  stacked?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const Icon = dir === "asc" ? ArrowUp : dir === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "group/sort relative inline-flex items-center gap-1 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      {children}
      <Icon
        aria-hidden
        data-screenshot-ignore="true"
        className={cn(
          "h-3 w-3 shrink-0 transition-opacity",
          stacked && "absolute -end-3.5 top-0",
          dir
            ? "text-primary opacity-100"
            : cn(
                "text-muted-foreground group-hover/sort:opacity-80 group-focus-visible/sort:opacity-80",
                alwaysShow ? "opacity-50" : "opacity-0",
              ),
          iconClassName,
        )}
      />
    </button>
  );
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

export function ScheduleGrid({
  employees,
  shifts,
  week,
  weekPublished = true,
  conflictIds,
  overtimeEmpIds,
  overtimeThreshold,
  availability,
  timeOff,
  onAddShift,
  onEditShift,
  onDeleteShift,
  onEmployeeClick,
  employeeView,
  scheduleMode = "planned",
  comparisonMode = false,
  actualShifts = [],
  displayShifts,
  onConfirmActual,
  onAgreeClockIn,
  onMarkReviewed,
  attentionOnly,
  onAdjustActual,
  pendingIds,
  onEditActual,
  onDeleteActual,
  onAddCoverage,
  draftShifts = [],
  onEditDraft,
  onDeleteDraft,
  onDropShift,
  weekPlan,
  weekPlanLoading,
  skillsByEmployee,
  skills = [],
  sort: sortProp,
  onSortChange,
  layout = "default",
  selectedDay = null,
  onSelectDay,
  focusHours = null,
}: ScheduleGridProps) {
  const isFocus = layout === "focus";
  const [profileEmp, setProfileEmp] = useState<ScheduleEmployee | null>(null);
  const isActualMode = scheduleMode === "actual" && !comparisonMode;
  const attentionFilterOn = isActualMode && !!attentionOnly;
  const effectiveShifts = displayShifts ?? shifts;

  /**
   * Drafts are a PLANNED-schedule concept: they are unsaved additions to the
   * plan and they save through the bulk create-shifts endpoint, which only
   * creates planned shifts. They mean nothing in Actual (what really happened)
   * or Compare (plan against reality).
   *
   * Gated once here rather than at each consumer. The previous shape gated the
   * cards but not the three totals, so Actual mode drew no draft cards while
   * still counting them in the Hours column and Daily Totals — and disagreeing
   * with the summary cards above the grid, which did exclude them.
   */
  const isPlannedMode = !isActualMode && !comparisonMode;
  const effectiveDrafts = isPlannedMode ? draftShifts : NO_DRAFTS;

  // Group shifts by employee + day for O(1) lookup
  const shiftMap = useMemo(() => {
    const map: Record<string, Shift[]> = {};
    for (const s of shifts) {
      const key = `${s.employeeId}-${s.dayIndex}`;
      if (!map[key]) map[key] = [];
      map[key].push(s);
    }
    return map;
  }, [shifts]);

  // Group drafts by employee + day, same key shape as shiftMap
  const draftMap = useMemo(() => {
    const map: Record<string, DraftShift[]> = {};
    for (const d of effectiveDrafts) {
      const key = `${d.employeeId}-${d.dayIndex}`;
      if (!map[key]) map[key] = [];
      map[key].push(d);
    }
    return map;
  }, [effectiveDrafts]);

  // Group standalone "added" actual shifts (ad-hoc coverage) by employee + day
  const addedActualMap = useMemo(() => {
    const map: Record<string, ActualShift[]> = {};
    for (const a of actualShifts) {
      // Not linked to a plan = ad-hoc coverage, which is exactly what belongs
      // in a cell on its own. `timeVariance: "unplanned"` restates this, but
      // the link is the field that decides where the card goes.
      if (a.plannedShiftId) continue;
      const key = `${a.employeeId}-${a.dayIndex}`;
      if (!map[key]) map[key] = [];
      map[key].push(a);
    }
    return map;
  }, [actualShifts]);

  /**
   * The rows the filter leaves standing.
   *
   * An employee stays only if something of theirs is flagged. Applied to the
   * ROW list rather than inside the cells so the grid never shows a name with
   * seven empty days under it — which is what the server-side search and
   * department filters avoid by narrowing the roster with the shifts.
   */
  const attentionEmployeeIds = useMemo(() => {
    if (!attentionFilterOn) return null;
    return new Set(
      actualShifts.filter((a) => a.needsAttention).map((a) => a.employeeId),
    );
  }, [attentionFilterOn, actualShifts]);

  const visibleEmployees = useMemo(
    () =>
      attentionEmployeeIds
        ? employees.filter((e) => attentionEmployeeIds.has(e.id))
        : employees,
    [employees, attentionEmployeeIds],
  );

  /**
   * Drafts are counted in every total below.
   *
   * The summary cards above the grid already include them, so leaving them out
   * here would make the Hours column and the Daily Totals row disagree with the
   * headline figures — which reads as a bug rather than a distinction. Draft
   * hours come from `calcHours` because an unsaved shift has no server-computed
   * duration yet, and nothing payroll-facing depends on them until it is saved.
   */
  // Per-employee weekly hours
  const hoursMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of effectiveShifts) {
      map[s.employeeId] = (map[s.employeeId] ?? 0) + s.durationMinutes / 60;
    }
    for (const d of effectiveDrafts) {
      map[d.employeeId] =
        (map[d.employeeId] ?? 0) + calcHours(d.startTime, d.endTime);
    }
    return map;
  }, [effectiveShifts, effectiveDrafts]);

  // Per-employee shift counts
  const shiftCountMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of effectiveShifts) {
      map[s.employeeId] = (map[s.employeeId] ?? 0) + 1;
    }
    for (const d of effectiveDrafts) {
      map[d.employeeId] = (map[d.employeeId] ?? 0) + 1;
    }
    return map;
  }, [effectiveShifts, effectiveDrafts]);

  /**
   * Sorting by a column header: a day = who comes in first that day, Hours =
   * most or least, Employee = A–Z. Reads the same shifts as the cells and the
   * Hours column of the view on screen, so the order always matches them.
   */
  const [ownSort, setOwnSort] = useState<RosterSort>(null);
  const sort = sortProp !== undefined ? sortProp : ownSort;
  const toggleSort = (key: RosterSortKey) => {
    const next = nextSort(sort, key);
    if (onSortChange) onSortChange(next);
    else setOwnSort(next);
  };

  const startMap = useMemo(() => {
    const map: Record<string, number> = {};
    const add = (employeeId: string, dayIndex: number, start: string) => {
      const key = `${employeeId}-${dayIndex}`;
      const m = businessMinutes(start);
      if (map[key] === undefined || m < map[key]) map[key] = m;
    };
    for (const s of effectiveShifts) add(s.employeeId, s.dayIndex, s.startTime);
    for (const d of effectiveDrafts) add(d.employeeId, d.dayIndex, d.startTime);
    return map;
  }, [effectiveShifts, effectiveDrafts]);

  const sortedEmployees = useMemo(
    () =>
      sortRoster(visibleEmployees, sort, {
        startOn: (id, day) => startMap[`${id}-${day}`] ?? null,
        hours: hoursMap,
      }),
    [visibleEmployees, sort, startMap, hoursMap],
  );

  // Today highlight — fullDates are ISO strings, so this is a plain lookup
  const todayIndex = useMemo(() => todayIndexIn(week), [week]);

  // Per-day totals
  const dayTotals = useMemo(() => {
    const totals: { hours: number; shifts: number }[] = Array.from({ length: 7 }, () => ({
      hours: 0,
      shifts: 0,
    }));
    for (const d of effectiveDrafts) {
      if (d.dayIndex >= 0 && d.dayIndex < 7) {
        totals[d.dayIndex].hours += calcHours(d.startTime, d.endTime);
        totals[d.dayIndex].shifts += 1;
      }
    }
    for (const s of effectiveShifts) {
      if (s.dayIndex >= 0 && s.dayIndex < 7) {
        totals[s.dayIndex].hours += s.durationMinutes / 60;
        totals[s.dayIndex].shifts += 1;
      }
    }
    return totals;
  }, [effectiveShifts, effectiveDrafts]);

  const showPlanRow =
    isPlannedMode && !employeeView && (!!weekPlan || !!weekPlanLoading);

  /**
   * Shifts can be dragged (to move them, or to copy them with Ctrl/⌘) in the
   * planned view only: both end in unsaved changes, which Actual and Compare have
   * no place for. Switched off for the staff-facing image too, so nothing of the
   * gesture can reach the PNG.
   */
  const dragEnabled = isPlannedMode && !employeeView && !!onDropShift;

  /** Faded while hours of its day are lit in the chart and it works in none of them. */
  const dimFor = (dayIdx: number, start: string, end: string) =>
    isFocus &&
    focusHours !== null &&
    focusHours.length > 0 &&
    selectedDay === dayIdx &&
    !focusHours.some((hour) => worksDuringHour(start, end, hour))
      ? "opacity-30"
      : undefined;

  const handleDrop = (
    source: ShiftDragSource,
    target: ShiftDropTarget,
    copy: boolean,
  ) => {
    const emp = employees.find((e) => e.id === target.employeeId);
    if (!emp || !onDropShift) return;
    onDropShift(
      source,
      target,
      checkDropTarget(
        emp,
        target.dayIndex,
        source.startTime,
        source.endTime,
        availability,
        timeOff,
      ),
      copy,
    );
  };

  return (
    // Outside the table on purpose: the drag context renders <div>s beside its
    // children, which have no place inside a <table>.
    <ShiftDragProvider onDrop={handleDrop}>
    {/*
      In the full-screen view the box CLIPS rather than hides overflow: `hidden`
      would make it a scroll container, and the sticky header would stick to it
      instead of to the overlay's scroller.
    */}
    <div
      className={cn(
        "rounded-lg border bg-card",
        isFocus ? "overflow-clip" : "overflow-hidden",
      )}
    >
      {/*
        Scrolls both ways, so the day headers (and the plan row under them) stay
        pinned while the roster scrolls: checking a day never means scrolling
        back up. Held to the viewport so the grid fills the screen once it is
        reached. The employee-facing image is left unbounded; the capture helper
        unclips the manager's own screenshot.
      */}
      <div
        className={cn(
          !isFocus && "overflow-auto",
          !isFocus && !employeeView && "max-h-[calc(100dvh-6rem)]",
        )}
      >
        <table
          className={cn(
            "w-full border-collapse",
            // Fixed layout with the insight row: an auto table lets the
            // Employee column swell to its widest content, so the width set on
            // it is ignored. Min width = employee + hours + 7 day columns.
            isFocus
              ? "table-fixed"
              : showPlanRow
                ? "table-fixed min-w-[calc(7.75rem+3.5rem+7*11rem)] sm:min-w-[calc(11rem+5rem+7*14rem)]"
                : "min-w-200 sm:min-w-225",
          )}
        >
          {/* Header row */}
          <thead
            className={cn(
              !employeeView &&
                "sticky z-30 bg-card shadow-[0_1px_0_0_var(--border)]",
              !employeeView && (isFocus ? "top-14" : "top-0"),
            )}
          >
            <tr className="border-b bg-muted/30">
              {/* Employee column header */}
              <th
                aria-sort={(() => {
                  const d = sortDirFor(sort, { kind: "name" });
                  return d ? ARIA_SORT[d] : "none";
                })()}
                className={cn(
                  "relative left-0 z-20 bg-card border-r px-2 sm:px-3 py-2 sm:py-2.5 text-left",
                  isFocus
                    ? "w-40 xl:w-52"
                    : "md:sticky w-31 min-w-31 sm:w-44 sm:min-w-44",
                )}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-muted/30"
                />
                <SortButton
                  dir={sortDirFor(sort, { kind: "name" })}
                  title="Sort by name"
                  onClick={() => toggleSort({ kind: "name" })}
                >
                  <span className="text-[9px] sm:text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Employee
                  </span>
                </SortButton>
              </th>

              {/* Day columns */}
              {week.dayNamesShort.map((day, i) => {
                const dayDir = sortDirFor(sort, { kind: "day", dayIndex: i });
                return (
                isFocus ? (
                  <th
                    key={day}
                    aria-sort={dayDir ? ARIA_SORT[dayDir] : "none"}
                    className={cn(
                      "relative border-r last:border-r-0 p-0 text-center transition-colors duration-200",
                      selectedDay === i
                        ? "bg-primary text-primary-foreground"
                        : todayIndex === i && "bg-primary/5",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectDay?.(i)}
                      aria-pressed={selectedDay === i}
                      title={`Show ${week.dayNames[i] ?? day} above the schedule`}
                      className={cn(
                        "block w-full px-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                        selectedDay !== i && "hover:bg-muted/60",
                      )}
                    >
                      <span
                        className={cn(
                          "block text-[10px] font-medium uppercase tracking-wider",
                          selectedDay === i ? "opacity-80" : "text-muted-foreground",
                        )}
                      >
                        {day}
                      </span>
                      <span
                        className={cn(
                          "block text-lg font-bold leading-tight",
                          selectedDay !== i && todayIndex === i && "text-primary",
                        )}
                      >
                        {week.dayDates[i] ?? ""}
                      </span>
                      <span
                        className={cn(
                          "block h-3 text-[9px] font-semibold uppercase leading-3 tracking-wider",
                          selectedDay === i ? "opacity-80" : "text-primary",
                        )}
                      >
                        {todayIndex === i ? "Today" : ""}
                      </span>
                    </button>
                    <SortButton
                      dir={dayDir}
                      title={`Sort by who starts first on ${week.dayNames[i] ?? day}`}
                      onClick={() => toggleSort({ kind: "day", dayIndex: i })}
                      alwaysShow
                      className="absolute end-1 top-1 p-0.5"
                      iconClassName={
                        selectedDay === i ? "text-primary-foreground" : undefined
                      }
                    >
                      <span className="sr-only">Sort</span>
                    </SortButton>
                  </th>
                ) : (
                <th
                  key={day}
                  aria-sort={dayDir ? ARIA_SORT[dayDir] : "none"}
                  className={cn(
                    showPlanRow
                      ? "min-w-44 sm:min-w-56"
                      : comparisonMode
                        ? "min-w-32 sm:min-w-40"
                        : "min-w-32 sm:min-w-32.5",
                    "border-r last:border-r-0 px-1 sm:px-2 py-1.5 sm:py-2.5 text-center",
                    todayIndex === i && "bg-primary/5"
                  )}
                >
                  <SortButton
                    dir={dayDir}
                    title={`Sort by who starts first on ${week.dayNames[i] ?? day}`}
                    onClick={() => toggleSort({ kind: "day", dayIndex: i })}
                    stacked
                    className="flex-col gap-0 px-1"
                  >
                  <span className="block text-[9px] sm:text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                    {day}
                  </span>
                  <span
                    className={cn(
                      "block text-sm sm:text-lg font-bold leading-tight mt-0.5",
                      todayIndex === i
                        ? "text-primary"
                        : "text-foreground"
                    )}
                  >
                    {week.dayDates[i] ?? ""}
                  </span>
                  {todayIndex === i && (
                    <span className="mx-auto mt-1 block h-0.5 w-6 rounded-full bg-primary" />
                  )}
                  </SortButton>
                </th>
                )
                );
              })}

              {/* Hours column */}
              {!employeeView && (
              <th
                aria-sort={(() => {
                  const d = sortDirFor(sort, { kind: "hours" });
                  return d ? ARIA_SORT[d] : "none";
                })()}
                className={cn(
                  "px-1 sm:px-2 py-2 sm:py-2.5 text-center",
                  isFocus ? "w-16" : "w-14 min-w-14 sm:w-20 sm:min-w-20",
                )}
              >
                <SortButton
                  dir={sortDirFor(sort, { kind: "hours" })}
                  title="Sort by hours this week"
                  onClick={() => toggleSort({ kind: "hours" })}
                >
                  <span className="text-[9px] sm:text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                    Hours
                  </span>
                </SortButton>
              </th>
              )}
            </tr>

            {/*
              Plan vs usual, one cell under each day: expected sales, hours
              planned of usual, people per hour, and what is still short. Pinned
              with the headers, so it is always one glance up the column.
            */}
            {showPlanRow && (
              <PlanRow plan={weekPlan ?? null} week={week} todayIndex={todayIndex} />
            )}
          </thead>

          {/* Employee rows */}
          <tbody>
            {sortedEmployees.map((emp) => {
              const empHours = hoursMap[emp.id] ?? 0;
              const empShiftCount = shiftCountMap[emp.id] ?? 0;
              const isOvertime = overtimeEmpIds.has(emp.id);
              const empSkills = employeeView ? undefined : skillsByEmployee?.get(emp.id);

              return (
                <tr
                  key={emp.id}
                  className={cn(
                    "border-b last:border-b-0 hover:bg-muted/10 transition-colors",
                    isOvertime && "bg-amber-50/40 dark:bg-amber-950/10"
                  )}
                >
                  {/* Employee info — sticky left */}
                  <td className="md:sticky left-0 z-10 bg-card border-r px-2 sm:px-3 py-1.5 sm:py-2">
                    <div className="flex items-center gap-1.5 sm:gap-2.5">
                      <Avatar className="h-6 w-6 sm:h-8 sm:w-8 shrink-0">
                        <AvatarImage
                          src={avatarImageUrl(emp.avatar)}
                          alt={emp.name}
                          className="object-cover"
                        />
                        <AvatarFallback className="bg-muted text-muted-foreground">
                          <User className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            className="text-[11px] sm:text-sm font-medium leading-tight truncate text-left hover:underline hover:text-primary transition-colors cursor-pointer"
                            onClick={() => {
                              setProfileEmp(emp);
                              onEmployeeClick?.(emp);
                            }}
                          >
                            {emp.name}
                          </button>
                          {!emp.synced && <EmployeeSyncBadge className="shrink-0" />}
                          {empSkills && <EmployeeSkillsChip row={empSkills} skills={skills} />}
                          {isOvertime && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span className="shrink-0 flex items-center gap-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300 cursor-default">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  OT
                                </span>
                              </TooltipTrigger>
                              <TooltipContent side="right" className="text-xs">
                                {empHours.toFixed(1)}h this week — exceeds {overtimeThreshold}h threshold
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <p className="text-[9px] sm:text-[11px] text-muted-foreground truncate">
                          {emp.role}
                        </p>
                      </div>
                    </div>
                  </td>

                  {/* Day cells */}
                  {week.dayNamesShort.map((_, dayIdx) => {
                    const key = `${emp.id}-${dayIdx}`;
                    const isPendingShift = (id: string) =>
                      pendingIds?.has(pendingShiftKey(id)) ?? false;
                    const isPendingActual = (id: string) =>
                      pendingIds?.has(pendingActualKey(id)) ?? false;
                    /**
                     * With the filter on, a cell keeps only what is flagged.
                     *
                     * Both halves have to be narrowed, not just the standalone
                     * coverage: a planned shift earns its place in the filtered
                     * view through the actual linked to it, so a plan whose
                     * record is clean drops out with everything else.
                     */
                    const allCellShifts = shiftMap[key] ?? [];
                    const cellShifts = attentionFilterOn
                      ? allCellShifts.filter((sh) =>
                          actualShifts.some(
                            (a) =>
                              a.plannedShiftId === sh.id && a.needsAttention,
                          ),
                        )
                      : allCellShifts;
                    const allCellAddedActuals = addedActualMap[key] ?? [];
                    const cellAddedActuals = attentionFilterOn
                      ? allCellAddedActuals.filter((a) => a.needsAttention)
                      : allCellAddedActuals;
                    const cellDrafts = draftMap[key] ?? [];
                    const cellActualCount = actualShifts.filter(
                      (a) => a.employeeId === emp.id && a.dayIndex === dayIdx,
                    ).length;
                    const empTimeOff = timeOff.find(
                      (t) => t.employeeId === emp.id && t.dayIndex === dayIdx
                    );
                    const empUnavailable = availability.filter(
                      (r) => r.employeeId === emp.id && r.dayIndex === dayIdx
                    );
                    const isFullDayBlocked =
                      !!empTimeOff || empUnavailable.some((r) => r.allDay);

                    /**
                     * Why a specific shift clashes, or null.
                     *
                     * Computed PER SHIFT rather than per cell so a partial block
                     * ("not before 17:00") only marks the shifts that actually
                     * overlap it, instead of every card in the day.
                     */
                    const blockReasonFor = (
                      startTime: string,
                      endTime: string,
                    ): string | null =>
                      employeeView
                        ? null
                        : describeBlock(
                            emp,
                            dayIdx,
                            startTime,
                            endTime,
                            availability,
                            timeOff,
                          );

                    return (
                      <DragDropCell
                        key={dayIdx}
                        employeeId={emp.id}
                        dayIndex={dayIdx}
                        enabled={dragEnabled}
                        check={(src) =>
                          checkDropTarget(
                            emp,
                            dayIdx,
                            src.startTime,
                            src.endTime,
                            availability,
                            timeOff,
                          )
                        }
                        className={cn(
                          "border-r last:border-r-0 px-1 sm:px-1.5 py-1 sm:py-1.5 align-top min-h-15",
                          todayIndex === dayIdx && "bg-primary/2",
                          isFocus && selectedDay === dayIdx && "bg-primary/[0.06]",
                          isFullDayBlocked && "bg-slate-100/60 dark:bg-slate-900/20"
                        )}
                      >
                        <div className="flex flex-col gap-0.5 sm:gap-1 min-h-13">
                          {/* Day state — one shape for all three, see DayBlockPill */}
                          {empTimeOff && !employeeView && (
                            <DayBlockPill
                              label={empTimeOff.label}
                              title={empTimeOff.label}
                              detail={`${emp.name} is off this day`}
                            />
                          )}

                          {!empTimeOff &&
                            !employeeView &&
                            empUnavailable.some((r) => r.allDay) && (
                              <DayBlockPill
                                label="Unavailable"
                                title="Unavailable all day"
                                detail={
                                  empUnavailable.find((r) => r.allDay)?.reason ||
                                  `${emp.name} is marked unavailable this day`
                                }
                              />
                            )}

                          {!empTimeOff &&
                            !employeeView &&
                            !empUnavailable.some((r) => r.allDay) &&
                            empUnavailable.length > 0 && (
                              <DayBlockPill
                                label="Partial block"
                                title="Partially unavailable"
                                detail={empUnavailable
                                  .map((r) =>
                                    [
                                      r.startTime && r.endTime
                                        ? `${formatTime(r.startTime)} – ${formatTime(r.endTime)}`
                                        : null,
                                      r.reason || null,
                                    ]
                                      .filter(Boolean)
                                      .join(" — "),
                                  )
                                  .filter(Boolean)
                                  .join("; ")}
                              />
                            )}

                          {/*
                            Comparison mode — side-by-side planned/actual diff,
                            ignores day-block gating.

                            Uses the same pairing inference as Actual. Matching
                            on `plannedShiftId` alone is not enough: a clock-in
                            arrives unlinked, so the plan rendered "Not recorded"
                            while its own punch sat beside it as "unplanned" —
                            two cards for one shift, in the view whose entire
                            job is putting plan and reality side by side.
                          */}
                          {comparisonMode && (() => {
                            const { groups, looseShifts, looseActuals } =
                              groupClockInsByPlan(
                                cellShifts,
                                cellAddedActuals,
                                actualShifts,
                              );
                            /**
                             * This card holds ONE actual, so only a single-punch
                             * group can be shown as a pair. A lunch break's two
                             * punches stay separate rather than having one of
                             * them arbitrarily chosen to represent the day.
                             */
                            const paired = groups.filter(
                              (g) => g.clockIns.length === 1,
                            );
                            const pairedIds = new Set(paired.map((g) => g.plannedShift.id));
                            const pairedPunchIds = new Set(
                              paired.map((g) => g.clockIns[0].id),
                            );
                            const restShifts = [
                              ...looseShifts,
                              ...groups
                                .filter((g) => !pairedIds.has(g.plannedShift.id))
                                .map((g) => g.plannedShift),
                            ];
                            const restActuals = [
                              ...looseActuals,
                              ...groups
                                .filter((g) => !pairedIds.has(g.plannedShift.id))
                                .flatMap((g) => g.clockIns),
                            ].filter((a) => !pairedPunchIds.has(a.id));
                            return (
                            <>
                              {paired.map((g) => (
                                <ComparisonShiftCard
                                  key={g.plannedShift.id}
                                  plannedShift={g.plannedShift}
                                  actual={g.clockIns[0]}
                                />
                              ))}
                              {restShifts.map((shift) => (
                                <ComparisonShiftCard
                                  key={shift.id}
                                  plannedShift={shift}
                                  actual={actualForPlanned(shift.id, actualShifts)}
                                />
                              ))}
                              {restActuals.map((a) => (
                                <ComparisonShiftCard key={a.id} actual={a} />
                              ))}
                            </>
                            );
                          })()}

                          {/*
                            Actual mode.

                            Clock-ins arrive unlinked, so pair them with the
                            planned shift first — otherwise the plan and its own
                            punch draw as two unrelated cards. Anything that does
                            not pair falls through to the previous rendering:
                            plans with no punch stay "Pending review" ghosts, and
                            genuine ad-hoc coverage keeps its violet card.
                          */}
                          {isActualMode && (() => {
                            const { groups, looseShifts, looseActuals } =
                              groupClockInsByPlan(
                                cellShifts,
                                cellAddedActuals,
                                actualShifts,
                              );
                            return (
                            <>
                              {groups.map((g) => (
                                <TimeclockReviewCard
                                  key={g.plannedShift.id}
                                  plannedShift={g.plannedShift}
                                  clockIns={g.clockIns}
                                  isPending={
                                    isPendingShift(g.plannedShift.id) ||
                                    g.clockIns.some((c) => isPendingActual(c.id))
                                  }
                                  onAgree={(ps, c) => onAgreeClockIn?.(ps, c)}
                                  onEdit={(s, a) => onEditActual?.(s, a)}
                                  onDelete={(a) => onDeleteActual?.(a)}
                                />
                              ))}
                              {looseShifts.map((shift) => (
                                <ActualShiftCard
                                  key={shift.id}
                                  plannedShift={shift}
                                  actual={actualForPlanned(shift.id, actualShifts)}
                                  isPending={
                                    isPendingShift(shift.id) ||
                                    (actualForPlanned(shift.id, actualShifts)
                                      ? isPendingActual(
                                          actualForPlanned(shift.id, actualShifts)!.id,
                                        )
                                      : false)
                                  }
                                  onConfirm={(s) => onConfirmActual?.(s)}
                                  onEdit={(s, a) => onEditActual?.(s, a)}
                                  onDelete={(a) => onDeleteActual?.(a)}
                                  onMarkReviewed={(a) => onMarkReviewed?.(a)}
                                  onAdjust={(a) => onAdjustActual?.(a)}
                                  hasSameDayActuals={cellActualCount > 1}
                                />
                              ))}
                              {looseActuals.map((a) => (
                                <ActualShiftCard
                                  key={a.id}
                                  actual={a}
                                  onConfirm={() => {}}
                                  onEdit={(s, act) => onEditActual?.(s, act)}
                                  onDelete={(act) => onDeleteActual?.(act)}
                                  isPending={isPendingActual(a.id)}
                                  onMarkReviewed={(act) => onMarkReviewed?.(act)}
                                  onAdjust={(act) => onAdjustActual?.(act)}
                                  hasSameDayActuals={cellActualCount > 1}
                                />
                              ))}
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className={cn(
                                      "h-6 w-full border border-dashed border-transparent text-muted-foreground/40",
                                      // Violet: this button creates added coverage, so it
                                      // previews the accent that coverage will carry.
                                      "hover:border-violet-400/40 hover:text-violet-600 hover:bg-violet-500/5",
                                      "transition-all",
                                      cellShifts.length === 0 &&
                                        cellAddedActuals.length === 0 &&
                                        "mt-2"
                                    )}
                                    onClick={() => onAddCoverage?.(emp.id, dayIdx)}
                                  >
                                    <Plus className="h-3 w-3" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="text-xs">
                                  Add coverage for {emp.name}
                                </TooltipContent>
                              </Tooltip>
                            </>
                            );
                          })()}

                          {/* Planned mode (default) — unchanged existing behavior */}
                          {!comparisonMode && !isActualMode && (
                            <>
                              {cellShifts.map((shift) => (
                                <DraggableShift
                                  key={shift.id}
                                  id={`shift:${shift.id}`}
                                  disabled={
                                    !dragEnabled || isPendingShift(shift.id)
                                  }
                                  className={dimFor(dayIdx, shift.startTime, shift.endTime)}
                                  source={{
                                    startTime: shift.startTime,
                                    endTime: shift.endTime,
                                    label: shift.label,
                                    type: shift.type,
                                    fromEmployeeId: emp.id,
                                    fromDayIndex: dayIdx,
                                    origin: {
                                      kind: "saved",
                                      id: shift.id,
                                      shiftId: shift.shiftId,
                                    },
                                  }}
                                >
                                  <ShiftCard
                                    shift={shift}
                                    hasConflict={conflictIds.has(shift.id)}
                                    isPending={isPendingShift(shift.id)}
                                    weekPublished={weekPublished}
                                    blockedReason={blockReasonFor(
                                      shift.startTime,
                                      shift.endTime,
                                    )}
                                    onEdit={onEditShift}
                                    onDelete={onDeleteShift}
                                    hideLabel={employeeView}
                                    fitTime={isFocus}
                                  />
                                </DraggableShift>
                              ))}

                              {/*
                                Drafts render after the saved cards. Gated on
                                employeeView because that flag is what strips
                                manager-only chrome for the publish/screenshot
                                capture — unsaved shifts must never reach the
                                PNG that gets posted in store.
                              */}
                              {!employeeView &&
                                cellDrafts.map((draft) => (
                                  <DraggableShift
                                    key={draft.draftId}
                                    id={`draft:${draft.draftId}`}
                                    disabled={!dragEnabled}
                                    className={dimFor(dayIdx, draft.startTime, draft.endTime)}
                                    source={{
                                      startTime: draft.startTime,
                                      endTime: draft.endTime,
                                      label: draft.label,
                                      type: draft.type,
                                      fromEmployeeId: emp.id,
                                      fromDayIndex: dayIdx,
                                      origin: {
                                        kind: "draft",
                                        draftId: draft.draftId,
                                      },
                                    }}
                                  >
                                    <DraftShiftCard
                                      draft={draft}
                                      blockedReason={blockReasonFor(
                                        draft.startTime,
                                        draft.endTime,
                                      )}
                                      onEdit={(d) => onEditDraft?.(d)}
                                      onDelete={(id) => onDeleteDraft?.(id)}
                                      fitTime={isFocus}
                                    />
                                  </DraggableShift>
                                ))}

                              {/*
                                Add shift button.
                                Deliberately NOT hidden on a blocked day: a
                                manager must be able to schedule over a block
                                when they know why (someone agreed to cover).
                                The tooltip warns, the add dialog warns again
                                with the reason, and the resulting card is
                                marked — but nothing here refuses.
                              */}
                              {!employeeView && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="block w-full">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={!emp.synced}
                                      className={cn(
                                        "h-6 w-full border border-dashed border-transparent text-muted-foreground/40",
                                        isFullDayBlocked
                                          ? "hover:border-amber-400/50 hover:text-amber-600 hover:bg-amber-500/5"
                                          : "hover:border-primary/30 hover:text-primary hover:bg-primary/5",
                                        "transition-all",
                                        cellShifts.length === 0 &&
                                          cellDrafts.length === 0 &&
                                          !empUnavailable.length &&
                                          "mt-2"
                                      )}
                                      onClick={() => onAddShift(emp.id, dayIdx)}
                                    >
                                      <Plus className="h-3 w-3" />
                                    </Button>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="text-xs">
                                    {!emp.synced ? (
                                      `${emp.name} is still being set up and can't be scheduled yet`
                                    ) : isFullDayBlocked ? (
                                      <>
                                        <p className="font-medium text-amber-600 dark:text-amber-400">
                                          {empTimeOff
                                            ? `${emp.name} is on ${empTimeOff.label} this day`
                                            : `${emp.name} is marked unavailable this day`}
                                        </p>
                                        <p className="opacity-80">
                                          You can still schedule over it.
                                        </p>
                                      </>
                                    ) : (
                                      `Add shift for ${emp.name}`
                                    )}
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </>
                          )}
                        </div>
                      </DragDropCell>
                    );
                  })}

                  {/* Hours total */}
                  {!employeeView && (
                  <td className={cn(
                    "px-2 py-2 text-center",
                    isOvertime && "bg-amber-50/60 dark:bg-amber-950/20"
                  )}>
                    <p className={cn(
                      "text-sm font-semibold",
                      isOvertime && "text-amber-700 dark:text-amber-300"
                    )}>
                      {empHours > 0 ? `${empHours.toFixed(1)}h` : "—"}
                    </p>
                    <p className="text-[10px] text-muted-foreground">
                      {empShiftCount > 0 ? `${empShiftCount} shift${empShiftCount > 1 ? "s" : ""}` : ""}
                    </p>
                    {isOvertime && (
                      <p className="text-[9px] font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                        /{overtimeThreshold}h
                      </p>
                    )}
                  </td>
                  )}
                </tr>
              );
            })}
          </tbody>

          {/* Footer totals row */}
          {!employeeView && (
          <tfoot>
            <tr className="border-t bg-muted/20">
              <td className="relative md:sticky left-0 z-10 bg-card border-r px-2 sm:px-3 py-2">
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 bg-muted/20"
                />
                <span className="relative text-[10px] sm:text-xs font-semibold text-muted-foreground">
                  Daily Totals
                </span>
              </td>
              {week.dayNamesShort.map((_, i) => (
                <td
                  key={i}
                  className={cn(
                    "border-r last:border-r-0 px-1 sm:px-2 py-2 text-center",
                    todayIndex === i && "bg-primary/5"
                  )}
                >
                  <p className="text-[11px] sm:text-xs font-semibold">
                    {dayTotals[i].hours > 0
                      ? `${dayTotals[i].hours.toFixed(1)}h`
                      : "—"}
                  </p>
                  <p className="text-[9px] sm:text-[10px] text-muted-foreground">
                    {dayTotals[i].shifts > 0
                      ? `${dayTotals[i].shifts} shift${dayTotals[i].shifts > 1 ? "s" : ""}`
                      : ""}
                  </p>
                </td>
              ))}
              <td className="px-1 sm:px-2 py-2 text-center">
                <p className="text-[11px] sm:text-xs font-bold">
                  {/* The sum of the day totals beside it, so the two always
                      agree — including unsaved shifts, which a moved shift now
                      is until it is saved. */}
                  {dayTotals.some((d) => d.shifts > 0)
                    ? `${dayTotals.reduce((t, d) => t + d.hours, 0).toFixed(1)}h`
                    : "—"}
                </p>
              </td>
            </tr>
          </tfoot>
          )}
        </table>
      </div>

      <EmployeeProfileDialog
        open={!!profileEmp}
        onOpenChange={(open) => { if (!open) setProfileEmp(null); }}
        employee={profileEmp}
        shifts={shifts}
        availability={availability}
        timeOff={timeOff}
        isOvertime={profileEmp ? overtimeEmpIds.has(profileEmp.id) : false}
        overtimeThreshold={overtimeThreshold}
        skillsRow={profileEmp && !employeeView ? skillsByEmployee?.get(profileEmp.id) ?? null : null}
        skills={skills}
      />
    </div>
    </ShiftDragProvider>
  );
}
