import axios from "axios";
import type {
  ApprovalTask,
  ApprovalsResponse,
  CashSettings,
  HandoverInput,
  HandoverPatch,
  HandoversResponse,
  MissingItem,
  PerfectDayErrorCode,
  ReportInput,
  StepHistoryResponse,
  StepSaveInput,
  StepSaveResponse,
  TaskInstance,
  TasksRangeQuery,
  TasksRangeResponse,
  TasksResponse,
} from "@/types/perfect-day.types";
import { BUSY_MESSAGE } from "@/lib/api/utils/error";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day service: component → hook → THIS → /api/data/stores/{store}/  */
/*  tasks/** (BFF) → Data engine. Contract: LC_PIZZA_DATA/docs/PERFECT-DAY.md */
/*  §4 "Store side". Every path takes the store NUMBER (03795-00012).         */
/* ────────────────────────────────────────────────────────────────────────── */

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
/** A step save can carry photos or a video. */
const UPLOAD_TIMEOUT_MS = 120_000;
const HTTP_SERVER_ERROR_FROM = 500;
const HTTP_UNAVAILABLE = 503;
const TOKEN_KEY = "auth-token";

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY = 429;

const CODE_BY_STATUS: Record<number, PerfectDayErrorCode> = {
  [HTTP_UNAUTHORIZED]: "NOT_AUTHENTICATED",
  [HTTP_FORBIDDEN]: "FORBIDDEN",
  [HTTP_NOT_FOUND]: "NOT_FOUND",
  [HTTP_CONFLICT]: "CONFLICT",
  [HTTP_UNPROCESSABLE]: "VALIDATION_ERROR",
  [HTTP_TOO_MANY]: "RATE_LIMITED",
};

const RETRYABLE_CODES: PerfectDayErrorCode[] = ["TIMEOUT", "NETWORK_ERROR", "SERVER_ERROR"];

export class PerfectDayError extends Error {
  readonly code: PerfectDayErrorCode;
  readonly status: number | null;
  readonly retryable: boolean;
  /** 422 on "Done": what each step still needs. */
  readonly missing: MissingItem[];
  /** 422 `note_required`: a failed check must be explained in a note. */
  readonly noteRequired: boolean;
  /** 422 field errors, as Data sends them. */
  readonly fieldErrors: Record<string, string[]>;

  constructor(
    message: string,
    code: PerfectDayErrorCode,
    extra: { status?: number | null; missing?: MissingItem[]; noteRequired?: boolean; fieldErrors?: Record<string, string[]> } = {},
  ) {
    super(message);
    this.name = "PerfectDayError";
    this.code = code;
    this.status = extra.status ?? null;
    this.retryable = RETRYABLE_CODES.includes(code);
    this.missing = extra.missing ?? [];
    this.noteRequired = extra.noteRequired ?? false;
    this.fieldErrors = extra.fieldErrors ?? {};
  }
}

interface EnvelopeDetails {
  errors?: Record<string, string[]>;
  missing?: MissingItem[];
  code?: string;
}

interface Envelope {
  message?: string;
  error?: { message?: string; details?: EnvelopeDetails };
}

const NOTE_REQUIRED = "note_required";

function readToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const token = (parsed as { state?: { token?: unknown } } | null)?.state?.token;
    return typeof token === "string" ? token : null;
  } catch {
    return null;
  }
}

function headers(): Record<string, string> {
  const token = readToken();
  if (!token) throw new PerfectDayError("You must be logged in.", "NOT_AUTHENTICATED");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

/** Turns anything thrown by axios into one PerfectDayError. */
function toError(err: unknown): PerfectDayError {
  if (err instanceof PerfectDayError) return err;
  if (!axios.isAxiosError(err)) {
    return new PerfectDayError(err instanceof Error ? err.message : "An unexpected error occurred.", "UNKNOWN");
  }
  const status = err.response?.status ?? null;
  const data = (err.response?.data ?? {}) as Envelope;
  const details = data.error?.details;
  const message = data.error?.message || data.message || err.message || "An unexpected error occurred.";

  if (err.code === "ECONNABORTED" || err.message?.includes("timeout")) {
    return new PerfectDayError("The request timed out. Please try again.", "TIMEOUT", { status });
  }
  if (status === null) {
    return new PerfectDayError("Network error. Please check your connection.", "NETWORK_ERROR");
  }
  const known = CODE_BY_STATUS[status];
  if (known) {
    const fieldErrors = details?.errors ?? {};
    return new PerfectDayError(message, known, {
      status,
      missing: details?.missing ?? [],
      fieldErrors,
      noteRequired: details?.code === NOTE_REQUIRED || "note" in fieldErrors,
    });
  }
  if (status >= HTTP_SERVER_ERROR_FROM) {
    return new PerfectDayError(status === HTTP_UNAVAILABLE ? BUSY_MESSAGE : "Server error. Please try again later.", "SERVER_ERROR", {
      status,
    });
  }
  return new PerfectDayError(message, "UNKNOWN", { status });
}

const storeBase = (store: string) => `/api/data/stores/${encodeURIComponent(store)}`;
const taskBase = (store: string, id: number) => `${storeBase(store)}/tasks/${id}`;

/** "Leave a task" as multipart: the optional fields are left out, the pictures travel as `files[]`. */
function buildHandoverForm(input: HandoverInput): FormData {
  const form = new FormData();
  form.append("title", input.title);
  if (input.details) form.append("details", input.details);
  form.append("appears_at", input.appears_at);
  if (input.due_at) form.append("due_at", input.due_at);
  if (input.for_user_id != null) form.append("for_user_id", String(input.for_user_id));
  (input.files ?? []).forEach((file) => form.append("files[]", file, file.name));
  return form;
}

/** A boolean answer travels as "1" / "0"; numbers and text as they are. */
function valueField(value: NonNullable<StepSaveInput["value"]>): string {
  if (typeof value === "boolean") return value ? "1" : "0";
  return String(value);
}

/** An item row's fields as multipart (`items[0][value]`); null fields are left out, booleans are 1 / 0. */
function appendItems(form: FormData, items: StepSaveInput["items"]): void {
  // A form has no empty list: a blank field clears the saved rows.
  if (items?.length === 0) form.append("items", "");
  (items ?? []).forEach((item, index) => {
    Object.entries(item)
      .filter(([, value]) => value !== null && value !== undefined)
      .forEach(([field, value]) => form.append(`items[${index}][${field}]`, typeof value === "boolean" ? valueField(value) : String(value)));
  });
}

function buildStepForm(input: StepSaveInput): FormData {
  const form = new FormData();
  if (input.value !== undefined && input.value !== null) form.append("value", valueField(input.value));
  if (input.choiceId != null) form.append("choice_id", String(input.choiceId));
  if (input.employeeId != null) form.append("employee_id", String(input.employeeId));
  if (input.note) form.append("note", input.note);
  appendItems(form, input.items);
  if (input.replaceProofs) form.append("proofs_replace", "1");
  (input.keepProofIds ?? []).forEach((id) => form.append("keep_proof_ids[]", String(id)));
  (input.proofs ?? []).forEach((proof, index) => {
    const name = proof.fileName ?? (proof.file instanceof File ? proof.file.name : `proof-${index + 1}`);
    form.append("proofs[]", proof.file, name);
    form.append("proof_kinds[]", proof.kind);
    form.append("proof_tiles[]", proof.tile ?? "");
    form.append("proof_captured_at[]", proof.capturedAt ?? "");
  });
  // Files on the note: not proof, same replace rule as the proofs.
  if (input.replaceAttachments) form.append("attachments_replace", "1");
  (input.keepAttachmentIds ?? []).forEach((id) => form.append("keep_attachment_ids[]", String(id)));
  (input.attachments ?? []).forEach((attachment, index) => {
    const name = attachment.fileName ?? (attachment.file instanceof File ? attachment.file.name : `attachment-${index + 1}`);
    form.append("attachments[]", attachment.file, name);
  });
  return form;
}

async function run<T>(request: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await request()).data;
  } catch (err) {
    // A request the caller aborted stays axios's own cancel error, so `axios.isCancel` still tells it apart.
    if (axios.isCancel(err)) throw err;
    throw toError(err);
  }
}

/**
 * A GET through the same auth header and error mapping, for the sibling
 * Perfect Day services (Task review). `url` is a BFF path under /api/data.
 */
export function perfectDayGet<T>(url: string, params?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  return run(() => axios.get<T>(url, { headers: headers(), timeout: READ_TIMEOUT_MS, signal, params }));
}

export const perfectDayService = {
  /** The day's list. Instances that have not appeared yet are left out unless `includeUpcoming`. */
  getTasks(store: string, date?: string, options: { includeUpcoming?: boolean; signal?: AbortSignal } = {}): Promise<TasksResponse> {
    return run(() =>
      axios.get<TasksResponse>(`${storeBase(store)}/tasks`, {
        headers: headers(),
        timeout: READ_TIMEOUT_MS,
        signal: options.signal,
        params: { ...(date ? { date } : {}), ...(options.includeUpcoming ? { include_upcoming: 1 } : {}) },
      }),
    );
  },

  /** History: tasks without steps. */
  getRange(store: string, query: TasksRangeQuery, signal?: AbortSignal): Promise<TasksRangeResponse> {
    return run(() =>
      axios.get<TasksRangeResponse>(`${storeBase(store)}/tasks/range`, {
        headers: headers(),
        timeout: READ_TIMEOUT_MS,
        signal,
        params: query,
      }),
    );
  },

  getTask(store: string, id: number, signal?: AbortSignal): Promise<TaskInstance> {
    return run(() => axios.get<TaskInstance>(taskBase(store, id), { headers: headers(), timeout: READ_TIMEOUT_MS, signal }));
  },

  /** Multipart. Saving again supersedes the previous result. */
  saveStep(store: string, id: number, stepId: number, input: StepSaveInput): Promise<StepSaveResponse> {
    const withFiles = (input.proofs ?? []).length > 0 || (input.attachments ?? []).length > 0;
    return run(() =>
      axios.post<StepSaveResponse>(`${taskBase(store, id)}/steps/${stepId}`, buildStepForm(input), {
        // No Content-Type: axios adds the multipart boundary itself.
        headers: headers(),
        timeout: withFiles ? UPLOAD_TIMEOUT_MS : WRITE_TIMEOUT_MS,
      }),
    );
  },

  /** 422 carries `missing`, see PerfectDayError. */
  complete(store: string, id: number): Promise<TaskInstance> {
    return run(() => axios.post<TaskInstance>(`${taskBase(store, id)}/complete`, null, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  skip(store: string, id: number, reason: string): Promise<TaskInstance> {
    return run(() =>
      axios.post<TaskInstance>(`${taskBase(store, id)}/skip`, { reason }, { headers: headers(), timeout: WRITE_TIMEOUT_MS }),
    );
  },

  /** A report filed by mistake: only its creator, only while nothing is answered or decided. */
  cancel(store: string, id: number): Promise<TaskInstance> {
    return run(() => axios.post<TaskInstance>(`${taskBase(store, id)}/cancel`, null, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  reopen(store: string, id: number): Promise<TaskInstance> {
    return run(() => axios.post<TaskInstance>(`${taskBase(store, id)}/reopen`, null, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  snooze(store: string, id: number, minutes: number): Promise<unknown> {
    return run(() => axios.post<unknown>(`${taskBase(store, id)}/snooze`, { minutes }, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  /** "Something happened": creates an open task due now from a report_it template, under a type when it has any. */
  report(store: string, templateId: number, input: ReportInput = {}): Promise<TaskInstance> {
    return run(() =>
      axios.post<TaskInstance>(
        `${storeBase(store)}/tasks/report`,
        {
          template_id: templateId,
          ...(input.reportTypeId != null ? { report_type_id: input.reportTypeId } : {}),
          ...(input.note ? { note: input.note } : {}),
        },
        { headers: headers(), timeout: WRITE_TIMEOUT_MS },
      ),
    );
  },

  /** "Leave a task": what the caller left (open, upcoming first), the store's next times and its managers. */
  listHandovers(store: string, signal?: AbortSignal): Promise<HandoversResponse> {
    return run(() =>
      axios.get<HandoversResponse>(`${storeBase(store)}/handovers`, { headers: headers(), timeout: READ_TIMEOUT_MS, signal, params: { mine: 1 } }),
    );
  },

  /** Multipart (one optional picture). 422 carries the field errors. */
  leaveTask(store: string, input: HandoverInput): Promise<TaskInstance> {
    const withFiles = (input.files ?? []).length > 0;
    return run(() =>
      axios.post<TaskInstance>(`${storeBase(store)}/handovers`, buildHandoverForm(input), {
        headers: headers(),
        timeout: withFiles ? UPLOAD_TIMEOUT_MS : WRITE_TIMEOUT_MS,
      }),
    );
  },

  /** Only the person who left it, only while it is open. */
  updateHandover(store: string, id: number, patch: HandoverPatch): Promise<TaskInstance> {
    return run(() => axios.patch<TaskInstance>(`${storeBase(store)}/handovers/${id}`, patch, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  /** Cancels the task ("Withdrawn by <name>"); same rule as `updateHandover`. */
  async withdrawHandover(store: string, id: number): Promise<void> {
    await run(() => axios.delete<unknown>(`${storeBase(store)}/handovers/${id}`, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  /** The pending approvals the caller may decide, across these stores (store NUMBERS), oldest first. */
  async getApprovals(stores: string[], signal?: AbortSignal): Promise<ApprovalTask[]> {
    const res = await run(() =>
      axios.get<ApprovalsResponse>("/api/data/approvals", {
        headers: headers(),
        timeout: READ_TIMEOUT_MS,
        signal,
        params: { stores },
      }),
    );
    return res.approvals ?? [];
  },

  /** 409 when somebody already decided; the message says who. */
  approve(store: string, id: number): Promise<TaskInstance> {
    return run(() => axios.post<TaskInstance>(`${taskBase(store, id)}/approve`, null, { headers: headers(), timeout: WRITE_TIMEOUT_MS }));
  },

  reject(store: string, id: number, reason: string): Promise<TaskInstance> {
    return run(() =>
      axios.post<TaskInstance>(`${taskBase(store, id)}/reject`, { reason }, { headers: headers(), timeout: WRITE_TIMEOUT_MS }),
    );
  },

  /** Every saved version of one step's answer, newest first. */
  async getStepHistory(store: string, id: number, stepId: number, signal?: AbortSignal): Promise<StepHistoryResponse["versions"]> {
    const res = await run(() =>
      axios.get<StepHistoryResponse>(`${taskBase(store, id)}/steps/${stepId}/history`, { headers: headers(), timeout: READ_TIMEOUT_MS, signal }),
    );
    return res.versions ?? [];
  },

  getCashSettings(store: string, signal?: AbortSignal): Promise<CashSettings> {
    return run(() => axios.get<CashSettings>(`${storeBase(store)}/cash-settings`, { headers: headers(), timeout: READ_TIMEOUT_MS, signal }));
  },
};
