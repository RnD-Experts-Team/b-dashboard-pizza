import { CheckCircle2, Lock, PlayCircle, ListChecks, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LessonState, LessonType } from "@/types/courses.types";

/** ✓ done · ▶ open · 🔒 locked. The word always sits next to it; the icon is never alone. */
export function LessonStateIcon({ state, className }: { state: LessonState; className?: string }) {
  if (state === "done") {
    return (
      <CheckCircle2
        className={cn("h-5 w-5 text-emerald-600 dark:text-emerald-400", className)}
        aria-hidden
      />
    );
  }
  if (state === "locked") {
    return <Lock className={cn("h-5 w-5 text-muted-foreground", className)} aria-hidden />;
  }
  return <PlayCircle className={cn("h-5 w-5 text-foreground", className)} aria-hidden />;
}

export function LessonTypeIcon({ type, className }: { type: LessonType; className?: string }) {
  const Icon = type === "quiz" ? ListChecks : Video;
  return <Icon className={cn("h-3.5 w-3.5", className)} aria-hidden />;
}

export function lessonHref(locale: string, courseId: number, lessonId: number): string {
  return `/${locale}/dashboard/courses/${courseId}/lessons/${lessonId}`;
}
