"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { daysBetween } from "@/lib/dough-sauce/dates";
import { rangeStart } from "@/lib/perfect-day/dates";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { LATELY_DAYS, buildLatelyDays, latelyTally, type DayMark, type LatelyDay } from "./lately-days";
import { OVERDUE_RING, TONES } from "@/lib/perfect-day/palette";

/** The square of each mark: soft emerald on time, amber late, rose missed, a rose outline still overdue; open and skipped are hollow. */
const MARK_CLASS: Record<DayMark, string> = {
  onTime: "bg-emerald-500/45 dark:bg-emerald-400/40",
  late: TONES.due.fill,
  missed: TONES.late.fill,
  overdue: OVERDUE_RING,
  skipped: "border border-muted-foreground/50",
  open: "border border-muted-foreground/70",
  none: "border border-border bg-muted/40",
};
/** Today wears a ring, in the colour of the text. */
const TODAY_CLASS = "ring-[1.5px] ring-foreground ring-offset-1 ring-offset-card";

type Fetched = { kind: "loading" } | { kind: "failed" } | { kind: "ready"; tasks: TaskInstance[] };

interface DayProps {
  day: LatelyDay;
  locale: string;
}

/** Noon, local: a date alone would parse as UTC and land on the day before in a store west of Greenwich. */
const dayDate = (iso: string): Date => new Date(`${iso}T12:00:00`);

function DaySquare({ day, locale }: DayProps) {
  const t = useTranslations("perfectDay.detail.lately");
  const date = dayDate(day.iso);
  const letter = new Intl.DateTimeFormat(locale, { weekday: "narrow" }).format(date);
  const full = new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date);
  return (
    <span className="flex flex-col items-center gap-0.5" role="img" aria-label={t("dayLabel", { day: full, mark: t(`mark.${day.mark}`) })}>
      <i className={cn("block size-3.5 rounded-[3px]", MARK_CLASS[day.mark], day.today && TODAY_CLASS)} />
      <small aria-hidden="true" className="text-[8.5px] leading-none text-muted-foreground">
        {letter}
      </small>
    </span>
  );
}

function LatelySkeleton() {
  return (
    <div aria-hidden="true" className="flex items-center gap-3 border-t border-border/60 px-3 py-2">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-4 w-36" />
      <Skeleton className="h-3 w-32" />
    </div>
  );
}

/** The loader behind the squares: the task's last seven days at its store, one request, silent when it fails. */
function Lately({ task, now }: { task: TaskInstance; now: Date | undefined }) {
  const t = useTranslations("perfectDay.detail.lately");
  const locale = useLocale();
  const [fetched, setFetched] = useState<Fetched>({ kind: "loading" });
  // Without a clock from the parent, the moment the card opened.
  const [openedAt] = useState(() => Date.now());
  const nowMs = now?.getTime() ?? openedAt;
  const { store_id: store, business_date: to } = task;
  const templateId = task.template.id;
  const from = rangeStart(to, LATELY_DAYS);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await perfectDayService.getRange(store, { from, to, template_id: templateId }, controller.signal);
        setFetched({ kind: "ready", tasks: res.tasks });
      } catch {
        if (!controller.signal.aborted) setFetched({ kind: "failed" });
      }
    };
    void load();
    return () => controller.abort();
  }, [store, from, to, templateId]);

  const days = useMemo(() => {
    if (fetched.kind !== "ready") return [];
    return buildLatelyDays(daysBetween(from, to), fetched.tasks, task, nowMs);
  }, [fetched, from, to, task, nowMs]);

  if (fetched.kind === "failed") return null;
  if (fetched.kind === "loading") return <LatelySkeleton />;

  const { ran, bad } = latelyTally(days);
  const sentences: Array<[boolean, string]> = [
    [ran === 0, t("noHistory")],
    [bad > 0, t("lateOrMissed", { bad, ran })],
  ];
  const summary = sentences.find(([applies]) => applies)?.[1] ?? t("onTimeAll", { ran });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border/60 px-3 py-2 text-[11.5px]">
      <span className="text-muted-foreground">{t("title")}</span>
      <span role="group" aria-label={t("title")} className="flex gap-1">
        {days.map((day) => (
          <DaySquare key={day.iso} day={day} locale={locale} />
        ))}
      </span>
      <span className={cn(bad > 0 ? TONES.due.text : "text-muted-foreground")}>{summary}</span>
    </div>
  );
}

interface LatelyAtStoreProps {
  task: TaskInstance;
  /** The page's clock; without it the card uses the moment it opened. */
  now?: Date;
}

/** "Lately at this store": seven day squares of this task and one sentence, as the task header's last line. Another task or day starts afresh. */
export function LatelyAtStore({ task, now }: LatelyAtStoreProps) {
  return <Lately key={`${task.store_id}:${task.template.id}:${task.business_date}`} task={task} now={now} />;
}
