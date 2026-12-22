import axios from "axios";
import { useAuthStore } from "@/lib/auth/auth.store";
import { shrinkImages } from "@/lib/utils/shrink-image";
import { resolveMedia } from "@/lib/cleaning/media";
import { normalizeDueTime } from "@/lib/cleaning/status";
import type {
  ApiDueResponse,
  DueResponse,
  ApiDueItem,
  DueItem,
  ApiDueRangeResponse,
  DueRangeResponse,
  ApiHistoryEntry,
  HistoryEntry,
  ApiCleaningTask,
  CleaningTask,
  ApiStoreTask,
  ApiTaskLastCompletion,
  StoreTask,
  CreateTaskPayload,
  UpdateTaskPayload,
  CompleteTaskPayload,
  ApiEvaluationGrid,
  EvaluationGrid,
  ApiEvalRow,
  EvalRow,
  ApiChartCell,
  ChartCell,
  ApiAllocatedFrom,
  AllocatedFrom,
  ApiItemCell,
  ItemCell,
  ApiAbsentTask,
  AbsentTask,
  ApiAllocation,
  Allocation,
  ApiMissingCell,
  MissingCell,
  ApiPeriodInfo,
  PeriodInfo,
  ApiInspectionItem,
  InspectionItem,
  SetCellPayload,
  FinalizePayload,
  ReopenPayload,
  PeriodType,
  ApiPeriodsResponse,
  PeriodsResponse,
  ApiPeriodOption,
  PeriodOption,
  UpdateInspectionItemPayload,
  GetAllocationsQuery,
  SetAllocationPayload,
  DeleteAllocationPayload,
  ApiCleaningSettings,
  CleaningSettings,
  UpdateSettingsPayload,
  AllocationCopyRequest,
  ApiAllocationCopyResponse,
  AllocationCopyResponse,
  ApiAllocationCopySplit,
  AllocationCopySplit,
  ApiAllocationCopySkip,
  AllocationCopySkip,
  ApiAllocationCopyResult,
  AllocationCopyResult,
  AllocationRemoveRequest,
  ApiAllocationRemoveResponse,
  AllocationRemoveResponse,
  ApiAllocationRemoveSplit,
  AllocationRemoveSplit,
  ApiAllocationRemoveSkip,
  AllocationRemoveSkip,
  ApiAllocationRemoveResult,
  AllocationRemoveResult,
  ApiCleaningFeedback,
  ApiFeedbackListResponse,
  CleaningFeedback,
  CreateFeedbackPayload,
  FeedbackList,
  ListFeedbackQuery,
  ApiMediaUsage,
  MediaUsage,
  DeclareNotDonePayload,
  ApiAssignmentGrid,
  AssignmentGrid,
  SaveAssignmentsPayload,
} from "@/types/cleaning.types";
import { BUSY_MESSAGE } from "@/lib/api/utils/error";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Error handling                                                            */
/* ────────────────────────────────────────────────────────────────────────── */

export type CleaningErrorCode =
  | "NOT_AUTHENTICATED"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "NOT_SYNCED"
  | "VALIDATION_ERROR"
  | "FILE_TOO_LARGE"
  /** The person cancelled the request themselves — not a failure to report. */
  | "CANCELLED"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "SERVER_ERROR"
  | "UNKNOWN";

export class CleaningError extends Error {
  readonly code: CleaningErrorCode;
  readonly retryable: boolean;
  readonly fieldErrors?: Record<string, string[]>;
  /** Present on a 409 from POST /evaluations/finalize when cells are still
   *  ungraded — the exact cells, per the API, not just "incomplete". */
  readonly missing?: MissingCell[];
  /** Present on a 422 from POST /evaluations when the cell is completion-
   *  locked (guide §2) — `reason` is one of `period_not_finished` (locked,
   *  not failed) / `not_completed` / `partially_completed` (locked AND
   *  auto-failed), plus the counts that explain why. */
  readonly reason?: string;
  /** Occurrences already past their deadline — drives auto-fail. */
  readonly completionExpected?: number;
  readonly completionFound?: number;
  /** Everything the period asks for — drives whether the cell is editable. */
  readonly completionExpectedPeriod?: number;
  readonly completionFoundPeriod?: number;

  constructor(
    message: string,
    code: CleaningErrorCode,
    fieldErrors?: Record<string, string[]>,
    missing?: MissingCell[],
    completionLock?: {
      reason?: string;
      completionExpected?: number;
      completionFound?: number;
      completionExpectedPeriod?: number;
      completionFoundPeriod?: number;
    }
  ) {
    super(message);
    this.name = "CleaningError";
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.missing = missing;
    this.reason = completionLock?.reason;
    this.completionExpected = completionLock?.completionExpected;
    this.completionFound = completionLock?.completionFound;
    this.completionExpectedPeriod = completionLock?.completionExpectedPeriod;
    this.completionFoundPeriod = completionLock?.completionFoundPeriod;
    this.retryable = ["TIMEOUT", "NETWORK_ERROR", "SERVER_ERROR"].includes(code);
  }
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Auth helpers (same convention as qa.service.ts)                           */
/* ────────────────────────────────────────────────────────────────────────── */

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

function authHeaders(): Record<string, string> {
  const token = getToken();
  if (!token) {
    throw new CleaningError(
      "You must be logged in to use the Cleaning Chart.",
      "NOT_AUTHENTICATED"
    );
  }
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

/**
 * The dashboard's currently-selected store as its HUMAN code (e.g.
 * "03795-00001") — read straight from persisted/auth state rather than
 * passed in, so every call site gets it without threading a param through.
 *
 * Same base convention as qa.service.ts's getSelectedStoreId (cleaning talks
 * to the same QA backend, whose store-scoped auth rules resolve the store
 * from the `X-Store-Id` header and expect the human code, not the numeric
 * id) — extended here with an `overviewStores` fallback so it doesn't
 * depend on a store-switcher widget having been used at least once.
 */
function getSelectedStoreCode(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("selected-store-storage");
  if (raw) {
    try {
      const storeId = JSON.parse(raw)?.state?.selectedStore?.storeId;
      if (typeof storeId === "string" && storeId.trim()) return storeId.trim();
    } catch {
      // fall through to the overviewStores fallback below
    }
  }
  // "selected-store-storage" only gets written once a store-switcher widget
  // has actually been used — a store manager who never touches one (common
  // when they only have one store) would otherwise always resolve to null
  // here. Falls back to their own first assigned store from
  // GET /auth/general-overview, loaded at login regardless of widget use.
  const overviewStoreId = useAuthStore.getState().overviewStores?.[0]?.storeId;
  return typeof overviewStoreId === "string" && overviewStoreId.trim()
    ? overviewStoreId.trim()
    : null;
}

/**
 * Auth headers plus the store-scope hint.
 *
 * Endpoints whose URL carries no store (GET /cleaning/evaluations is
 * company-wide by path) rely on this header so the backend can authorize a
 * store_manager against their own store — without it, only the unscoped
 * "cleaning specialist" permission passes and a manager gets a 403.
 */
function storeScopedHeaders(): Record<string, string> {
  const storeCode = getSelectedStoreCode();
  return {
    ...authHeaders(),
    ...(storeCode && { "X-Store-Id": storeCode }),
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Error normalization                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

function toCleaningError(err: unknown): CleaningError {
  if (err instanceof CleaningError) return err;
  if (axios.isCancel(err)) throw err;

  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const data = err.response?.data as
      | {
          error?: { code?: string; message?: string; details?: Record<string, unknown> };
          message?: string;
        }
      | undefined;
    const serverCode = data?.error?.code;
    const serverMessage = data?.error?.message || data?.message;

    // Extract Laravel-style upstream validation errors, if present.
    const upstream = data?.error?.details?.upstream as
      | {
          errors?: Record<string, string[]>;
          message?: string;
          missing?: MissingCell[];
          reason?: string;
          completion_expected?: number;
          completion_found?: number;
          completion_expected_period?: number;
          completion_found_period?: number;
        }
      | undefined;
    const fieldErrors = upstream?.errors;
    // The completion-lock 422 (guide §2.1) may come through nested under
    // `upstream` (like the 409's `missing`) or flat on the response body —
    // check both rather than assuming one shape.
    const flat = data as unknown as {
      reason?: string;
      completion_expected?: number;
      completion_found?: number;
      completion_expected_period?: number;
      completion_found_period?: number;
    };
    const lockReason = upstream?.reason ?? flat?.reason;
    const lockExpected = upstream?.completion_expected ?? flat?.completion_expected;
    const lockFound = upstream?.completion_found ?? flat?.completion_found;
    const lockExpectedPeriod =
      upstream?.completion_expected_period ?? flat?.completion_expected_period;
    const lockFoundPeriod = upstream?.completion_found_period ?? flat?.completion_found_period;

    if (status === 401 || serverCode === "UNAUTHORIZED" || serverCode === "NOT_AUTHENTICATED") {
      const msg = serverMessage || "";
      if (/not synced|sync/i.test(msg)) {
        return new CleaningError(
          "This store or user isn't available yet — please try again shortly.",
          "NOT_SYNCED"
        );
      }
      return new CleaningError(msg || "Authentication failed.", "UNAUTHORIZED");
    }
    if (status === 403 || serverCode === "FORBIDDEN") {
      return new CleaningError(
        serverMessage || "You don't have permission to perform this action.",
        "FORBIDDEN"
      );
    }
    if (status === 404 || serverCode === "NOT_FOUND") {
      return new CleaningError(serverMessage || "Not found.", "NOT_FOUND");
    }
    if (status === 422 || serverCode === "VALIDATION_ERROR") {
      return new CleaningError(
        upstream?.message || serverMessage || "Some fields are invalid.",
        "VALIDATION_ERROR",
        fieldErrors,
        undefined,
        lockReason
          ? {
              reason: lockReason,
              completionExpected: lockExpected,
              completionFound: lockFound,
              completionExpectedPeriod: lockExpectedPeriod,
              completionFoundPeriod: lockFoundPeriod,
            }
          : undefined
      );
    }
    if (status === 413) {
      // PHP's / the proxy's own body limit, hit BEFORE the app could validate —
      // so there's no per-field message to show. It's a server configuration
      // limit, not something the user did wrong with this file.
      return new CleaningError(
        "The file is too large for the server to accept. Try a shorter clip or a smaller file — and if it keeps happening, report it to support.",
        "FILE_TOO_LARGE"
      );
    }
    if (status === 409) {
      // Two distinct 409s share this status: finalize-with-ungraded-cells
      // (carries `missing[]`) and any write on an already-finalized/locked
      // evaluation (message only). Both surface as CONFLICT; callers that
      // care about the missing-cells case check `.missing`.
      return new CleaningError(
        upstream?.message || serverMessage || "This action can't be completed right now.",
        "CONFLICT",
        undefined,
        upstream?.missing
      );
    }
    if (status === 429 || serverCode === "RATE_LIMITED") {
      return new CleaningError(
        serverMessage || "Too many requests. Please wait and try again.",
        "RATE_LIMITED"
      );
    }
    if (serverCode === "TIMEOUT" || err.code === "ECONNABORTED") {
      return new CleaningError("Request timed out. Please try again.", "TIMEOUT");
    }
    if (!err.response || err.code === "ERR_NETWORK") {
      return new CleaningError(
        "Unable to connect. Please check your internet connection.",
        "NETWORK_ERROR"
      );
    }
    if (status && status >= 500) {
      return new CleaningError(
        status === 503 ? BUSY_MESSAGE : serverMessage || "The server encountered an error. Please try again.",
        "SERVER_ERROR"
      );
    }
    return new CleaningError(serverMessage || "Something went wrong.", "UNKNOWN");
  }

  return new CleaningError("An unexpected error occurred.", "UNKNOWN");
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Transforms                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

function toPeriodTuple(p: [string, string] | string[]): [string, string] {
  return [p?.[0] ?? "", p?.[1] ?? ""];
}

function transformDueItem(raw: ApiDueItem): DueItem {
  return {
    taskId: raw.task_id,
    label: raw.label,
    description: raw.description ?? null,
    link: raw.link?.trim() || null,
    frequency: raw.frequency,
    weight: raw.weight ?? 0,
    photoRequired: raw.photo_required,
    period: toPeriodTuple(raw.period),
    status: raw.status,
    doneAt: raw.done_at ?? null,
    doneBy: raw.done_by ?? [],
    recordedBy: raw.recorded_by ?? null,
    hasPhoto: raw.has_photo ?? false,
    photos: raw.photos ?? [],
    media: resolveMedia(raw.media, raw.photos),
    note: raw.note ?? null,
    dueTime: normalizeDueTime(raw.due_time),
    dueAt: raw.due_at ?? null,
    isLate: raw.is_late ?? raw.status === "done_late",
    reasonCode: raw.reason_code ?? null,
    reasonNote: raw.reason_note?.trim() || null,
    declaredAt: raw.declared_at ?? null,
    assignedTo: (raw.assigned_to ?? []).map((p) => ({ id: p.id, name: p.name })),
    completionId: raw.completion_id ?? null,
    hasHistory: raw.has_history ?? false,
    completionsCount: raw.completions_count ?? 0,
    startedAtOrBeforePeriod: raw.started_at_or_before_period ?? false,
  };
}

function transformDue(raw: ApiDueResponse): DueResponse {
  return {
    storeId: raw.store_id,
    date: raw.date,
    items: (raw.items ?? []).map(transformDueItem),
    employees: (raw.employees ?? []).map((e) => ({ id: e.id, name: e.name })),
  };
}

function transformDueRange(raw: ApiDueRangeResponse): DueRangeResponse {
  return {
    storeId: raw.store_id,
    from: raw.from,
    to: raw.to,
    days: (raw.days ?? []).map((d) => ({
      date: d.date,
      items: (d.items ?? []).map(transformDueItem),
    })),
  };
}

function transformHistory(raw: ApiHistoryEntry): HistoryEntry {
  return {
    taskId: raw.task_id,
    label: raw.label,
    frequency: raw.frequency,
    period: toPeriodTuple(raw.period),
    status: raw.status,
    doneAt: raw.done_at ?? null,
    doneBy: raw.done_by ?? [],
    recordedBy: raw.recorded_by ?? null,
    hasPhoto: raw.has_photo ?? false,
    photos: raw.photos ?? [],
    media: resolveMedia(raw.media, raw.photos),
    note: raw.note ?? null,
    dueTime: normalizeDueTime(raw.due_time),
    dueAt: raw.due_at ?? null,
    isLate: raw.is_late ?? raw.status === "done_late",
    reasonCode: raw.reason_code ?? null,
    reasonNote: raw.reason_note?.trim() || null,
    declaredAt: raw.declared_at ?? null,
  };
}

function transformTask(raw: ApiCleaningTask): CleaningTask {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description ?? null,
    link: raw.link?.trim() || null,
    weight: raw.weight ?? null,
    frequency: raw.frequency,
    interval: raw.interval ?? null,
    weekDays: raw.week_days ?? null,
    intervalHours: raw.interval_hours ?? null,
    startsAt: raw.starts_at ?? null,
    endsAt: raw.ends_at ?? null,
    // "HH:MM" always, so the edit form's diff never sees "10:00" ≠ "10:00:00".
    dueTime: normalizeDueTime(raw.due_time),
    dueTime2: raw.due_time_2 ?? null,
    photoRequired: raw.photo_required,
    stores: (raw.stores ?? []).map((s) => ({
      id: s.id,
      name: s.store ?? s.name ?? `Store ${s.id}`,
    })),
  };
}

/** The task as the store that runs it sees it — no `stores`; `due_time` is `HH:MM:SS`. */
function transformStoreTask(
  raw: ApiStoreTask,
  lastCompletion: ApiTaskLastCompletion | null = null
): StoreTask {
  return {
    id: raw.id,
    name: raw.name,
    description: raw.description?.trim() || null,
    link: raw.link?.trim() || null,
    weight: raw.weight ?? null,
    photoRequired: raw.photo_required ?? false,
    frequency: raw.frequency,
    interval: raw.interval ?? null,
    weekDays: raw.week_days ?? null,
    intervalHours: raw.interval_hours ?? null,
    startsAt: raw.starts_at ?? null,
    endsAt: raw.ends_at ?? null,
    dueTime: normalizeDueTime(raw.due_time),
    lastCompletion: lastCompletion
      ? {
          state: lastCompletion.state,
          period: [lastCompletion.period[0], lastCompletion.period[1]],
          doneAt: lastCompletion.done_at ?? null,
          doneBy: lastCompletion.done_by ?? [],
          recordedBy: lastCompletion.recorded_by ?? null,
          note: lastCompletion.note ?? null,
          reasonCode: lastCompletion.reason_code ?? null,
          reasonNote: lastCompletion.reason_note ?? null,
        }
      : null,
  };
}

function transformAllocatedFrom(raw: ApiAllocatedFrom): AllocatedFrom {
  return { taskId: raw.task_id, name: raw.name, amount: raw.amount };
}

function transformChartCell(raw: ApiChartCell): ChartCell {
  return {
    taskId: raw.task_id,
    name: raw.name,
    weight: raw.weight,
    baseWeight: raw.base_weight ?? raw.weight,
    effectiveWeight: raw.effective_weight ?? raw.weight,
    allocatedFrom: (raw.allocated_from ?? []).map(transformAllocatedFrom),
    verdict: raw.verdict ?? null,
    note: raw.note ?? null,
    photos: raw.photos ?? [],
    media: resolveMedia(raw.media, raw.photos),
    historical: raw.historical ?? false,

    verdictSource: raw.verdict_source ?? null,
    completionExpected: raw.completion_expected ?? 0,
    completionFound: raw.completion_found ?? 0,
    completionExpectedPeriod: raw.completion_expected_period ?? 0,
    completionFoundPeriod: raw.completion_found_period ?? 0,
    completionPct: raw.completion_pct ?? 0,
    completionStatus: raw.completion_status ?? "pending",
    completionDone: raw.completion_done ?? false,
    completionLate: raw.completion_late ?? false,
    lastDoneAt: raw.last_done_at ?? null,
    doneBy: raw.done_by ?? [],
    // Default `true` (evaluable) when the field is absent — an older/mid-
    // deploy API that doesn't send it yet must not lock every cell.
    evaluable: raw.evaluable ?? true,
    autoFailed: raw.auto_failed ?? false,
    lockReason: raw.lock_reason ?? null,

    declaredNotDone: raw.declared_not_done ?? false,
    declaredPeriods: raw.declared_periods ?? 0,
    declaredReasonCode: raw.declared_reason_code ?? null,
    declaredReasonNote: raw.declared_reason_note?.trim() || null,
  };
}

function transformAssignments(raw: ApiAssignmentGrid, fallbackStoreId: number): AssignmentGrid {
  return {
    date: raw?.date ?? "",
    storeId: raw?.store_id ?? fallbackStoreId,
    employees: (raw?.employees ?? []).map((e) => ({ id: e.id, name: e.name })),
    tasks: (raw?.tasks ?? []).map((task) => ({
      taskId: task.task_id,
      name: task.name,
      frequency: task.frequency,
      weight: task.weight ?? 0,
      period: toPeriodTuple(task.period),
      employeeIds: [...(task.employee_ids ?? [])],
      copiedFrom: task.copied_from ?? null,
    })),
  };
}

/**
 * `item_values[name]` is `{value, weight, note, photos}` on current backends
 * but was a bare value string on older ones — normalize both so a mid-deploy
 * API can't blank (or crash) the grid.
 */
function transformItemCell(raw: ApiItemCell | undefined): ItemCell {
  if (raw == null) return { value: "empty", weight: 1, note: null, photos: [], media: [] };
  if (typeof raw === "string") {
    return { value: raw, weight: 1, note: null, photos: [], media: [] };
  }
  return {
    value: raw.value ?? "empty",
    weight: raw.weight ?? 1,
    note: raw.note ?? null,
    photos: raw.photos ?? [],
    media: resolveMedia(raw.media, raw.photos),
  };
}

function transformAbsentTask(raw: ApiAbsentTask): AbsentTask {
  return {
    taskId: raw.task_id,
    name: raw.name,
    frequency: raw.frequency,
    weight: raw.weight,
    reason: raw.reason,
    allocated: raw.allocated,
    unallocated: raw.unallocated,
  };
}

function transformAllocation(raw: ApiAllocation): Allocation {
  return {
    sourceTaskId: raw.source_task_id,
    targetTaskId: raw.target_task_id,
    amount: raw.amount,
  };
}

function transformMissingCell(raw: ApiMissingCell): MissingCell {
  return { kind: raw.kind, id: raw.id, name: raw.name };
}

function transformPeriodInfo(raw: ApiPeriodInfo): PeriodInfo {
  return {
    key: raw.key,
    year: raw.year,
    week: raw.week,
    period: raw.period,
    weekInPeriod: raw.week_in_period,
    label: raw.label,
    from: raw.from,
    to: raw.to,
  };
}

function transformEvalRow(raw: ApiEvalRow): EvalRow {
  const itemValues: Record<string, ItemCell> = {};
  for (const [name, cell] of Object.entries(raw.item_values ?? {})) {
    itemValues[name] = transformItemCell(cell);
  }
  return {
    storeId: raw.store_id,
    store: raw.store,
    itemValues,
    itemScore: raw.item_score ?? 0,
    chart: {
      daily: (raw.chart?.daily ?? []).map(transformChartCell),
      weekly: (raw.chart?.weekly ?? []).map(transformChartCell),
      monthly: (raw.chart?.monthly ?? []).map(transformChartCell),
      hourly: (raw.chart?.hourly ?? []).map(transformChartCell),
    },
    chartScore: raw.chart_score ?? 0,
    weightLost: raw.weight_lost ?? 0,

    absentTasks: (raw.absent_tasks ?? []).map(transformAbsentTask),
    allocations: (raw.allocations ?? []).map(transformAllocation),

    completionPct: raw.completion_pct ?? 0,
    isComplete: raw.is_complete ?? false,
    gradedCount: raw.graded_count ?? 0,
    requiredCount: raw.required_count ?? 0,
    missing: (raw.missing ?? []).map(transformMissingCell),

    // `final_score` is meaningfully nullable — a store with nothing graded has
    // NO score, not a zero score. Never coerce this to 0.
    finalScore: raw.final_score ?? null,
    commitmentPass: raw.commitment_pass ?? false,
    scoreFormula: raw.score_formula ?? "average",
    scoreShares: raw.score_shares ?? { items: 50, chart: 50 },
    scoreSides: raw.score_sides ?? [],
    itemHasAutoFail: raw.item_has_auto_fail ?? false,
    scoreFrozen: raw.score_frozen ?? false,

    finalizedAt: raw.finalized_at ?? null,
    finalizedBy: raw.finalized_by ?? null,

    completionEnforced: raw.completion_enforced ?? false,
    tasksNotCompleted: raw.tasks_not_completed ?? 0,
    tasksAutoFailed: raw.tasks_auto_failed ?? 0,
    tasksInPlay: raw.tasks_in_play ?? 0,
  };
}

function transformGrid(raw: ApiEvaluationGrid): EvaluationGrid {
  return {
    periodType: raw.period_type,
    periodKey: raw.period_key,
    period: transformPeriodInfo(raw.period),
    items: (raw.items ?? []).map((i: ApiInspectionItem) => ({
      id: i.id,
      name: i.name,
      weight: i.weight ?? 1,
    })),
    rows: (raw.rows ?? []).map(transformEvalRow),
  };
}

function transformPeriodOption(raw: ApiPeriodOption): PeriodOption {
  return {
    key: raw.key,
    label: raw.label,
    period: raw.period,
    weekInPeriod: raw.week_in_period,
    from: raw.from,
    to: raw.to,
  };
}

function transformPeriodsResponse(raw: ApiPeriodsResponse): PeriodsResponse {
  return {
    current: raw.current,
    options: (raw.options ?? []).map(transformPeriodOption),
  };
}

/**
 * Accepts flat `items_share`/`chart_share` OR a nested `shares`/`score_shares`
 * object (the same shape the evaluation row already uses for its own
 * `score_shares`) — whichever the deployment actually returns. Always yields
 * finite numbers that sum to 100, never `NaN`/`undefined` reaching the UI.
 */
function transformSettings(raw: ApiCleaningSettings): CleaningSettings {
  const nested = raw.shares ?? raw.score_shares;
  const rawItems = raw.items_share ?? nested?.items;
  const rawChart = raw.chart_share ?? nested?.chart;
  const itemsShare = Number.isFinite(rawItems)
    ? (rawItems as number)
    : Number.isFinite(rawChart)
      ? 100 - (rawChart as number)
      : 50;
  const chartShare = Number.isFinite(rawChart) ? (rawChart as number) : 100 - itemsShare;
  return {
    scoreFormula: raw.score_formula ?? "average",
    itemsShare,
    chartShare,
    explain: raw.explain ?? {},

    chartRequiresCompletion: raw.chart_requires_completion ?? true,
    completionRule: raw.completion_rule ?? "any",
    completionThreshold: raw.completion_threshold ?? 100,

    // Dec 2026 keys — defaults are the guide's, so an older backend that
    // doesn't send them yet behaves exactly as it did before.
    mediaMaxUploadMb: raw.media_max_upload_mb ?? 200,
    mediaVideoMaxSeconds: raw.media_video_max_seconds ?? 120,
    mediaVideoCrf: raw.media_video_crf ?? 28,
    mediaVideoMaxHeight: raw.media_video_max_height ?? 720,
    mediaImageMaxEdge: raw.media_image_max_edge ?? 1600,
    mediaAutoArchive: raw.media_auto_archive ?? true,
    mediaArchiveAfterDays: raw.media_archive_after_days ?? 14,
    mediaDeleteAfterDays: raw.media_delete_after_days ?? 90,
    mediaProtectFinalizedDays: raw.media_protect_finalized_days ?? 30,
    taskDueTimeEnabled: raw.task_due_time_enabled ?? true,
    taskDefaultDueTime: normalizeDueTime(raw.task_default_due_time),
    taskLateCountsAsDone: raw.task_late_counts_as_done ?? true,
  };
}

function transformAllocationCopySplit(raw: ApiAllocationCopySplit): AllocationCopySplit {
  return {
    sourceTaskId: raw.source_task_id,
    name: raw.name,
    targets: (raw.targets ?? []).map((t) => ({
      targetTaskId: t.target_task_id,
      amount: t.amount,
    })),
    replacesExisting: raw.replaces_existing ?? false,
  };
}

function transformAllocationCopySkip(raw: ApiAllocationCopySkip): AllocationCopySkip {
  return { reason: raw.reason, detail: raw.detail ?? null };
}

function transformAllocationCopyResult(raw: ApiAllocationCopyResult): AllocationCopyResult {
  return {
    storeId: raw.store_id,
    store: raw.store,
    copied: raw.copied ?? 0,
    skipped: (raw.skipped ?? []).map(transformAllocationCopySkip),
    splits: (raw.splits ?? []).map(transformAllocationCopySplit),
  };
}

function transformAllocationRemoveSplit(raw: ApiAllocationRemoveSplit): AllocationRemoveSplit {
  return {
    sourceTaskId: raw.source_task_id,
    name: raw.name,
    amount: raw.amount,
    targets: raw.targets,
  };
}

function transformAllocationRemoveSkip(raw: ApiAllocationRemoveSkip): AllocationRemoveSkip {
  return { reason: raw.reason, detail: raw.detail ?? null };
}

function transformAllocationRemoveResult(
  raw: ApiAllocationRemoveResult
): AllocationRemoveResult {
  return {
    storeId: raw.store_id,
    store: raw.store,
    removed: raw.removed ?? 0,
    skipped: (raw.skipped ?? []).map(transformAllocationRemoveSkip),
    splits: (raw.splits ?? []).map(transformAllocationRemoveSplit),
  };
}

function transformAllocationRemove(
  raw: ApiAllocationRemoveResponse
): AllocationRemoveResponse {
  return {
    dryRun: raw.dry_run,
    period: { periodType: raw.period.period_type, periodKey: raw.period.period_key },
    scope: raw.scope,
    results: (raw.results ?? []).map(transformAllocationRemoveResult),
  };
}

function transformAllocationCopy(raw: ApiAllocationCopyResponse): AllocationCopyResponse {
  return {
    dryRun: raw.dry_run,
    source: {
      storeId: raw.source.store_id,
      store: raw.source.store,
      splits: raw.source.splits,
      rows: raw.source.rows,
    },
    period: { periodType: raw.period.period_type, periodKey: raw.period.period_key },
    results: (raw.results ?? []).map(transformAllocationCopyResult),
  };
}

function transformFeedback(raw: ApiCleaningFeedback): CleaningFeedback {
  return {
    id: raw.id,
    storeId: raw.store_id,
    cleaningTaskId: raw.cleaning_task_id ?? null,
    evaluationId: raw.evaluation_id ?? null,
    body: raw.body ?? "",
    createdBy: raw.created_by,
    readAt: raw.read_at ?? null,
    readBy: raw.read_by ?? null,
    createdAt: raw.created_at,
    author: raw.author ? { id: raw.author.id, name: raw.author.name } : null,
    task: raw.task ? { id: raw.task.id, name: raw.task.name } : null,
  };
}

/**
 * The feedback list is FLAT — `{ store_id, unread_count, data: [...] }` with
 * `data` being the array itself — so it must NOT go through `unwrap()` (which
 * would hand back just the array and lose `unread_count`). A nested
 * `data.data` array (a paginated shape) is tolerated rather than assumed away.
 */
function transformFeedbackList(raw: ApiFeedbackListResponse, storeId: number): FeedbackList {
  const rows: ApiCleaningFeedback[] = Array.isArray(raw?.data)
    ? raw.data
    : Array.isArray((raw?.data as unknown as { data?: unknown })?.data)
      ? ((raw.data as unknown as { data: ApiCleaningFeedback[] }).data)
      : [];
  return {
    storeId: raw?.store_id ?? storeId,
    unreadCount: raw?.unread_count ?? 0,
    items: rows.map(transformFeedback),
  };
}

function transformMediaUsage(raw: ApiMediaUsage): MediaUsage {
  const t = raw?.totals;
  const sweep = raw?.next_sweep;
  return {
    totals: {
      files: t?.files ?? 0,
      videos: t?.videos ?? 0,
      bytes: t?.bytes ?? 0,
      human: t?.human ?? "",
      savedBytes: t?.saved_bytes ?? 0,
      savedHuman: t?.saved_human ?? "",
      savedPercent: t?.saved_percent ?? 0,
      archived: t?.archived ?? 0,
      purged: t?.purged ?? 0,
      processing: t?.processing ?? 0,
      failed: t?.failed ?? 0,
    },
    // `by_source` has no documented field list — accept a bucket object or a
    // bare count, and never throw on an unexpected shape.
    bySource: Object.entries(raw?.by_source ?? {}).map(([key, value]) => ({
      key,
      files: typeof value === "number" ? value : (value?.files ?? null),
      human: typeof value === "object" && value ? (value.human ?? null) : null,
    })),
    nextSweep: sweep
      ? {
          archiveAfterDays: sweep.archive_after_days,
          deleteAfterDays: sweep.delete_after_days,
          enabled: sweep.enabled,
          dueNow: sweep.due_now ?? 0,
        }
      : null,
  };
}

function unwrap<T>(data: unknown): T {
  // Endpoints return either `{ data: ... }` or a flat object.
  if (data && typeof data === "object" && "data" in (data as Record<string, unknown>)) {
    return (data as { data: T }).data;
  }
  return data as T;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Service                                                                   */
/* ────────────────────────────────────────────────────────────────────────── */

export const cleaningService = {
  /* ── Track 1: Due / Complete / History ── */

  async getDue(storeId: number, date: string, signal?: AbortSignal): Promise<DueResponse> {
    try {
      const res = await axios.get<ApiDueResponse>(
        `/api/cleaning/stores/${storeId}/dates/${date}/due`,
        { headers: authHeaders(), timeout: 15_000, signal }
      );
      return transformDue(res.data);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async getDueRange(
    storeId: number,
    from: string,
    to: string,
    signal?: AbortSignal
  ): Promise<DueRangeResponse> {
    try {
      const res = await axios.get<ApiDueRangeResponse>(
        `/api/cleaning/stores/${storeId}/due-range`,
        { params: { from, to }, headers: authHeaders(), timeout: 15_000, signal }
      );
      return transformDueRange(res.data);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async completeTask(
    storeId: number,
    taskId: number,
    payload: CompleteTaskPayload
  ): Promise<void> {
    try {
      const fd = new FormData();
      fd.append("date", payload.date);
      payload.employeeIds.forEach((id) => fd.append("employee_ids[]", String(id)));
      if (payload.note?.trim()) fd.append("note", payload.note.trim());
      // Upload the ORIGINALS. Photos and videos used to be shrunk here to fit a
      // 10 MB cap; the cap is now a server setting (default 200 MB) and the
      // server resizes photos and compresses videos in the background. Doing it
      // in the browser too would only spend the employee's battery and time.
      (payload.photos ?? []).forEach((file) => fd.append("photos[]", file, file.name));

      // NOTE: do not set Content-Type — the browser adds the multipart boundary.
      await axios.post(
        `/api/cleaning/stores/${storeId}/tasks/${taskId}/complete`,
        fd,
        {
          headers: authHeaders(),
          // A video can be hundreds of MB over a slow store connection. The
          // server side of this proxy allows ten minutes; so does this.
          timeout: 10 * 60_000,
          maxBodyLength: Infinity,
          maxContentLength: Infinity,
          signal: payload.signal,
          onUploadProgress: (event) => {
            if (!payload.onUploadProgress || !event.total) return;
            payload.onUploadProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
          },
        }
      );
    } catch (err) {
      // Cancelled by the person — say so, rather than "unable to connect".
      if (axios.isCancel(err)) throw new CleaningError("Upload cancelled.", "CANCELLED");
      throw toCleaningError(err);
    }
  },

  async uncompleteTask(storeId: number, taskId: number, date: string): Promise<void> {
    try {
      await axios.post(
        `/api/cleaning/stores/${storeId}/tasks/${taskId}/uncomplete`,
        { date },
        { headers: authHeaders(), timeout: 15_000 }
      );
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /**
   * Can't Do — the manager declares a still-open task will not be done. 200 with
   * the completion row (not needed: the caller re-reads the due list). 422 keys:
   * `reason_code`, `reason_note` (required for `other`), `state` (already complete
   * for this period — Undo first). The same `uncompleteTask` removes it again.
   */
  async declareNotDone(
    storeId: number,
    taskId: number,
    payload: DeclareNotDonePayload
  ): Promise<void> {
    try {
      await axios.post(
        `/api/cleaning/stores/${storeId}/tasks/${taskId}/not-done`,
        {
          date: payload.date,
          reason_code: payload.reasonCode,
          ...(payload.reasonNote?.trim() ? { reason_note: payload.reasonNote.trim() } : {}),
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Assign grid (13 Dec 2026) ── */

  /** `date` goes in the QUERY for the read and in the BODY for the save. */
  async getAssignments(
    storeId: number,
    date: string,
    signal?: AbortSignal
  ): Promise<AssignmentGrid> {
    try {
      const res = await axios.get<ApiAssignmentGrid>(
        `/api/cleaning/stores/${storeId}/assignments`,
        { params: { date }, headers: authHeaders(), timeout: 15_000, signal }
      );
      return transformAssignments(res.data, storeId);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /**
   * A task in the list is REPLACED, one left out is untouched, `[]` clears it.
   * Returns the grid again (same shape as the read) — `copiedFrom` is null on
   * everything that was saved.
   */
  async saveAssignments(
    storeId: number,
    payload: SaveAssignmentsPayload
  ): Promise<AssignmentGrid> {
    try {
      const res = await axios.post<ApiAssignmentGrid>(
        `/api/cleaning/stores/${storeId}/assignments`,
        {
          date: payload.date,
          tasks: payload.tasks.map((t) => ({ task_id: t.taskId, employee_ids: t.employeeIds })),
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
      return transformAssignments(res.data, storeId);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async getHistory(
    storeId: number,
    taskId: number,
    range?: { from?: string; to?: string },
    signal?: AbortSignal
  ): Promise<HistoryEntry[]> {
    try {
      const res = await axios.get(
        `/api/cleaning/stores/${storeId}/tasks/${taskId}/history`,
        { params: range, headers: authHeaders(), timeout: 15_000, signal }
      );
      const rows = unwrap<ApiHistoryEntry[]>(res.data) ?? [];
      return rows.map(transformHistory);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 1: Task definitions ── */

  async listTasks(signal?: AbortSignal): Promise<CleaningTask[]> {
    try {
      const res = await axios.get(`/api/cleaning/tasks`, {
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      const rows = unwrap<ApiCleaningTask[]>(res.data) ?? [];
      return rows.map(transformTask);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async getTask(taskId: number, signal?: AbortSignal): Promise<CleaningTask> {
    try {
      const res = await axios.get(`/api/cleaning/tasks/${taskId}`, {
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      return transformTask(unwrap<ApiCleaningTask>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /**
   * The whole task for the store that runs it (17 Dec 2026) — what the Due row
   * opens from the task name. The store is in the URL, so NO `X-Store-Id`. A 404
   * (`NOT_FOUND`) means "this task does not run at this store", not "gone" — the
   * server never answers 403 for it. Head-office screens keep `getTask`: this one
   * leaves out the store list on purpose.
   */
  async getStoreTask(storeId: number, taskId: number, signal?: AbortSignal): Promise<StoreTask> {
    try {
      const res = await axios.get(`/api/cleaning/stores/${storeId}/tasks/${taskId}`, {
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      // `last_completion` is a SIBLING of `data`, so it must be read off the
      // envelope before unwrap() discards it.
      const envelope = res.data as { last_completion?: ApiTaskLastCompletion | null };
      return transformStoreTask(
        unwrap<ApiStoreTask>(res.data),
        envelope?.last_completion ?? null
      );
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async createTask(payload: CreateTaskPayload): Promise<CleaningTask> {
    try {
      const res = await axios.post(`/api/cleaning/tasks`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 20_000,
      });
      return transformTask(unwrap<ApiCleaningTask>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** PUT /tasks/{task} — send only the fields that changed. */
  async updateTask(taskId: number, payload: UpdateTaskPayload): Promise<CleaningTask> {
    try {
      const res = await axios.put(`/api/cleaning/tasks/${taskId}`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 20_000,
      });
      return transformTask(unwrap<ApiCleaningTask>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** DELETE /tasks/{task} — soft delete: removed from Due, history/completions kept. */
  async deleteTask(taskId: number): Promise<void> {
    try {
      await axios.delete(`/api/cleaning/tasks/${taskId}`, {
        headers: authHeaders(),
        timeout: 15_000,
      });
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Evaluation grid ── */

  async getEvaluations(
    periodType: PeriodType,
    periodKey: string,
    signal?: AbortSignal
  ): Promise<EvaluationGrid> {
    try {
      const res = await axios.get<ApiEvaluationGrid>(`/api/cleaning/evaluations`, {
        params: { period_type: periodType, period_key: periodKey },
        headers: storeScopedHeaders(),
        timeout: 15_000,
        signal,
      });
      return transformGrid(res.data);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /**
   * Set one evaluation cell.
   *
   * Chart cells stay a plain-JSON quick toggle. Item cells go as multipart so
   * they can carry the grader's note + images — do NOT set Content-Type there,
   * the browser adds the multipart boundary itself.
   */
  async setCell(payload: SetCellPayload): Promise<EvalRow> {
    try {
      if (payload.kind === "item") {
        const fd = new FormData();
        fd.append("store_id", String(payload.store_id));
        fd.append("period_type", payload.period_type);
        fd.append("period_key", payload.period_key);
        fd.append("kind", "item");
        fd.append("inspection_item_id", String(payload.inspection_item_id));
        fd.append("value", payload.value);
        if (payload.note?.trim()) fd.append("note", payload.note.trim());
        // Shrink first — the upstream API rejects any photo over 10 MB.
        const images = await shrinkImages(payload.images ?? []);
        images.forEach((file) => fd.append("images[]", file, file.name));

        const res = await axios.post(`/api/cleaning/evaluations`, fd, {
          headers: authHeaders(),
          timeout: 120_000,
        });
        return transformEvalRow(unwrap<ApiEvalRow>(res.data));
      }

      const res = await axios.post(`/api/cleaning/evaluations`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 15_000,
      });
      return transformEvalRow(unwrap<ApiEvalRow>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Throws a CONFLICT CleaningError with `.missing` populated when the
   *  evaluation still has ungraded cells (409) — see the guide's §7/§13. */
  async finalizeStore(payload: FinalizePayload): Promise<void> {
    try {
      await axios.post(`/api/cleaning/evaluations/finalize`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 20_000,
      });
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Gated by the "cleaning specialist" permission (403 otherwise) — not
   *  Super Admin only, confirmed against the live permission registry.
   *  Clears the finalize lock and discards the frozen scores, returning the
   *  evaluation to live computation. */
  async reopenStore(payload: ReopenPayload): Promise<void> {
    try {
      await axios.post(`/api/cleaning/evaluations/reopen`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 20_000,
      });
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Periods (accounting calendar) ── */

  /**
   * The only legitimate source of period keys — never generate one locally
   * (see the migration guide §4: local ISO-week keys silently diverge from
   * the accounting calendar on 2026-12-29).
   *
   * Store-scoped headers, same as `getEvaluations` — this URL carries no
   * store, so a store_manager whose "cleaning specialist" permission is
   * granted at the store level (not globally) 403s without `X-Store-Id` to
   * resolve which store to authorize them against (confirmed live: a store
   * manager on the My Store tab got 403 here with plain auth headers).
   */
  async getPeriods(
    type: PeriodType,
    around: string,
    span = 4,
    signal?: AbortSignal
  ): Promise<PeriodsResponse> {
    try {
      const res = await axios.get<ApiPeriodsResponse>(`/api/cleaning/periods`, {
        params: { type, around, span },
        headers: storeScopedHeaders(),
        timeout: 15_000,
        signal,
      });
      return transformPeriodsResponse(res.data);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Inspection items (columns) ── */

  async listInspectionItems(signal?: AbortSignal): Promise<InspectionItem[]> {
    try {
      const res = await axios.get(`/api/cleaning/inspection-items`, {
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      const rows = unwrap<ApiInspectionItem[]>(res.data) ?? [];
      return rows.map((i) => ({ id: i.id, name: i.name, weight: i.weight ?? 1 }));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** `weight` defaults to 1 server-side when omitted — set it up front here,
   *  or change it later per-item from the Evaluation grid's weight editor. */
  async addInspectionItem(name: string, weight?: number): Promise<InspectionItem> {
    try {
      const res = await axios.post(
        `/api/cleaning/inspection-items`,
        weight != null ? { name, weight } : { name },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 15_000 }
      );
      const item = unwrap<ApiInspectionItem>(res.data);
      return { id: item.id, name: item.name, weight: item.weight ?? 1 };
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** PUT /inspection-items/{id} — the item keeps every already-graded cell;
   *  weights are snapshotted per cell, so this never re-scores past grades. */
  async updateInspectionItem(
    id: number,
    payload: UpdateInspectionItemPayload
  ): Promise<InspectionItem> {
    try {
      const res = await axios.put(`/api/cleaning/inspection-items/${id}`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 15_000,
      });
      const item = unwrap<ApiInspectionItem>(res.data);
      return { id: item.id, name: item.name, weight: item.weight ?? 1 };
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async deleteInspectionItem(id: number): Promise<void> {
    try {
      await axios.delete(`/api/cleaning/inspection-items/${id}`, {
        headers: authHeaders(),
        timeout: 15_000,
      });
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Weight allocation ── */

  async getAllocations(
    query: GetAllocationsQuery,
    signal?: AbortSignal
  ): Promise<Allocation[]> {
    try {
      const res = await axios.get(`/api/cleaning/evaluations/allocations`, {
        params: {
          store_id: query.store_id,
          period_type: query.period_type,
          period_key: query.period_key,
        },
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      const rows = unwrap<ApiAllocation[]>(res.data) ?? [];
      return rows.map(transformAllocation);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Replaces the ENTIRE split for one `source_task_id` in a single
   *  transaction — amounts must sum to the source task's weight exactly. */
  async setAllocation(payload: SetAllocationPayload): Promise<void> {
    try {
      await axios.post(
        `/api/cleaning/evaluations/allocations`,
        {
          store_id: payload.store_id,
          period_type: payload.period_type,
          period_key: payload.period_key,
          source_task_id: payload.source_task_id,
          // The upstream field is `allocations`, not `amounts` — confirmed
          // against a live 422 ("The allocations field is required.").
          allocations: payload.amounts.map((a) => ({
            target_task_id: a.target_task_id,
            amount: a.amount,
          })),
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  async deleteAllocation(payload: DeleteAllocationPayload): Promise<void> {
    try {
      await axios.delete(`/api/cleaning/evaluations/allocations`, {
        params: {
          store_id: payload.store_id,
          period_type: payload.period_type,
          period_key: payload.period_key,
          source_task_id: payload.source_task_id,
        },
        headers: authHeaders(),
        timeout: 15_000,
      });
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Copies the source store's WHOLE saved split to each target store
   *  (guide §3) — always call with `dry_run: true` first to preview, since
   *  it's a bulk write across stores and some legitimately can't take it. */
  async copyAllocation(payload: AllocationCopyRequest): Promise<AllocationCopyResponse> {
    try {
      const res = await axios.post(
        `/api/cleaning/evaluations/allocations/copy`,
        {
          source_store_id: payload.source_store_id,
          target_store_ids: payload.target_store_ids,
          period_type: payload.period_type,
          period_key: payload.period_key,
          dry_run: payload.dry_run ?? true,
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
      return transformAllocationCopy(unwrap<ApiAllocationCopyResponse>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Removes saved splits from up to 50 stores in one call — the undo for
   *  `copyAllocation`. Omitting `source_task_ids` clears every split those
   *  stores have for the period. Always preview with `dry_run: true` first:
   *  it moves the chart score on every store it touches, and there is no
   *  restore (remove-button guide §2-3). */
  async removeAllocations(payload: AllocationRemoveRequest): Promise<AllocationRemoveResponse> {
    try {
      const res = await axios.post(
        `/api/cleaning/evaluations/allocations/remove`,
        {
          store_ids: payload.store_ids,
          period_type: payload.period_type,
          period_key: payload.period_key,
          // Omitted entirely (not sent as null/[]) when clearing everything —
          // the API treats "absent" and "empty list" differently.
          ...(payload.source_task_ids?.length
            ? { source_task_ids: payload.source_task_ids }
            : {}),
          dry_run: payload.dry_run ?? true,
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
      return transformAllocationRemove(unwrap<ApiAllocationRemoveResponse>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Scoring settings (gated by the "cleaning specialist"
     permission, confirmed against the live registry — not Super Admin
     only) ── */

  async getSettings(signal?: AbortSignal): Promise<CleaningSettings> {
    try {
      const res = await axios.get(`/api/cleaning/settings`, {
        headers: authHeaders(),
        timeout: 15_000,
        signal,
      });
      return transformSettings(unwrap<ApiCleaningSettings>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Gated by the "cleaning specialist" permission — not Super Admin only.
   *  `items_share + chart_share` must equal 100 exactly (422 otherwise) —
   *  the caller should enforce this before submitting. */
  async updateSettings(payload: UpdateSettingsPayload): Promise<CleaningSettings> {
    try {
      const res = await axios.put(`/api/cleaning/settings`, payload, {
        headers: { ...authHeaders(), "Content-Type": "application/json" },
        timeout: 15_000,
      });
      return transformSettings(unwrap<ApiCleaningSettings>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Feedback to the store manager (Dec 2026 guide §4) ── */

  async listFeedback(
    storeId: number,
    query: ListFeedbackQuery = {},
    signal?: AbortSignal
  ): Promise<FeedbackList> {
    try {
      const res = await axios.get<ApiFeedbackListResponse>(
        `/api/cleaning/stores/${storeId}/feedback`,
        {
          params: {
            ...(query.unreadOnly ? { unread: 1 } : {}),
            ...(query.cleaningTaskId != null ? { cleaning_task_id: query.cleaningTaskId } : {}),
            ...(query.limit != null ? { limit: query.limit } : {}),
          },
          headers: authHeaders(),
          timeout: 15_000,
          signal,
        }
      );
      return transformFeedbackList(res.data, storeId);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** 201. Also queues an in-app notification to the store's manager(s) — the
   *  frontend does nothing for that. */
  async createFeedback(
    storeId: number,
    payload: CreateFeedbackPayload
  ): Promise<CleaningFeedback> {
    try {
      const res = await axios.post(
        `/api/cleaning/stores/${storeId}/feedback`,
        {
          body: payload.body.trim(),
          ...(payload.cleaningTaskId != null ? { cleaning_task_id: payload.cleaningTaskId } : {}),
          ...(payload.evaluationId != null ? { evaluation_id: payload.evaluationId } : {}),
        },
        { headers: { ...authHeaders(), "Content-Type": "application/json" }, timeout: 20_000 }
      );
      return transformFeedback(unwrap<ApiCleaningFeedback>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /**
   * Idempotent: reading twice keeps the FIRST `read_at`. Returns the updated
   * message, or `null` if the server answered with an empty body.
   *
   * The URL carries no store, so the store the message belongs to goes in
   * `X-Store-Id` (its human code) for the backend's store-scoped rule — falling
   * back to the dashboard's selected store when the caller doesn't know it.
   */
  async markFeedbackRead(
    feedbackId: number,
    storeCode?: string | null
  ): Promise<CleaningFeedback | null> {
    try {
      const res = await axios.post(
        `/api/cleaning/feedback/${feedbackId}/read`,
        undefined,
        {
          headers: storeCode
            ? { ...authHeaders(), "X-Store-Id": storeCode }
            : storeScopedHeaders(),
          timeout: 15_000,
        }
      );
      const row = unwrap<ApiCleaningFeedback | null>(res.data);
      return row && typeof row === "object" && "id" in row ? transformFeedback(row) : null;
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Storage usage (Dec 2026 guide §6) ── */

  async getMediaUsage(signal?: AbortSignal): Promise<MediaUsage> {
    try {
      const res = await axios.get(`/api/cleaning/media/usage`, {
        headers: authHeaders(),
        timeout: 20_000,
        signal,
      });
      return transformMediaUsage(unwrap<ApiMediaUsage>(res.data));
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /* ── Track 2: Reports ── */

  async getReportData(
    periodType: PeriodType,
    periodKey: string,
    signal?: AbortSignal
  ): Promise<EvaluationGrid> {
    try {
      const res = await axios.get<ApiEvaluationGrid>(`/api/cleaning/reports/data`, {
        params: { period_type: periodType, period_key: periodKey },
        headers: authHeaders(),
        // Matches downloadCsv's timeout below — same report query underneath,
        // and 15s was proven too tight for it (that's why CSV already uses 60s).
        timeout: 60_000,
        signal,
      });
      return transformGrid(res.data);
    } catch (err) {
      throw toCleaningError(err);
    }
  },

  /** Download the CSV report as a Blob (client triggers the save). */
  async downloadCsv(periodType: PeriodType, periodKey: string): Promise<Blob> {
    try {
      const res = await axios.get(`/api/cleaning/reports/csv`, {
        params: { period_type: periodType, period_key: periodKey },
        headers: authHeaders(),
        responseType: "blob",
        timeout: 60_000,
      });
      return res.data as Blob;
    } catch (err) {
      throw toCleaningError(err);
    }
  },
};

export type CleaningService = typeof cleaningService;
