/**
 * Store and manager KPI: the shapes the Data API sends (docs/KPI.md).
 * Field names stay as the API writes them. The backend does all the maths:
 * nothing here is ever recalculated in the browser.
 */

/** One fiscal week of a period. `week_start` is always a Tuesday, a plain date. */
export interface KpiWeek {
  week_start: string;
  week_end: string;
  /** false = still running: listed here, but it has no score yet. */
  is_over: boolean;
}

export interface KpiLine {
  key: string;
  /** Shown as it comes: older weeks can have slightly different lines. */
  label: string;
  score: number | null;
  max: number | null;
  /** Only some lines have it (labor). */
  actual_percent: number | null;
  /** What the line is missing. */
  lost: number;
  /** What an approved dispute gave back. */
  returned: number;
}

/** A penalty taken off the whole week, not off one line. */
export interface KpiPenalty {
  downtime: number;
  other: number;
  penalty: number;
  returned: number;
}

export type DisputeStatus = "pending" | "approved" | "rejected";

export interface DisputeFile {
  id: number;
  name: string;
  mime_type: string;
  url: string;
}

export interface ScoreDispute {
  id: number;
  store: string;
  week_start: string;
  /** A line's `key`, or `non_negotiable` for the penalty. */
  line: string;
  /** The line's own name and points as they are now, all null when the week no longer has that line. */
  label: string | null;
  /** What the line is missing, before any dispute. For the penalty: the penalty. */
  lost: number | null;
  /** Always null for the penalty. */
  max: number | null;
  category: string;
  reason: string;
  status: DisputeStatus;
  approved_percent: number | null;
  decision_note: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  decided_by: string | null;
  decided_at: string | null;
  files: DisputeFile[];
}

export interface StoreKpiWeek {
  week_start: string;
  /** Before disputes. */
  score: number | null;
  /** After disputes. */
  final_score: number | null;
  /** false = Hiring has no labor for the week yet, so the score may still change. */
  has_final_labor: boolean;
  /** true = Hiring didn't answer, so the labor in this score is an estimate. */
  final_labor_unavailable: boolean;
  lines: KpiLine[];
  non_negotiable: KpiPenalty;
  disputes: ScoreDispute[];
}

export interface StoreKpi {
  /** The store number, "03795-00001". */
  store: string;
  /** null = nothing to show yet (never 0). */
  kpi: number | null;
  weeks: StoreKpiWeek[];
}

/** GET /stores/{store}/kpi/{year}/{period} */
export interface StoreKpiResponse {
  year: number;
  period: number;
  weeks: KpiWeek[];
  is_store_of_month: boolean;
  /** true = Hiring didn't answer: these scores use an estimated labor. */
  final_labor_unavailable: boolean;
  store: StoreKpi;
}

/** What a manager's KPI was the last time the period was saved as paid. */
export interface ManagerPaid {
  version: number;
  base: number | null;
  flex: number | null;
  bonus: number | null;
  kpi: number | null;
  saved_at: string | null;
  /** How much the KPI has changed since then. */
  difference: number | null;
}

export interface ManagerWeek {
  week_start: string;
  score: number | null;
  stores: { store: string; final_score: number | null }[];
}

/** One flex day as seen from one of its two people. `id` is the flex day's id. */
export interface ManagerFlexDay {
  id: number;
  date: string;
  /** In `days_off`: who COVERED. In `days_covered`: who was OFF. */
  user_id: number;
  name: string;
  points: number | null;
}

export interface ManagerKpi {
  user_id: number;
  name: string;
  /** "Store Manager" or "Doubler". */
  position: string;
  base: number | null;
  flex: number | null;
  bonus: number | null;
  kpi: number | null;
  paid: ManagerPaid | null;
  weeks: ManagerWeek[];
  days_off: ManagerFlexDay[];
  days_covered: ManagerFlexDay[];
}

/** GET /kpi/{year}/{period} */
export interface PeriodKpiResponse {
  year: number;
  period: number;
  weeks: KpiWeek[];
  store_of_month: string | null;
  /** true = Hiring didn't answer: these scores use an estimated labor, and a payment can't be saved. */
  final_labor_unavailable: boolean;
  stores: StoreKpi[];
  managers: ManagerKpi[];
  /**
   * Ours, not the API's: lists saved on this page since these numbers were loaded.
   * They win over what `managers` says, and are gone with the next load.
   */
  saved?: { doublers?: number[]; ran?: Record<string, KpiPerson[]> };
}

/** GET /score-disputes: the usual Laravel page. */
export interface DisputePage {
  data: ScoreDispute[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface KpiPerson {
  id: number;
  name: string;
}

/** A manager who was off more than 2 days in a week. Only a suggestion. */
export interface FlexSuggestion {
  week_start: string;
  user_id: number;
  name: string;
  stores: string[];
  days_off: number;
  extra_days: number;
  days: { date: string; covered_by: { user_id: number; name: string }[] }[];
}

export interface FlexDayInput {
  date: string;
  absent_user_id: number;
  covering_user_id: number;
}

export interface DisputeInput {
  week_start: string;
  line: string;
  category: string;
  reason: string;
  files: File[];
}

export interface DecisionInput {
  /** 0 rejects the dispute. */
  approved_percent: number;
  /** Sent only to correct the category the manager chose. */
  category?: string;
  note?: string;
}

export interface PaymentManager {
  user_id: number;
  name: string;
  position: string;
  base: number | null;
  flex: number | null;
  bonus: number | null;
  kpi: number | null;
}

export interface KpiPayment {
  version: number;
  saved_at: string | null;
  saved_by: { user_id: number | null; name: string } | null;
  managers: PaymentManager[];
}
