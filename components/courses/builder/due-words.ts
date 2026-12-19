"use client";

import { useTranslations } from "next-intl";
import { daysUntilDue } from "@/lib/courses/dates";

/**
 * "In 17 days" / "Due today" / "3 days ago" for a `YYYY-MM-DD` due date, with
 * whether it has passed (the caller may tint it red). Wording only: whether a
 * person is overdue is the server's call.
 */
export function useDueWords() {
  const t = useTranslations("courses.builder.assignments");
  return (dueDate: string): { text: string; passed: boolean } | null => {
    const days = daysUntilDue(dueDate);
    if (days === null) return null;
    if (days === 0) return { text: t("dueToday"), passed: false };
    if (days > 0) return { text: t("dueIn", { days }), passed: false };
    return { text: t("duePassed", { days: Math.abs(days) }), passed: true };
  };
}
