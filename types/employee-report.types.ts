import type { EmployeeReportRatings } from "./ratings.types";

/**
 * Employee Report — roster + shift ratings for a store/week.
 * GET {DATA_API_URL}/reports/employees/{store}/{date}?trend_weeks=N
 *
 * Distinct upstream/domain from the Labor Dashboard's hours/pay report
 * (types/labor.types.ts). The old debrief numbers (counts by type, events,
 * trend) still come in the same JSON, but nothing here reads them any more:
 * the screens show `ratings` instead (contract: perfect-day-notes/
 * RATINGS-AND-HANDOVER-CONTRACT.md §3).
 *
 * `null` means "no data", never coerce to 0.
 */

export interface EmployeeReportSummary {
  active_employees: number;
}

export interface EmployeeReportHeadcount {
  active: number;
  inactive: number;
  total: number;
}

export interface EmployeeReportEmployee {
  employee_id: number;
  name: string;
  /** A roster snapshot flag — currently employed, not "active this week". */
  active: boolean;
}

export interface EmployeeReportResponse {
  store: string;
  date: string;
  week_start: string;
  week_end: string;
  summary: EmployeeReportSummary;
  headcount: EmployeeReportHeadcount;
  employees: EmployeeReportEmployee[];
  /** Shift ratings and employee notes for the week (contract §3). Missing until Data sends it. */
  ratings?: EmployeeReportRatings;
}
