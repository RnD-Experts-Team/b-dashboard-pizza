import type { AnswerType, Step } from "@/types/perfect-day.types";

/** What a saved answer reads as on one line. The words ("Yes", "$1,240") are made by the component. */
export type AnswerSummary =
  | { kind: "boolean"; yes: boolean }
  | { kind: "money" | "number"; value: number }
  /** 1..5 stars. */
  | { kind: "rating"; value: number }
  | { kind: "text"; text: string }
  | { kind: "choice"; label: string }
  | { kind: "employee"; id: number | null; name: string }
  | { kind: "date"; date: string }
  | { kind: "store"; store: string }
  | { kind: "shift"; assignmentId: string }
  | { kind: "items"; rows: number; flagged: number; percent: number | null; targetMissing: boolean }
  | { kind: "confirmed" };

export type ProofUnit = "photo" | "video" | "file";

export interface StepSummary {
  answer: AnswerSummary | null;
  proofs: { count: number; unit: ProofUnit } | null;
}

// Runs of whitespace: "Dry   run  at noon" becomes "Dry run at noon".
// Tester: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Dry%20%20%20run%20%20%20at%20%20noon
const WHITESPACE_RUN = /\s+/g;

const IMAGE_KINDS = new Set(["camera", "photo"]);

const unitOf = (kinds: string[]): ProofUnit => {
  if (kinds.every((kind) => IMAGE_KINDS.has(kind))) return "photo";
  if (kinds.every((kind) => kind === "video")) return "video";
  return "file";
};

/** The one-line summary of a step's saved result, or null when nothing is saved. */
export function summarizeStep(step: Step): StepSummary | null {
  const result = step.result;
  if (!result) return null;

  const proofs = result.proofs.length > 0 ? { count: result.proofs.length, unit: unitOf(result.proofs.map((p) => p.kind)) } : null;
  const numberAnswer = (kind: "money" | "number" | "rating"): AnswerSummary | null => {
    const value = Number(result.value_number);
    return result.value_number !== null && result.value_number !== undefined && Number.isFinite(value) ? { kind, value } : null;
  };
  const answerOf: Record<AnswerType, () => AnswerSummary | null> = {
    boolean: () => (result.value_boolean !== null && result.value_boolean !== undefined ? { kind: "boolean", yes: result.value_boolean } : null),
    money: () => numberAnswer("money"),
    number: () => numberAnswer("number"),
    decimal: () => numberAnswer("number"),
    text: () => {
      const text = (result.value_text ?? "").replace(WHITESPACE_RUN, " ").trim();
      return text ? { kind: "text", text } : null;
    },
    choice: () => {
      const label = step.choices.find((choice) => choice.id === result.choice_id)?.label;
      return label ? { kind: "choice", label } : null;
    },
    employee: () =>
      result.employee_id !== null || result.value_text ? { kind: "employee", id: result.employee_id, name: (result.value_text ?? "").trim() } : null,
    date: () => (result.value_date ? { kind: "date", date: result.value_date } : null),
    store: () => (result.value_text ? { kind: "store", store: result.value_text } : null),
    shift: () => (result.value_text ? { kind: "shift", assignmentId: result.value_text } : null),
    rating: () => numberAnswer("rating"),
    item_list: () => {
      const items = result.items ?? [];
      if (items.length === 0) return null;
      if (step.item_source === "employees") return { kind: "text", text: items.map((item) => item.label).join(", ") };
      const percent = Number(result.percent);
      return {
        kind: "items",
        rows: items.length,
        flagged: items.filter((item) => item.flagged).length,
        percent: result.percent !== null && result.percent !== undefined && Number.isFinite(percent) ? percent : null,
        targetMissing: result.target_missing === true,
      };
    },
    // A step that is only confirmed: the proofs say more when it has any.
    none: () => (proofs ? null : { kind: "confirmed" }),
  };
  return { answer: answerOf[step.answer_type](), proofs };
}
