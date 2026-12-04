import { groupAllDay, needsAction } from "./grouping";
import { CATEGORY_KEYS, type CalendarEvent } from "./types";

/**
 * A day's full list, for the Month view's day dialog. Pure — no React, no DOM.
 *
 * One day can hold 150+ events once 39 stores are on screen, and up to thirteen types, so a
 * list with a section per type is a wall of headers. It is sorted by what the reader needs
 * instead (user-requested 2026-11-30: "less categories"), into at most THREE sections:
 *
 * - `attention` — what is overdue or missed: the first thing to look at;
 * - `events`    — everything else that is planned for the day;
 * - `routine`   — the per-store daily summaries, sales and what is already done: there, but quiet.
 *
 * Inside a section the same kind of event across stores is ONE row (the roll-up the all-day chips
 * use, `groupAllDay`) that opens to its stores. A row still says what type it is, in words
 * (the dialog's "type" menu narrows by type).
 */
export const AGENDA_KEYS = ["attention", "events", "routine"] as const;
export type AgendaKey = (typeof AGENDA_KEYS)[number];

export interface AgendaSection {
  key: AgendaKey;
  /** Roll-ups (`members` set) and single events. */
  items: CalendarEvent[];
  /** Events behind the items: a roll-up counts all its members. */
  total: number;
  /** Of those, overdue or missed (all of them in `attention`, none elsewhere). */
  action: number;
}

/** How many events an item stands for. */
export const itemSize = (ev: CalendarEvent): number => ev.members?.length ?? 1;

/** How many of them are overdue or missed. */
export const itemAction = (ev: CalendarEvent): number =>
  ev.members ? ev.members.filter((m) => needsAction(m.status)).length : needsAction(ev.status) ? 1 : 0;

/** Overdue or missed events in a day's list. */
export const actionCount = (events: readonly CalendarEvent[]): number => events.filter((e) => needsAction(e.status)).length;

/** Which section an event belongs to. */
export const agendaKeyOf = (ev: CalendarEvent): AgendaKey => (needsAction(ev.status) ? "attention" : ev.routine ? "routine" : "events");

export function agendaSections(events: readonly CalendarEvent[]): AgendaSection[] {
  const byKey = new Map<AgendaKey, CalendarEvent[]>();
  for (const ev of events) {
    const key = agendaKeyOf(ev);
    const list = byKey.get(key);
    if (list) list.push(ev);
    else byKey.set(key, [ev]);
  }

  return AGENDA_KEYS.filter((k) => byKey.has(k)).map((key) => {
    const list = byKey.get(key)!;
    // All-day events roll up; a timed event keeps its own row (and its time). The all-day ones come first and
    // sit TOGETHER BY TYPE (all the Cleaning, then all the Dough, then the Birthdays…), so a long list reads in
    // blocks instead of jumping between types (user-requested 2026-12-02: "unclear"); the timed ones follow in time order.
    const typeOrder = (e: CalendarEvent) => CATEGORY_KEYS.indexOf(e.category);
    const items = [...groupAllDay(list.filter((e) => e.allDay)), ...list.filter((e) => !e.allDay)].sort(
      (a, b) =>
        Number(b.allDay) - Number(a.allDay) ||
        (a.allDay && b.allDay ? typeOrder(a) - typeOrder(b) : 0) ||
        +a.start - +b.start ||
        (a.title ?? "").localeCompare(b.title ?? ""),
    );
    return {
      key,
      items,
      total: items.reduce((n, ev) => n + itemSize(ev), 0),
      action: items.reduce((n, ev) => n + itemAction(ev), 0),
    };
  });
}
