import type { NotDoneReasonCode } from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Can't Do (pure, no React).                                               */
/*                                                                            */
/*  The four reasons are hard-coded on the server and here — never fetched.   */
/*  Only `other` REQUIRES a note; the others take one if the manager wants.   */
/* ────────────────────────────────────────────────────────────────────────── */

export interface NotDoneReasonOption {
  code: NotDoneReasonCode;
  /** Key under `cleaningChart.notDone.reasons`. */
  labelKey: NotDoneReasonCode;
}

/** In the order the guide lists them (and the dialog shows them). */
export const NOT_DONE_REASONS: readonly NotDoneReasonOption[] = [
  { code: "store_closed", labelKey: "store_closed" },
  { code: "equipment_down", labelKey: "equipment_down" },
  { code: "not_applicable", labelKey: "not_applicable" },
  { code: "other", labelKey: "other" },
];

/** Upstream limit on the free-text note. */
export const NOT_DONE_NOTE_MAX = 2000;

export function isNotDoneReasonCode(value: unknown): value is NotDoneReasonCode {
  return NOT_DONE_REASONS.some((r) => r.code === value);
}

/** Only "Other" needs the manager to say what happened. */
export function isNoteRequired(code: NotDoneReasonCode | null): boolean {
  return code === "other";
}

export type NotDoneField = "reasonCode" | "reasonNote";
export type NotDoneProblem = "required" | "tooLong";

/** Client mirror of the server's rules, so the dialog can say it before a round trip. */
export function validateNotDone(input: {
  reasonCode: NotDoneReasonCode | null;
  note: string;
}): Partial<Record<NotDoneField, NotDoneProblem>> {
  const problems: Partial<Record<NotDoneField, NotDoneProblem>> = {};
  const note = input.note.trim();
  if (!input.reasonCode) problems.reasonCode = "required";
  if (isNoteRequired(input.reasonCode) && !note) problems.reasonNote = "required";
  if (note.length > NOT_DONE_NOTE_MAX) problems.reasonNote = "tooLong";
  return problems;
}

/** Server field name (snake_case, from a 422's `errors`) → the dialog's field. */
export const NOT_DONE_API_FIELD: Record<string, NotDoneField | "state"> = {
  reason_code: "reasonCode",
  reason_note: "reasonNote",
  state: "state",
};

/**
 * Key (under `cleaningChart.notDone.reasons`) for a reason code, or `null` for a
 * code this client doesn't know — the caller then shows the raw code instead of
 * a missing translation.
 */
export function reasonLabelKey(code: string | null | undefined): NotDoneReasonCode | null {
  return isNotDoneReasonCode(code) ? code : null;
}
