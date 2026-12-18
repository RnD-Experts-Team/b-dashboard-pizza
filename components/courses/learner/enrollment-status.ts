import { CheckCircle2, CircleDashed, PlayCircle, XCircle, type LucideIcon } from "lucide-react";
import type { EnrollmentStatus } from "@/types/courses.types";

/** How a learner's own status looks. Neutral: the word and the icon tell them apart. */
export const ENROLLMENT_VISUALS: Record<EnrollmentStatus, { icon: LucideIcon; className: string }> = {
  not_started: { icon: CircleDashed, className: "text-muted-foreground" },
  in_progress: { icon: PlayCircle, className: "text-foreground" },
  completed: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400" },
  cancelled: { icon: XCircle, className: "text-muted-foreground" },
};

export function isEnrollmentStatus(value: string): value is EnrollmentStatus {
  return value in ENROLLMENT_VISUALS;
}
