"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarClock, Check, CheckCheck, ChevronDown, ChevronRight, TriangleAlert, Users, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { categoryOf } from "@/lib/calendar/categories";
import { dayKey } from "@/lib/calendar/dates";
import { actionCount, agendaSections, type AgendaKey, type AgendaSection } from "@/lib/calendar/day-agenda";
import { groupStats, needsAction } from "@/lib/calendar/grouping";
import { isPast } from "@/lib/calendar/layout";
import { peopleByRole, viewerIsCreator } from "@/lib/calendar/toolbox-write";
import type { CalendarEvent, CategoryKey } from "@/lib/calendar/types";
import { useCalendarClock } from "./calendar-clock";
import { AssigneeLabel, useViewer } from "./assignee-label";
import { EmptyState } from "./calendar-empty-state";
import { EVENT_FOCUS } from "./event-parts";
import { usePeek } from "./event-peek";
import { EventSigns, useSigns } from "./event-signs";
import { RowStatus, useCountsLine } from "./peek-cards";
import { useCalendarFormat } from "./use-calendar-format";

/**
 * How a row opens its event: inside the dialog it sits in (`onSelect`, the Month
 * day dialog), or as its own peek card beside the row (the phone list under the
 * month grid).
 */
type OnSelect = ((ev: CalendarEvent) => void) | undefined;

function useRowOpen(ev: CalendarEvent, onSelect: OnSelect) {
  const { peekProps } = usePeek();
  return onSelect ? { onClick: () => onSelect(ev) } : peekProps({ type: "event", id: ev.id }, { side: "inline" });
}

function RowChevron() {
  return (
    <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60 transition-colors duration-150 group-hover/row:text-foreground rtl:rotate-180" />
  );
}

/**
 * The type's icon in a quiet square (the Month day dialog, user-requested 2026-12-02: "so basic and unclear"):
 * it says WHAT a row is before its words are read. Monochrome — the calendar keeps colour for what needs attention.
 */
function TypeTile({ category }: { category: CategoryKey }) {
  const Icon = categoryOf(category).icon;
  return (
    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
      <Icon className="size-4" />
    </span>
  );
}

/**
 * Where an event stands, in WORDS under its name (the Month day popup, user-requested 2026-12-02: two ✓ marks side by
 * side — a circled one and a plain one — could not be told apart). The circled ✓ was the task step "Approved", the plain
 * ✓ the status "Done": so the steps are spelled out ("Started", "Sent for review", "Returned", "Approved", "Reminder set")
 * and "Done" is said as a word too — and not at all next to "Approved", which already means done. Overdue/missed and
 * the neutral "In progress" stay at the end of the row (`RowStatus`), where the eye looks for red.
 */
function StatePills({ ev }: { ev: CalendarEvent }) {
  const t = useTranslations("calendar.status");
  const signs = useSigns(ev);
  const showDone = ev.status === "done" && !signs.includes("approved");
  if (!signs.length && !showDone) return null;
  return (
    <span className="mt-1 flex flex-wrap items-center gap-1.5">
      <EventSigns ev={ev} words />
      {showDone && (
        <span className="inline-flex items-center gap-1 rounded-full bg-foreground/10 px-2 py-0.5 text-[11px] font-medium text-foreground/80">
          <Check className="size-3" aria-hidden />
          {t("done")}
        </span>
      )}
    </span>
  );
}

/** "All day", "Day 2/28", "09:00 - 11:00": WHEN, in a small chip at the end of a row. */
function WhenChip({ children }: { children: string }) {
  return (
    <span dir="auto" className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
      {children}
    </span>
  );
}

/**
 * One event: its name, then the time and store under it. Only what needs a look
 * gets a mark on the right (`RowStatus`). The category is the section's, so the row
 * doesn't repeat it. `detailed` (the Month day popup) is the full row: the type's icon, the name (it may wrap),
 * "type · store" under it, the event's numbers, people and notes, and WHEN as a chip at the end.
 */
function PanelRow({ ev, day, onSelect, detailed }: { ev: CalendarEvent; day: Date; onSelect: OnSelect; detailed?: boolean }) {
  const t = useTranslations("calendar");
  const f = useCalendarFormat();
  const now = useCalendarClock();
  const viewer = useViewer();
  const open = useRowOpen(ev, onSelect);
  const countsLine = useCountsLine(ev);
  // A "Chosen people" copy already leads with who it is for; its people line only says who
  // gave it, and only to someone else. Everything else lists its people.
  const creators = ev.scope === "people" ? peopleByRole(ev, "creator") : [];
  const peopleLine =
    ev.scope === "people"
      ? creators.length && !viewerIsCreator(ev, viewer)
        ? t("feed.fromPerson", { name: creators.map((p) => p.name).join(", ") })
        : null
      : ev.people.length
        ? ev.people.join(", ")
        : null;
  const past = !ev.allDay && isPast(ev, now);
  const place = ev.companyWide ? null : ev.store.name || ev.store.code;
  // The sections are by importance, not by type, so each row names its own type, in words: "Maintenance ·
  // Chatterton" (or what a super admin typed for it, "Inspection").
  const typeName = ev.typeLabel ?? t(`categories.${ev.category}`);

  if (detailed) {
    const sub = [typeName, place].filter(Boolean).join(" · ");
    return (
      <button
        type="button"
        {...open}
        className={cn(
          "group/row flex w-full items-start gap-3 px-3 py-2.5 text-start transition-colors duration-150 hover:bg-muted/60",
          EVENT_FOCUS,
          past && "opacity-70",
        )}
      >
        <TypeTile category={ev.category} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-start gap-1.5">
            {/* A "Chosen people" copy: who it is for (hidden for that person themselves). */}
            <AssigneeLabel ev={ev} className="mt-0.5" />
            <span dir="auto" className="line-clamp-2 block min-w-0 text-start text-sm font-medium leading-snug">
              {f.title(ev)}
            </span>
          </span>
          {sub && (
            <span dir="auto" className="block truncate text-start text-xs text-muted-foreground">
              {sub}
            </span>
          )}
          {countsLine && <span className="block truncate text-xs tabular-nums text-muted-foreground">{countsLine}</span>}
          {peopleLine && (
            <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
              <Users className="size-3 shrink-0" aria-hidden />
              <span dir="auto" className="truncate text-start">
                {peopleLine}
              </span>
            </span>
          )}
          {ev.notes && (
            <span dir="auto" className="mt-0.5 line-clamp-2 block text-start text-xs text-muted-foreground">
              {ev.notes}
            </span>
          )}
          <StatePills ev={ev} />
        </span>
        <span className="flex shrink-0 items-center gap-1.5 self-start pt-0.5">
          {/* "Done" is a word under the name now; what is left here is what needs a look (red) or is running. */}
          <RowStatus status={ev.status === "done" ? undefined : ev.status} />
          <WhenChip>{f.when(ev, day)}</WhenChip>
          {onSelect && <RowChevron />}
        </span>
      </button>
    );
  }

  const sub = [typeName, ev.allDay ? null : f.timeRange(ev.start, ev.end), ev.store.name].filter(Boolean).join(" · ");
  return (
    <button
      type="button"
      {...open}
      className={cn(
        "group/row flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-start transition-colors duration-150 hover:bg-muted/70",
        EVENT_FOCUS,
        past && "opacity-70",
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-start gap-1.5">
          <AssigneeLabel ev={ev} className="mt-0.5" />
          <span dir="auto" className="block min-w-0 truncate text-start text-sm font-medium leading-snug">
            {f.title(ev)}
          </span>
        </span>
        {sub && (
          <span dir="auto" className="block truncate text-start text-xs tabular-nums text-muted-foreground">
            {sub}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1.5 self-center">
        <EventSigns ev={ev} />
        <RowStatus status={ev.status} />
        {onSelect && <RowChevron />}
      </span>
    </button>
  );
}

/** One store inside an opened roll-up. */
function MemberRow({ ev, onSelect }: { ev: CalendarEvent; onSelect: OnSelect }) {
  const f = useCalendarFormat();
  const open = useRowOpen(ev, onSelect);
  return (
    <li>
      <button
        type="button"
        {...open}
        className={cn(
          "group/row flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors duration-150 hover:bg-muted/70",
          EVENT_FOCUS,
        )}
      >
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-start text-xs font-medium">
            {ev.store.name || ev.store.code}
          </span>
          <span dir="auto" className="block truncate text-start text-[11px] tabular-nums text-muted-foreground">
            {f.title(ev)}
          </span>
        </span>
        <EventSigns ev={ev} />
        <RowStatus status={ev.status} />
        {onSelect && <RowChevron />}
      </button>
    </li>
  );
}

/**
 * The same kind of event in several stores as ONE row ("Cleaning · 38 stores"),
 * opening to the stores — needs-attention ones first. A store's row opens that
 * event's own card. In the Month day popup (`detailed`) the row also says how the stores are
 * doing ("39 stores · 12 done") and its button reads as a button.
 */
function GroupItem({ ev, onSelect, detailed }: { ev: CalendarEvent; onSelect: OnSelect; detailed?: boolean }) {
  const t = useTranslations("calendar");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const members = useMemo(
    () =>
      [...(ev.members ?? [])].sort(
        (a, b) => Number(needsAction(b.status)) - Number(needsAction(a.status)) || a.store.name.localeCompare(b.store.name),
      ),
    [ev.members],
  );
  const { stores, action } = groupStats(members);
  const done = useMemo(() => members.filter((m) => m.status === "done").length, [members]);
  const label = ev.title ?? ev.typeLabel ?? t(`categories.${ev.category}`);

  if (detailed) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={listId}
          className={cn("group/row flex w-full items-center gap-3 px-3 py-2.5 text-start transition-colors duration-150 hover:bg-muted/60", EVENT_FOCUS)}
        >
          <TypeTile category={ev.category} />
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block truncate text-start text-sm font-medium leading-snug">
              {label}
            </span>
            {/* What it is made of and how it is going. (Its section says whether it needs attention: red only says how many.) */}
            <span className="block text-xs tabular-nums text-muted-foreground">
              {t("group.stores", { n: stores })}
              {done > 0 && ` · ${t("group.doneCount", { n: done })}`}
              {action > 0 && <span className="font-medium text-destructive">{` · ${t("group.needsAction", { n: action })}`}</span>}
            </span>
          </span>
          {/* Says what a tap does, and looks like something to tap. */}
          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 group-hover/row:bg-background group-hover/row:text-foreground">
            {open ? t("group.hideStores") : t("group.showStores")}
            <ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} aria-hidden />
          </span>
        </button>
        {open && (
          <ul id={listId} aria-label={t("group.listLabel")} className="space-y-px border-t bg-muted/20 px-2 py-1.5">
            {members.map((m) => (
              <MemberRow key={m.id} ev={m} onSelect={onSelect} />
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className={cn(
          "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start transition-colors duration-150 hover:bg-muted/70",
          EVENT_FOCUS,
        )}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
        )}
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-start text-sm font-medium leading-snug">
            {label}
          </span>
          {/* What it is made of. (Its section says whether it needs attention: no red here.) */}
          <span className="block text-xs tabular-nums text-muted-foreground">{t("group.stores", { n: stores })}</span>
        </span>
        {/* Says what a tap does. */}
        <span className="shrink-0 text-xs text-muted-foreground">{open ? t("group.hideStores") : t("group.showStores")}</span>
      </button>
      {open && (
        <ul id={listId} aria-label={t("group.listLabel")} className="ms-4 border-s ps-1.5">
          {members.map((m) => (
            <MemberRow key={m.id} ev={m} onSelect={onSelect} />
          ))}
        </ul>
      )}
    </div>
  );
}

const SECTION_ICON: Record<AgendaKey, LucideIcon> = {
  attention: TriangleAlert,
  events: CalendarClock,
  routine: CheckCheck,
};

/**
 * One section ("Needs attention", "Events", "Routine & done"), collapsible. In the Month day popup
 * (`detailed`) it is a CARD: a heading with an icon, what the section is ("Overdue or missed. Look at these
 * first."), its count, and its rows divided by thin lines. Elsewhere (the phone list) it stays a plain header. The only
 * colour is the attention icon: the red is kept for what needs attention.
 */
function Section({
  section,
  day,
  onSelect,
  detailed,
  defaultOpen,
}: {
  section: AgendaSection;
  day: Date;
  onSelect: OnSelect;
  detailed?: boolean;
  defaultOpen: boolean;
}) {
  const t = useTranslations("calendar");
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  const Icon = SECTION_ICON[section.key];

  const items = section.items.map((ev) =>
    ev.members ? (
      <GroupItem key={ev.id} ev={ev} onSelect={onSelect} detailed={detailed} />
    ) : (
      <PanelRow key={ev.id} ev={ev} day={day} onSelect={onSelect} detailed={detailed} />
    ),
  );

  if (detailed) {
    return (
      <section className="overflow-hidden rounded-xl border bg-card/40">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={bodyId}
          className={cn("flex w-full items-center gap-3 bg-muted/40 px-3 py-2.5 text-start transition-colors duration-150 hover:bg-muted/70", EVENT_FOCUS)}
        >
          <Icon className={cn("size-4 shrink-0", section.key === "attention" ? "text-destructive" : "text-muted-foreground")} aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{t(`pop.sections.${section.key}`)}</span>
            <span className="block truncate text-xs text-muted-foreground">{t(`pop.sectionHints.${section.key}`)}</span>
          </span>
          <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground ring-1 ring-border">
            {t("group.events", { n: section.total })}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", !open && "-rotate-90 rtl:rotate-90")} aria-hidden />
        </button>
        {open && (
          <div id={bodyId} className="divide-y divide-border/60 border-t">
            {items}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="py-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={bodyId}
        className={cn(
          "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start transition-colors duration-150 hover:bg-muted/50",
          EVENT_FOCUS,
        )}
      >
        {open ? (
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
        )}
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{t(`pop.sections.${section.key}`)}</span>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{t("group.events", { n: section.total })}</span>
      </button>
      {open && (
        <div id={bodyId} className="space-y-0.5 pt-0.5">
          {items}
        </div>
      )}
    </section>
  );
}

/**
 * A day's events in up to three sections — what needs attention, the events, and the routine —
 * the same kind of event across stores rolled up into one row (`agendaSections`). The routine
 * section starts folded when there is other content above it.
 * Renders nothing for an empty list — the caller says what that means.
 */
export function DayAgendaList({
  day,
  events,
  onSelect,
  detailed,
}: {
  day: Date;
  events: readonly CalendarEvent[];
  /** Open a picked event inside the caller (the Month day popup) instead of its own peek. */
  onSelect?: (ev: CalendarEvent) => void;
  detailed?: boolean;
}) {
  const sections = useMemo(() => agendaSections(events), [events]);
  return (
    <div className={cn(detailed && "space-y-3")}>
      {sections.map((s) => (
        <Section
          key={s.key}
          section={s}
          day={day}
          onSelect={onSelect}
          detailed={detailed}
          defaultOpen={s.key !== "routine" || sections.length === 1}
        />
      ))}
    </div>
  );
}

/**
 * Every event of one day, listed under the phone-size Month grid (on wider
 * screens a day's list opens in a centered dialog instead — `DayDetailsDialog`). It flows
 * with the page: no inner scroll.
 */
export function DayAgenda({
  day,
  events,
  onOpenDay,
}: {
  day: Date;
  events: readonly CalendarEvent[];
  onOpenDay?: (key: string) => void;
}) {
  const t = useTranslations("calendar");
  const f = useCalendarFormat();
  const action = useMemo(() => actionCount(events), [events]);

  return (
    <div className="flex flex-col">
      <div className="flex shrink-0 items-start justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="font-heading text-sm font-semibold">{f.shortDate(day)}</h3>
          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
            {f.countLabel(events.length)}
            {action > 0 && (
              <>
                {" · "}
                <span className="font-medium text-destructive">{t("group.needsAction", { n: action })}</span>
              </>
            )}
          </p>
        </div>
        {onOpenDay && (
          <Button variant="ghost" size="sm" className="-me-2 h-7 shrink-0 gap-1 px-2 text-xs" onClick={() => onOpenDay(dayKey(day))}>
            {t("pop.openDay")}
            <ArrowRight className="size-3 rtl:rotate-180" />
          </Button>
        )}
      </div>
      {/* `relative`: the screen-reader-only spans in the rows are absolutely positioned — without a
          positioned parent they escape and stretch the page's scroll area. */}
      <div className="relative p-2">
        {events.length ? <DayAgendaList day={day} events={events} /> : <EmptyState compact title={t("empty.dayTitle")} hint={t("empty.dayHint")} />}
      </div>
    </div>
  );
}
