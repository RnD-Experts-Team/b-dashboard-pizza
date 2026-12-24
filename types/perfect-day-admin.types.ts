/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day setup (head side) — wire types.                               */
/*                                                                            */
/*  Mirrors LC_PIZZA_DATA/docs/PERFECT-DAY.md §1 (tables) and §4 "Head side". */
/*  Field names stay snake_case as on the wire. The allowed values live here  */
/*  once, as const arrays, so the form options and the types never drift.     */
/* ────────────────────────────────────────────────────────────────────────── */

export const TEMPLATE_CATEGORIES = [
  "cash",
  "people",
  "scheduling",
  "store",
  "inventory",
  "ordering",
  "cleaning",
  "reporting",
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const FILL_MODES = ["store_once", "each_manager", "shift_owner"] as const;
export type TaskFillMode = (typeof FILL_MODES)[number];

export const ANSWER_TYPES = [
  "none",
  "boolean",
  "number",
  "money",
  "decimal",
  "text",
  "choice",
  "employee",
  "date",
  "item_list",
  "store",
  "shift",
  "rating",
] as const;
export type AnswerType = (typeof ANSWER_TYPES)[number];

export const PROOF_TYPES = ["none", "camera", "photo", "video", "file", "camera_or_photo"] as const;
export type ProofType = (typeof PROOF_TYPES)[number];

export const CAMERA_TILES = ["making", "landing", "boh", "register", "any", "all"] as const;
export type CameraTile = (typeof CAMERA_TILES)[number];

/** `percent_of_target` is for item_list steps only; the other two for number answers. */
export const CHECK_TYPES = ["equals_setting", "within_pos_tolerance", "percent_of_target"] as const;
export type CheckType = (typeof CHECK_TYPES)[number];

export const CHECK_SETTINGS = ["register_float", "safe_fund"] as const;
export type CheckSetting = (typeof CHECK_SETTINGS)[number];

export const CHOICE_ACTIONS = ["operations_call_off", "operations_no_show", "maintenance_ticket"] as const;
export type ChoiceAction = (typeof CHOICE_ACTIONS)[number];

/** Where an item_list step's rows come from (`fixed` = the rows typed on the step). */
export const ITEM_SOURCES = ["fixed", "free", "employees", "dough_sauce", "pressed_dough", "hnr_items"] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

/** When an item_list row is flagged (null = never). */
export const ITEM_FLAG_RULES = ["below_expected", "second_differs", "value_positive", "unresolved"] as const;
export type ItemFlagRule = (typeof ITEM_FLAG_RULES)[number];

export const HELP_KINDS = ["link", "image", "video", "file"] as const;
export type HelpKind = (typeof HELP_KINDS)[number];

export const TRIGGER_TYPES = [
  "calendar",
  "store_open",
  "store_close",
  "shift_start",
  "shift_end",
  "clock_out",
  "birthday",
  "sensor_out_of_range",
  "pos_ready",
  "pos_limit",
  "deposit_day",
  "interval",
  "order_delivery",
  "supplier_cutoff",
  "follow_up",
  "report_it",
] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

/** The supplier family a `supplier_cutoff` trigger follows (pepsi = a store's PepsiCo or G&J schedule). */
export const CUTOFF_SUPPLIERS = ["pepsi", "blueline"] as const;
export type CutoffSupplier = (typeof CUTOFF_SUPPLIERS)[number];

/** How a `pos_limit` trigger reads its limit: `either_way` = the number's size, plus or minus (over/short beyond ±$5). */
export const LIMIT_COMPARISONS = ["above", "below", "either_way"] as const;
export type LimitComparison = (typeof LIMIT_COMPARISONS)[number];

/** How a metric's number reads: dollars, a percent (0..100) or a count. */
export const METRIC_UNITS = ["money", "percent", "count"] as const;
export type MetricUnit = (typeof METRIC_UNITS)[number];

/** One of yesterday's numbers a `pos_limit` trigger can check (`GET /engine/trigger-metrics`). */
export interface TriggerMetric {
  key: string;
  /** English; the editor words the keys it knows and falls back to this. */
  label: string;
  unit: MetricUnit;
  description: string | null;
  /** What picking it fills in while the limit is still empty. */
  suggested: { comparison: LimitComparison; limit: Decimal } | null;
}

export const FREQUENCY_TYPES = ["daily", "weekly", "monthly", "yearly"] as const;
export type TriggerFrequency = (typeof FREQUENCY_TYPES)[number];

export const BUSY_MODES = ["any", "only", "skip"] as const;
export type BusyMode = (typeof BUSY_MODES)[number];

/** `store` = the store's own time zone. */
export const DUE_ZONES = ["store", "Asia/Damascus"] as const;
export type DueZone = (typeof DUE_ZONES)[number];

/** Laravel sends decimals as strings ("50.00"); either is accepted on read. */
export type Decimal = number | string;

/* ── Templates ──────────────────────────────────────────────────────────── */

export interface TaskChoice {
  id?: number;
  position: number;
  label: string;
  follow_up_template_id: number | null;
  /** Minutes after the choice is saved. */
  follow_up_due_minutes: number | null;
  action: ChoiceAction | null;
}

export interface TaskHelpItem {
  id: number;
  kind: HelpKind;
  label: string;
  /** Absolute; uploaded files are served by the storage disk. */
  url: string | null;
  /** null = the template's own help, otherwise the step it belongs to. */
  step_id: number | null;
}

/** One fixed row of an item_list step (`item_source` fixed), in order. */
export interface TaskStepItem {
  id?: number;
  label: string;
  /** Left out on save when empty. */
  unit?: string | null;
}

export interface TaskStep {
  id?: number;
  /** Asked only when this yes/no step is answered Yes. Set by the catalog; shown here, never sent. */
  only_if_yes_step_id?: number | null;
  position: number;
  slug: string;
  title: string;
  tip: string | null;
  answer_type: AnswerType;
  answer_required: boolean;
  proof_type: ProofType;
  proof_required: boolean;
  proof_multiple: boolean;
  camera_tile: CameraTile | null;
  check_type: CheckType | null;
  check_setting: CheckSetting | null;
  /** percent_of_target: 85 = 85%. */
  check_percent: number | null;
  /** item_list only. */
  item_source: ItemSource | null;
  item_value_label: string | null;
  /** null = one number column. */
  item_second_label: string | null;
  item_flag_rule: ItemFlagRule | null;
  /** A flagged row or a failed check opens one task of this template. */
  exception_template_id: number | null;
  /** The fixed rows (item_source fixed); [] otherwise. */
  items: TaskStepItem[];
  choices: TaskChoice[];
}

/**
 * One "Something happened" type of a report_it template. `approval_roles` empty =
 * no OK needed; otherwise any one holder of any of them may OK it. `position` follows the array order on save; `used_count` is
 * read-only (how many reports were filed under it).
 */
export interface TemplateReportType {
  id?: number;
  label: string;
  approval_roles: string[];
  is_active: boolean;
  position: number;
  used_count: number;
}

/** The part of a type the head sends. */
export type TemplateReportTypeInput = Omit<TemplateReportType, "used_count">;

/**
 * The icons a template may carry (lucide names). The Data engine validates the same list
 * (`TaskTemplate::ICONS`); null = the category's icon.
 */
export const TEMPLATE_ICONS = [
  "banknote", "hand-coins", "arrow-down-up", "wallet", "receipt", "piggy-bank",
  "user-round-pen", "users", "user-x", "arrow-right-left", "heart-pulse", "cake", "phone",
  "package-x", "package", "message-square-warning", "wrench", "thermometer", "flame", "droplets",
  "truck", "shopping-cart", "sparkles", "trash-2", "key-round", "lock", "store", "shield-alert",
  "clipboard-list", "calendar-days", "clock", "camera",
] as const;
export type TemplateIcon = (typeof TEMPLATE_ICONS)[number];

/** One template as the head side reads it (list rows may carry only some fields). */
export interface TaskTemplate {
  id: number;
  name: string;
  slug: string;
  category: TemplateCategory;
  description: string | null;
  tip: string | null;
  fill_mode: TaskFillMode;
  icon: TemplateIcon | null;
  is_active: boolean;
  /** An exception to resolve: never marked missed, stays overdue until done. */
  stays_open: boolean;
  sort_order: number;
  /** Set on a soft-deleted template (list with `with_trashed=1`). */
  deleted_at: string | null;
  roles: string[];
  /** Roles that see this task's results at their stores in Task review. */
  overseer_roles: string[];
  /** Only report_it templates use them. */
  report_types: TemplateReportType[];
  steps: TaskStep[];
  help: TaskHelpItem[];
  /** Counts the list can show; null when the upstream did not send them. */
  steps_count: number | null;
  stores_count: number | null;
}

/** Body of POST / PUT task-templates (steps and choices not sent are deleted). */
export interface TaskTemplateInput {
  name: string;
  slug: string;
  category: TemplateCategory;
  description: string | null;
  tip: string | null;
  fill_mode: TaskFillMode;
  icon: TemplateIcon | null;
  is_active: boolean;
  stays_open: boolean;
  sort_order: number;
  roles: string[];
  /** Left out = unchanged on the server. */
  overseer_roles?: string[];
  /** Left out = unchanged on the server. */
  report_types?: TemplateReportTypeInput[];
  steps: TaskStep[];
}

/* ── Triggers ───────────────────────────────────────────────────────────── */

/** One row of GET task-templates/{id}/triggers (one per store). */
export interface TaskTrigger {
  id: number;
  store_id: string;
  type: TriggerType;
  offset_minutes: number;
  appear_before_minutes: number;
  late_after_minutes: number | null;
  frequency_type: TriggerFrequency | null;
  interval: number;
  month_day: number | null;
  /** 1..4 or -1 (last): the "nth" of an nth-weekday rule. */
  week_of_month: number | null;
  /** ISO weekday 1..7 of an nth-weekday rule. */
  week_day: number | null;
  year_month: number | null;
  /** HH:mm (the seconds are trimmed on read). */
  due_time: string | null;
  due_day_offset: number;
  due_zone: DueZone;
  /** interval: minutes between checks (5..720); null for every other type. */
  repeat_minutes: number | null;
  /** supplier_cutoff: pepsi | blueline; order_delivery: an optional vendor-name filter; null otherwise. */
  supplier: string | null;
  /** pos_limit only: the metric key (`TriggerMetric.key`), how it is compared and the limit; null for every other type. */
  metric?: string | null;
  comparison?: LimitComparison | null;
  limit_value?: Decimal | null;
  busy_days: BusyMode;
  /** YYYY-MM-DD */
  starts_at: string;
  ends_at: string | null;
  is_active: boolean;
  week_days: number[];
}

/** One entry of PUT task-templates/{id}/triggers: a trigger shared by several stores. */
export interface TaskTriggerInput extends Omit<TaskTrigger, "id" | "store_id"> {
  store_ids: string[];
}

/* ── Busy days ──────────────────────────────────────────────────────────── */

export interface BusyDay {
  id: number;
  /** Store number; null = every store. */
  store_id: string | null;
  /** YYYY-MM-DD */
  date: string;
  label: string;
}

export interface BusyDayInput {
  store_id: string | null;
  date: string;
  label: string;
}

/* ── Cash settings ──────────────────────────────────────────────────────── */

export interface StoreCashSettings {
  /** Store number. */
  store_id: string;
  /** Set when the upstream names the store. */
  store_name: string | null;
  safe_fund_amount: Decimal | null;
  register_float: Decimal | null;
  over_short_tolerance: Decimal | null;
  /** ISO weekday 1..7. */
  deposit_weekday: number | null;
  bank_name: string | null;
  /** The last four characters of the account; never more. */
  bank_account_ending: string | null;
}

export type CashSettingsInput = Omit<StoreCashSettings, "store_id" | "store_name">;

/* ── Supplier schedules ─────────────────────────────────────────────────── */

/** A store has at most one Pepsi supplier: `pepsico` or `gj`. */
export const SCHEDULE_SUPPLIERS = ["pepsico", "gj", "blueline"] as const;
export type ScheduleSupplier = (typeof SCHEDULE_SUPPLIERS)[number];

/** One row of GET supplier-schedules: a store's cutoff and delivery day for one supplier. */
export interface SupplierSchedule {
  /** Store number. */
  store_id: string;
  store_name: string | null;
  supplier: ScheduleSupplier;
  /** "PepsiCo", "G&J", "Blue Line" (the upstream's own label). */
  supplier_label: string | null;
  /** ISO weekday 1..7. */
  cutoff_weekday: number;
  /** HH:mm in the store's time zone. */
  cutoff_time: string;
  /** ISO weekday 1..7, or null. */
  delivery_weekday: number | null;
  /** YYYY-MM-DD: a one-off next cutoff that wins over the weekday while it is today or later. */
  next_cutoff_on: string | null;
}

/** One entry of PUT supplier-schedules/{store_id} (replaces the store's rows). */
export type SupplierScheduleInput = Omit<SupplierSchedule, "store_id" | "store_name" | "supplier_label">;

/* ── Trigger preview (POST task-templates/{id}/triggers/preview) ────────── */

/** One moment as the preview answers it: the UTC instant, plus store and Damascus wall clocks. */
export interface PreviewInstant {
  /** ISO 8601, Zulu. */
  utc: string;
  /** YYYY-MM-DD HH:mm in the store's zone. */
  store: string;
  /** "Fri Dec 19, 7:00 PM" in the store's zone (English). */
  store_label: string;
  damascus: string;
  damascus_label: string;
}

export interface TriggerPreviewOccurrence {
  /** The store's own business day, YYYY-MM-DD. */
  business_date: string;
  /** The employee or supplier the task is about, when it has one. */
  subject: string | null;
  appears: PreviewInstant;
  due: PreviewInstant;
  late: PreviewInstant | null;
}

export interface TriggerPreviewWarning {
  code: string;
  /** The server's own English wording; the editor words the known codes itself. */
  message: string;
}

export interface TriggerPreview {
  store: {
    store_id: string;
    name: string;
    /** IANA zone the times are read in. */
    timezone: string;
    timezone_set: boolean;
    opens: string | null;
    closes: string | null;
  };
  /** The server's English sentence: the fallback when the editor cannot word a type. */
  sentence: string;
  depends_on: { source: string; examples: string[] } | null;
  occurrences: TriggerPreviewOccurrence[];
  warnings: TriggerPreviewWarning[];
  /** pos_limit only: the last 7 days at the preview store, newest first, and whether each would have made a task. */
  limit_history?: Array<{ business_date: string; value: Decimal | null; missed: boolean }>;
}

/** Body of the preview: one trigger as the editor holds it, and the store to read it at. */
export interface TriggerPreviewRequest {
  store_id: string;
  count: number;
  trigger: Partial<TaskTriggerInput> & Pick<TaskTriggerInput, "type">;
}
