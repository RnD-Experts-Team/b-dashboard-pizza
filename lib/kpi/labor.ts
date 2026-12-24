import type { StoreKpiWeek } from "@/types/kpi.types";

/**
 * How sure a week's labor is:
 *   final      Hiring's own number
 *   waiting    Hiring has none for that week yet
 *   estimated  Hiring didn't answer at all, so the score uses an estimate
 * The last two can still change the score.
 */
export type LaborState = "final" | "waiting" | "estimated";

export function laborOf(week: Pick<StoreKpiWeek, "has_final_labor" | "final_labor_unavailable">): LaborState {
  if (week.final_labor_unavailable) return "estimated";
  return week.has_final_labor ? "final" : "waiting";
}
