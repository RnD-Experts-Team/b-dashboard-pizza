import type { AnswerType, MissingItem, Step, StepResult, StoreScreen, TaskInstance } from "@/types/perfect-day.types";

type Need = MissingItem["needs"][number];

const hasText = (value: string | null | undefined): boolean => (value ?? "").trim().length > 0;

/** Whether a saved result counts as an answer for this answer type. Mirrors Data's `hasAnswer`. */
const ANSWERED: Record<AnswerType, (result: StepResult) => boolean> = {
  // A "none" step is confirmed by saving it.
  none: () => true,
  boolean: (r) => r.value_boolean !== null && r.value_boolean !== undefined,
  number: (r) => r.value_number !== null && r.value_number !== undefined,
  money: (r) => r.value_number !== null && r.value_number !== undefined,
  decimal: (r) => r.value_number !== null && r.value_number !== undefined,
  text: (r) => hasText(r.value_text),
  choice: (r) => r.choice_id !== null && r.choice_id !== undefined,
  // A typed name (no picker list) comes back in value_text.
  employee: (r) => (r.employee_id !== null && r.employee_id !== undefined) || hasText(r.value_text),
  date: (r) => hasText(r.value_date),
  store: (r) => hasText(r.value_text),
  shift: (r) => hasText(r.value_text),
  rating: (r) => r.value_number !== null && r.value_number !== undefined,
  // A list is answered once every row it asks for has a value; a free list needs one row. The server has the last word.
  item_list: (r) => (r.items ?? []).length > 0 && (r.items ?? []).every((item) => item.value !== null && item.value !== undefined && item.value !== ""),
};

/** Dough & sauce: the row that asks for "Pressed now" needs that number too. */
const secondMissing = (step: Step, result: StepResult): boolean =>
  !!step.item_second_label &&
  (step.items ?? []).some(
    (row) => row.asks_second === true && numberMissing((result.items ?? []).find((item) => item.ref_key === row.ref_key)?.second_value),
  );

const numberMissing = (value: number | string | null | undefined): boolean => value === null || value === undefined || value === "";

/** A list of employees has names and no numbers. */
const isAnswered = (step: Step, result: StepResult): boolean =>
  step.item_source === "employees" ? (result.items ?? []).length > 0 : ANSWERED[step.answer_type](result) && !secondMissing(step, result);

/** The screens of an "every screen" step that no screenshot is from. */
export const screensWithout = (step: Pick<Step, "screens">, proofs: ReadonlyArray<{ camera_tile: string | null }>): StoreScreen[] =>
  (step.screens ?? []).filter((screen) => !proofs.some((proof) => proof.camera_tile === screen.room));

/** What a step still needs before the task can be marked done. */
export function stepNeeds(step: Step): Need[] {
  const result = step.result;
  const needs: Need[] = [];
  if (step.answer_required && step.answer_type !== "none" && !(result && isAnswered(step, result))) needs.push("answer");
  const noted = hasText(result?.note);
  const everyScreen = step.camera_tile === "all";
  if (step.proof_required && step.proof_type !== "none") {
    // Every screen: a note stands in for the ones that have no picture.
    if (!result?.proofs.length) needs.push(...(everyScreen && noted ? [] : (["proof"] as const)));
    else if (everyScreen && !noted && screensWithout(step, result.proofs).length > 0) needs.push("note");
  }
  if (result?.check_passed === false && !noted && !needs.includes("note")) needs.push("note");
  return needs;
}

/** The steps the person is asked: one that depends on a Yes is left out until that Yes is given. */
export function askedSteps(steps: Step[]): Step[] {
  const yes = new Set(steps.filter((s) => s.result?.value_boolean === true).map((s) => s.id));
  return steps.filter((s) => !s.only_if_yes_step_id || yes.has(s.only_if_yes_step_id));
}

/**
 * Where a step stands in the checklist:
 * `done` it holds a result and needs nothing more, `todo` the server would refuse "Done" for it,
 * `optional` nothing is required of it and nothing is saved yet (it never blocks "Done").
 */
export type StepState = "done" | "todo" | "optional";

export function stepState(step: Step): StepState {
  if (stepNeeds(step).length > 0) return "todo";
  return step.result ? "done" : "optional";
}

/** The first step (after `afterId` when given, else from the start) that is not done yet. */
export function nextUnfinished(steps: Step[], afterId?: number): Step | null {
  const from = afterId === undefined ? 0 : steps.findIndex((s) => s.id === afterId) + 1;
  const later = steps.slice(from).find((s) => stepState(s) !== "done");
  if (later || afterId === undefined) return later ?? null;
  return steps.find((s) => s.id !== afterId && stepState(s) !== "done") ?? null;
}

/** The same list the server answers with on a 422, worked out locally. */
export function taskMissing(task: Pick<TaskInstance, "steps">): MissingItem[] {
  return askedSteps(task.steps ?? [])
    .map((step) => ({ step_id: step.id, needs: stepNeeds(step) }))
    .filter((item) => item.needs.length > 0);
}

export interface Readiness {
  ready: boolean;
  missing: MissingItem[];
}

/** Ready to press "Done" when no step is missing anything. */
export function completionReadiness(task: Pick<TaskInstance, "steps">): Readiness {
  const missing = taskMissing(task);
  return { ready: missing.length === 0, missing };
}
