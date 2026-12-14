import type {
  AssignmentGrid,
  AssignmentTask,
  CleaningFrequency,
  SaveAssignmentsPayload,
} from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Assign grid (pure, no React).                                             */
/*                                                                            */
/*  The grid the server returns is the SAVED (or suggested) state. The manager */
/*  edits a DRAFT on top of it: `taskId → employee ids`. A task is "dirty" when */
/*  its draft differs from the grid; a task that still carries `copiedFrom` is */
/*  a suggestion — nothing is stored for it until it is sent in a Save.        */
/*                                                                            */
/*  The assignment is advisory: nothing here (or anywhere) may gate a button.  */
/* ────────────────────────────────────────────────────────────────────────── */

/** taskId → the employee ids currently ticked for it. */
export type AssignmentDraft = Record<number, number[]>;

/** The filter row. The guide lists three, but a store can also have hourly tasks —
 *  without their own filter the counts would not add up to "All". */
export type AssignmentFrequencyFilter = "all" | "daily" | "hourly" | "weekly" | "monthly";

export const ASSIGNMENT_FREQUENCY_FILTERS: readonly AssignmentFrequencyFilter[] = [
  "all",
  "daily",
  "hourly",
  "weekly",
  "monthly",
];

/** The order tasks are grouped in on screen (the grid draws one band per frequency). */
export const ASSIGNMENT_GROUP_ORDER: readonly CleaningFrequency[] = [
  "daily",
  "hourly",
  "weekly",
  "monthly",
];

/** Tasks bucketed by frequency in `ASSIGNMENT_GROUP_ORDER`, server order kept inside
 *  each band; empty bands are left out. */
export function groupByFrequency(
  tasks: readonly AssignmentTask[]
): { frequency: CleaningFrequency; tasks: AssignmentTask[] }[] {
  return ASSIGNMENT_GROUP_ORDER.map((frequency) => ({
    frequency,
    tasks: tasks.filter((t) => t.frequency === frequency),
  })).filter((g) => g.tasks.length > 0);
}

export function buildDraft(grid: AssignmentGrid): AssignmentDraft {
  const draft: AssignmentDraft = {};
  for (const task of grid.tasks) draft[task.taskId] = [...task.employeeIds];
  return draft;
}

function sameSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

/** Tick or untick one cell. Returns a new draft; the input is never mutated. */
export function toggleEmployee(
  draft: AssignmentDraft,
  taskId: number,
  employeeId: number
): AssignmentDraft {
  const current = draft[taskId] ?? [];
  const next = current.includes(employeeId)
    ? current.filter((id) => id !== employeeId)
    : [...current, employeeId];
  return { ...draft, [taskId]: next };
}

/** Empty the given tasks in the draft ("Clear all" — saved later as `[]`). */
export function clearTasks(draft: AssignmentDraft, taskIds: readonly number[]): AssignmentDraft {
  const next = { ...draft };
  for (const id of taskIds) next[id] = [];
  return next;
}

/** Tasks whose draft differs from what the server sent. */
export function dirtyTaskIds(grid: AssignmentGrid, draft: AssignmentDraft): number[] {
  return grid.tasks
    .filter((task) => !sameSet(task.employeeIds, draft[task.taskId] ?? task.employeeIds))
    .map((task) => task.taskId);
}

/** Tasks showing a carried-over suggestion rather than a saved assignment. */
export function suggestedTasks(grid: AssignmentGrid): AssignmentTask[] {
  return grid.tasks.filter((task) => task.copiedFrom != null);
}

/** The distinct dates the suggestions were copied from (a banner names them). */
export function suggestionSources(grid: AssignmentGrid): string[] {
  return [...new Set(suggestedTasks(grid).map((t) => t.copiedFrom as string))].sort();
}

/** Unsaved EDITS — a suggestion alone is not one (it comes back on reload). */
export function hasUnsavedEdits(grid: AssignmentGrid, draft: AssignmentDraft): boolean {
  return dirtyTaskIds(grid, draft).length > 0;
}

/** Whether Save has anything to send: an edit, or a suggestion to accept. */
export function canSave(grid: AssignmentGrid, draft: AssignmentDraft): boolean {
  return hasUnsavedEdits(grid, draft) || suggestedTasks(grid).length > 0;
}

/**
 * What Save sends. A task in the list is REPLACED, one left out is untouched —
 * so this is exactly the edited tasks plus the suggestions still on screen
 * (they only become real when sent), however the frequency filter is set.
 */
export function buildSavePayload(
  grid: AssignmentGrid,
  draft: AssignmentDraft
): SaveAssignmentsPayload {
  const dirty = new Set(dirtyTaskIds(grid, draft));
  return {
    date: grid.date,
    tasks: grid.tasks
      .filter((task) => dirty.has(task.taskId) || task.copiedFrom != null)
      .map((task) => ({
        taskId: task.taskId,
        employeeIds: [...(draft[task.taskId] ?? task.employeeIds)],
      })),
  };
}

export function filterTasks(
  tasks: readonly AssignmentTask[],
  filter: AssignmentFrequencyFilter
): AssignmentTask[] {
  return filter === "all" ? [...tasks] : tasks.filter((t) => t.frequency === filter);
}

/** Per-filter task counts, for the segmented control. */
export function countByFrequency(
  tasks: readonly AssignmentTask[]
): Record<AssignmentFrequencyFilter, number> {
  const counts: Record<AssignmentFrequencyFilter, number> = {
    all: tasks.length,
    daily: 0,
    hourly: 0,
    weekly: 0,
    monthly: 0,
  };
  for (const task of tasks) {
    if (task.frequency in counts) counts[task.frequency as AssignmentFrequencyFilter]++;
  }
  return counts;
}

/** Tasks that nobody is ticked for in the draft — the ones a manager forgot. */
export function unassignedCount(
  tasks: readonly AssignmentTask[],
  draft: AssignmentDraft
): number {
  return tasks.filter((t) => (draft[t.taskId] ?? t.employeeIds).length === 0).length;
}

/* ── Dates ─────────────────────────────────────────────────────────────── */

/** `YYYY-MM-DD` plus `days` (may be negative) — calendar math in UTC, so a DST
 *  change can never move the result by a day. Returns the input if it isn't a date. */
export function addDays(date: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(
    t.getUTCDate()
  ).padStart(2, "0")}`;
}

/* ── CSV (built in the browser — a plain <a href> would carry no Bearer token) ── */

const CSV_BOM = "﻿";
const CSV_EOL = "\r\n";

/** Quote when the cell needs it; defuse a leading `= + - @` so a spreadsheet
 *  never runs a task name as a formula. */
function csvCell(value: string, forceQuote = false): string {
  let text = value;
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  const needsQuote = forceQuote || /[",\r\n]/.test(text);
  return needsQuote ? `"${text.replace(/"/g, '""')}"` : text;
}

const FREQUENCY_LABEL: Record<CleaningFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
  hourly: "Hourly",
};

/**
 * The sheet the client already knows — tasks down, employees across, an `X`
 * where someone is assigned. Built from the DRAFT, so it matches the screen
 * (including edits not saved yet), and always lists every task, not just the
 * ones the frequency filter is showing. UTF-8 with a BOM so Excel reads Arabic.
 */
export function buildAssignmentsCsv(grid: AssignmentGrid, draft: AssignmentDraft): string {
  const lines: string[] = [
    csvCell(`Cleaning Assignments - ${grid.date}`, true),
    "",
    ["Task", "Frequency", ...grid.employees.map((e) => csvCell(e.name, true))].join(","),
  ];
  for (const task of grid.tasks) {
    const ticked = new Set(draft[task.taskId] ?? task.employeeIds);
    lines.push(
      [
        csvCell(task.name),
        FREQUENCY_LABEL[task.frequency] ?? task.frequency,
        ...grid.employees.map((e) => (ticked.has(e.id) ? "X" : "")),
      ].join(",")
    );
  }
  return CSV_BOM + lines.join(CSV_EOL) + CSV_EOL;
}

export function assignmentsCsvFileName(date: string): string {
  return `cleaning-assignments-${date}.csv`;
}
