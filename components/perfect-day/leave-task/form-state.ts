import type { HandoverInput, HandoverPatch, HandoverStoreTimes, TaskInstance } from "@/types/perfect-day.types";
import { CHIP_ORDER, PAST_GRACE_MS, WHOLE_STORE, type WhenChoice } from "./constants";
import { wallClockOf, wallClockToIso, zonedToday } from "./store-time";

/** What the form holds while it is being filled. */
export interface LeaveFormState {
  title: string;
  details: string;
  when: WhenChoice;
  /** "YYYY-MM-DD" and "HH:MM" in store time, used when `when` is "pick". */
  pickDate: string;
  pickTime: string;
  /** `WHOLE_STORE` or a user id as text (a Select value is always text). */
  forUser: string;
  photo: File | null;
}

/** What is wrong with the form before it is sent, as keys of `perfectDay.leaveTask.errors`. */
export interface FormProblems {
  title?: "titleRequired";
  when?: "pickRequired" | "past";
}

/** The zone of the store (null = the browser's), kept next to the times Data answered. */
export interface StoreClock {
  times: HandoverStoreTimes | null;
  zone: string | null;
}

const firstChip = (times: HandoverStoreTimes | null): WhenChoice => CHIP_ORDER.find((key) => times?.[key]) ?? "pick";

export function emptyState({ times, zone }: StoreClock, nowMs: number): LeaveFormState {
  return { title: "", details: "", when: firstChip(times), pickDate: zonedToday(nowMs, zone), pickTime: "", forUser: WHOLE_STORE, photo: null };
}

/** The form of a task already left, for Edit: its time shows as a chip when it is one, else as a day and a time. */
export function stateFromTask(task: TaskInstance, { times, zone }: StoreClock): LeaveFormState {
  const appearsMs = Date.parse(task.appears_at);
  const chip = CHIP_ORDER.find((key) => {
    const iso = times?.[key];
    return !!iso && Date.parse(iso) === appearsMs;
  });
  const wall = wallClockOf(appearsMs, zone);
  return {
    title: task.title ?? "",
    details: task.details ?? "",
    when: chip ?? "pick",
    pickDate: wall.date,
    pickTime: wall.time,
    forUser: task.left_for ? String(task.left_for.id) : WHOLE_STORE,
    photo: null,
  };
}

/** The instant the form says the task appears at, or null while a picked day and time are incomplete. */
export function appearsAtOf(state: LeaveFormState, { times, zone }: StoreClock): string | null {
  if (state.when !== "pick") return times?.[state.when] ?? null;
  if (!state.pickDate || !state.pickTime) return null;
  return wallClockToIso({ date: state.pickDate, time: state.pickTime }, zone);
}

export function validate(state: LeaveFormState, clock: StoreClock, nowMs: number): FormProblems {
  const appearsAt = appearsAtOf(state, clock);
  const whenProblem = (): FormProblems["when"] => {
    if (appearsAt === null) return "pickRequired";
    return Date.parse(appearsAt) < nowMs - PAST_GRACE_MS ? "past" : undefined;
  };
  return { title: state.title.trim() ? undefined : "titleRequired", when: whenProblem() };
}

export const hasProblems = (problems: FormProblems): boolean => Object.values(problems).some(Boolean);

const forUserId = (state: LeaveFormState): number | null => (state.forUser === WHOLE_STORE ? null : Number(state.forUser));

export function toInput(state: LeaveFormState, appearsAt: string): HandoverInput {
  const details = state.details.trim();
  return {
    title: state.title.trim(),
    appears_at: appearsAt,
    ...(details ? { details } : {}),
    ...(forUserId(state) !== null ? { for_user_id: forUserId(state) } : {}),
    ...(state.photo ? { files: [state.photo] } : {}),
  };
}

/** Only what changed: sending an unchanged "appears at" that has passed would be refused. */
export function toPatch(state: LeaveFormState, task: TaskInstance, appearsAt: string): HandoverPatch {
  const title = state.title.trim();
  const details = state.details.trim();
  const forId = forUserId(state);
  const timeChanged = Date.parse(appearsAt) !== Date.parse(task.appears_at);
  return {
    ...(title !== (task.title ?? "") ? { title } : {}),
    ...(details !== (task.details ?? "") ? { details } : {}),
    ...(timeChanged ? { appears_at: appearsAt } : {}),
    ...(forId !== (task.left_for?.id ?? null) ? { for_user_id: forId } : {}),
  };
}
