import type { EmployeeList } from "@/components/perfect-day/answer-field";
import type {
  ItemFlagRule,
  ResultItem,
  ShiftOption,
  Step,
  StepChoice,
  StepItem,
  StepResult,
} from "@/types/perfect-day.types";
import { CAMERA_PROOFS, DEFAULT_CHECK_PERCENT, ITEM_LIST, checksFor, todayLocal, type StepForm } from "./model";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The step editor's preview, pure: a StepForm → the `Step` the store's own  */
/*  step card reads, with sample values filled in (a money answer of 47.00,   */
/*  a chosen answer, a short row of a list). No React, no network.            */
/* ────────────────────────────────────────────────────────────────────────── */

const SAMPLE_STEP_ID = 1;
const SAMPLE_RESULT_ID = 1;
const SAMPLE_EMPLOYEE_ID = 1;
const SAMPLE_SHIFT_ID = 1;
const SAMPLE_NUMBER = 12;
const SAMPLE_MONEY = 47;
const SAMPLE_DECIMAL = 38.5;
/** A sample rating for the preview, out of 5. */
const SAMPLE_RATING = 4;
/** The expected amount of the first sample row, and how much each next row expects less. */
const EXPECTED_TOP = 24;
const EXPECTED_STEP = 4;
/** How many rows a list from a source shows. */
const SAMPLE_ROW_COUNT = 4;
/** The row that comes up short, so a flag rule has something to flag. */
const SHORT_ROW = 1;
const SHORT_BY = 4;
/** What the target readout counts against: a total of 100 makes "actual" read as the percent. */
const TARGET_TOTAL = 100;
const SHIFT_START_HOUR = 16;
const SHIFT_END_HOUR = 22;
const FIRST_NUMBER = 1;
/** Flag rules whose rows carry a "resolved" switch (as in the store's item list). */
const RESOLVABLE_RULES: readonly ItemFlagRule[] = ["unresolved", "second_differs"];

/** The words and names the preview is built from; the caller owns the translations. */
export interface PreviewSamples {
  /** A step with no title yet. */
  untitled: string;
  text: string;
  employee: string;
  /** A store number (the user's first store when known). */
  store: string;
  shiftEmployee: string;
  shiftPosition: string;
  /** Names of the rows of a list from a source. */
  rows: readonly string[];
  /** The name of the n-th row/choice the head has not named yet. */
  rowName: (n: number) => string;
  choiceName: (n: number) => string;
}

/** The expected amount of the n-th sample row (never below one step). */
const expectedAt = (index: number): number => Math.max(EXPECTED_STEP, EXPECTED_TOP - index * EXPECTED_STEP);

interface AskedRow {
  stepItemId: number | null;
  refKey: string | null;
  label: string;
  unit: string | null;
  expected: number | null;
}

/** The rows the card asks for: the typed rows of a fixed list, sample rows of a source, none for a typed list. */
function askedRows(form: StepForm, samples: PreviewSamples): AskedRow[] {
  if (form.item_source === "fixed") {
    return form.items.map((item, index) => ({
      stepItemId: index + FIRST_NUMBER,
      refKey: null,
      label: item.label.trim() || samples.rowName(index + FIRST_NUMBER),
      unit: item.unit.trim() || null,
      expected: null,
    }));
  }
  if (form.item_source === null || form.item_source === "free" || form.item_source === "employees") return [];
  return samples.rows.slice(0, SAMPLE_ROW_COUNT).map((label, index) => ({
    stepItemId: null,
    refKey: `sample-${index}`,
    label,
    unit: null,
    expected: expectedAt(index),
  }));
}

interface Counted {
  expected: number | null;
  value: number;
  second: number | null;
  resolved: boolean | null;
}

const isFlagged = (rule: ItemFlagRule | null, row: Counted): boolean => {
  if (rule === null) return false;
  const verdicts: Record<ItemFlagRule, boolean> = {
    below_expected: row.expected !== null && row.value < row.expected,
    second_differs: row.second !== null && row.second !== row.value,
    value_positive: row.value > 0,
    unresolved: row.resolved === false,
  };
  return verdicts[rule];
};

/** The saved rows of the sample answer: every row filled, the second one short by a little. */
function resultItems(form: StepForm, asked: AskedRow[], samples: PreviewSamples): ResultItem[] {
  // A list the manager types has no rows of its own: two sample rows stand in.
  const rows: AskedRow[] =
    asked.length > 0
      ? asked
      : samples.rows.slice(0, SHORT_ROW + 1).map((label) => ({ stepItemId: null, refKey: null, label, unit: null, expected: null }));
  const rule = form.item_flag_rule;
  const hasSecond = form.item_second_label.trim() !== "";
  const resolvable = rule !== null && RESOLVABLE_RULES.includes(rule);
  return rows.map((row, index): ResultItem => {
    const isShort = index === SHORT_ROW;
    const base = row.expected ?? expectedAt(index);
    const value = isShort ? base - SHORT_BY : base;
    const secondValue = isShort ? value + FIRST_NUMBER : value;
    const second = hasSecond ? secondValue : null;
    const resolved = resolvable ? !isShort : null;
    const flagged = isFlagged(rule, { expected: row.expected, value, second, resolved });
    return {
      id: index + FIRST_NUMBER,
      step_item_id: row.stepItemId,
      ref_key: row.refKey,
      label: row.label,
      unit: row.unit,
      expected: row.expected,
      value,
      second_value: second,
      resolved,
      note: null,
      flagged,
      flag_reason: flagged ? rule : null,
    };
  });
}

const percentOf = (form: StepForm): number => {
  const n = Math.trunc(Number(form.check_percent));
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_CHECK_PERCENT;
};

/** A published shift of today, for a `shift` answer. */
function sampleShift(samples: PreviewSamples, now: Date): ShiftOption {
  const at = (hour: number): string => new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour).toISOString();
  return {
    assignment_id: SAMPLE_SHIFT_ID,
    employee_id: SAMPLE_EMPLOYEE_ID,
    employee_name: samples.shiftEmployee,
    position: samples.shiftPosition,
    starts_at: at(SHIFT_START_HOUR),
    ends_at: at(SHIFT_END_HOUR),
  };
}

/** The employees the sample answer can name. */
export const previewEmployees = (samples: PreviewSamples): EmployeeList => ({
  options: [{ value: SAMPLE_EMPLOYEE_ID, label: samples.employee }],
  isLoading: false,
  error: null,
});

/** The `Step` the store card reads for this form, with a sample answer saved on it. */
export function buildPreviewStep(form: StepForm, index: number, samples: PreviewSamples, now: Date): Step {
  const isList = form.answer_type === ITEM_LIST;
  const check = form.check_type !== null && checksFor(form.answer_type).includes(form.check_type) ? form.check_type : null;
  const asked = isList ? askedRows(form, samples) : [];
  const choices: StepChoice[] =
    form.answer_type === "choice"
      ? form.choices.map((choice, i) => ({
          id: i + FIRST_NUMBER,
          label: choice.label.trim() || samples.choiceName(i + FIRST_NUMBER),
          action: choice.action,
          opens_follow_up: choice.follow_up_template_id !== null,
        }))
      : [];
  const items: StepItem[] = asked.map((row) => ({
    step_item_id: row.stepItemId,
    ref_key: row.refKey,
    label: row.label,
    unit: row.unit,
    expected: row.expected,
  }));
  const percent = percentOf(form);
  const stamp = now.toISOString();

  const answers: Record<StepForm["answer_type"], Partial<StepResult>> = {
    none: {},
    boolean: { value_boolean: true },
    number: { value_number: SAMPLE_NUMBER },
    money: { value_number: SAMPLE_MONEY },
    decimal: { value_number: SAMPLE_DECIMAL },
    text: { value_text: samples.text },
    choice: { choice_id: choices[0]?.id ?? null },
    employee: { employee_id: SAMPLE_EMPLOYEE_ID },
    date: { value_date: todayLocal() },
    store: { value_text: samples.store },
    shift: { value_text: String(SAMPLE_SHIFT_ID) },
    rating: { value_number: SAMPLE_RATING },
    item_list: {
      items: resultItems(form, asked, samples),
      ...(check === "percent_of_target"
        ? {
            percent,
            target: { total: TARGET_TOTAL, required: percent, actual: percent, percent_needed: percent, checked_at: stamp },
          }
        : {}),
    },
  };

  const result: StepResult = {
    id: SAMPLE_RESULT_ID,
    value_text: null,
    value_number: null,
    value_boolean: null,
    choice_id: null,
    employee_id: null,
    note: null,
    check_passed: check === null ? null : true,
    user: null,
    updated_at: stamp,
    proofs: [],
    attachments: [],
    ...answers[form.answer_type],
  };

  return {
    id: SAMPLE_STEP_ID,
    position: index + FIRST_NUMBER,
    slug: form.slug.trim() || `step-${index + FIRST_NUMBER}`,
    title: form.title.trim() || samples.untitled,
    tip: form.tip.trim() || null,
    answer_type: form.answer_type,
    answer_required: form.answer_required,
    proof_type: form.proof_type,
    proof_required: form.proof_required,
    proof_multiple: form.proof_multiple,
    camera_tile: CAMERA_PROOFS.includes(form.proof_type) ? form.camera_tile : null,
    check_type: check,
    check_percent: check === "percent_of_target" ? percent : null,
    item_source: isList ? form.item_source : null,
    item_value_label: isList ? form.item_value_label.trim() || null : null,
    item_second_label: isList ? form.item_second_label.trim() || null : null,
    item_flag_rule: isList ? form.item_flag_rule : null,
    items,
    shift_options: form.answer_type === "shift" ? [sampleShift(samples, now)] : [],
    choices,
    help: [],
    result,
    changes: 0,
  };
}
