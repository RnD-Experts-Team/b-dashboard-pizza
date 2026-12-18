import type { AbsenceReason } from "@/types/scheduling.types";
import type { StepAction, StepSaveResponse } from "@/types/perfect-day.types";

/** What a saved step choice asks OperationsPizza to record. */
export interface AbsenceRequest {
  action: StepAction;
  /** Store number, as the engine and OperationsPizza both take it. */
  store: string;
  /** The OperationsPizza shift assignment id, carried by the shift task's `source_ref`. */
  assignmentId: string;
  /** The step's note, offered as the default note of the record. */
  note: string;
  /** Who the shift task is about, for the dialog's words. */
  employee: string | null;
}

// A shift assignment id: accepts "1234", rejects "12a" and "".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%2B%24&testString=1234
const ASSIGNMENT_ID = /^\d+$/;
// Runs of whitespace: "No   call  no show" becomes "No call no show".
// Tester: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=No%20%20%20call%20%20no%20show
const WHITESPACE_RUN = /\s+/g;
const NO_SHOW_REASON = "no call no show";

/**
 * Source types whose `source_ref` is the shift assignment id: the shift task, its follow-ups (they copy the
 * parent's), and a report whose `shift` step picked the shift ("Employee called off or did not show").
 */
const ASSIGNMENT_SOURCES: ReadonlySet<string> = new Set(["shift", "follow_up", "report_it"]);
/** The actions OperationsPizza records; the maintenance ticket is not one. */
const ABSENCE_ACTIONS: ReadonlySet<StepAction> = new Set(["operations_call_off", "operations_no_show"]);

/**
 * The absence to record after a step save, or null when there is nothing to do:
 * the choice did not change (the server sends no `action` then) or the task has
 * no assignment to act on. A follow-up carries its parent's `source_ref` (the
 * assignment id when the parent is a shift task), so it counts too.
 */
export function absenceRequest(res: StepSaveResponse, stepId: number): AbsenceRequest | null {
  const { task, action } = res;
  if (!action || !ABSENCE_ACTIONS.has(action) || !ASSIGNMENT_SOURCES.has(task.source_type) || !task.source_ref || !ASSIGNMENT_ID.test(task.source_ref)) return null;
  const note = task.steps?.find((s) => s.id === stepId)?.result?.note ?? "";
  return { action, store: task.store_id, assignmentId: task.source_ref, note, employee: task.subject_name };
}

/** The reasons a manager may pick, in the order the list sets. */
export function activeReasons(reasons: AbsenceReason[]): AbsenceReason[] {
  return reasons.filter((r) => r.is_active).sort((a, b) => a.sort_order - b.sort_order);
}

/** "No call no show" by name, ignoring case and spacing; undefined when the list has no such reason. */
export function findNoShowReason(reasons: AbsenceReason[]): AbsenceReason | undefined {
  return reasons.find((r) => r.name.trim().toLowerCase().replace(WHITESPACE_RUN, " ") === NO_SHOW_REASON);
}
