"use client";

import { useMemo, useState, type ReactNode } from "react";
import { CircleDashed, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { LAST_ACTIONS, reportedToday, whoDidWhat, type Person, type PersonAction, type ReportedItem, type TickKind } from "@/lib/perfect-day/day-story";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { TaskInstance } from "@/types/perfect-day.types";
import { TaskRow } from "./task-row";
import { useDurationText } from "./use-when-text";
import { TONES, areaColors } from "@/lib/perfect-day/palette";

const ReportIcon = ACTION_ICON.report;

/** Each list shows this many rows, the rest behind "Show all". */
const ACTIVITY_ROW_LIMIT = 8;
/** The skeleton draws this many lists, with this many rows each. */
const SKELETON_CARDS = 2;
const SKELETON_ROWS = 4;

const CARD_CLASS = "overflow-clip rounded-xl border border-s-2 bg-card";
const HEADER_CLASS = "flex items-center gap-2 border-b border-border px-3.5 py-2";

/** Each card's V1 look: what happened (reports) amber, the people strip in the People area's violet. */
const LOG_LOOK = {
  reports: { frame: `${TONES.due.frame} ${TONES.due.accent}`, wash: TONES.due.wash, tile: `${TONES.due.tint} ${TONES.due.text}` },
  people: { frame: `${areaColors("people").frame} border-s-violet-500`, wash: areaColors("people").wash, tile: areaColors("people").tile },
} as const;

/** One tick of a person's strip: emerald on time, amber late, grey for the rest. */
const TICK_CLASS: Record<TickKind, string> = {
  done: TONES.done.fill,
  late: TONES.due.fill,
  other: "bg-muted-foreground/40",
};

interface LogCardProps {
  icon: ReactNode;
  look: keyof typeof LOG_LOOK;
  title: string;
  /** The count pill or the hint after the title. */
  meta: ReactNode;
  children: ReactNode;
}

function LogCard({ icon, look, title, meta, children }: LogCardProps) {
  return (
    <section aria-label={title} className={cn(CARD_CLASS, LOG_LOOK[look].frame)}>
      <div className={cn(HEADER_CLASS, LOG_LOOK[look].wash)}>
        <span aria-hidden="true" className={cn("flex size-5 shrink-0 items-center justify-center rounded-md", LOG_LOOK[look].tile)}>
          {icon}
        </span>
        <h3 className="font-heading text-[13px] font-semibold">{title}</h3>
        {meta}
      </div>
      {children}
    </section>
  );
}

/** The first rows of a list and a "Show all N" under them; nothing grows without bound. */
function Bounded<T>({ items, render }: { items: readonly T[]; render: (item: T) => ReactNode }) {
  const t = useTranslations("perfectDay.log");
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, ACTIVITY_ROW_LIMIT);
  return (
    <>
      {shown.map(render)}
      {items.length > ACTIVITY_ROW_LIMIT && (
        <button
          type="button"
          onClick={() => setAll((value) => !value)}
          className="block w-full border-t border-border/50 px-3.5 py-2 text-start text-[11.5px] text-muted-foreground hover:text-foreground"
        >
          {all ? t("showLess") : t("showAll", { count: items.length })}
        </button>
      )}
    </>
  );
}

/* ── Reported today ────────────────────────────────────────────────────── */

interface ReportRowProps {
  item: ReportedItem;
  now: Date;
  onOpenTask: (id: number) => void;
  onReportAgain: (task: TaskInstance) => void;
}

function ReportRow({ item, now, onOpenTask, onReportAgain }: ReportRowProps) {
  const t = useTranslations("perfectDay.log");
  const { task, state } = item;
  return (
    <div className="border-t border-border/50 first:border-t-0">
      <TaskRow task={task} now={now} onSelect={() => onOpenTask(task.id)} />
      {state.kind === "rejected" && (
        <div className="flex items-start gap-2 pe-3 ps-14 pb-2">
          <p className="min-w-0 flex-1 text-[11px] leading-snug text-muted-foreground">
            {state.by ? t("rejectedBy", { name: state.by }) : t("rejected")}
            {state.reason ? <span className="break-words"> {state.reason}</span> : null}
          </p>
          <Button type="button" variant="outline" size="xs" className="shrink-0" onClick={() => onReportAgain(task)}>
            <ReportIcon aria-hidden="true" />
            {t("reportAgain")}
          </Button>
        </div>
      )}
    </div>
  );
}

/* ── Who did what ──────────────────────────────────────────────────────── */

/** "3 done, 1 late · 1 report · 2 skipped": only what the person did. */
function useCountsText(): (person: Person) => string {
  const t = useTranslations("perfectDay.log.count");
  return (person) =>
    [
      person.doneLate > 0 ? t("doneLate", { count: person.done, late: person.doneLate }) : null,
      person.doneLate === 0 && person.done > 0 ? t("done", { count: person.done }) : null,
      person.reports > 0 ? t("reports", { count: person.reports }) : null,
      person.skipped > 0 ? t("skipped", { count: person.skipped }) : null,
      person.rejected > 0 ? t("rejected", { count: person.rejected }) : null,
      person.approved > 0 ? t("approved", { count: person.approved }) : null,
      person.steps > 0 ? t("steps", { count: person.steps }) : null,
    ]
      .filter(Boolean)
      .join(" · ");
}

/** "Temp log 12:58 · Skipped Post schedule 09:40": the latest actions on one line. */
function useActionsText(): (person: Person) => string {
  const t = useTranslations("perfectDay.log.action");
  const duration = useDurationText();
  const textOf = (action: PersonAction): string => {
    const values = { name: action.taskName, time: action.time, n: action.step ?? 0 };
    if (action.kind === "done" && action.lateMinutes !== null) return t("doneLate", { ...values, duration: duration(action.lateMinutes) });
    return t(action.kind, values);
  };
  return (person) => {
    const text = person.actions.slice(0, LAST_ACTIONS).map(textOf).join(" · ");
    return person.actions.length > LAST_ACTIONS ? `${text} …` : text;
  };
}

function TickStrip({ ticks }: { ticks: readonly TickKind[] }) {
  return (
    <span aria-hidden="true" className="flex items-center gap-0.5 pt-1">
      {ticks.map((tick, index) => (
        <i key={index} className={cn("block h-3 w-1.25 rounded-[1.5px]", TICK_CLASS[tick])} />
      ))}
    </span>
  );
}

function PersonRow({ person, countsText, actionsText }: { person: Person; countsText: string; actionsText: string }) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2.5 border-t border-border/50 px-3.5 py-2 first:border-t-0">
      <Avatar className="size-6">
        <AvatarFallback className="bg-muted text-[9.5px] font-semibold text-muted-foreground">{person.initials}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="text-xs font-medium">
          {person.short}
          {countsText ? <span className="font-normal text-muted-foreground"> · {countsText}</span> : null}
        </p>
        <p className="line-clamp-2 break-words text-[11px] leading-snug text-muted-foreground">{actionsText}</p>
      </div>
      <TickStrip ticks={person.ticks} />
    </div>
  );
}

/** A quiet line under the people: a dashed circle and one sentence. */
function QuietRow({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5 border-t border-border/50 px-3.5 py-2 text-xs text-muted-foreground">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-dashed border-border">
        <CircleDashed className="size-3" aria-hidden="true" />
      </span>
      {children}
    </div>
  );
}

interface ActivityTabProps {
  tasks: StoreTasks;
  /** Opens the task on the Tasks tab. */
  onOpenTask: (id: number) => void;
  /** A rejected report is filed again, with the same type and note. */
  onReportAgain: (task: TaskInstance) => void;
}

function ActivitySkeleton() {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2" aria-busy="true">
      {Array.from({ length: SKELETON_CARDS }, (_, card) => (
        <div key={card} className={CARD_CLASS}>
          <Skeleton className="h-8 w-full rounded-none" />
          {Array.from({ length: SKELETON_ROWS }, (_, row) => (
            <Skeleton key={row} className="m-2 h-8 rounded-md" />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Activity: what happened on the day DayNav shows, as one view in two columns: what was reported
 * and who did what. (The cleaning app's crew line is not here: the board reads that feed, this tab gets the tasks only.)
 */
export function ActivityTab({ tasks, onOpenTask, onReportAgain }: ActivityTabProps) {
  const t = useTranslations("perfectDay.log");
  const tCommon = useTranslations("perfectDay");
  const countsText = useCountsText();
  const actionsText = useActionsText();
  const list = tasks.tasks;
  const now = useMemo(() => new Date(tasks.nowMs), [tasks.nowMs]);
  const reports = useMemo(() => reportedToday(list), [list]);
  const who = useMemo(() => whoDidWhat(list, tasks.nowMs), [list, tasks.nowMs]);

  if (tasks.loading && list.length === 0) return <ActivitySkeleton />;
  if (tasks.error && list.length === 0) {
    return (
      <div className="space-y-2 rounded-xl border border-dashed border-border py-8 text-center">
        <p role="alert" className="text-xs text-destructive">
          {tasks.error.message}
        </p>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => void tasks.refetch()}>
          {tCommon("retry")}
        </Button>
      </div>
    );
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <LogCard
        look="reports"
        icon={<ReportIcon className="size-3" />}
        title={t("reported.title")}
        meta={<span className="rounded-full bg-muted px-1.5 text-[10.5px] tabular-nums">{reports.length}</span>}
      >
        {reports.length === 0 && <p className="px-3.5 py-4 text-center text-xs text-muted-foreground">{t("reported.empty")}</p>}
        <Bounded
          items={reports}
          render={(item) => <ReportRow key={item.task.id} item={item} now={now} onOpenTask={onOpenTask} onReportAgain={onReportAgain} />}
        />
      </LogCard>

      <LogCard
        look="people"
        icon={<Users className="size-3" />}
        title={t("who.title")}
        meta={<span className="text-[11px] text-muted-foreground">{t("who.hint")}</span>}
      >
        {who.people.length === 0 && <p className="px-3.5 py-4 text-center text-xs text-muted-foreground">{t("who.empty")}</p>}
        <Bounded items={who.people} render={(person) => <PersonRow key={person.id} person={person} countsText={countsText(person)} actionsText={actionsText(person)} />} />
        {who.untouched > 0 && <QuietRow>{t("who.untouched", { count: who.untouched, total: who.late })}</QuietRow>}
      </LogCard>
    </div>
  );
}
