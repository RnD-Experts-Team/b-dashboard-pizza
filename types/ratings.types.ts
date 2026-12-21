/**
 * Shift ratings (1..5 stars) and the notes kept on an employee, as LC_PIZZA_DATA sends them.
 * Contract: perfect-day-notes/RATINGS-AND-HANDOVER-CONTRACT.md §3.
 * `null` averages mean "no rating yet", never 0.
 */

/** A rated shift, or an "Employee note" report (no rating). */
export type RatingNoteKind = "rating" | "employee_note";

/** One week of the trend, oldest first. */
export interface RatingTrendWeek {
  week_start: string;
  average: number | null;
  count: number;
}

/** One employee's ratings in the report week. */
export interface EmployeeRatingSummary {
  employee_id: number;
  name: string;
  average: number | null;
  count: number;
  last_rating: number | null;
  last_at: string | null;
}

/** One rating or note in a feed, newest first. */
export interface RatingNote {
  at: string;
  employee_id: number;
  name: string;
  rating: number | null;
  note: string | null;
  kind: RatingNoteKind;
  /** Who rated or wrote it. */
  by: string | null;
}

/** `ratings` in `GET /reports/employees/{store}/{date}`. */
export interface EmployeeReportRatings {
  average: number | null;
  count: number;
  /** Ratings of 2 or less, in the report week. */
  low_count: number;
  by_employee: EmployeeRatingSummary[];
  trend: RatingTrendWeek[];
  notes: RatingNote[];
}

/** An employee with the lowest average (at least 2 ratings), for Business Reports. */
export interface LowestRatedEmployee {
  employee_id: number;
  name: string;
  average: number | null;
  count: number;
}

/** Ratings for one store, or for all the stores asked. */
export interface StoreRatings {
  average: number | null;
  count: number;
  low_count: number;
  /** Up to 5. */
  lowest: LowestRatedEmployee[];
}

/** `ratings` in `POST /reports/business/debriefs`: the total, per store and by business week. */
export interface BusinessRatings extends StoreRatings {
  by_store: Record<string, StoreRatings>;
  trend: RatingTrendWeek[];
}

/** One item of `GET /engine/stores/{store}/employees/{employee}/ratings`. */
export interface EmployeeRatingItem {
  at: string;
  rating: number | null;
  note: string | null;
  kind: RatingNoteKind;
  by: string | null;
  task_id: number | null;
}

/** `GET /engine/stores/{store}/employees/{employee}/ratings?from=&to=`. */
export interface EmployeeRatings {
  average: number | null;
  count: number;
  /** Newest first. */
  items: EmployeeRatingItem[];
}
