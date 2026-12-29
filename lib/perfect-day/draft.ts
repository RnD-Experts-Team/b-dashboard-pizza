import type { AnswerType, AttachmentUpload, ItemInput, ProofUpload, ResultItem, Step, StepItem, StepResult, StepSaveInput } from "@/types/perfect-day.types";

/** One row of an item list as the person fills it in. Numbers stay text until sent. */
export interface DraftItem {
  /** Stable while the list is edited: the asked row's id or key, or a made-up one for a typed row. */
  key: string;
  stepItemId: number | null;
  refKey: string | null;
  label: string;
  unit: string;
  expected: number | string | null;
  value: string;
  second: string;
  /** Whether the second number is asked on this row, and its target when it has one. */
  asksSecond: boolean;
  secondExpected: number | string | null;
  resolved: boolean | null;
  note: string;
  /** As the server last judged it (a fresh edit keeps the old flag until the save answers). */
  flagged: boolean;
  /** A row the step asks for (fixed or from a source): its label and unit are not typed. */
  asked: boolean;
}

/** What the person has typed or picked for one step. Saved as they go; this is the screen's copy until the server answers. */
export interface StepDraft {
  /** Text, number or "yes"/"no" boolean, as typed. */
  value: string;
  choiceId: number | null;
  employeeId: number | null;
  /** Free-typed employee name when the store has no picker list. */
  employeeName: string;
  note: string;
  /** Saved proofs the person keeps. */
  keepProofIds: number[];
  /** New files, not sent yet (or sent and waiting for the answer). */
  newProofs: Array<ProofUpload & { key: string; previewUrl: string }>;
  /** Saved note attachments the person keeps. */
  keepAttachmentIds: number[];
  /** New note attachments, not sent yet. */
  newAttachments: Array<AttachmentUpload & { key: string; file: File; previewUrl: string }>;
  /** `item_list` steps: the rows. */
  items: DraftItem[];
}

export const emptyDraft = (): StepDraft => ({
  value: "",
  choiceId: null,
  employeeId: null,
  employeeName: "",
  note: "",
  keepProofIds: [],
  newProofs: [],
  keepAttachmentIds: [],
  newAttachments: [],
  items: [],
});

const numberText = (value: number | string | null | undefined): string => (value === null || value === undefined ? "" : String(value));

let typedRowSeq = 0;
/** A fresh key for a row the person adds. */
export const newRowKey = (): string => {
  typedRowSeq += 1;
  return `new-${typedRowSeq}`;
};

/** A row of a list of employees: picked by id, or a typed name. */
export const employeeItem = (id: number | null, name: string): DraftItem => ({ ...blankItem(), refKey: id === null ? null : String(id), label: name });

/** An empty typed row of a free list. */
export const blankItem = (): DraftItem => ({
  key: newRowKey(),
  stepItemId: null,
  refKey: null,
  label: "",
  unit: "",
  expected: null,
  value: "",
  second: "",
  asksSecond: true,
  secondExpected: null,
  resolved: null,
  note: "",
  flagged: false,
  asked: false,
});

const askedKey = (row: Pick<StepItem, "step_item_id" | "ref_key" | "label">): string =>
  row.step_item_id !== null ? `s${row.step_item_id}` : `r${row.ref_key ?? row.label}`;

const fromResultItem = (item: ResultItem, asked: boolean): DraftItem => ({
  key: asked ? askedKey(item) : `i${item.id}`,
  stepItemId: item.step_item_id,
  refKey: item.ref_key,
  label: item.label,
  unit: item.unit ?? "",
  expected: item.expected,
  value: numberText(item.value),
  second: numberText(item.second_value),
  asksSecond: true,
  secondExpected: item.second_expected ?? null,
  resolved: item.resolved,
  note: item.note ?? "",
  flagged: item.flagged,
  asked,
});

/**
 * The rows of an item list: every row the step asks for (filled from the saved answer when there is one),
 * or for a free list the saved rows, or one blank row to start typing in.
 */
export function itemsFromStep(step: Step): DraftItem[] {
  const saved = step.result?.items ?? [];
  const asked = step.items ?? [];
  if (step.item_source === "employees") return saved.map((item) => fromResultItem(item, false));
  if (step.item_source === "free" || asked.length === 0) {
    return saved.length > 0 ? saved.map((item) => fromResultItem(item, false)) : [blankItem()];
  }
  return asked.map((row): DraftItem => {
    const match = saved.find((item) => (row.step_item_id !== null ? item.step_item_id === row.step_item_id : item.ref_key === row.ref_key));
    const second = { asksSecond: row.asks_second ?? true, secondExpected: match?.second_expected ?? row.second_expected ?? null };
    if (match) return { ...fromResultItem(match, true), ...second, expected: match.expected ?? row.expected };
    return { ...blankItem(), key: askedKey(row), stepItemId: row.step_item_id, refKey: row.ref_key, label: row.label, unit: row.unit ?? "", expected: row.expected, ...second, asked: true };
  });
}

const numberOrNull = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
};

/** How the server recognises a row: a fixed row by its id, a source row by its key, a typed row by its name. */
function identityOf(row: DraftItem): ItemInput {
  if (!row.asked && row.refKey !== null) return { ref_key: row.refKey, label: row.label };
  if (!row.asked) return { label: row.label.trim(), unit: row.unit.trim() || null };
  return row.stepItemId !== null ? { step_item_id: row.stepItemId } : { ref_key: row.refKey };
}

/** The rows sent with a save: every asked row, and the typed rows that have a name. */
function itemsToInput(items: DraftItem[]): ItemInput[] {
  return items
    .filter((row) => row.asked || row.label.trim() !== "")
    .map((row): ItemInput => {
      return {
        ...identityOf(row),
        value: numberOrNull(row.value),
        second_value: numberOrNull(row.second),
        resolved: row.resolved,
        note: row.note.trim() || null,
      };
    });
}

const rowHasInput = (row: DraftItem): boolean =>
  row.value.trim() !== "" || row.second.trim() !== "" || row.resolved !== null || row.note.trim() !== "" || (!row.asked && row.label.trim() !== "");

const isNumberText = (text: string): boolean => text.trim() === "" || Number.isFinite(Number(text));

/** Whether every typed number of a list reads as a number. */
export const itemsValid = (items: DraftItem[]): boolean => items.every((row) => isNumberText(row.value) && isNumberText(row.second));

const textOf = (result: StepResult): string => {
  if (result.value_date) return result.value_date;
  if (result.value_boolean !== null && result.value_boolean !== undefined) return result.value_boolean ? "1" : "0";
  if (result.value_number !== null && result.value_number !== undefined) return String(result.value_number);
  return result.value_text ?? "";
};

/** The draft a step starts from: its saved result. */
export function draftFromStep(step: Step): StepDraft {
  const result = step.result;
  const items = step.answer_type === "item_list" ? itemsFromStep(step) : [];
  if (!result) return { ...emptyDraft(), items };
  return {
    ...emptyDraft(),
    items,
    value: textOf(result),
    choiceId: result.choice_id,
    employeeId: result.employee_id,
    // A typed name (no employee picked) comes back in value_text.
    employeeName: step.answer_type === "employee" && result.employee_id === null ? (result.value_text ?? "") : "",
    note: result.note ?? "",
    keepProofIds: result.proofs.map((proof) => proof.id),
    keepAttachmentIds: result.attachments.map((attachment) => attachment.id),
  };
}

const NUMERIC: ReadonlySet<Step["answer_type"]> = new Set(["number", "money", "decimal"]);

/** Whether the typed value is acceptable for the answer type. */
export function isValueValid(step: Step, value: string): boolean {
  if (!NUMERIC.has(step.answer_type)) return true;
  // item_list rows are checked by `itemsValid`.
  return value.trim() === "" || Number.isFinite(Number(value));
}

/** Builds the multipart input of a step save from a draft. */
export function toSaveInput(step: Step, draft: StepDraft): StepSaveInput {
  const saved = step.result?.proofs.map((proof) => proof.id) ?? [];
  const removed = saved.some((id) => !draft.keepProofIds.includes(id));
  const savedAttachments = step.result?.attachments.map((attachment) => attachment.id) ?? [];
  const removedAttachments = savedAttachments.some((id) => !draft.keepAttachmentIds.includes(id));
  const input: StepSaveInput = {
    note: draft.note.trim() || null,
    keepProofIds: draft.keepProofIds,
    // Sent as proofs_replace=1 only when the person changed them, so removing every proof is possible.
    replaceProofs: removed || draft.newProofs.length > 0,
    proofs: draft.newProofs.map(({ file, kind, tile, capturedAt, fileName }) => ({ file, kind, tile, capturedAt, fileName })),
    keepAttachmentIds: draft.keepAttachmentIds,
    // Same rule as the proofs: sent only when the person changed the list.
    replaceAttachments: removedAttachments || draft.newAttachments.length > 0,
    attachments: draft.newAttachments.map(({ file, fileName }) => ({ file, fileName })),
  };
  if (step.answer_type === "item_list") {
    input.items = itemsToInput(draft.items);
    return input;
  }
  if (step.answer_type === "choice") input.choiceId = draft.choiceId;
  else if (step.answer_type === "employee") {
    input.employeeId = draft.employeeId;
    if (draft.employeeId === null && draft.employeeName.trim()) input.value = draft.employeeName.trim();
  } else if (step.answer_type !== "none") input.value = draft.value.trim() === "" ? null : draft.value.trim();
  return input;
}

/** Whether a step save has anything to send. */
export function hasSomethingToSave(step: Step, draft: StepDraft): boolean {
  const answeredByType: Partial<Record<AnswerType, boolean>> = {
    none: true,
    choice: draft.choiceId !== null,
    employee: draft.employeeId !== null || draft.employeeName.trim() !== "",
    // Taking the last employee off the list is a change to send too.
    item_list: draft.items.some(rowHasInput) || (step.item_source === "employees" && (step.result?.items ?? []).length > 0),
  };
  const answered = answeredByType[step.answer_type] ?? draft.value.trim() !== "";
  const files =
    draft.newProofs.length > 0 || draft.keepProofIds.length > 0 || draft.newAttachments.length > 0 || draft.keepAttachmentIds.length > 0;
  return answered || files;
}

/* ── Merging what the server answers into a draft ──────────────────────── */

/** The groups of fields a person edits and a save carries; the unit of "I am still changing this". */
export type DraftGroup = "value" | "choice" | "employee" | "note" | "proofs" | "attachments" | "items";

const GROUP_OF: Record<keyof StepDraft, DraftGroup> = {
  value: "value",
  choiceId: "choice",
  employeeId: "employee",
  employeeName: "employee",
  note: "note",
  keepProofIds: "proofs",
  newProofs: "proofs",
  keepAttachmentIds: "attachments",
  newAttachments: "attachments",
  items: "items",
};

/** The groups a change touches. */
export function groupsOf(change: Partial<StepDraft>): DraftGroup[] {
  return [...new Set((Object.keys(change) as Array<keyof StepDraft>).map((key) => GROUP_OF[key]))];
}

/**
 * The draft after the server's copy of the step arrived: every group the person has
 * edited since the last send (`dirty`) stays as typed, every other group takes the server's.
 */
export function mergeServer(draft: StepDraft, step: Step, dirty: ReadonlySet<DraftGroup>): StepDraft {
  const server = draftFromStep(step);
  return {
    value: dirty.has("value") ? draft.value : server.value,
    choiceId: dirty.has("choice") ? draft.choiceId : server.choiceId,
    employeeId: dirty.has("employee") ? draft.employeeId : server.employeeId,
    employeeName: dirty.has("employee") ? draft.employeeName : server.employeeName,
    note: dirty.has("note") ? draft.note : server.note,
    keepProofIds: dirty.has("proofs") ? draft.keepProofIds : server.keepProofIds,
    newProofs: dirty.has("proofs") ? draft.newProofs : [],
    keepAttachmentIds: dirty.has("attachments") ? draft.keepAttachmentIds : server.keepAttachmentIds,
    newAttachments: dirty.has("attachments") ? draft.newAttachments : [],
    items: dirty.has("items") ? draft.items : server.items,
  };
}

/** Which saved version of a step result a draft was last merged from. */
export type ResultStamp = { id: number; at: number } | null;

export function stampOf(result: StepResult | null): ResultStamp {
  if (!result) return null;
  const at = Date.parse(result.updated_at);
  return { id: result.id, at: Number.isFinite(at) ? at : 0 };
}

/**
 * Whether `next` is a newer version than `applied`. A list refresh that was already
 * on its way when a save went through carries the older version and must not undo it.
 */
export function isNewerResult(next: StepResult | null, applied: ResultStamp): boolean {
  const stamp = stampOf(next);
  if (!stamp) return false;
  if (!applied) return true;
  return stamp.id > applied.id || (stamp.id === applied.id && stamp.at > applied.at);
}
