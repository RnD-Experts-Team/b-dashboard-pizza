import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { EnrollmentSource } from "@/types/courses.types";

/** Marks a course the person started from the library. Nothing for an assigned one. */
export function SelfStartedBadge({ source }: { source: EnrollmentSource | undefined }) {
  const t = useTranslations("courses.reports.source");
  if (source !== "self") return null;
  return (
    <Badge variant="outline" className="shrink-0 px-2 py-0 text-[11px] font-medium">
      {t("self")}
    </Badge>
  );
}
