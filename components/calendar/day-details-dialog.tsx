"use client";

import { useMemo, useState, type ReactNode, type RefObject } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, CalendarRange, ChevronDown, Search, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { fromKey } from "@/lib/calendar/dates";
import { actionCount } from "@/lib/calendar/day-agenda";
import { needsAction } from "@/lib/calendar/grouping";
import { CATEGORY_KEYS, type CalendarEvent, type CategoryKey } from "@/lib/calendar/types";
import { useCalendarClock } from "./calendar-clock";
import { DayAgendaList } from "./day-agenda";
import { EmptyState } from "./calendar-empty-state";
import { useCalendarFormat } from "./use-calendar-format";

/** From this many events on, the dialog offers a box to narrow the day down (and its list keeps a fixed height). */
const BUSY_FROM = 9;

/**
 * A Month-view day's FULL list in a centered dialog, opened by clicking the day's
 * cell, its number or "+N more". Every event of the day with its details —
 * grouped by category, the same kind across stores rolled up, what needs
 * attention first (`DayAgendaList`). Picking a row shows that event's own card in
 * the dialog (with its actions and a way back to the list); clicking one of the
 * day's lines in the Month grid opens the dialog straight on that card. The
 * dialog is as tall as what it shows — only a busy day's LIST keeps a fixed
 * height, so filtering it doesn't make the dialog jump.
 */
export function DayDetailsDialog({
  dayKey,
  eventId,
  grouped,
  onOpenChange,
  onOpenDay,
  renderEvent,
  returnFocusTo,
}: {
  /** The day shown ("YYYY-MM-DD"); `null` = closed. */
  dayKey: string | null;
  /** Open straight on this event's card (a line clicked in the Month grid). */
  eventId?: string;
  /** Every day's events (what the Month view draws). */
  grouped: ReadonlyMap<string, CalendarEvent[]>;
  onOpenChange: (open: boolean) => void;
  /** "Open day": the Day view on that day. */
  onOpenDay: (key: string) => void;
  /** The picked event's card; `back` returns to the list. */
  renderEvent: (ev: CalendarEvent, back: () => void) => ReactNode;
  /** Opened from code (no trigger): where focus goes back on close. */
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  // Keep the last day while the dialog animates closed (the parent clears `dayKey` at once).
  const [shown, setShown] = useState(dayKey ? { key: dayKey, eventId } : null);
  if (dayKey && (dayKey !== shown?.key || eventId !== shown?.eventId)) setShown({ key: dayKey, eventId });
  const shownKey = shown?.key ?? null;
  const events = useMemo(() => (shownKey ? (grouped.get(shownKey) ?? []) : []), [grouped, shownKey]);
  const busy = events.length >= BUSY_FROM;

  return (
    <Dialog open={dayKey != null} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // `cal-scroll`: the calendar's thin scrollbars (the dialog is portaled outside the page).
        className="cal-scroll flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
        onCloseAutoFocus={(e) => {
          const el = returnFocusTo?.current;
          if (el?.isConnected) {
            e.preventDefault();
            el.focus({ preventScroll: true });
          }
        }}
      >
        {shown && (
          // Keyed by day and event: the picked event and the filter start fresh each time.
          <DayDetails
            key={`${shown.key}|${shown.eventId ?? ""}`}
            dayKey={shown.key}
            initialEventId={shown.eventId}
            events={events}
            busy={busy}
            onOpenDay={onOpenDay}
            renderEvent={renderEvent}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** What the list shows: everything, or only what is overdue or missed. */
type View = "all" | "attention";
/** One type, or every type. */
type TypeFilter = "all" | CategoryKey;

/**
 * The day's controls, on ONE quiet line (user-requested 2026-11-30: the chip row was too busy): a
 * two-way switch between everything and what needs attention, a menu to narrow to one type
 * ("All types" — a dropdown, not a chip for each), and the search box. Anything with nothing to
 * choose between is left out: no switch when nothing needs attention, no menu with one type.
 */
function DayToolbar({
  all,
  byView,
  attention,
  view,
  onView,
  type,
  onType,
  search,
}: {
  /** The day's events (search applied): what "All" counts. */
  all: number;
  /** The same, narrowed by the switch: what the type menu counts. */
  byView: readonly CalendarEvent[];
  attention: number;
  view: View;
  onView: (v: View) => void;
  type: TypeFilter;
  onType: (t: TypeFilter) => void;
  /** The search box (only a busy day has one). */
  search: ReactNode;
}) {
  const t = useTranslations("calendar");
  const tc = useTranslations("calendar.categories");
  const types = useMemo(() => {
    const counts = new Map<CategoryKey, number>();
    for (const ev of byView) counts.set(ev.category, (counts.get(ev.category) ?? 0) + 1);
    return CATEGORY_KEYS.filter((k) => counts.has(k)).map((k) => ({ key: k, n: counts.get(k)! }));
  }, [byView]);

  const seg = (on: boolean) =>
    cn(
      "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] font-medium outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/50",
      on ? "bg-card text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
    );
  const showMenu = types.length > 1 || type !== "all";
  const picked = type === "all" ? null : types.find((x) => x.key === type);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {attention > 0 && (
        <div role="radiogroup" aria-label={t("pop.viewLabel")} className="inline-flex gap-0.5 rounded-lg bg-muted/60 p-0.5">
          <button type="button" role="radio" aria-checked={view === "all"} onClick={() => onView("all")} className={seg(view === "all")}>
            {t("tabs.all")}
            <span className="font-normal tabular-nums text-muted-foreground">{all}</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={view === "attention"}
            onClick={() => onView("attention")}
            className={seg(view === "attention")}
          >
            {t("pop.needsAttention")}
            <span className="font-normal tabular-nums text-muted-foreground">{attention}</span>
          </button>
        </div>
      )}
      {showMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[13px] font-medium">
              {type === "all" ? t("pop.allTypes") : tc(type)}
              {picked && <span className="font-normal tabular-nums text-muted-foreground">{picked.n}</span>}
              <ChevronDown className="size-3.5 opacity-60" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-48">
            <DropdownMenuRadioGroup value={type} onValueChange={(v) => onType(v as TypeFilter)}>
              <DropdownMenuRadioItem value="all">{t("pop.allTypes")}</DropdownMenuRadioItem>
              {types.map((x) => (
                <DropdownMenuRadioItem key={x.key} value={x.key} className="justify-between gap-6">
                  {tc(x.key)}
                  <span className="text-xs tabular-nums text-muted-foreground">{x.n}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {search}
    </div>
  );
}

function DayDetails({
  dayKey,
  initialEventId,
  events,
  busy,
  onOpenDay,
  renderEvent,
}: {
  dayKey: string;
  initialEventId?: string;
  events: readonly CalendarEvent[];
  busy: boolean;
  onOpenDay: (key: string) => void;
  renderEvent: (ev: CalendarEvent, back: () => void) => ReactNode;
}) {
  const t = useTranslations("calendar");
  const tc = useTranslations("calendar.categories");
  const f = useCalendarFormat();
  const now = useCalendarClock();
  const date = useMemo(() => fromKey(dayKey), [dayKey]);
  // "Today", "Tomorrow", "In 3 days", "2 days ago" for a day close to now: the first thing to know about a day.
  const relative = useMemo(() => {
    const n = new Date(now);
    const diff = Math.round((+date - +new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 86_400_000);
    if (Math.abs(diff) > 14) return null;
    const text = new Intl.RelativeTimeFormat(f.locale, { numeric: "auto" }).format(diff, "day");
    return { diff, text: text.charAt(0).toLocaleUpperCase(f.locale) + text.slice(1) };
  }, [now, date, f.locale]);
  const [selectedId, setSelectedId] = useState<string | null>(initialEventId ?? null);
  const [filter, setFilter] = useState("");
  const [view, setView] = useState<View>("all");
  const [type, setType] = useState<TypeFilter>("all");
  const query = filter.trim().toLowerCase();
  const action = useMemo(() => actionCount(events), [events]);
  // The search box narrows first; the chips below count (and narrow) what it left.
  const searched = useMemo(
    () =>
      query
        ? events.filter((ev) =>
            [f.title(ev), ev.store.name, ev.store.code, ev.typeLabel ?? "", tc(ev.category), ...ev.people]
              .join(" ")
              .toLowerCase()
              .includes(query),
          )
        : events,
    [events, query, f, tc],
  );
  const byView = useMemo(() => (view === "attention" ? searched.filter((ev) => needsAction(ev.status)) : searched), [searched, view]);
  const shown = useMemo(() => (type === "all" ? byView : byView.filter((ev) => ev.category === type)), [byView, type]);
  const attention = useMemo(() => actionCount(searched), [searched]);
  // Read the picked event from the live list, so a write that refetches shows its new state.
  const selected = selectedId ? events.find((e) => e.id === selectedId) : undefined;
  const narrowed = shown.length !== events.length;
  const reset = () => {
    setFilter("");
    setView("all");
    setType("all");
  };

  return (
    <>
      <div className="shrink-0 space-y-3 border-b px-5 pb-4 pt-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle className="text-xl leading-tight">
              {f.format(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            </DialogTitle>
            {/* The day at a glance, as small chips (user-requested 2026-12-02: the plain "Week 49 · P13 · 113 events" line said too little). */}
            <DialogDescription asChild>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
                {relative && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 font-medium",
                      relative.diff === 0 ? "bg-foreground text-background" : "border text-foreground",
                    )}
                  >
                    {relative.text}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-muted-foreground" title={f.fiscalLabel(date)}>
                  <CalendarRange className="size-3" aria-hidden />
                  {f.fiscalBadge(date)}
                </span>
                <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{f.countLabel(events.length)}</span>
                {action > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 font-medium text-destructive">
                    <TriangleAlert className="size-3" aria-hidden />
                    {t("group.needsAction", { n: action })}
                  </span>
                )}
                {!selected && narrowed && <span className="rounded-full border px-2 py-0.5 text-muted-foreground">{t("pop.showing", { n: shown.length })}</span>}
              </div>
            </DialogDescription>
          </div>
          <div className="-me-2 -mt-1 flex shrink-0 items-center gap-1">
            <Button variant="outline" size="sm" className="h-8 gap-1 px-2.5 text-xs" onClick={() => onOpenDay(dayKey)}>
              {t("pop.openDayView")}
              <ArrowRight className="size-3 rtl:rotate-180" />
            </Button>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("pop.close")} title={t("pop.close")} className="size-8 text-muted-foreground">
                <X className="size-4" />
              </Button>
            </DialogClose>
          </div>
        </div>
        {!selected && events.length > 0 && (
          <DayToolbar
            all={searched.length}
            byView={byView}
            attention={attention}
            view={view}
            onView={setView}
            type={type}
            onType={setType}
            search={
              busy ? (
                <label className="relative block min-w-40 flex-1">
                  <span className="sr-only">{t("pop.filterDay")}</span>
                  <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    autoComplete="off"
                    value={filter}
                    placeholder={t("pop.filterDay")}
                    onChange={(e) => setFilter(e.target.value)}
                    className="h-8 w-full rounded-md border bg-background pe-2 ps-8 text-sm shadow-xs outline-none transition-[color,box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 [&::-webkit-search-cancel-button]:hidden"
                  />
                </label>
              ) : null
            }
          />
        )}
      </div>
      {/* `relative`: keeps the rows' screen-reader-only spans inside this scroller. Its height is its
          content, up to what the dialog has (the dialog shrinks to an event's card); a busy day's
          list never gets shorter than a fixed minimum, so narrowing it doesn't make the dialog jump. */}
      <div
        className={cn(
          "relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 sm:p-3",
          busy && !selected && "min-h-[min(26rem,45vh)]",
        )}
      >
        {selected ? (
          // The event card is built for a narrow popover: let it use the dialog's width.
          <div className="[&>div]:w-full">{renderEvent(selected, () => setSelectedId(null))}</div>
        ) : !events.length ? (
          <EmptyState compact title={t("empty.dayTitle")} hint={t("empty.dayHint")} />
        ) : shown.length ? (
          <DayAgendaList day={date} events={shown} onSelect={(ev) => setSelectedId(ev.id)} detailed />
        ) : (
          <div className="flex flex-col items-center gap-2 px-2 py-10 text-center">
            <p className="text-sm text-muted-foreground">{query ? t("search.noMatches", { q: filter.trim() }) : t("pop.nothingHere")}</p>
            <Button type="button" variant="outline" size="sm" onClick={reset}>
              {t("pop.showEverything")}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
