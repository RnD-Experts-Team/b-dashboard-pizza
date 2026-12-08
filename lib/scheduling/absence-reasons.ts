import type { AbsenceReason } from "@/types/scheduling.types";

/** The reasons a manager may pick, in the order the list sets. */
export function activeReasons(reasons: AbsenceReason[]): AbsenceReason[] {
  return reasons.filter((r) => r.is_active).sort((a, b) => a.sort_order - b.sort_order);
}
