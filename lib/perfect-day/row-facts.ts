import type { Step, TaskInstance } from "@/types/perfect-day.types";
import { MS_PER_MINUTE } from "./constants";
import { stepState } from "./readiness";
import { timeMs } from "./status";

/* ────────────────────────────────────────────────────────────────────────── */
/*  What a list row says about a task, as plain data. The words are made by   */
/*  task-row.tsx so they stay in i18n.                                        */
/* ────────────────────────────────────────────────────────────────────────── */

// Runs of whitespace: "Rami  Haddad" splits into "Rami" and "Haddad".
// Tester: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Rami%20%20Haddad
const WHITESPACE_RUN = /\s+/;

/** Whole minutes from `fromMs` to `toMs`, never below 0. */
export const minutesSince = (fromMs: number, toMs: number): number => Math.max(0, Math.floor((toMs - fromMs) / MS_PER_MINUTE));

/** Whole minutes until `toMs`, rounded up so "in 0m" never shows while there is time left. */
export const minutesUntil = (toMs: number, nowMs: number): number => Math.max(0, Math.ceil((toMs - nowMs) / MS_PER_MINUTE));

/** "Rami Haddad" becomes "Rami H."; a single word stays as it is. */
export function shortName(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(WHITESPACE_RUN).filter(Boolean);
  const [first, ...rest] = parts;
  const last = rest[rest.length - 1];
  return last ? `${first} ${last.charAt(0).toLocaleUpperCase()}.` : (first ?? "");
}

/** Steps of the task and how many of them are done. */
export function stepCounts(task: Pick<TaskInstance, "steps">): { total: number; done: number } {
  const steps = task.steps ?? [];
  return { total: steps.length, done: steps.filter((step) => stepState(step) === "done").length };
}

/** Who saved an answer last, and when (ms). Null while nothing is answered. */
export function lastAnswer(task: Pick<TaskInstance, "steps">): { name: string; atMs: number } | null {
  const saved = (task.steps ?? [])
    .map((step: Step) => ({ name: step.result?.user?.name, atMs: timeMs(step.result?.updated_at) }))
    .filter((entry): entry is { name: string; atMs: number } => !!entry.name && entry.atMs !== null);
  return saved.sort((a, b) => b.atMs - a.atMs)[0] ?? null;
}

/** The money a report carries: its first money answer. */
export function reportAmount(task: Pick<TaskInstance, "steps">): number | null {
  const step = (task.steps ?? []).find((s) => s.answer_type === "money" && s.result?.value_number !== null && s.result?.value_number !== undefined);
  const value = Number(step?.result?.value_number);
  return step && Number.isFinite(value) ? value : null;
}

/** When a task turned late: its late time, else its due time. */
export const lateSinceMs = (task: Pick<TaskInstance, "late_at" | "due_at">): number | null => timeMs(task.late_at) ?? timeMs(task.due_at);
