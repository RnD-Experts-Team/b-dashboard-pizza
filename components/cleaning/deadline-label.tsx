"use client";

import { useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { dueSoonMinutes } from "@/lib/cleaning/deadline";
import { useCleaningSettings } from "@/lib/hooks/use-cleaning-settings";
import { useMinuteClock } from "@/lib/hooks/use-minute-clock";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { CleaningFrequency, DueStatus } from "@/types/cleaning.types";

/**
 * "Finish by 10:00" under a task — the deadline the client set (Dec 2026 §5).
 *
 * What is shown is the task's configured `due_time` plus the LAST DAY of the
 * period, which is exactly what the API's `due_at` is. It deliberately does not
 * convert `due_at` into the viewer's time zone: a store that set "10:00" must
 * read "10:00", not "05:00" on a manager's laptop in another zone.
 *
 * No colour of its own (user-requested 2026-12-04, "a lot of colors"): a task
 * about to hit its deadline, or one finished after it, is set in full-strength
 * text instead of muted — it reads as "look here" without adding a hue. Late is
 * never red (the store DID the work); overdue is already said by the status pill.
 *
 * `done_late` / `overdue` / "soon" all come from the server's `status` and the
 * frozen `due_at` — nothing here recomputes lateness from the current `due_time`.
 */
export function DeadlineLabel({
  item,
  className,
}: {
  item: {
    status: DueStatus;
    dueTime: string | null;
    dueAt: string | null;
    period: [string, string];
    frequency?: CleaningFrequency;
  };
  className?: string;
}) {
  const t = useTranslations("cleaningChart.deadline");
  const now = useMinuteClock();
  // `task_due_time_enabled = false` switches the whole feature off.
  const { dueTimeEnabled } = useCleaningSettings();

  // Hourly tasks have no deadline ("every 2 hours, before 10:00" contradicts itself).
  if (!dueTimeEnabled || !item.dueTime || item.frequency === "hourly") return null;
  // A declared "Can't do" has no deadline left to meet — the reason says it all.
  if (item.status === "not_done") return null;

  const [from, to] = item.period;
  const multiDay = Boolean(to) && from !== to;
  const base = multiDay
    ? t("finishByOn", { date: formatDateOnly(to, "EEE, MMM d"), time: item.dueTime })
    : t("finishBy", { time: item.dueTime });

  const soon = dueSoonMinutes(item, now);
  const late = item.status === "done_late";
  const parts = [
    soon != null ? t("dueIn", { minutes: soon }) : null,
    late ? t("doneLate") : null,
    base,
  ].filter((p): p is string => p != null);

  return (
    <p
      className={cn(
        "flex items-center gap-1 text-xs",
        soon != null || late ? "font-medium text-foreground" : "text-muted-foreground",
        className
      )}
    >
      <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span className="truncate">{parts.join(" · ")}</span>
    </p>
  );
}
