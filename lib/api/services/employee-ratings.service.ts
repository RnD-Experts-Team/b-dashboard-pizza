import type { EmployeeRatings } from "@/types/ratings.types";
import { perfectDayGet } from "@/lib/api/services/perfect-day.service";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Employee ratings: component → hook → THIS → /api/data/stores/{store}/     */
/*  employees/{employee}/ratings (BFF) → Data `/engine/stores/{store}/        */
/*  employees/{employee}/ratings`. Contract: RATINGS-AND-HANDOVER-CONTRACT    */
/*  §3. Same bearer header and error mapping as the Perfect Day service.      */
/* ────────────────────────────────────────────────────────────────────────── */

export const employeeRatingsService = {
  /** The shift ratings and "Employee note" reports of one employee, newest first. `from` / `to` are YYYY-MM-DD days. */
  getRatings(store: string, employeeId: number, range: { from: string; to: string }, signal?: AbortSignal): Promise<EmployeeRatings> {
    const url = `/api/data/stores/${encodeURIComponent(store)}/employees/${employeeId}/ratings`;
    return perfectDayGet<EmployeeRatings>(url, range, signal);
  },
};
