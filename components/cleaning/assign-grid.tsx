"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { groupByFrequency, type AssignmentDraft } from "@/lib/cleaning/assignments";
import type { AssignedPerson, AssignmentTask } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Tasks down, the store's active employees across — one matrix the planner  */
/*  can read whole. Compact rows, no vertical scroller of its own. Every      */
/*  column is wide enough for a full horizontal name, so a big team scrolls   */
/*  SIDEWAYS with the task column pinned; a small one just fills the width.   */
/*                                                                            */
/*  Calm on purpose: an empty cell is nothing but a click target, a planned   */
/*  one is a solid chip; a suggestion (carried over, not stored yet) is a     */
/*  dashed outline. The plan is advisory — nothing here disables a control.   */
/* ────────────────────────────────────────────────────────────────────────── */

const TASK_COL = 220;
const COUNT_COL = 44;
/** Narrowest an employee column may get before the grid scrolls sideways — wide
 *  enough for a full name on two or three horizontal lines (user-requested
 *  2026-12-14: no rotated names; scroll sideways rather than shorten them). */
const MIN_EMPLOYEE_COL = 96;

interface Props {
  /** The rows to draw (already filtered by frequency). */
  tasks: AssignmentTask[];
  employees: AssignedPerson[];
  draft: AssignmentDraft;
  onToggle: (taskId: number, employeeId: number) => void;
  disabled?: boolean;
  /** Every task of the day — a person's workload in the header counts all of
   *  them, whichever filter is on. Defaults to `tasks`. */
  allTasks?: AssignmentTask[];
}

export function AssignGrid({ tasks, employees, draft, onToggle, disabled, allTasks }: Props) {
  const t = useTranslations("cleaningChart");
  const tFreq = useTranslations("cleaningChart.frequency");
  const [hoverCol, setHoverCol] = useState<number | null>(null);

  // Fit-to-width: measure the room, and only scroll when the people don't fit.
  // `overflow-x: clip` (not hidden/auto) keeps the header sticky against the
  // PAGE's scroll; a real scroller would pin it to itself instead.
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const minWidth = TASK_COL + COUNT_COL + employees.length * MIN_EMPLOYEE_COL;
  const scrolls = width > 0 && width < minWidth;

  const groups = useMemo(() => groupByFrequency(tasks), [tasks]);
  const showBands = groups.length > 1;
  const tickedOf = (task: AssignmentTask) => draft[task.taskId] ?? task.employeeIds;

  // Per person: how many of the day's tasks they are planned for.
  const load = useMemo(() => {
    const counts = new Map<number, number>();
    for (const task of allTasks ?? tasks) {
      for (const id of draft[task.taskId] ?? task.employeeIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [allTasks, tasks, draft]);

  const cols = employees.length + 2;
  return (
    <div
      ref={wrapRef}
      className={cn("rounded-lg border bg-card", scrolls ? "overflow-x-auto" : "overflow-x-clip")}
    >
      <table
        className="w-full border-separate border-spacing-0 text-xs"
        style={{ tableLayout: "fixed", minWidth }}
      >
        <colgroup>
          <col style={{ width: TASK_COL }} />
          {employees.map((emp) => (
            <col key={emp.id} />
          ))}
          <col style={{ width: COUNT_COL }} />
        </colgroup>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky start-0 top-0 z-30 rounded-ss-lg border-b bg-muted px-3 pb-2 text-start align-bottom text-xs font-semibold text-muted-foreground"
            >
              {t("assign.columns.task")}
            </th>
            {employees.map((emp) => {
              const n = load.get(emp.id) ?? 0;
              return (
                <th
                  key={emp.id}
                  scope="col"
                  title={t("assign.columns.tasksFor", { count: n, employee: emp.name })}
                  className={cn(
                    "sticky top-0 z-20 border-b bg-muted p-0 text-center align-bottom font-normal",
                    hoverCol === emp.id && "bg-accent"
                  )}
                >
                  {/* The FULL name, horizontal — it wraps onto a second/third line
                      in its own cell, never cut. */}
                  <span className="flex flex-col items-center justify-end gap-1.5 px-1.5 py-2">
                    <span className="break-words text-center text-xs font-semibold leading-tight text-foreground">
                      {emp.name}
                    </span>
                    <span className="rounded-full bg-background px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-muted-foreground ring-1 ring-border">
                      {n}
                    </span>
                  </span>
                </th>
              );
            })}
            <th
              scope="col"
              className="sticky top-0 z-20 rounded-se-lg border-b bg-muted px-1 py-2 text-center text-muted-foreground"
            >
              <Users className="mx-auto h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">{t("assign.columns.assigned")}</span>
            </th>
          </tr>
        </thead>
        <tbody onMouseLeave={() => setHoverCol(null)}>
          {groups.map((group) => (
            <Fragment key={group.frequency}>
              {showBands && (
                <tr>
                  {/* The label cell is its own pinned cell (a full-width cell would
                      scroll its label out of sight on a wide grid). */}
                  <th
                    scope="row"
                    className="sticky start-0 z-10 whitespace-nowrap border-b bg-muted px-3 py-1 text-start text-[11px] font-semibold text-muted-foreground"
                  >
                    {tFreq(group.frequency)}
                    <span className="ms-2 font-normal tabular-nums">
                      {t("assign.groupCount", { count: group.tasks.length })}
                    </span>
                  </th>
                  <td colSpan={cols - 1} className="border-b bg-muted" />
                </tr>
              )}
              {group.tasks.map((task) => {
                const ticked = new Set(tickedOf(task));
                const suggested = task.copiedFrom != null;
                return (
                  <tr key={task.taskId} className="group">
                    <th
                      scope="row"
                      title={task.name}
                      className="sticky start-0 z-10 h-6 border-b border-border/60 bg-card px-3 text-start font-normal group-hover:bg-muted"
                    >
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-foreground">
                          {task.name}
                        </span>
                        {suggested && (
                          <span className="shrink-0 rounded border border-dashed px-1 text-[10px] text-muted-foreground">
                            {t("assign.suggested")}
                          </span>
                        )}
                      </span>
                    </th>
                    {employees.map((emp) => {
                      const on = ticked.has(emp.id);
                      return (
                        <td
                          key={emp.id}
                          className={cn(
                            "h-6 border-b border-s border-border/40 p-0 text-center group-hover:bg-muted/70",
                            hoverCol === emp.id && "bg-muted/70"
                          )}
                        >
                          <button
                            type="button"
                            aria-pressed={on}
                            aria-label={t(on ? "assign.cellOn" : "assign.cellOff", {
                              employee: emp.name,
                              task: task.name,
                            })}
                            disabled={disabled}
                            onMouseEnter={() => setHoverCol(emp.id)}
                            onFocus={() => setHoverCol(emp.id)}
                            onClick={() => onToggle(task.taskId, emp.id)}
                            // The whole cell is the target; only the chip inside shows state.
                            className="group/cell flex h-6 w-full items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60"
                          >
                            {/* A real, always-drawn box — empty is an outlined
                                square, planned is filled with a tick, a suggestion
                                (not stored yet) is filled but dashed. Hover only
                                darkens the outline; nothing depends on it. */}
                            <span
                              className={cn(
                                "flex h-4 w-4 items-center justify-center rounded border transition-colors",
                                on
                                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                  : "border-muted-foreground/55 bg-background group-hover/cell:border-foreground group-hover/cell:bg-muted",
                                on && suggested && "border-dashed border-primary-foreground/60 bg-primary/80"
                              )}
                            >
                              {on && <Check className="h-3 w-3" strokeWidth={4} aria-hidden="true" />}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                    <td className="h-6 border-b border-border/60 text-center text-xs tabular-nums text-muted-foreground group-hover:bg-muted">
                      {ticked.size > 0 ? <span className="font-medium text-foreground">{ticked.size}</span> : "–"}
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
