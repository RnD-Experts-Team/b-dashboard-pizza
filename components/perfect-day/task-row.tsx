"use client";

import type { ReactNode } from "react";
import { ChevronDown, Flag } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cleaningLabel } from "@/lib/perfect-day/cleaning";
import { MINUTES_PER_HOUR, REPORT_SOURCE_TYPE } from "@/lib/perfect-day/constants";
import type { GroupKey } from "@/lib/perfect-day/groups";
import { CATEGORY_ICON, STATUS_ICON, templateIcon } from "@/lib/perfect-day/icons";
import { lastAnswer, lateSinceMs, minutesSince, minutesUntil, reportAmount, shortName, stepCounts } from "@/lib/perfect-day/row-facts";
import { dueKey, type CleaningGroupedTask, type GroupedTask } from "@/lib/perfect-day/sort";
import { displayStatus, isFinished, timeMs } from "@/lib/perfect-day/status";
import { clockTime } from "@/lib/perfect-day/when";
import { tallySlots } from "@/lib/perfect-day/slots";
import { isLeftTask, taskName } from "@/lib/perfect-day/task-name";
import { cn } from "@/lib/utils";
import type { DisplayStatus, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { AreaTile } from "./area-tile";
import { OverflowText } from "./overflow-text";
import { SlotStrip } from "./slot-strip";
import { useDurationText } from "./use-when-text";
import { useLimitCheckText } from "./use-limit-check-text";
import { anyOfRoles } from "@/lib/perfect-day/roles";
import { TONES } from "@/lib/perfect-day/palette";

/* ────────────────────────────────────────────────────────────────────────── */
/*  THE row of Perfect Day: [time][area icon][name / line 2][trail].          */
/*  The page list, the Screens panel and the other views all render it.       */
/*  Area = its V1 colour tile; status = rose (late), amber (due), the rest quiet. */
/* ────────────────────────────────────────────────────────────────────────── */

type Tone = "red" | "amber" | "muted" | "strong";

const TONE_CLASS: Record<Tone, string> = {
  red: TONES.late.text,
  amber: TONES.due.text,
  muted: "text-muted-foreground",
  strong: "text-foreground",
};

const TIME_TONE: Partial<Record<DisplayStatus, Tone>> = { late: "red", due: "amber" };
const GROUP_TIME_TONE: Partial<Record<GroupKey, Tone>> = { late: "red", due: "amber" };

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** One part of the trail: the icon, the words and how loud they are. */
interface TrailPart {
  text: string;
  tone: Tone;
  icon?: LucideIcon;
  /** The check of a task finished a moment ago draws itself in. */
  draw?: boolean;
}

/** What the shell draws; the row types below work it out of their task. */
interface RowShellProps {
  /** The id the row is picked by (`data-task-id`); a bundle has none. */
  id: number | null;
  time: string;
  timeTone: Tone;
  /** The area icon; null leaves its place empty (a bundle member). */
  icon: LucideIcon | null;
  /** The area the icon's tile is coloured by. */
  area: TaskCategory;
  name: string;
  line2: string;
  /** Line 2 wraps instead of staying one line (a bundle lists its members). */
  wrapLine2?: boolean;
  main: TrailPart | null;
  side: TrailPart | null;
  /** A bundle: the chevron after the side text, open or closed. */
  chevron?: "open" | "closed";
  selected?: boolean;
  /** The Screens panel: the trail wraps under the name instead of squeezing it. */
  narrow?: boolean;
  /** Set when the row opens something in place (a bundle): sets `aria-expanded`. */
  expanded?: boolean;
  /** Drawn under line 2: the day's strip of a 30-minute check, an "exceptions open" flag. */
  extra?: ReactNode;
  member?: boolean;
  onSelect?: () => void;
}

const DONE_ICON_CLASS = "size-3.5 shrink-0";
const DRAW_DURATION = "0.15s";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** The done icon of a task that was just finished: the circle is there at once and the check draws in. */
function DrawnDoneIcon() {
  const still = window.matchMedia(REDUCED_MOTION_QUERY).matches;
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={DONE_ICON_CLASS}>
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" pathLength={1} strokeDasharray={1} strokeDashoffset={still ? 0 : 1}>
        {!still && <animate attributeName="stroke-dashoffset" from="1" to="0" dur={DRAW_DURATION} fill="freeze" />}
      </path>
    </svg>
  );
}

function Trail({ part, fresh }: { part: TrailPart; fresh?: boolean }) {
  const Icon = part.icon;
  return (
    <span className={cn("inline-flex items-center gap-1", TONE_CLASS[part.tone])}>
      {fresh && part.draw ? <DrawnDoneIcon /> : Icon && <Icon aria-hidden="true" className="size-3 shrink-0" />}
      {part.text}
    </span>
  );
}

function RowShell({ id, time, timeTone, icon, area, name, line2, wrapLine2, main, side, chevron, selected, narrow, expanded, member, fresh, extra, onSelect }: RowShellProps & { fresh?: boolean }) {
  const nameBlock = (
    <span className={cn("min-w-0", narrow && "min-w-40 flex-1 basis-40")}>
      <span className={cn("block break-words text-[12.5px] leading-snug", member ? "font-normal" : "font-medium")}>{name}</span>
      {line2 &&
        (wrapLine2 ? (
          <span className="mt-px block break-words text-[11px] leading-snug text-muted-foreground">{line2}</span>
        ) : (
          <OverflowText className="mt-px block truncate text-[11px] leading-snug text-muted-foreground" fullText={line2}>
            {line2}
          </OverflowText>
        ))}
      {extra}
    </span>
  );
  const trailBlock = (
    <span className="flex shrink-0 flex-col items-end gap-px text-[11px] tabular-nums">
      {main && <Trail part={main} fresh={fresh} />}
      {(side || chevron) && (
        <span className="inline-flex items-center gap-1">
          {side && <Trail part={side} />}
          {chevron && <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0 text-muted-foreground transition-transform", chevron === "open" && "rotate-180")} />}
        </span>
      )}
    </span>
  );
  return (
    <button
      type="button"
      onClick={onSelect}
      data-task-id={id ?? undefined}
      aria-current={selected ? "true" : undefined}
      aria-expanded={expanded}
      className={cn(
        "relative grid min-h-11 w-full items-center gap-x-2.5 px-3 py-1.5 text-start transition-colors hover:bg-muted/40",
        narrow ? "grid-cols-[2.5rem_1.5rem_minmax(0,1fr)]" : "grid-cols-[2.5rem_1.5rem_minmax(0,1fr)_auto]",
        member && "bg-muted/20",
        selected && "bg-muted/70 before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-foreground",
      )}
    >
      <span className={cn("text-[11.5px] tabular-nums", TONE_CLASS[timeTone])}>{time}</span>
      {icon ? <AreaTile area={area} icon={icon} /> : <span aria-hidden="true" />}
      {narrow ? (
        // The trail follows the name while there is room and wraps under it when there is not, so a long name keeps its width.
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          {nameBlock}
          {trailBlock}
        </span>
      ) : (
        <>
          {nameBlock}
          {trailBlock}
        </>
      )}
    </button>
  );
}

/* ── Words ─────────────────────────────────────────────────────────────── */

type Translate = (key: string, values?: Record<string, string | number>) => string;

interface Words {
  t: Translate;
  status: Translate;
  duration: (minutes: number) => string;
  /** "Upper MGMT or Schedule Specialist". */
  roles: (roles: readonly string[] | undefined) => string;
  /** "Over/short −$12.40 · limit ±$5.00" for a task made by a missed limit; "" otherwise. */
  limitCheck: (check: TaskInstance["limit_check"]) => string;
}

function useWords(): Words {
  const t = useTranslations("perfectDay.board");
  const status = useTranslations("perfectDay.status");
  const locale = useLocale();
  return { t, status, duration: useDurationText(), roles: (roles) => anyOfRoles(roles, locale), limitCheck: useLimitCheckText() };
}

interface Facts {
  name: string;
  line2: string;
  time: string;
  timeTone: Tone;
  main: TrailPart | null;
  side: TrailPart | null;
}

interface FactOptions {
  narrow: boolean;
  needsYourOk: boolean;
  member: boolean;
}

const joinParts = (parts: Array<string | null | undefined | false>): string => parts.filter(Boolean).join(" · ");

/** "Report · Rami H. · $120.00" */
function reportPart(task: TaskInstance, w: Words): string {
  const amount = reportAmount(task);
  return joinParts([w.t("row.report"), shortName(task.created_by?.name), amount === null ? "" : money.format(amount)]);
}

/** "1 of 3 steps · Aisha P. 09:24", "nobody started", or the plain step count while nothing is due yet. */
function progressPart(task: TaskInstance, status: DisplayStatus, w: Words): string {
  const { total, done } = stepCounts(task);
  if (total === 0) return "";
  const last = lastAnswer(task);
  if (done > 0 && last) return joinParts([w.t("row.steps", { done, total }), `${shortName(last.name)} ${clockTime(new Date(last.atMs).toISOString())}`]);
  if (done > 0) return w.t("row.steps", { done, total });
  return status === "late" || status === "due" ? w.t("row.nobodyStarted") : w.t("row.stepCount", { count: total });
}

/** A task someone left: "Left by Sam · For Ali" (or "For the store"); null for every other task. */
function leftPart(task: TaskInstance, w: Words): string | null {
  if (!isLeftTask(task)) return null;
  const by = w.t("row.leftBy", { name: shortName(task.left_by?.name) });
  const forWho = task.left_for ? w.t("row.leftFor", { name: shortName(task.left_for.name) }) : w.t("row.leftForStore");
  return joinParts([by, forWho]);
}

function taskLine2(task: TaskInstance, status: DisplayStatus, o: FactOptions, w: Words): string {
  const report = task.source_type === REPORT_SOURCE_TYPE;
  const subject = o.member ? "" : (task.subject_name ?? "");
  const lead = report ? reportPart(task, w) : (w.limitCheck(task.limit_check) || (leftPart(task, w) ?? subject));
  const note = report && task.note ? w.t("row.quoted", { text: task.note }) : "";
  const byStatus: Partial<Record<DisplayStatus, () => string>> = {
    done: () => joinParts([lead, report ? note : shortName(task.completed_by?.name)]),
    waiting_approval: () => joinParts([lead, note]),
    rejected: () => joinParts([lead, task.approval?.reason ? w.t("row.rejectedReason", { reason: task.approval.reason }) : ""]),
    skipped: () => joinParts([lead, task.skip_reason ? w.t("row.quoted", { text: task.skip_reason }) : ""]),
    missed: () => lead,
    cancelled: () => joinParts([lead, task.cancel_reason ?? ""]),
  };
  return (byStatus[status] ?? (() => joinParts([lead, progressPart(task, status, w)])))();
}

/** The trail of an open task: late, due, or when it comes. */
function openTrail(task: TaskInstance, status: DisplayStatus, nowMs: number, narrow: boolean, w: Words): TrailPart | null {
  const due = timeMs(task.due_at);
  const lateSince = lateSinceMs(task);
  const byStatus: Partial<Record<DisplayStatus, () => TrailPart | null>> = {
    late: () => {
      if (lateSince === null) return null;
      const duration = w.duration(minutesSince(lateSince, nowMs));
      return { tone: "red", icon: STATUS_ICON.late, text: narrow ? duration : w.t("trail.late", { duration }) };
    },
    due: () => {
      if (due === null) return null;
      const duration = w.duration(minutesSince(due, nowMs));
      return { tone: "amber", icon: STATUS_ICON.due, text: w.t(narrow ? "trail.agoShort" : "trail.dueAgo", { duration }) };
    },
  };
  const ahead = (): TrailPart | null => {
    if (due === null) return null;
    const minutes = minutesUntil(due, nowMs);
    return { tone: "muted", icon: minutes <= MINUTES_PER_HOUR ? STATUS_ICON.soon : undefined, text: w.t("trail.in", { duration: w.duration(minutes) }) };
  };
  return (byStatus[status] ?? ahead)();
}

function finishedTrail(task: TaskInstance, status: DisplayStatus, narrow: boolean, w: Words): Pick<Facts, "main" | "side"> {
  const completed = timeMs(task.completed_at);
  const name = (full: string | undefined): string => shortName(full);
  const byStatus: Partial<Record<DisplayStatus, () => Pick<Facts, "main" | "side">>> = {
    done: () => {
      const lateSince = lateSinceMs(task);
      const lateBy = task.was_late && lateSince !== null && completed !== null ? w.duration(Math.max(1, minutesSince(lateSince, completed))) : null;
      return {
        main: { tone: "muted", icon: STATUS_ICON.done, draw: true, text: completed === null ? w.t("trail.done") : clockTime(task.completed_at) },
        side: lateBy ? { tone: "amber", text: w.t("trail.late", { duration: lateBy }) } : null,
      };
    },
    waiting_approval: () => ({
      main: { tone: "muted", icon: STATUS_ICON.waiting_approval, text: narrow || !w.roles(task.approval?.role_names) ? w.t("trail.waitingShort") : w.t("trail.waiting", { role: w.roles(task.approval?.role_names) }) },
      side: null,
    }),
    rejected: () => {
      const who = name(task.approval?.decided_by?.name);
      return { main: { tone: "muted", icon: STATUS_ICON.rejected, text: narrow || !who ? w.t("trail.rejectedShort") : w.t("trail.rejectedBy", { name: who }) }, side: null };
    },
    skipped: () => {
      const who = name(task.skipped_by?.name);
      return { main: { tone: "muted", icon: STATUS_ICON.skipped, text: narrow || !who ? w.t("trail.skippedShort") : w.t("trail.skippedBy", { name: who }) }, side: null };
    },
    missed: () => ({ main: { tone: "muted", icon: STATUS_ICON.missed, text: w.status("missed") }, side: null }),
    cancelled: () => ({ main: { tone: "muted", icon: STATUS_ICON.cancelled, text: w.status("cancelled") }, side: null }),
  };
  return (byStatus[status] ?? (() => ({ main: null, side: null })))();
}

function taskFacts(task: TaskInstance, status: DisplayStatus, nowMs: number, o: FactOptions, w: Words): Facts {
  const report = task.source_type === REPORT_SOURCE_TYPE;
  const title = joinParts(report ? [task.template.name, task.report_type?.label, task.subject_name] : [taskName(task)]);
  const name = o.member && task.subject_name ? task.subject_name : title;
  const needsOk: Pick<Facts, "main" | "side"> = { main: { tone: "strong", icon: STATUS_ICON.waiting_approval, text: w.t(o.narrow ? "trail.needsOkShort" : "trail.needsOk") }, side: null };
  const open: Pick<Facts, "main" | "side"> = { main: openTrail(task, status, nowMs, o.narrow, w), side: null };
  const trailChoices: Array<[boolean, () => Pick<Facts, "main" | "side">]> = [
    [o.needsYourOk, () => needsOk],
    [isFinished(status), () => finishedTrail(task, status, o.narrow, w)],
  ];
  const trail = (trailChoices.find(([applies]) => applies)?.[1] ?? (() => open))();
  return { name, line2: taskLine2(task, status, o, w), time: clockTime(task.due_at), timeTone: TIME_TONE[status] ?? "muted", ...trail };
}

/* ── The rows ──────────────────────────────────────────────────────────── */

interface TaskRowProps {
  task: TaskInstance;
  /** The clock the row measures lateness and countdowns against (the server's now). */
  now: Date;
  /** The open row: a fill and a bar at the start. */
  selected?: boolean;
  /** The 400 px layout: shorter trail words ("13m ago", "Skipped"), the trail under a long name. */
  narrow?: boolean;
  /** A report waiting for the viewer's OK: the trail reads "Needs your OK". */
  needsYourOk?: boolean;
  /** Shown inside a bundle: named by its subject, no area icon. */
  member?: boolean;
  /** Just finished in this view: the check draws in. */
  fresh?: boolean;
  /** A 30-minute check folded into one row: the day's slots. */
  slots?: TaskInstance[];
  onSelect?: () => void;
}

/**
 * One Data task as a row. Its status comes from the clock (`displayStatus`), the icon from the
 * template (a lucide name set in setup) or else its area.
 */
export function TaskRow({ task, now, selected, narrow = false, needsYourOk = false, member = false, fresh, slots, onSelect }: TaskRowProps) {
  const w = useWords();
  const nowMs = now.getTime();
  const status = displayStatus(task, nowMs);
  const base = taskFacts(task, status, nowMs, { narrow, needsYourOk, member }, w);
  const facts = { ...base, ...exceptionFacts(task, status, w), ...slotFacts(slots, nowMs, w) };
  const openExceptions = task.open_exceptions ?? 0;
  const extra = (
    <>
      {slots && slots.length > 1 && <SlotStrip slots={slots} nowMs={nowMs} compact />}
      {openExceptions > 0 && (
        <span className={cn("mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-px text-[10.5px] font-medium", TONES.due.tag)}>
          <Flag className="size-3" aria-hidden="true" />
          {w.t("row.exceptionsOpen", { count: openExceptions })}
        </span>
      )}
    </>
  );
  const icon = member ? null : (templateIcon(task.template.icon) ?? CATEGORY_ICON[task.template.category]);
  return (
    <RowShell
      id={task.id}
      time={facts.time}
      timeTone={facts.timeTone}
      icon={icon}
      area={task.template.category}
      name={facts.name}
      line2={facts.line2}
      main={facts.main}
      side={facts.side}
      selected={selected}
      narrow={narrow}
      member={member}
      fresh={fresh}
      extra={extra}
      onSelect={onSelect}
    />
  );
}

/** An open "Resolve the exception" task: what raised it and who owns it, and where it stands. */
function exceptionFacts(task: TaskInstance, status: DisplayStatus, w: Words): Partial<Facts> {
  const exception = task.exception;
  if (!exception || isFinished(status)) return {};
  return {
    line2: joinParts([exception.step_title, exception.owner ? w.t("row.owner", { name: shortName(exception.owner.name) }) : ""]),
    side: { tone: "amber", icon: Flag, text: w.t(`exceptionState.${exception.state}`) },
  };
}

/** A 30-minute check folded into one row: how the day's slots stand. */
function slotFacts(slots: TaskInstance[] | undefined, nowMs: number, w: Words): Partial<Facts> {
  if (!slots || slots.length <= 1) return {};
  const tally = tallySlots(slots, nowMs, clockTime);
  return {
    line2: joinParts([w.t("row.slotsDone", { done: tally.done, total: tally.total }), tally.overdue > 0 ? w.t("row.slotsOverdue", { count: tally.overdue }) : ""]),
  };
}

interface CleaningRowProps {
  row: CleaningGroupedTask;
  now: Date;
  selected?: boolean;
  narrow?: boolean;
  member?: boolean;
  fresh?: boolean;
  onSelect?: () => void;
}

/** One AuditApp cleaning task as the same row. */
export function CleaningRow({ row, now, selected, narrow = false, member = false, fresh, onSelect }: CleaningRowProps) {
  const w = useWords();
  const nowMs = now.getTime();
  const { item, dueAt } = row.entry;
  const due = timeMs(dueAt);
  const byStatus: Partial<Record<DisplayStatus, () => TrailPart | null>> = {
    done: () => {
      const time = clockTime(item.doneAt);
      return { tone: "muted", icon: STATUS_ICON.done, draw: true, text: time || w.t("trail.done") };
    },
    late: () => ({ tone: "red", icon: STATUS_ICON.late, text: w.t("trail.overdue") }),
    due: () => (due === null ? null : { tone: "amber", icon: STATUS_ICON.due, text: w.t(narrow ? "trail.agoShort" : "trail.dueAgo", { duration: w.duration(minutesSince(due, nowMs)) }) }),
  };
  const ahead = (): TrailPart | null => (due === null ? null : { tone: "muted", text: w.t("trail.in", { duration: w.duration(minutesUntil(due, nowMs)) }) });
  const line2 = row.status === "done" ? item.doneBy.map(shortName).join(", ") : (item.description ?? "");
  return (
    <RowShell
      id={row.id}
      time={clockTime(dueAt)}
      timeTone={TIME_TONE[row.status] ?? "muted"}
      icon={member ? null : CATEGORY_ICON.cleaning}
      area="cleaning"
      name={cleaningLabel(item)}
      line2={line2}
      main={(byStatus[row.status] ?? ahead)()}
      side={null}
      selected={selected}
      narrow={narrow}
      member={member}
      fresh={fresh}
      onSelect={onSelect}
    />
  );
}

interface BundleRowProps {
  /** 3 or more rows of one template (or the cleaning walk) in one group, soonest due first. */
  members: GroupedTask[];
  group: GroupKey;
  now: Date;
  narrow?: boolean;
  open: boolean;
  onToggle: () => void;
}

/**
 * Rows of one template folded into one: "Name · 3 people", the members' names under it, how late
 * the oldest is (or when the first comes), "0 of 3" and a chevron that opens the members in place.
 */
export function BundleRow({ members, group, now, narrow = false, open, onToggle }: BundleRowProps) {
  const w = useWords();
  const nowMs = now.getTime();
  const first = members[0];
  const count = members.length;
  const cleaning = first.kind === "cleaning";
  const subjects = members.map((member) => (member.kind === "task" ? member.task.subject_name : null));
  const named = !cleaning && subjects.every(Boolean);
  const templateName = first.kind === "task" ? first.task.template.name : "";
  const name = cleaning ? w.t("bundle.areas", { count }) : w.t(named ? "bundle.people" : "bundle.tasks", { name: templateName, count });
  const names = cleaning ? members.map((member) => (member.kind === "cleaning" ? cleaningLabel(member.entry.item) : "")) : subjects;
  const dues = members.map(dueKey).filter(Number.isFinite);
  const firstDue = dues.length ? Math.min(...dues) : null;
  const lateStarts = members.map((member) => (member.kind === "task" ? lateSinceMs(member.task) : timeMs(member.entry.dueAt))).filter((ms): ms is number => ms !== null);

  const trailOf: Record<GroupKey, () => TrailPart | null> = {
    late: () => {
      if (!lateStarts.length) return { tone: "red", icon: STATUS_ICON.late, text: w.t("trail.overdue") };
      const duration = w.duration(minutesSince(Math.min(...lateStarts), nowMs));
      return { tone: "red", icon: STATUS_ICON.late, text: w.t(narrow ? "bundle.oldestShort" : "bundle.oldest", { duration }) };
    },
    due: () => (firstDue === null ? null : { tone: "amber", icon: STATUS_ICON.due, text: w.t(narrow ? "trail.agoShort" : "trail.dueAgo", { duration: w.duration(minutesSince(firstDue, nowMs)) }) }),
    // Exceptions never bundle (BUNDLED leaves them out); an amber flag if one ever did.
    exceptions: () => ({ tone: "amber", icon: Flag, text: w.t("trail.overdue") }),
    next: () => (firstDue === null ? null : { tone: "muted", icon: STATUS_ICON.soon, text: w.t("trail.in", { duration: w.duration(minutesUntil(firstDue, nowMs)) }) }),
    later: () => (firstDue === null ? null : { tone: "muted", text: w.t("trail.in", { duration: w.duration(minutesUntil(firstDue, nowMs)) }) }),
    done: () => null,
  };
  const icon = first.kind === "task" ? (templateIcon(first.task.template.icon) ?? CATEGORY_ICON[first.task.template.category]) : CATEGORY_ICON.cleaning;
  return (
    <RowShell
      id={null}
      time={firstDue === null ? "" : clockTime(new Date(firstDue).toISOString())}
      timeTone={GROUP_TIME_TONE[group] ?? "muted"}
      icon={icon}
      area={first.kind === "task" ? first.task.template.category : "cleaning"}
      name={name}
      line2={names.filter(Boolean).join(" · ")}
      wrapLine2
      main={trailOf[group]()}
      side={{ tone: "muted", text: w.t("bundle.progress", { done: 0, total: count }) }}
      chevron={open ? "open" : "closed"}
      narrow={narrow}
      expanded={open}
      onSelect={onToggle}
    />
  );
}
