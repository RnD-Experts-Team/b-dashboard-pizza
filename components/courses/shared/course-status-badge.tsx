"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { courseStatusVisual, isCourseStatus } from "@/lib/courses/status";

/** Our own word for a known status; the server's label for anything new. */
export function useCourseStatusLabel() {
  const t = useTranslations("courses.status");
  return (status: string, serverLabel?: string | null) =>
    isCourseStatus(status) ? t(status) : serverLabel || status;
}

/** Status as a word plus a dot-like icon, never colour alone. */
export function CourseStatusBadge({
  status,
  label,
  className,
}: {
  status: string;
  label?: string | null;
  className?: string;
}) {
  const statusLabel = useCourseStatusLabel();
  const visual = courseStatusVisual(status);
  const Icon = visual.icon;
  return (
    <Badge
      data-slot="course-status-badge"
      variant="outline"
      className={cn("gap-1 whitespace-nowrap font-medium", visual.badge, className)}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {statusLabel(status, label)}
    </Badge>
  );
}
