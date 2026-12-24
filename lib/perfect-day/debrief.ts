import type { ReportItTemplate, Step, TaskInstance } from "@/types/perfect-day.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The Debrief: a Perfect Day task due twice a day per store that can also   */
/*  be written at any time. A store manager needs a recent one of their own   */
/*  to log out (`lib/hooks/use-logout-debrief.ts`).                           */
/* ────────────────────────────────────────────────────────────────────────── */

/** The template's slug, and its one step's, in Data's catalog. */
export const DEBRIEF_SLUG = "debrief";
/** A debrief counts for logging out this long, so one written before midnight still counts after it. */
const RECENT_MS = 12 * 60 * 60 * 1000;

type UserId = string | number | null | undefined;

const sameUser = (a: UserId, b: UserId): boolean => a != null && b != null && String(a) === String(b);

export const isDebrief = (task: TaskInstance): boolean => task.template.slug === DEBRIEF_SLUG;

export const debriefTemplate = (reportIt: ReportItTemplate[]): ReportItTemplate | undefined => reportIt.find((t) => t.slug === DEBRIEF_SLUG);

export const debriefStep = (task: TaskInstance): Step | undefined => task.steps?.find((step) => step.slug === DEBRIEF_SLUG);

export const debriefText = (task: TaskInstance): string => debriefStep(task)?.result?.value_text ?? "";

/**
 * The open one a new debrief goes into: the one due closest to now (so a morning debrief never lands in last night's
 * unwritten one), never another person's own report. Null = file a new one.
 */
export function debriefToFill(tasks: TaskInstance[], userId: UserId, nowMs: number): TaskInstance | null {
  const open = tasks.filter(
    (task) => isDebrief(task) && task.status === "open" && Date.parse(task.appears_at) <= nowMs && (task.created_by === null || sameUser(task.created_by.id, userId)),
  );
  const away = (task: TaskInstance): number => Math.abs(Date.parse(task.due_at) - nowMs);
  return open.sort((a, b) => away(a) - away(b))[0] ?? null;
}

/** The written ones, newest first. */
export const writtenDebriefs = (tasks: TaskInstance[]): TaskInstance[] =>
  tasks.filter((task) => isDebrief(task) && task.status === "done").sort((a, b) => Date.parse(b.completed_at ?? "") - Date.parse(a.completed_at ?? ""));

/** The day's needed ones (two); the extra ones people file do not count here. */
export function neededDebriefs(tasks: TaskInstance[], date: string | null): { done: number; total: number } {
  const needed = tasks.filter((task) => isDebrief(task) && task.source_type !== "report_it" && task.business_date.slice(0, 10) === date);
  return { done: needed.filter((task) => task.status === "done").length, total: needed.length };
}

/** This person wrote a debrief in the last 12 hours. */
export const wroteRecently = (tasks: TaskInstance[], userId: UserId, nowMs: number): boolean =>
  writtenDebriefs(tasks).some((task) => sameUser(task.completed_by?.id, userId) && nowMs - Date.parse(task.completed_at ?? "") <= RECENT_MS);

/** The notepad's text goes after what is already written, so a paste never wipes anything. */
export const withNote = (text: string, note: string): string => (text.trim() === "" ? note.trim() : `${text.trimEnd()}\n\n${note.trim()}`);
