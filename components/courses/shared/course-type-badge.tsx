import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { CourseType } from "@/types/courses.types";

/** The course's type as a small neutral badge; nothing when it has none. */
export function CourseTypeBadge({
  type,
  className,
}: {
  type: CourseType | null | undefined;
  className?: string;
}) {
  if (!type) return null;
  return (
    <Badge
      data-slot="course-type-badge"
      variant="secondary"
      dir="auto"
      className={cn("max-w-40 px-2 py-0 text-[11px] font-medium", className)}
    >
      <span className="truncate">{type.name}</span>
    </Badge>
  );
}
