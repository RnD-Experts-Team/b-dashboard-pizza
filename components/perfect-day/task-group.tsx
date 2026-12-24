"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Flag, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { entryHolds, rowCount, rowLimitOf, visibleEntries, type BoardGroupKey, type GroupEntry, type GroupMeta, type GroupView } from "@/lib/perfect-day/groups";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import type { GroupedTask } from "@/lib/perfect-day/sort";
import { cn } from "@/lib/utils";
import { BundleRow, CleaningRow, TaskRow } from "./task-row";
import { useDurationText } from "./use-when-text";
import { TONES, type Tone } from "@/lib/perfect-day/palette";

/** The parts of Done's meta line, in the order they are read. */
const DONE_PARTS = ["done", "waiting", "skipped", "missed", "rejected", "cancelled"] as const;

/** Each group's tone (lib/perfect-day/palette.ts): a V1 card with a thin start accent, a tinted border and a washed header. Later today stays quiet. */
const GROUP_TONE: Record<BoardGroupKey, Tone> = {
  approve: "approve",
  late: "late",
  exceptions: "due",
  due: "due",
  next: "next",
  later: "quiet",
  done: "done",
};

/** The icon before the name: the same one a row of that kind wears. */
const GROUP_ICON: Record<BoardGroupKey, LucideIcon> = {
  approve: STATUS_ICON.waiting_approval,
  late: STATUS_ICON.late,
  exceptions: Flag,
  due: STATUS_ICON.due,
  next: STATUS_ICON.soon,
  later: STATUS_ICON.upcoming,
  done: STATUS_ICON.done,
};


interface TaskGroupProps {
  view: GroupView;
  nowMs: number;
  selectedId: number | null;
  /** The Screens panel: narrow rows (shorter trail words, the trail under a long name). */
  stacked: boolean;
  /** Tasks that were just finished in this view: their row glides in and the check draws. */
  freshIds?: ReadonlySet<number>;
  onSelect: (id: number) => void;
}

/**
 * One group of the list as a framed card with a sticky header (band, icon, name, count, meta); the board sets
 * `--group-stick` so the header sticks flush with the scroller's edge. Late is never cut;
 * every other group shows GROUP_ROW_LIMIT rows, then "Show all". A bundle opens its members in place.
 */
export function TaskGroup({ view, nowMs, selectedId, stacked, freshIds, onSelect }: TaskGroupProps) {
  const t = useTranslations("perfectDay.board");
  const tList = useTranslations("perfectDay");
  const duration = useDurationText();
  const [showAll, setShowAll] = useState(false);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const now = useMemo(() => new Date(nowMs), [nowMs]);

  const limit = rowLimitOf(view.key);
  const total = rowCount(view.entries);
  const shown = visibleEntries(view.entries, limit);
  // The open task is never hidden behind "Show all".
  const hiddenSelected = selectedId !== null && view.entries.some((entry) => entryHolds(entry, selectedId)) && !shown.some((entry) => entryHolds(entry, selectedId));
  const entries = showAll || hiddenSelected ? view.entries : shown;
  const cut = total > limit;
  const GroupIcon = GROUP_ICON[view.key];
  const tone = TONES[GROUP_TONE[view.key]];

  const metaText = (meta: GroupMeta | null): string => {
    if (!meta) return "";
    const byKind: Record<GroupMeta["kind"], () => string> = {
      waiting: () => t("meta.waiting"),
      stays: () => t("meta.stays"),
      oldest: () => (meta.kind === "oldest" ? t("meta.oldest", { duration: duration(meta.minutes) }) : ""),
      since: () => (meta.kind === "since" ? t("meta.since", { time: meta.time }) : ""),
      until: () => (meta.kind === "until" ? t("meta.until", { time: meta.time }) : ""),
      done: () => (meta.kind === "done" ? DONE_PARTS.filter((part) => meta[part] > 0).map((part) => t(`meta.counts.${part}`, { n: meta[part] })).join(" · ") : ""),
    };
    return byKind[meta.kind]();
  };

  const toggleBundle = (key: string) =>
    setOpened((current) => {
      const next = new Set(current);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const renderItem = (item: GroupedTask, member: boolean): ReactNode => {
    const selected = item.id === selectedId;
    const common = { now, narrow: stacked, selected, member, fresh: freshIds?.has(item.id) ?? false, onSelect: () => onSelect(item.id) };
    return item.kind === "task" ? <TaskRow task={item.task} slots={item.slots} needsYourOk={view.key === "approve"} {...common} /> : <CleaningRow row={item} {...common} />;
  };

  const renderEntry = (entry: GroupEntry): ReactNode => {
    if (entry.kind === "hour") {
      return (
        <li key={entry.key} data-build="row" className="flex items-center gap-2 bg-muted/30 px-3 py-0.5 text-[10px] tabular-nums tracking-wide text-muted-foreground">
          <span>{entry.time || t("anytime")}</span>
          <span className="ms-auto">{t("hourTasks", { count: entry.tasks })}</span>
        </li>
      );
    }
    if (entry.kind === "bundle") {
      const open = opened.has(entry.key) || entry.members.some((member) => member.id === selectedId);
      return (
        <li key={entry.key} data-build="row">
          <BundleRow members={entry.members} group={view.key === "approve" ? "late" : view.key} now={now} narrow={stacked} open={open} onToggle={() => toggleBundle(entry.key)} />
          {open && (
            <ul className="divide-y divide-border/60 border-t border-border/60 bg-muted/20">
              {entry.members.map((member) => (
                <li key={member.id}>{renderItem(member, true)}</li>
              ))}
            </ul>
          )}
        </li>
      );
    }
    const fresh = freshIds?.has(entry.item.id) ?? false;
    return (
      <li key={entry.key} data-build="row" className={cn(fresh && "animate-in fade-in slide-in-from-top-1 duration-200 motion-reduce:animate-none")}>
        {renderItem(entry.item, false)}
      </li>
    );
  };

  return (
    <section aria-label={t(`groups.${view.key}`)} data-build="card" className={cn("overflow-clip rounded-xl border border-s-2 bg-card", tone.frame, tone.accent)}>
      {/* bg-card under the wash: the sticky header must stay opaque over the rows scrolling beneath it. */}
      <h3 className="sticky top-[var(--group-stick,0px)] z-10 border-b border-border/60 bg-card">
        <span className={cn("flex items-center gap-2 px-3 py-2", tone.wash)}>
          <span aria-hidden="true" className={cn("flex size-5 shrink-0 items-center justify-center rounded-md", tone.tint, tone.text)}>
            <GroupIcon className="size-3" />
          </span>
          <span className={cn("font-heading text-[13px] font-semibold", tone.headerText)}>{t(`groups.${view.key}`)}</span>
          <span className={cn("rounded-full px-1.5 py-px text-[10.5px] font-medium tabular-nums", tone.tag)}>{view.count}</span>
          <span className="ms-auto min-w-0 truncate text-[11px] text-muted-foreground">{metaText(view.meta)}</span>
        </span>
      </h3>
      <ul className="divide-y divide-border/60">{entries.map(renderEntry)}</ul>
      {cut && (
        <button
          type="button"
          onClick={() => setShowAll((value) => !value)}
          className="block w-full border-t border-border/60 py-2 pe-3 ps-24 text-start text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {showAll ? tList("showLess") : tList("showAll", { count: view.count })}
        </button>
      )}
    </section>
  );
}
