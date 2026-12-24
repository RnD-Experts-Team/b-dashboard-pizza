import axios from "axios";
import type {
  BusyDay,
  BusyDayInput,
  CashSettingsInput,
  StoreCashSettings,
  SupplierSchedule,
  SupplierScheduleInput,
  TaskChoice,
  TaskHelpItem,
  TaskStep,
  TaskStepItem,
  TaskTemplate,
  TaskTemplateInput,
  TemplateReportType,
  TaskTrigger,
  TaskTriggerInput,
  TriggerPreview,
  TriggerPreviewOccurrence,
  TriggerPreviewRequest,
  TriggerMetric,
  PreviewInstant,
  HelpKind,
} from "@/types/perfect-day-admin.types";
import {
  ITEM_FLAG_RULES,
  ITEM_SOURCES,
  LIMIT_COMPARISONS,
  METRIC_UNITS,
  SCHEDULE_SUPPLIERS,
  TEMPLATE_ICONS,
  type ItemFlagRule,
  type ItemSource,
  type ScheduleSupplier,
  type TemplateIcon,
} from "@/types/perfect-day-admin.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day setup (head side) — Component → hook → THIS → /api/data/…     */
/*  Contract: LC_PIZZA_DATA/docs/PERFECT-DAY.md §4 "Head side". Every path    */
/*  below is a BFF route under app/api/data/; store ids are store NUMBERS.    */
/* ────────────────────────────────────────────────────────────────────────── */

const TIMEOUT_MS = 20_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY = 429;
const HTTP_UNAVAILABLE = 503;
const HTTP_GATEWAY_TIMEOUT = 504;
const HTTP_SERVER_ERROR = 500;
const MAX_DETAILS = 6;
const HHMM_LENGTH = 5;
const DATE_LENGTH = 10;
const FIRST_ISO_DAY = 1;
const LAST_ISO_DAY = 7;
const ACCOUNT_ENDING_LENGTH = 4;
/** Matches the BFF's upload timeout (120 s) plus a little slack. */
const UPLOAD_TIMEOUT_MS = 125_000;

/* ── Errors ─────────────────────────────────────────────────────────────── */

export type PerfectDayErrorCode =
  | "NOT_AUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "BUSY"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "SERVER_ERROR"
  | "UNKNOWN";

export class PerfectDayError extends Error {
  readonly code: PerfectDayErrorCode;
  /** Laravel's field → messages map on a 422 (keys like `steps.0.title`). */
  readonly fieldErrors: Record<string, string[]>;

  constructor(message: string, code: PerfectDayErrorCode, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.name = "PerfectDayError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }

  /** The message plus the first few field messages, for one inline alert. */
  get details(): string[] {
    return Object.values(this.fieldErrors).flat().slice(0, MAX_DETAILS);
  }
}

function toError(err: unknown): PerfectDayError {
  if (!axios.isAxiosError(err)) {
    return new PerfectDayError(err instanceof Error ? err.message : "Unexpected error.", "UNKNOWN");
  }
  const status = err.response?.status;
  const data = err.response?.data as
    | { error?: { message?: string; details?: { errors?: Record<string, string[]> } }; message?: string }
    | undefined;
  const message = data?.error?.message || data?.message || err.message;
  const fieldErrors = data?.error?.details?.errors ?? {};

  if (err.code === "ECONNABORTED") return new PerfectDayError(message, "TIMEOUT");
  if (!err.response) return new PerfectDayError(message, "NETWORK_ERROR");
  if (status === HTTP_UNAUTHORIZED) return new PerfectDayError(message, "NOT_AUTHENTICATED");
  if (status === HTTP_FORBIDDEN) return new PerfectDayError(message, "FORBIDDEN");
  if (status === HTTP_NOT_FOUND) return new PerfectDayError(message, "NOT_FOUND");
  if (status === HTTP_CONFLICT || status === HTTP_UNPROCESSABLE) return new PerfectDayError(message, "VALIDATION_ERROR", fieldErrors);
  if (status === HTTP_TOO_MANY || status === HTTP_UNAVAILABLE) return new PerfectDayError(message, "BUSY");
  if (status === HTTP_GATEWAY_TIMEOUT) return new PerfectDayError(message, "TIMEOUT");
  if (status && status >= HTTP_SERVER_ERROR) return new PerfectDayError(message, "SERVER_ERROR");
  return new PerfectDayError(message, "UNKNOWN");
}

/* ── Transport ──────────────────────────────────────────────────────────── */

// Duplicated per service by convention (see labor.service.ts).
function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.state?.token ?? null;
  } catch {
    return null;
  }
}

async function call<T>(
  method: "get" | "post" | "put" | "patch" | "delete",
  path: string,
  options: { params?: Record<string, string>; data?: unknown; timeout?: number } = {},
): Promise<T> {
  const token = getToken();
  if (!token) throw new PerfectDayError("You must be logged in.", "NOT_AUTHENTICATED");
  try {
    const res = await axios.request<T>({
      method,
      url: `/api/data${path}`,
      params: options.params,
      data: options.data,
      timeout: options.timeout ?? TIMEOUT_MS,
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    return res.data;
  } catch (err) {
    throw toError(err);
  }
}

const seg = (v: string | number) => encodeURIComponent(String(v));

/* ── Lenient readers ────────────────────────────────────────────────────── */
/* The contract does not pin list wrappers or every nested shape, so reads
   accept a bare array or Laravel's `{ data: [...] }` and fill the gaps. */

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);

function rows(payload: unknown): Raw[] {
  if (Array.isArray(payload)) return payload.filter(isObj);
  if (isObj(payload) && Array.isArray(payload.data)) return payload.data.filter(isObj);
  return [];
}

function one(payload: unknown): Raw {
  if (isObj(payload) && isObj(payload.data)) return payload.data;
  return isObj(payload) ? payload : {};
}

const text = (v: unknown): string => {
  if (typeof v === "string") return v;
  return v == null ? "" : String(v);
};
const textOrNull = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const numOrNull = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const num = (v: unknown, fallback = 0): number => numOrNull(v) ?? fallback;
/** A template icon the engine accepts, else null (the category's icon). */
const templateIconOrNull = (v: unknown): TemplateIcon | null => {
  const name = textOrNull(v);
  return name !== null && (TEMPLATE_ICONS as readonly string[]).includes(name) ? (name as TemplateIcon) : null;
};
/** `v` when it is one of `allowed`, else null (an unknown value from a newer upstream is dropped). */
function oneOf<T extends string>(allowed: readonly T[], v: unknown): T | null {
  const name = textOrNull(v);
  return name !== null && (allowed as readonly string[]).includes(name) ? (name as T) : null;
}
const bool = (v: unknown, fallback = false): boolean => (v == null ? fallback : v === true || v === 1 || v === "1");
const dateOnly = (v: unknown): string => (typeof v === "string" ? v.slice(0, DATE_LENGTH) : "");
const hhmm = (v: unknown): string | null => (typeof v === "string" && v ? v.slice(0, HHMM_LENGTH) : null);

function toHelp(raw: Raw, stepId: number | null): TaskHelpItem {
  return {
    id: num(raw.id),
    kind: text(raw.kind) as HelpKind,
    label: text(raw.label),
    url: textOrNull(raw.url),
    step_id: numOrNull(raw.step_id) ?? stepId,
  };
}

function toChoice(raw: Raw, index: number): TaskChoice {
  return {
    id: numOrNull(raw.id) ?? undefined,
    position: num(raw.position, index + 1),
    label: text(raw.label),
    follow_up_template_id: numOrNull(raw.follow_up_template_id),
    follow_up_due_minutes: numOrNull(raw.follow_up_due_minutes),
    action: (textOrNull(raw.action) as TaskChoice["action"]) ?? null,
  };
}

function toStepItem(raw: Raw, index: number): TaskStepItem & { position: number } {
  return {
    id: numOrNull(raw.id) ?? undefined,
    label: text(raw.label),
    unit: textOrNull(raw.unit),
    position: num(raw.position, index + 1),
  };
}

function toStep(raw: Raw, index: number): TaskStep {
  return {
    id: numOrNull(raw.id) ?? undefined,
    only_if_yes_step_id: numOrNull(raw.only_if_yes_step_id),
    position: num(raw.position, index + 1),
    slug: text(raw.slug),
    title: text(raw.title),
    tip: textOrNull(raw.tip),
    answer_type: (text(raw.answer_type) || "none") as TaskStep["answer_type"],
    answer_required: bool(raw.answer_required),
    proof_type: (text(raw.proof_type) || "none") as TaskStep["proof_type"],
    proof_required: bool(raw.proof_required),
    proof_multiple: bool(raw.proof_multiple),
    camera_tile: (textOrNull(raw.camera_tile) as TaskStep["camera_tile"]) ?? null,
    check_type: (textOrNull(raw.check_type) as TaskStep["check_type"]) ?? null,
    check_setting: (textOrNull(raw.check_setting) as TaskStep["check_setting"]) ?? null,
    check_percent: numOrNull(raw.check_percent),
    item_source: oneOf<ItemSource>(ITEM_SOURCES, raw.item_source),
    item_value_label: textOrNull(raw.item_value_label),
    item_second_label: textOrNull(raw.item_second_label),
    item_flag_rule: oneOf<ItemFlagRule>(ITEM_FLAG_RULES, raw.item_flag_rule),
    exception_template_id: numOrNull(raw.exception_template_id),
    items: rows(raw.items)
      .map(toStepItem)
      .sort((a, b) => a.position - b.position)
      .map(({ id, label, unit }) => ({ id, label, unit })),
    choices: rows(raw.choices).map(toChoice).sort((a, b) => a.position - b.position),
  };
}

function toRoleName(raw: unknown): string {
  if (isObj(raw)) return text(raw.role_name ?? raw.name);
  return text(raw);
}

function toReportType(raw: Raw, index: number): TemplateReportType {
  return {
    id: numOrNull(raw.id) ?? undefined,
    label: text(raw.label),
    // Any one holder of any listed role may OK it; an entry may be a plain name or a { role_name } row.
    approval_roles: (Array.isArray(raw.approval_roles) ? raw.approval_roles : []).map(toRoleName).filter((role) => role !== ""),
    is_active: bool(raw.is_active, true),
    position: num(raw.position, index + 1),
    used_count: num(raw.used_count),
  };
}

function toTemplate(raw: Raw): TaskTemplate {
  const stepRows = rows(raw.steps);
  const steps = stepRows.map(toStep).sort((a, b) => a.position - b.position);

  // Help may come on the template (`help`, with a step_id on step items) and/or inside each step.
  const help: TaskHelpItem[] = rows(raw.help ?? raw.help_items).map((h) => toHelp(h, null));
  stepRows.forEach((s) => {
    const stepId = numOrNull(s.id);
    rows(s.help ?? s.help_items).forEach((h) => {
      const item = toHelp(h, stepId);
      if (!help.some((x) => x.id === item.id)) help.push(item);
    });
  });

  const triggerRows = rows(raw.triggers);
  const storeCount =
    numOrNull(raw.stores_count) ??
    numOrNull(raw.triggers_stores_count) ??
    (triggerRows.length > 0 ? new Set(triggerRows.map((t) => text(t.store_id))).size : null);

  return {
    id: num(raw.id),
    name: text(raw.name),
    slug: text(raw.slug),
    category: text(raw.category) as TaskTemplate["category"],
    description: textOrNull(raw.description),
    tip: textOrNull(raw.tip),
    fill_mode: (text(raw.fill_mode) || "store_once") as TaskTemplate["fill_mode"],
    icon: templateIconOrNull(raw.icon),
    is_active: bool(raw.is_active, true),
    stays_open: bool(raw.stays_open),
    sort_order: num(raw.sort_order),
    deleted_at: textOrNull(raw.deleted_at),
    roles: Array.isArray(raw.roles) ? raw.roles.map(toRoleName).filter(Boolean) : [],
    overseer_roles: Array.isArray(raw.overseer_roles) ? raw.overseer_roles.map(toRoleName).filter(Boolean) : [],
    report_types: rows(raw.report_types)
      .map(toReportType)
      .sort((a, b) => a.position - b.position),
    steps,
    help,
    steps_count: numOrNull(raw.steps_count) ?? (Array.isArray(raw.steps) ? raw.steps.length : null),
    stores_count: storeCount,
  };
}

function toTrigger(raw: Raw): TaskTrigger {
  return {
    id: num(raw.id),
    store_id: text(raw.store_id),
    type: text(raw.type) as TaskTrigger["type"],
    offset_minutes: num(raw.offset_minutes),
    appear_before_minutes: num(raw.appear_before_minutes),
    late_after_minutes: numOrNull(raw.late_after_minutes),
    frequency_type: (textOrNull(raw.frequency_type) as TaskTrigger["frequency_type"]) ?? null,
    interval: Math.max(1, num(raw.interval, 1)),
    month_day: numOrNull(raw.month_day),
    week_of_month: numOrNull(raw.week_of_month),
    week_day: numOrNull(raw.week_day),
    year_month: numOrNull(raw.year_month),
    due_time: hhmm(raw.due_time),
    due_day_offset: num(raw.due_day_offset),
    due_zone: (text(raw.due_zone) || "store") as TaskTrigger["due_zone"],
    repeat_minutes: numOrNull(raw.repeat_minutes),
    supplier: textOrNull(raw.supplier),
    metric: textOrNull(raw.metric),
    comparison: oneOf(LIMIT_COMPARISONS, raw.comparison),
    limit_value: numOrNull(raw.limit_value),
    busy_days: (text(raw.busy_days) || "any") as TaskTrigger["busy_days"],
    starts_at: dateOnly(raw.starts_at),
    ends_at: dateOnly(raw.ends_at) || null,
    is_active: bool(raw.is_active, true),
    week_days: (Array.isArray(raw.week_days) ? raw.week_days : []).map(Number).filter((n) => n >= FIRST_ISO_DAY && n <= LAST_ISO_DAY),
  };
}

function toBusyDay(raw: Raw): BusyDay {
  return {
    id: num(raw.id),
    store_id: textOrNull(raw.store_id),
    date: dateOnly(raw.date),
    label: text(raw.label),
  };
}

function toCash(raw: Raw, nameFallback: string | null = null): StoreCashSettings {
  const store = isObj(raw.store) ? raw.store : null;
  const ending = textOrNull(raw.bank_account_ending);
  return {
    store_id: text(raw.store_id ?? store?.store_number),
    store_name: textOrNull(raw.store_name ?? store?.name) ?? nameFallback,
    safe_fund_amount: raw.safe_fund_amount == null ? null : (raw.safe_fund_amount as string | number),
    register_float: raw.register_float == null ? null : (raw.register_float as string | number),
    over_short_tolerance: raw.over_short_tolerance == null ? null : (raw.over_short_tolerance as string | number),
    deposit_weekday: numOrNull(raw.deposit_weekday),
    bank_name: textOrNull(raw.bank_name),
    // Never hold more than the last four characters, whatever the upstream sent.
    bank_account_ending: ending ? ending.slice(-ACCOUNT_ENDING_LENGTH) : null,
  };
}

/** One schedule row; [] when the supplier is not one this screen knows (never guessed). */
function toSupplierSchedules(raw: Raw): SupplierSchedule[] {
  const supplier = oneOf<ScheduleSupplier>(SCHEDULE_SUPPLIERS, raw.supplier);
  if (supplier === null) return [];
  return [
    {
      store_id: text(raw.store_id),
      store_name: textOrNull(raw.store_name),
      supplier,
      supplier_label: textOrNull(raw.supplier_label),
      cutoff_weekday: num(raw.cutoff_weekday, FIRST_ISO_DAY),
      cutoff_time: hhmm(raw.cutoff_time) ?? "",
      delivery_weekday: numOrNull(raw.delivery_weekday),
      next_cutoff_on: dateOnly(raw.next_cutoff_on) || null,
    },
  ];
}

/* ── Service ────────────────────────────────────────────────────────────── */

export interface HelpUpload {
  kind: HelpKind;
  label: string;
  url?: string;
  file?: File;
  /** null/undefined = the template's own help. */
  stepId?: number | null;
}

export const perfectDayAdminService = {
  /* Templates */

  async listTemplates(withTrashed = true): Promise<TaskTemplate[]> {
    const data = await call<unknown>("get", "/task-templates", { params: withTrashed ? { with_trashed: "1" } : undefined });
    return rows(data).map(toTemplate);
  },

  async getTemplate(id: number): Promise<TaskTemplate> {
    return toTemplate(one(await call<unknown>("get", `/task-templates/${seg(id)}`)));
  },

  async createTemplate(input: TaskTemplateInput): Promise<TaskTemplate> {
    return toTemplate(one(await call<unknown>("post", "/task-templates", { data: input })));
  },

  async updateTemplate(id: number, input: TaskTemplateInput): Promise<TaskTemplate> {
    return toTemplate(one(await call<unknown>("put", `/task-templates/${seg(id)}`, { data: input })));
  },

  async deleteTemplate(id: number): Promise<void> {
    await call<unknown>("delete", `/task-templates/${seg(id)}`);
  },

  async restoreTemplate(id: number): Promise<void> {
    await call<unknown>("patch", `/task-templates/${seg(id)}/restore`);
  },

  /* Help (links and uploaded files) */

  async addHelp(templateId: number, upload: HelpUpload): Promise<TaskHelpItem> {
    const form = new FormData();
    form.append("kind", upload.kind);
    form.append("label", upload.label);
    if (upload.url) form.append("url", upload.url);
    if (upload.file) form.append("file", upload.file, upload.file.name);
    if (upload.stepId != null) form.append("step_id", String(upload.stepId));
    const data = await call<unknown>("post", `/task-templates/${seg(templateId)}/help`, {
      data: form,
      timeout: UPLOAD_TIMEOUT_MS,
    });
    return toHelp(one(data), upload.stepId ?? null);
  },

  async deleteHelp(id: number): Promise<void> {
    await call<unknown>("delete", `/task-help/${seg(id)}`);
  },

  /* Triggers (replace-all) */

  async getTriggers(templateId: number): Promise<TaskTrigger[]> {
    return rows(await call<unknown>("get", `/task-templates/${seg(templateId)}/triggers`)).map(toTrigger);
  },

  async replaceTriggers(templateId: number, triggers: TaskTriggerInput[]): Promise<void> {
    await call<unknown>("put", `/task-templates/${seg(templateId)}/triggers`, { data: { triggers } });
  },

  /**
   * What one trigger (saved or a draft) makes at one store, worked out by the server's generator. Head
   * only. Takes an abort signal so a newer edit can drop the answer to an older one.
   */
  async previewTrigger(templateId: number, body: TriggerPreviewRequest, signal?: AbortSignal): Promise<TriggerPreview> {
    const token = getToken();
    if (!token) throw new PerfectDayError("You must be logged in.", "NOT_AUTHENTICATED");
    try {
      const res = await axios.post<unknown>(`/api/data/task-templates/${seg(templateId)}/triggers/preview`, body, {
        signal,
        timeout: TIMEOUT_MS,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      });
      return toPreview(one(res.data));
    } catch (err) {
      throw toError(err);
    }
  },

  /* Busy days */

  async listBusyDays(from: string, to: string): Promise<BusyDay[]> {
    return rows(await call<unknown>("get", "/busy-days", { params: { from, to } })).map(toBusyDay);
  },

  async createBusyDay(input: BusyDayInput): Promise<BusyDay> {
    return toBusyDay(one(await call<unknown>("post", "/busy-days", { data: input })));
  },

  async deleteBusyDay(id: number): Promise<void> {
    await call<unknown>("delete", `/busy-days/${seg(id)}`);
  },

  /* Cash settings */

  async listCashSettings(): Promise<StoreCashSettings[]> {
    const data = await call<unknown>("get", "/cash-settings");
    // Either a list of rows, or an object keyed by store number.
    if (isObj(data) && !Array.isArray(data.data) && !("store_id" in data)) {
      return Object.entries(data).flatMap(([storeId, value]) =>
        isObj(value) ? [toCash({ store_id: storeId, ...value })] : [],
      );
    }
    return rows(data).map((r) => toCash(r));
  },

  /* Yesterday's numbers a pos_limit trigger can check */

  async listTriggerMetrics(): Promise<TriggerMetric[]> {
    const data = await call<unknown>("get", "/trigger-metrics");
    const metrics = isObj(data) && Array.isArray(data.metrics) ? data.metrics : rows(data);
    return metrics.filter(isObj).flatMap(toMetric);
  },

  /* Supplier schedules (order cutoffs and delivery days) */

  async listSupplierSchedules(): Promise<SupplierSchedule[]> {
    return rows(await call<unknown>("get", "/supplier-schedules")).flatMap(toSupplierSchedules);
  },

  /** Replaces the store's rows and returns them. `storeNumber` is the store number, never the numeric id. */
  async saveSupplierSchedules(storeNumber: string, schedules: SupplierScheduleInput[]): Promise<SupplierSchedule[]> {
    const data = await call<unknown>("put", `/supplier-schedules/${seg(storeNumber)}`, { data: { schedules } });
    return rows(data).flatMap(toSupplierSchedules);
  },

  /** `storeNumber` is the store number (03795-00012), never the numeric id. */
  async saveCashSettings(storeNumber: string, input: CashSettingsInput): Promise<void> {
    await call<unknown>("put", `/cash-settings/${seg(storeNumber)}`, { data: input });
  },
};

/* ── Trigger preview readers ────────────────────────────────────────────── */

function toInstant(raw: unknown): PreviewInstant | null {
  if (!isObj(raw) || !text(raw.utc)) return null;
  return {
    utc: text(raw.utc),
    store: text(raw.store),
    store_label: text(raw.store_label),
    damascus: text(raw.damascus),
    damascus_label: text(raw.damascus_label),
  };
}

function toOccurrence(raw: Raw): TriggerPreviewOccurrence[] {
  const appears = toInstant(raw.appears);
  const due = toInstant(raw.due);
  if (!appears || !due) return [];
  return [{ business_date: dateOnly(raw.business_date), subject: textOrNull(raw.subject), appears, due, late: toInstant(raw.late) }];
}

function toPreview(raw: Raw): TriggerPreview {
  const store = isObj(raw.store) ? raw.store : {};
  const depends = isObj(raw.depends_on) ? raw.depends_on : null;
  return {
    store: {
      store_id: text(store.store_id),
      name: text(store.name),
      timezone: text(store.timezone),
      timezone_set: bool(store.timezone_set, true),
      opens: textOrNull(store.opens),
      closes: textOrNull(store.closes),
    },
    sentence: text(raw.sentence),
    depends_on: depends ? { source: text(depends.source), examples: Array.isArray(depends.examples) ? depends.examples.map(text).filter(Boolean) : [] } : null,
    occurrences: (Array.isArray(raw.occurrences) ? raw.occurrences.filter(isObj) : []).flatMap(toOccurrence),
    warnings: (Array.isArray(raw.warnings) ? raw.warnings.filter(isObj) : []).map((w) => ({ code: text(w.code), message: text(w.message) })),
    limit_history: Array.isArray(raw.limit_history)
      ? raw.limit_history.filter(isObj).map((d) => ({ business_date: dateOnly(d.business_date), value: numOrNull(d.value), missed: bool(d.missed) }))
      : undefined,
  };
}

/** One metric of the catalog; [] when its unit is not one the editor can show (never guessed). */
function toMetric(raw: Raw): TriggerMetric[] {
  const unit = oneOf(METRIC_UNITS, raw.unit);
  const key = text(raw.key);
  if (!unit || !key) return [];
  const suggested = isObj(raw.suggested) ? raw.suggested : null;
  const comparison = suggested ? oneOf(LIMIT_COMPARISONS, suggested.comparison) : null;
  const limit = suggested ? numOrNull(suggested.limit) : null;
  return [
    {
      key,
      label: text(raw.label) || key,
      unit,
      description: textOrNull(raw.description),
      suggested: comparison && limit !== null ? { comparison, limit } : null,
    },
  ];
}
