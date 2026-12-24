import {
  CUTOFF_SUPPLIERS,
  type AnswerType,
  type BusyMode,
  type CameraTile,
  type CheckSetting,
  type CheckType,
  type ChoiceAction,
  type DueZone,
  type ItemFlagRule,
  type ItemSource,
  type LimitComparison,
  type ProofType,
  type TaskChoice,
  type TaskFillMode,
  type TaskStep,
  type TaskStepItem,
  type TaskTemplate,
  type TaskTemplateInput,
  type TemplateReportType,
  type TemplateReportTypeInput,
  type TaskTrigger,
  type TaskTriggerInput,
  type TemplateCategory,
  type TemplateIcon,
  type TriggerFrequency,
  type TriggerType,
} from "@/types/perfect-day-admin.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day template editor — the form model, pure (no React).            */
/*                                                                            */
/*  Number inputs are held as strings so "-" and "" can be typed; they are    */
/*  parsed once, on save. Rows carry a client-only `key` for React.           */
/* ────────────────────────────────────────────────────────────────────────── */

const FIRST_POSITION = 1;
export const LAST_WEEK = -1;
const ISO_MONDAY = 1;
const MAX_MONTH_DAY = 31;
const MAX_MONTH = 12;
const MAX_NTH = 4;
const DAYS_IN_WEEK = 7;
/** percent_of_target: the share of the target a list must reach (85 = 85%). */
export const DEFAULT_CHECK_PERCENT = 85;
export const MIN_CHECK_PERCENT = 1;
export const MAX_CHECK_PERCENT = 100;
/** interval triggers: minutes between checks. */
export const MIN_REPEAT_MINUTES = 5;
export const MAX_REPEAT_MINUTES = 720;
/** Upstream column sizes (SaveTaskTemplateRequest). */
export const ITEM_LABEL_MAX = 120;
export const ITEM_UNIT_MAX = 30;
export const ITEM_COLUMN_LABEL_MAX = 60;
export const ORDER_SUPPLIER_MAX = 20;

let sequence = 0;
/** A client-only React key. */
export const uid = (): string => {
  sequence += 1;
  return `k${sequence}`;
};

/** Moves `list[index]` by `delta` places; returns the same list when it cannot move. */
export function moveItem<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

// Combining accents left behind by NFKD: "é" decomposes to "e" + U+0301, and only the U+0301 is removed.
// Tester: https://regex101.com/?flavor=javascript&regex=%5B%5Cu0300-%5Cu036f%5D&testString=e%CC%81
const ACCENTS_RE = /[̀-ͯ]/g;
// Anything that is not a lower-case ASCII letter or digit: "a b" is split at the space, "ab" is left whole.
// Tester: https://regex101.com/?flavor=javascript&regex=%5B%5Ea-z0-9%5D%2B&testString=cash%20count
const NON_SLUG_RE = /[^a-z0-9]+/;

/** Lower-case ASCII slug; text with no Latin letters or digits (Arabic) gives "". */
export function slugify(value: string, separator: "-" | "_"): string {
  const ascii = value.normalize("NFKD").replace(ACCENTS_RE, "").toLowerCase();
  return ascii.split(NON_SLUG_RE).filter(Boolean).join(separator);
}

// Lower-case words joined by single "-" or "_". Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Ba-z0-9%5D%2B(%3F%3A%5B-_%5D%5Ba-z0-9%5D%2B)*%24&testString=cash-count
const SLUG_RE = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

const toNumberOrNull = (value: string): number | null => {
  const trimmed = value.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
};

const toInt = (value: string, fallback: number): number => {
  const n = toNumberOrNull(value);
  return n === null ? fallback : Math.trunc(n);
};

const emptyToNull = (value: string): string | null => (value.trim() === "" ? null : value.trim());

/* ── Template + steps ───────────────────────────────────────────────────── */

export interface ChoiceForm {
  key: string;
  id?: number;
  label: string;
  follow_up_template_id: number | null;
  follow_up_due_minutes: string;
  action: ChoiceAction | null;
}

/** One fixed row of an item_list step. */
export interface ItemForm {
  key: string;
  id?: number;
  label: string;
  unit: string;
}

export interface StepForm {
  key: string;
  id?: number;
  /** The yes/no step this one waits for (shown only). */
  only_if_yes_step_id?: number | null;
  title: string;
  slug: string;
  /** Once the slug is typed by hand, the title no longer rewrites it. */
  slugTouched: boolean;
  tip: string;
  answer_type: AnswerType;
  answer_required: boolean;
  proof_type: ProofType;
  proof_required: boolean;
  proof_multiple: boolean;
  camera_tile: CameraTile | null;
  check_type: CheckType | null;
  check_setting: CheckSetting | null;
  /** percent_of_target only; held as text like the other number inputs. */
  check_percent: string;
  /** item_list only. */
  item_source: ItemSource | null;
  item_value_label: string;
  /** "" = one number column. */
  item_second_label: string;
  item_flag_rule: ItemFlagRule | null;
  /** A flagged row or a failed check opens one task of this template. */
  exception_template_id: number | null;
  /** The fixed rows (item_source fixed). */
  items: ItemForm[];
  choices: ChoiceForm[];
}

/** One "Something happened" type of a report_it template. */
export interface ReportTypeForm {
  key: string;
  id?: number;
  label: string;
  /** Any one holder of any of these roles may OK it; empty = no one needs to. */
  approval_roles: string[];
  is_active: boolean;
  /** Read-only: how many reports used it (a used type cannot be removed). */
  used_count: number;
}

export interface TemplateForm {
  name: string;
  slug: string;
  slugTouched: boolean;
  category: TemplateCategory;
  description: string;
  tip: string;
  fill_mode: TaskFillMode;
  /** null = the category's icon. */
  icon: TemplateIcon | null;
  is_active: boolean;
  /** An exception to resolve: never marked missed, stays overdue until done. */
  stays_open: boolean;
  sort_order: number;
  roles: string[];
  /** Roles that see this task's results in Task review. */
  overseer_roles: string[];
  report_types: ReportTypeForm[];
  steps: StepForm[];
}

export const NUMERIC_ANSWERS: readonly AnswerType[] = ["number", "money", "decimal"];
export const CAMERA_PROOFS: readonly ProofType[] = ["camera", "camera_or_photo"];
export const ITEM_LIST: AnswerType = "item_list";
const NUMBER_CHECKS: readonly CheckType[] = ["equals_setting", "within_pos_tolerance"];
const LIST_CHECKS: readonly CheckType[] = ["percent_of_target"];
const NO_CHECKS: readonly CheckType[] = [];

/** The checks an answer type can carry: number answers compare to a setting or the POS, item lists to a target. */
export function checksFor(answer: AnswerType): readonly CheckType[] {
  if (answer === ITEM_LIST) return LIST_CHECKS;
  return NUMERIC_ANSWERS.includes(answer) ? NUMBER_CHECKS : NO_CHECKS;
}

/** The check the step really carries once its answer type is taken into account. */
const effectiveCheck = (s: StepForm): CheckType | null => (s.check_type !== null && checksFor(s.answer_type).includes(s.check_type) ? s.check_type : null);

/** A step can open an exception task when a list row can be flagged or a check can fail. */
export const canRaiseException = (s: StepForm): boolean => s.answer_type === ITEM_LIST || effectiveCheck(s) !== null;

export const usesFixedItems = (s: StepForm): boolean => s.answer_type === ITEM_LIST && s.item_source === "fixed";

export function emptyItem(): ItemForm {
  return { key: uid(), label: "", unit: "" };
}

export function emptyChoice(): ChoiceForm {
  return { key: uid(), label: "", follow_up_template_id: null, follow_up_due_minutes: "", action: null };
}

export function emptyStep(): StepForm {
  return {
    key: uid(),
    title: "",
    slug: "",
    slugTouched: false,
    tip: "",
    answer_type: "none",
    answer_required: false,
    proof_type: "none",
    proof_required: false,
    proof_multiple: false,
    camera_tile: null,
    check_type: null,
    check_setting: null,
    check_percent: String(DEFAULT_CHECK_PERCENT),
    item_source: null,
    item_value_label: "",
    item_second_label: "",
    item_flag_rule: null,
    exception_template_id: null,
    items: [],
    choices: [],
  };
}

export function emptyReportType(): ReportTypeForm {
  return { key: uid(), label: "", approval_roles: [], is_active: true, used_count: 0 };
}

function reportTypeToForm(r: TemplateReportType): ReportTypeForm {
  return { key: uid(), id: r.id, label: r.label, approval_roles: [...r.approval_roles], is_active: r.is_active, used_count: r.used_count };
}

function reportTypeToInput(r: ReportTypeForm, index: number): TemplateReportTypeInput {
  return {
    ...(r.id === undefined ? {} : { id: r.id }),
    label: r.label.trim(),
    approval_roles: r.approval_roles,
    is_active: r.is_active,
    position: index + FIRST_POSITION,
  };
}

export function emptyTemplateForm(): TemplateForm {
  return {
    name: "",
    slug: "",
    slugTouched: false,
    category: "store",
    description: "",
    tip: "",
    fill_mode: "store_once",
    icon: null,
    is_active: true,
    stays_open: false,
    sort_order: 0,
    roles: [],
    overseer_roles: [],
    report_types: [],
    steps: [emptyStep()],
  };
}

function choiceToForm(c: TaskChoice): ChoiceForm {
  return {
    key: uid(),
    id: c.id,
    label: c.label,
    follow_up_template_id: c.follow_up_template_id,
    follow_up_due_minutes: c.follow_up_due_minutes === null ? "" : String(c.follow_up_due_minutes),
    action: c.action,
  };
}

function itemToForm(item: TaskStepItem): ItemForm {
  return { key: uid(), id: item.id, label: item.label, unit: item.unit ?? "" };
}

function stepToForm(s: TaskStep): StepForm {
  return {
    key: uid(),
    id: s.id,
    only_if_yes_step_id: s.only_if_yes_step_id,
    title: s.title,
    slug: s.slug,
    slugTouched: true,
    tip: s.tip ?? "",
    answer_type: s.answer_type,
    answer_required: s.answer_required,
    proof_type: s.proof_type,
    proof_required: s.proof_required,
    proof_multiple: s.proof_multiple,
    camera_tile: s.camera_tile,
    check_type: s.check_type,
    check_setting: s.check_setting,
    check_percent: String(s.check_percent ?? DEFAULT_CHECK_PERCENT),
    item_source: s.item_source,
    item_value_label: s.item_value_label ?? "",
    item_second_label: s.item_second_label ?? "",
    item_flag_rule: s.item_flag_rule,
    exception_template_id: s.exception_template_id,
    items: s.items.map(itemToForm),
    choices: s.choices.map(choiceToForm),
  };
}

export function templateToForm(t: TaskTemplate): TemplateForm {
  return {
    name: t.name,
    slug: t.slug,
    slugTouched: true,
    category: t.category,
    description: t.description ?? "",
    tip: t.tip ?? "",
    fill_mode: t.fill_mode,
    icon: t.icon,
    is_active: t.is_active,
    stays_open: t.stays_open,
    sort_order: t.sort_order,
    roles: t.roles,
    overseer_roles: t.overseer_roles ?? [],
    report_types: [...(t.report_types ?? [])].sort((a, b) => a.position - b.position).map(reportTypeToForm),
    steps: t.steps.map(stepToForm),
  };
}

function choiceToInput(c: ChoiceForm, index: number): TaskChoice {
  const hasFollowUp = c.follow_up_template_id !== null;
  return {
    ...(c.id === undefined ? {} : { id: c.id }),
    position: index + FIRST_POSITION,
    label: c.label.trim(),
    follow_up_template_id: c.follow_up_template_id,
    follow_up_due_minutes: hasFollowUp ? toNumberOrNull(c.follow_up_due_minutes) : null,
    action: c.action,
  };
}

function itemToInput(item: ItemForm): TaskStepItem {
  const unit = emptyToNull(item.unit);
  return {
    ...(item.id === undefined ? {} : { id: item.id }),
    label: item.label.trim(),
    ...(unit === null ? {} : { unit }),
  };
}

function stepToInput(s: StepForm, index: number): TaskStep {
  const hasAnswer = s.answer_type !== "none";
  const hasProof = s.proof_type !== "none";
  const isList = s.answer_type === ITEM_LIST;
  const check = effectiveCheck(s);
  return {
    ...(s.id === undefined ? {} : { id: s.id }),
    position: index + FIRST_POSITION,
    slug: s.slug.trim(),
    title: s.title.trim(),
    tip: emptyToNull(s.tip),
    answer_type: s.answer_type,
    answer_required: hasAnswer && s.answer_required,
    proof_type: s.proof_type,
    proof_required: hasProof && s.proof_required,
    proof_multiple: hasProof && s.proof_multiple,
    camera_tile: CAMERA_PROOFS.includes(s.proof_type) ? s.camera_tile : null,
    check_type: check,
    check_setting: check === "equals_setting" ? s.check_setting : null,
    check_percent: check === "percent_of_target" ? toInt(s.check_percent, DEFAULT_CHECK_PERCENT) : null,
    item_source: isList ? s.item_source : null,
    item_value_label: isList ? emptyToNull(s.item_value_label) : null,
    item_second_label: isList ? emptyToNull(s.item_second_label) : null,
    item_flag_rule: isList ? s.item_flag_rule : null,
    exception_template_id: canRaiseException(s) ? s.exception_template_id : null,
    // The upstream refuses rows on anything but an item list; rows not sent are removed.
    items: usesFixedItems(s) ? s.items.map(itemToInput) : [],
    choices: s.answer_type === "choice" ? s.choices.map(choiceToInput) : [],
  };
}

export function templateToInput(f: TemplateForm): TaskTemplateInput {
  return {
    name: f.name.trim(),
    slug: f.slug.trim(),
    category: f.category,
    description: emptyToNull(f.description),
    tip: emptyToNull(f.tip),
    fill_mode: f.fill_mode,
    icon: f.icon,
    is_active: f.is_active,
    stays_open: f.stays_open,
    sort_order: f.sort_order,
    roles: f.roles,
    overseer_roles: f.overseer_roles,
    report_types: f.report_types.map(reportTypeToInput),
    steps: f.steps.map(stepToInput),
  };
}

/** What counts as "changed": the saved shape, so client keys and open/closed state do not. */
export const templateSnapshot = (f: TemplateForm): string => JSON.stringify(templateToInput(f));

/* ── Validation ─────────────────────────────────────────────────────────── */

/** An i18n key under `perfectDayAdmin.validation` plus its values. */
export interface Problem {
  key: string;
  values?: Record<string, string | number>;
}

/** Label comparison for "two types are called the same": case and outer spaces do not count. */
const typeLabelKey = (label: string): string => label.trim().toLowerCase();

/** Problems of the Types tab. Only checked while the template has a report_it trigger (the tab is hidden otherwise). */
export function validateReportTypes(types: ReportTypeForm[]): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const reported = new Set<string>();
  types.forEach((r, i) => {
    const label = r.label.trim();
    if (label === "") {
      problems.push({ key: "typeLabelRequired", values: { n: i + FIRST_POSITION } });
      return;
    }
    const id = typeLabelKey(label);
    if (seen.has(id) && !reported.has(id)) {
      problems.push({ key: "typeDuplicate", values: { label } });
      reported.add(id);
    }
    seen.add(id);
  });
  if (types.length > 0 && !types.some((r) => r.is_active)) problems.push({ key: "typesAllOff" });
  return problems;
}

const isWholeIn = (value: string, min: number, max: number): boolean => {
  const n = toNumberOrNull(value);
  return n !== null && Number.isInteger(n) && n >= min && n <= max;
};

/** Problems of an item_list step (and its percent-of-target check). */
function itemListProblems(s: StepForm, n: number): Problem[] {
  if (s.answer_type !== ITEM_LIST) return [];
  const problems: Problem[] = [];
  if (s.item_source === null) problems.push({ key: "stepItemSourceRequired", values: { n } });
  if (usesFixedItems(s) && s.items.length === 0) problems.push({ key: "stepItemsRequired", values: { n } });
  if (usesFixedItems(s) && s.items.some((item) => item.label.trim() === "")) problems.push({ key: "stepItemLabelRequired", values: { n } });
  if (s.item_flag_rule === "second_differs" && s.item_second_label.trim() === "") {
    problems.push({ key: "stepSecondLabelRequired", values: { n } });
  }
  if (effectiveCheck(s) === "percent_of_target" && !isWholeIn(s.check_percent, MIN_CHECK_PERCENT, MAX_CHECK_PERCENT)) {
    problems.push({ key: "checkPercentRange", values: { n, min: MIN_CHECK_PERCENT, max: MAX_CHECK_PERCENT } });
  }
  return problems;
}

export function validateTemplate(f: TemplateForm, hasReportIt = false): Problem[] {
  const problems: Problem[] = [];
  if (f.name.trim() === "") problems.push({ key: "nameRequired" });
  if (f.slug.trim() === "") problems.push({ key: "slugRequired" });
  else if (!SLUG_RE.test(f.slug.trim())) problems.push({ key: "slugFormat" });
  if (f.fill_mode === "each_manager" && f.roles.length === 0) problems.push({ key: "rolesRequired" });
  // The picker shows the description on every report card, so a report template must have one.
  if (hasReportIt && f.description.trim() === "") problems.push({ key: "descriptionRequired" });
  if (f.steps.length === 0) problems.push({ key: "stepsRequired" });

  const seen = new Set<string>();
  f.steps.forEach((s, i) => {
    const n = i + FIRST_POSITION;
    if (s.title.trim() === "") problems.push({ key: "stepTitleRequired", values: { n } });
    const slug = s.slug.trim();
    if (slug === "") problems.push({ key: "stepSlugRequired", values: { n } });
    else if (!SLUG_RE.test(slug)) problems.push({ key: "stepSlugFormat", values: { n } });
    else if (seen.has(slug)) problems.push({ key: "stepSlugDuplicate", values: { n, slug } });
    seen.add(slug);
    if (s.answer_type === "choice") {
      if (s.choices.length === 0) problems.push({ key: "choicesRequired", values: { n } });
      if (s.choices.some((c) => c.label.trim() === "")) problems.push({ key: "choiceLabelRequired", values: { n } });
    }
    if (effectiveCheck(s) === "equals_setting" && !s.check_setting) {
      problems.push({ key: "checkSettingRequired", values: { n } });
    }
    problems.push(...itemListProblems(s, n));
  });
  if (hasReportIt) problems.push(...validateReportTypes(f.report_types));
  return problems;
}

/* ── Triggers ───────────────────────────────────────────────────────────── */

export type MonthlyPattern = "day" | "nth";

export interface TriggerForm {
  key: string;
  type: TriggerType;
  offset_minutes: string;
  appear_before_minutes: string;
  /** "" = never late (only missed). */
  late_after_minutes: string;
  frequency_type: TriggerFrequency;
  interval: string;
  week_days: number[];
  monthly_pattern: MonthlyPattern;
  month_day: string;
  week_of_month: number | null;
  week_day: number | null;
  year_month: number | null;
  /** "" = 23:59 store-local. */
  due_time: string;
  due_day_offset: string;
  due_zone: DueZone;
  /** interval only: minutes between checks. */
  repeat_minutes: string;
  /** supplier_cutoff: pepsi | blueline; order_delivery: a vendor-name filter ("" = every vendor). */
  supplier: string;
  /** pos_limit: the metric key ("" = not picked yet), how it is compared and the limit as typed. */
  metric: string;
  comparison: LimitComparison;
  limit_value: string;
  busy_days: BusyMode;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  store_ids: string[];
}

/** Today as YYYY-MM-DD in the browser's local time. */
export const todayLocal = (): string => new Date().toLocaleDateString("en-CA");

export function emptyTrigger(): TriggerForm {
  return {
    key: uid(),
    type: "calendar",
    offset_minutes: "0",
    appear_before_minutes: "0",
    late_after_minutes: "",
    frequency_type: "daily",
    interval: "1",
    week_days: [],
    monthly_pattern: "day",
    month_day: "",
    week_of_month: null,
    week_day: null,
    year_month: null,
    due_time: "",
    due_day_offset: "0",
    due_zone: "store",
    repeat_minutes: "",
    supplier: "",
    metric: "",
    comparison: "above",
    limit_value: "",
    busy_days: "any",
    starts_at: todayLocal(),
    ends_at: "",
    is_active: true,
    store_ids: [],
  };
}

const optionalNumber = (value: number | null): string => (value === null ? "" : String(value));

/** Everything that makes two stores' rows "the same trigger". */
function groupSignature(t: TaskTrigger): string {
  // The row's own id and store are blanked: they are what differs between stores of one rule.
  return JSON.stringify({ ...t, id: 0, store_id: "", week_days: [...t.week_days].sort((a, b) => a - b) });
}

/** GET returns one row per store; the editor shows one row for stores sharing a rule. */
export function groupTriggers(rows: TaskTrigger[]): TriggerForm[] {
  const groups = new Map<string, TriggerForm>();
  rows.forEach((t) => {
    const signature = groupSignature(t);
    const existing = groups.get(signature);
    if (existing) {
      existing.store_ids.push(t.store_id);
      return;
    }
    groups.set(signature, {
      key: uid(),
      type: t.type,
      offset_minutes: String(t.offset_minutes),
      appear_before_minutes: String(t.appear_before_minutes),
      late_after_minutes: optionalNumber(t.late_after_minutes),
      frequency_type: t.frequency_type ?? "daily",
      interval: String(t.interval),
      week_days: [...t.week_days].sort((a, b) => a - b),
      monthly_pattern: t.month_day === null && t.week_of_month !== null ? "nth" : "day",
      month_day: optionalNumber(t.month_day),
      week_of_month: t.week_of_month,
      week_day: t.week_day,
      year_month: t.year_month,
      due_time: t.due_time ?? "",
      due_day_offset: String(t.due_day_offset),
      due_zone: t.due_zone,
      repeat_minutes: optionalNumber(t.repeat_minutes),
      supplier: t.supplier ?? "",
      metric: t.metric ?? "",
      comparison: t.comparison ?? "above",
      limit_value: t.limit_value === null || t.limit_value === undefined ? "" : String(t.limit_value),
      busy_days: t.busy_days,
      starts_at: t.starts_at,
      ends_at: t.ends_at ?? "",
      is_active: t.is_active,
      store_ids: [t.store_id],
    });
  });
  return [...groups.values()];
}

/**
 * Day types: the calendar, the bank deposit day (a calendar day on the store's deposit weekday) and the
 * birthday (a calendar day on the employee's birthday). The engine builds all three the same way: due at
 * the due day / time / zone, shown from the start of the store's day minus appear_before.
 */
export const DAY_DUE_TYPES: readonly TriggerType[] = ["calendar", "deposit_day", "birthday"];
export const usesDayDue = (type: TriggerType): boolean => DAY_DUE_TYPES.includes(type);

export const isCutoffSupplier = (value: string): boolean => (CUTOFF_SUPPLIERS as readonly string[]).includes(value);

/** The supplier a trigger sends: the family of a cutoff, the optional vendor filter of a delivery, else null. */
function supplierOf(f: TriggerForm): string | null {
  if (f.type === "supplier_cutoff") return isCutoffSupplier(f.supplier) ? f.supplier : null;
  if (f.type === "order_delivery") return emptyToNull(f.supplier);
  return null;
}

/** A trigger that checks one of yesterday's numbers against a limit. */
export const isLimitTrigger = (f: Pick<TriggerForm, "type">): boolean => f.type === "pos_limit";

/** The limit fields a trigger sends: set for pos_limit, null for every other type (the engine refuses them there). */
function limitOf(f: TriggerForm): Pick<TaskTriggerInput, "metric" | "comparison" | "limit_value"> {
  if (!isLimitTrigger(f)) return { metric: null, comparison: null, limit_value: null };
  return { metric: emptyToNull(f.metric), comparison: f.comparison, limit_value: toNumberOrNull(f.limit_value) };
}

export function triggerToInput(f: TriggerForm): TaskTriggerInput {
  const isCalendar = f.type === "calendar";
  const dayDue = usesDayDue(f.type);
  const frequency = isCalendar ? f.frequency_type : null;
  const monthly = frequency === "monthly";
  const yearly = frequency === "yearly";
  const useDay = yearly || (monthly && f.monthly_pattern === "day");
  const useNth = monthly && f.monthly_pattern === "nth";
  return {
    type: f.type,
    offset_minutes: toInt(f.offset_minutes, 0),
    appear_before_minutes: Math.max(0, toInt(f.appear_before_minutes, 0)),
    late_after_minutes: toNumberOrNull(f.late_after_minutes),
    frequency_type: frequency,
    interval: isCalendar ? Math.max(FIRST_POSITION, toInt(f.interval, FIRST_POSITION)) : FIRST_POSITION,
    month_day: useDay ? toNumberOrNull(f.month_day) : null,
    week_of_month: useNth ? f.week_of_month : null,
    week_day: useNth ? f.week_day : null,
    year_month: yearly ? f.year_month : null,
    due_time: dayDue ? emptyToNull(f.due_time) : null,
    due_day_offset: dayDue ? toInt(f.due_day_offset, 0) : 0,
    due_zone: dayDue ? f.due_zone : "store",
    repeat_minutes: f.type === "interval" ? toNumberOrNull(f.repeat_minutes) : null,
    supplier: supplierOf(f),
    ...limitOf(f),
    busy_days: f.busy_days,
    starts_at: f.starts_at,
    ends_at: emptyToNull(f.ends_at),
    is_active: f.is_active,
    week_days: frequency === "weekly" ? [...f.week_days].sort((a, b) => a - b) : [],
    store_ids: [...f.store_ids].sort(),
  };
}

/**
 * The body of one trigger for the preview: the trigger as it would be saved. A start day left empty is
 * left out (the server then starts from today), because the preview refuses an empty date.
 */
export function triggerPreviewInput(f: TriggerForm): Omit<TaskTriggerInput, "starts_at"> & { starts_at?: string } {
  const input = triggerToInput(f);
  return { ...input, starts_at: input.starts_at === "" ? undefined : input.starts_at };
}

export const triggersSnapshot = (rows: TriggerForm[]): string => JSON.stringify(rows.map(triggerToInput));

// A 422 key of one trigger of the replace-all body: "triggers.2" or "triggers.2.due_time" → 2.
// Tester: https://regex101.com/?flavor=javascript&regex=%5Etriggers%5C.(%5Cd%2B)(%3F%3A%5C.%7C%24)&testString=triggers.2.due_time
const TRIGGER_KEY_RE = /^triggers\.(\d+)(?:\.|$)/;

/**
 * The refusals of a triggers save, by row: the body is the editor's rows in order, so the index in a
 * key is the row's (a "born late" trigger comes back as `triggers.N`, worded for people).
 */
export function triggerErrorsOf(fieldErrors: Record<string, string[]>): Record<number, string[]> {
  const pairs = Object.entries(fieldErrors).flatMap(([key, messages]) => {
    const match = TRIGGER_KEY_RE.exec(key);
    return match ? [{ index: Number(match[1]), messages }] : [];
  });
  const indexes = [...new Set(pairs.map((p) => p.index))];
  return Object.fromEntries(indexes.map((index) => [index, pairs.filter((p) => p.index === index).flatMap((p) => p.messages)]));
}

/** What a pos_limit row still lacks: a metric, and a limit (not below 0 when read either way). */
function limitProblems(f: TriggerForm, n: number): Problem[] {
  const limit = toNumberOrNull(f.limit_value);
  const choices: Array<[boolean, Problem]> = [
    [f.metric === "", { key: "triggerMetric", values: { n } }],
    [limit === null, { key: "triggerLimit", values: { n } }],
    [limit !== null && limit < 0 && f.comparison === "either_way", { key: "triggerLimitEitherWay", values: { n } }],
  ];
  return choices.filter(([applies]) => applies).map(([, problem]) => problem);
}

/** A store in two pos_limit rows for the same metric: the engine refuses it, so the editor says it first. */
function duplicateLimitProblems(rows: TriggerForm[]): Problem[] {
  const seen = new Map<string, number>();
  return rows.flatMap((f, i) => {
    if (!isLimitTrigger(f) || f.metric === "") return [];
    return f.store_ids.flatMap((store) => {
      const key = `${f.metric}|${store}`;
      const first = seen.get(key);
      if (first === undefined) {
        seen.set(key, i + FIRST_POSITION);
        return [];
      }
      return [{ key: "triggerLimitTwice", values: { n: i + FIRST_POSITION, first, store } }];
    });
  });
}

export function validateTriggers(rows: TriggerForm[]): Problem[] {
  const problems: Problem[] = [...duplicateLimitProblems(rows)];
  rows.forEach((f, i) => {
    const n = i + FIRST_POSITION;
    if (f.store_ids.length === 0) problems.push({ key: "triggerStores", values: { n } });
    if (f.starts_at === "") problems.push({ key: "triggerStarts", values: { n } });
    if (f.ends_at !== "" && f.starts_at !== "" && f.ends_at < f.starts_at) {
      problems.push({ key: "triggerEndsBeforeStarts", values: { n } });
    }
    if (f.type === "interval" && !isWholeIn(f.repeat_minutes, MIN_REPEAT_MINUTES, MAX_REPEAT_MINUTES)) {
      problems.push({ key: "triggerRepeatMinutes", values: { n, min: MIN_REPEAT_MINUTES, max: MAX_REPEAT_MINUTES } });
    }
    if (f.type === "supplier_cutoff" && !isCutoffSupplier(f.supplier)) problems.push({ key: "triggerSupplier", values: { n } });
    if (isLimitTrigger(f)) problems.push(...limitProblems(f, n));
    if (f.type !== "calendar") return;
    const interval = toNumberOrNull(f.interval);
    if (interval === null || interval < FIRST_POSITION) problems.push({ key: "triggerInterval", values: { n } });
    if (f.frequency_type === "weekly" && f.week_days.length === 0) problems.push({ key: "triggerWeekDays", values: { n } });
    if (f.frequency_type === "monthly") {
      if (f.monthly_pattern === "day") {
        const day = toNumberOrNull(f.month_day);
        if (day === null || day < FIRST_POSITION || day > MAX_MONTH_DAY) problems.push({ key: "triggerMonthDay", values: { n } });
      } else if (f.week_of_month === null || f.week_day === null) {
        problems.push({ key: "triggerNthWeekday", values: { n } });
      }
    }
    if (f.frequency_type === "yearly") {
      const day = toNumberOrNull(f.month_day);
      if (f.year_month === null || day === null || day < FIRST_POSITION || day > MAX_MONTH_DAY) {
        problems.push({ key: "triggerYearly", values: { n } });
      }
    }
  });
  return problems;
}

/** The "nth" choices of an nth-weekday rule, in display order. */
export const WEEK_OF_MONTH_VALUES: readonly number[] = [
  ...Array.from({ length: MAX_NTH }, (_, i) => i + FIRST_POSITION),
  LAST_WEEK,
];
/** ISO weekdays, Monday first (the contract's numbering). */
export const ISO_WEEKDAYS: readonly number[] = Array.from({ length: DAYS_IN_WEEK }, (_, i) => i + ISO_MONDAY);
export const MONTHS: readonly number[] = Array.from({ length: MAX_MONTH }, (_, i) => i + FIRST_POSITION);
