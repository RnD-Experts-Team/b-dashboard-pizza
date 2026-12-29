/* ────────────────────────────────────────────────────────────────────────── */
/*  Store Manager Perfect Day: wire types (snake_case, as the Data engine    */
/*  sends them) + the client-side shapes built on them.                      */
/*  Contract: LC_PIZZA_DATA/docs/PERFECT-DAY.md §4 "Store side".             */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * `waiting_approval` and `rejected` belong to report types that need somebody's OK:
 * the report is sent (waiting), then approved (it turns `done`) or rejected.
 */
export type TaskStatus = "open" | "done" | "skipped" | "missed" | "cancelled" | "waiting_approval" | "rejected";

/** What the list shows for a task: the server status refined by the clock. */
export type DisplayStatus =
  | "upcoming"
  | "open"
  | "soon"
  | "due"
  | "late"
  | "done"
  | "skipped"
  | "missed"
  | "cancelled"
  | "waiting_approval"
  | "rejected";

export type TaskCategory =
  | "cash"
  | "people"
  | "scheduling"
  | "store"
  | "inventory"
  | "ordering"
  | "cleaning"
  | "reporting";

export type FillMode = "store_once" | "each_manager" | "shift_owner";

export type AnswerType =
  | "none"
  | "boolean"
  | "number"
  | "money"
  | "decimal"
  | "text"
  | "choice"
  | "employee"
  | "date"
  | "item_list"
  | "store"
  | "shift"
  /** A whole number 1..5, in `value_number`; drawn as 5 stars. */
  | "rating";

export type ProofType = "none" | "camera" | "photo" | "video" | "file" | "camera_or_photo";

export type ProofKind = "camera" | "photo" | "video" | "file";

/** `any` lets the user pick the tile. */
/** `all`: every screen of the store, one screenshot each (`Step.screens`). */
export type CameraTile = "making" | "landing" | "boh" | "register" | "any" | "all";

export type CheckType = "equals_setting" | "within_pos_tolerance" | "percent_of_target";

/**
 * Run by the frontend after a step save: the OperationsPizza call-off / no-show on the task's
 * shift, or the Maintenance new-ticket form filled from the report.
 */
export type StepAction = "operations_call_off" | "operations_no_show" | "maintenance_ticket";

/** Where an item list's rows come from: fixed rows set in setup, typed rows, picked employees, or a source the server fills. */
export type ItemSource = "fixed" | "free" | "employees" | "dough_sauce" | "pressed_dough" | "hnr_items";

/** When a row of an item list is flagged (and opens an exception). */
export type ItemFlagRule = "below_expected" | "second_differs" | "value_positive" | "unresolved";

/** A row an item list asks for (fixed or source rows; empty for a free list). */
export interface StepItem {
  step_item_id: number | null;
  ref_key: string | null;
  label: string;
  unit: string | null;
  /** Read only: today's expected amount, when the source has one. */
  expected: number | string | null;
  /** Dough & sauce rows: whether the second number ("Pressed now") is asked on this row; absent = asked. */
  asks_second?: boolean;
  /** Read only: the target of the second number, when it has one. */
  second_expected?: number | string | null;
}

/** A saved row of an item list answer. */
export interface ResultItem {
  id: number;
  step_item_id: number | null;
  ref_key: string | null;
  label: string;
  unit: string | null;
  expected: number | string | null;
  value: number | string | null;
  second_value: number | string | null;
  /** The target of the second number when it was saved. */
  second_expected?: number | string | null;
  resolved: boolean | null;
  note: string | null;
  flagged: boolean;
  /** The step's flag rule when flagged (the save response carries it). */
  flag_reason?: ItemFlagRule | null;
  /** second − first, computed by the server. */
  difference?: number | string | null;
}

/** The server's readout of a `percent_of_target` check. */
export interface TargetReadout {
  total: number | string | null;
  required: number | string | null;
  actual: number | string | null;
  percent_needed: number | string | null;
  checked_at: string | null;
}

/** A published shift a `shift` step can be about (today and tomorrow, still assigned). */
export interface ShiftOption {
  assignment_id: number | string;
  employee_id: number | null;
  employee_name: string;
  position: string | null;
  starts_at: string;
  ends_at: string;
}

export type HelpKind = "link" | "image" | "video" | "file";

export interface Help {
  id: number;
  kind: HelpKind;
  label: string;
  /** Absolute. */
  url: string | null;
}

export interface Proof {
  id: number;
  kind: ProofKind;
  camera_tile: string | null;
  url: string;
  mime_type: string | null;
  captured_at: string | null;
}

/** A file attached to a step's note. Never proof: it does not satisfy or block a required proof. */
export interface Attachment {
  id: number;
  /** Absolute. */
  url: string;
  mime_type: string | null;
  original_name: string | null;
}

export interface StepResult {
  id: number;
  value_text: string | null;
  value_number: number | string | null;
  value_boolean: boolean | null;
  /** `date` steps: YYYY-MM-DD. */
  value_date?: string | null;
  /** `item_list` steps: the saved rows. */
  items?: ResultItem[];
  /** `percent_of_target`: actual ÷ target in %, null when the target is missing. */
  percent?: number | string | null;
  target_missing?: boolean;
  target?: TargetReadout | null;
  choice_id: number | null;
  employee_id: number | null;
  note: string | null;
  check_passed: boolean | null;
  user: { id: number; name: string } | null;
  updated_at: string;
  /** Real proofs only. */
  proofs: Proof[];
  /** Files attached to the note. */
  attachments: Attachment[];
}

export interface StepChoice {
  id: number;
  label: string;
  action: StepAction | null;
  opens_follow_up: boolean;
}

export interface StoreScreen {
  room: string;
  name: string;
}

export interface Step {
  id: number;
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
  /** camera_tile `all`: the screens that each need a screenshot (a proof's `camera_tile` is the room). Empty: not known, one screenshot is enough. */
  screens?: StoreScreen[];
  check_type: CheckType | null;
  /** `percent_of_target`: 85 = 85%. */
  check_percent?: number | null;
  item_source?: ItemSource | null;
  item_value_label?: string | null;
  /** null = one number column. */
  item_second_label?: string | null;
  item_flag_rule?: ItemFlagRule | null;
  /** Asked only when this yes/no step of the task is answered Yes. */
  only_if_yes_step_id?: number | null;
  /** The rows an item list asks for. */
  items?: StepItem[];
  /** `shift` steps, while the task is open. */
  shift_options?: ShiftOption[];
  choices: StepChoice[];
  help: Help[];
  result: StepResult | null;
  /** How many times the answer was replaced or marked mistaken after it was first saved. */
  changes: number;
}

/** One saved version of a step's answer (GET .../steps/{step}/history, newest first). */
export interface StepVersion extends StepResult {
  /** Set when a newer save replaced this one. */
  superseded_at: string | null;
  is_mistaken: boolean;
  corrected_from_id: number | null;
}

export interface StepHistoryResponse {
  versions: StepVersion[];
}

export interface TaskTemplateInfo {
  id: number;
  name: string;
  slug: string;
  category: TaskCategory;
  description: string | null;
  tip: string | null;
  fill_mode: FillMode;
  help: Help[];
  /** A lucide icon name set in setup; null = use the category's icon. */
  icon: string | null;
  /** The roles the task is for ("Store Manager"), in order. */
  roles?: string[];
}

/** Filled only for cash templates. */
export interface CashContext {
  cash_sales: number | string | null;
  over_short: number | string | null;
  register_float: number | string | null;
  safe_fund_amount: number | string | null;
  bank_name: string | null;
  bank_account_ending: string | null;
}

export type ApprovalStatus = "pending" | "approved" | "rejected";

/** The OK a report needs: who has to give it and what became of it. */
export interface Approval {
  status: ApprovalStatus;
  /** The roles that may decide, e.g. ["Upper MGMT", "Schedule Specialist"]: any one holder decides, the first decision is final. */
  role_names: string[];
  requested_at: string;
  decided_by: { id: number; name: string } | null;
  decided_at: string | null;
  /** The reject reason; null unless rejected. */
  reason: string | null;
}

/** One choice under a "Something happened" template (`report_it[].types`). */
export interface ReportType {
  id: number;
  label: string;
  /** The roles that may OK a report of this type (any one of them); empty = no OK needed. */
  approval_roles: string[];
}

/** The type a task was reported under. */
export interface ReportTypeRef {
  id: number;
  label: string;
}

export interface TaskInstance {
  id: number;
  template: TaskTemplateInfo;
  store_id: string;
  business_date: string;
  source_type: string;
  /** The source's own key. For a `shift` task: the OperationsPizza shift assignment id. */
  source_ref: string | null;
  /** The reporter's note on a `report_it` task. */
  note: string | null;
  subject_employee_id: number | null;
  subject_name: string | null;
  parent_instance_id: number | null;
  appears_at: string;
  due_at: string;
  late_at: string | null;
  status: TaskStatus;
  skip_reason: string | null;
  snoozed_until: string | null;
  completed_at: string | null;
  completed_by: { id: number; name: string } | null;
  /** Who filed it: set on `report_it` tasks, null for generated ones. */
  created_by: { id: number; name: string } | null;
  /** Who skipped it; null unless skipped. */
  skipped_by: { id: number; name: string } | null;
  /** When a mistaken report was cancelled, and by whom. */
  cancelled_at?: string | null;
  cancelled_by?: { id: number; name: string } | null;
  /** Why it was cancelled, in words: "Called off (Sick): recorded in the schedule." */
  cancel_reason?: string | null;
  assigned_user_id: number | null;
  /** True when it was finished after `late_at`. */
  was_late: boolean;
  /** Set on a report filed under a type. */
  report_type: ReportTypeRef | null;
  /** Set when the report needs an OK; null otherwise. */
  approval: Approval | null;
  context: CashContext | null;
  /** Its exceptions still open (a done task with one is flagged in the list). */
  open_exceptions?: number;
  /** Set on a "Resolve the exception" task: what it came from. */
  exception?: ExceptionInfo | null;
  /** Set on a task made by a `pos_limit` trigger: yesterday's number and the limit it missed. */
  limit_check?: LimitCheck | null;
  /** A task left by a manager ("Leave a task"): its own title, shown instead of the template's name. */
  title?: string | null;
  /** The words the person who left it wrote. */
  details?: string | null;
  /** Who left it; null for every other task. */
  left_by?: { id: number; name: string } | null;
  /** The one manager it was left for; null = the whole store. */
  left_for?: { id: number; name: string } | null;
  /** The pictures left with it (same shape as `template.help`); [] for other tasks. */
  files?: Help[];
  /** Left out of the range (history) answer. */
  steps?: Step[];
}

/** Yesterday's number that missed its limit (contract: YESTERDAY-LIMITS-CONTRACT.md §1). */
export interface LimitCheck {
  metric: string;
  /** English; the dashboard words the metric keys it knows. */
  label: string;
  unit: "money" | "percent" | "count";
  /** The day the number is about (yesterday when the task was made), YYYY-MM-DD. */
  business_date: string;
  value: number | string;
  comparison: "above" | "below" | "either_way";
  limit: number | string;
}

/** `POST /engine/stores/{store}/handovers` (multipart; `files[]` are pictures). */
export interface HandoverInput {
  title: string;
  details?: string;
  /** ISO, not more than 5 minutes in the past. */
  appears_at: string;
  /** ISO; the end of that store day when left out. */
  due_at?: string;
  /** One manager at the store; the whole store when left out. */
  for_user_id?: number | null;
  files?: File[];
}

/** `PATCH /engine/stores/{store}/handovers/{instance}`: only the person who left it, while it is open. */
export type HandoverPatch = Partial<Omit<HandoverInput, "files">>;

/** The store's next times, in UTC; all null when the store has no hours or time zone set. */
export interface HandoverStoreTimes {
  timezone: string | null;
  now: string;
  next_opening: string | null;
  tonight_close: string | null;
  tomorrow_opening: string | null;
}

/** `GET /engine/stores/{store}/handovers?mine=1`: what the caller left (open, upcoming first), the store's times and its managers. */
export interface HandoversResponse {
  handovers: TaskInstance[];
  store: HandoverStoreTimes;
  /** The users who hold a role at the store, the caller included. */
  managers: { id: number; name: string }[];
}

/** Open (nothing answered), following up (answered "not resolved"), resolved (done), or cancelled (nothing wrong any more). */
export type ExceptionState = "open" | "following_up" | "resolved" | "cancelled";

/** What an exception task was opened by: the task and step, and the rows flagged now. */
export interface ExceptionInfo {
  instance_id: number;
  step_id: number;
  step_title: string;
  rows: Array<{ id: number; label: string; value: number | string | null; second_value: number | string | null; note: string | null }>;
  owner: { id: number; name: string } | null;
  state: ExceptionState;
  opened_at: string | null;
}

export interface ReportItTemplate {
  id: number;
  slug: string;
  name: string;
  category: TaskCategory;
  description: string | null;
  /** A lucide icon name set in setup; null = use the category's icon. */
  icon: string | null;
  /** Active types, in order. Empty = the template is filed without picking one. */
  types: ReportType[];
}

export interface TasksResponse {
  date: string;
  /** Server clock, ISO UTC. */
  now: string;
  tasks: TaskInstance[];
  report_it: ReportItTemplate[];
}

/** A pending approval the caller may decide: the whole task, steps included. */
export type ApprovalTask = TaskInstance & { approval: Approval };

export interface ApprovalsResponse {
  approvals: ApprovalTask[];
}

/** What `useApprovals(stores)` returns. */
export interface ApprovalsApi {
  /** Pending approvals across the stores asked for, oldest request first. */
  items: ApprovalTask[];
  /** The pending approvals of one store (store NUMBER). */
  byStore: (store: string) => ApprovalTask[];
  /** Rejects with the server's message (409 "Already decided by Lina"); the list refetches either way. */
  approve: (task: TaskInstance) => Promise<void>;
  reject: (task: TaskInstance, reason: string) => Promise<void>;
  /** First load, nothing to show yet. */
  loading: boolean;
  error: PerfectDayErrorLike | null;
  refetch: () => Promise<void>;
}

export interface TasksRangeResponse {
  tasks: TaskInstance[];
}

export interface MissingItem {
  step_id: number;
  needs: Array<"answer" | "proof" | "note" | "resolved">;
}

export interface StepSaveResponse {
  task: TaskInstance;
  action: StepAction | null;
  follow_up_id: number | null;
  /** The step's exception after this save: opened, still open, or cancelled (nothing wrong now). */
  exception?: { id: number; status: string } | null;
}

/** One row of an item list save. Fixed rows go by `step_item_id`, source rows by `ref_key`, free rows by `label`. */
export interface ItemInput {
  step_item_id?: number | null;
  ref_key?: string | null;
  label?: string;
  unit?: string | null;
  value?: number | null;
  second_value?: number | null;
  resolved?: boolean | null;
  note?: string | null;
}

export interface CashSettings {
  store_id?: string;
  safe_fund_amount: number | string | null;
  register_float: number | string | null;
  over_short_tolerance: number | string | null;
  deposit_weekday: number | null;
  bank_name: string | null;
  bank_account_ending: string | null;
}

/* ── Client-side shapes ────────────────────────────────────────────────── */

/** One file to send with a step save. */
export interface ProofUpload {
  file: Blob;
  /** Sent as `proof_kinds[]`. */
  kind: ProofKind;
  /** Sent as `proof_tiles[]` for camera screenshots. */
  tile?: string | null;
  /** ISO, sent as `proof_captured_at[]`. */
  capturedAt?: string | null;
  /** Used when `file` is a Blob without a name (a camera frame). */
  fileName?: string;
}

/** One file to attach to the note with a step save. Sent as `attachments[]`. */
export interface AttachmentUpload {
  file: Blob;
  /** Used when `file` is a Blob without a name. */
  fileName?: string;
}

export interface StepSaveInput {
  /** Text, number, or "1"/"0". */
  value?: string | number | boolean | null;
  choiceId?: number | null;
  employeeId?: number | null;
  /** `item_list` steps: the whole list. */
  items?: ItemInput[];
  note?: string | null;
  proofs?: ProofUpload[];
  /** Existing proofs to carry over. */
  keepProofIds?: number[];
  /** The person changed the proofs (added, removed, or removed them all): sent as `proofs_replace=1`, so the files plus `keepProofIds` are the whole list. */
  replaceProofs?: boolean;
  /** New files attached to the note. */
  attachments?: AttachmentUpload[];
  /** Existing attachments to carry over (`keep_attachment_ids[]`). */
  keepAttachmentIds?: number[];
  /** The person added or removed attachments: sent as `attachments_replace=1`, so the files plus `keepAttachmentIds` are the whole list. */
  replaceAttachments?: boolean;
}

export interface TasksRangeQuery {
  from: string;
  to: string;
  status?: TaskStatus;
  /** Only tasks about this employee (the profile's "Notes & reports"). */
  subject_employee_id?: number;
  /** Only tasks of this template ("Lately at this store"). */
  template_id?: number;
}

/** "Something happened": the template, the type picked (when it has types) and the note. */
export interface ReportInput {
  reportTypeId?: number | null;
  note?: string;
}

export type PerfectDayErrorCode =
  | "NOT_AUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION_ERROR"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "SERVER_ERROR"
  | "UNKNOWN";

/** What a component needs of a failed load: `PerfectDayError` fits it. */
export interface PerfectDayErrorLike {
  message: string;
  code: PerfectDayErrorCode;
  status: number | null;
}
