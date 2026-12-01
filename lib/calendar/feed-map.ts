import { addDays, fromKey, isDayKey, MINUTE } from "./dates";
import type { FeedEvent, FeedSource } from "./feed-types";
import { isScope } from "./toolbox-write";
import { EVENT_STATUSES, HIDDEN_CATEGORIES, type CalendarEvent, type CategoryKey, type EventStatus } from "./types";

/**
 * Feed event (wire shape) → `CalendarEvent` (what the views draw). Pure.
 *
 * The feed's own `type` decides the category. A type that isn't listed here
 * is dropped, as the guide asks ("ignore what you don't know"): new types can
 * appear at any time, and only show once someone maps them. The list includes
 * contract types that aren't built yet (`manager_coverage`, `entry_due`, …), so
 * they light up as soon as a source ships them.
 */
const CATEGORY_BY_TYPE: Readonly<Record<string, CategoryKey>> = {
  // Operations (layer: people)
  shift_day: "shift",
  shift: "shift",
  actual_shift: "shift",
  time_off: "shift",
  manager_coverage: "shift",
  // AuditApp (layers: cleaning, dough)
  cleaning_day_summary: "cleaning",
  cleaning_period_summary: "cleaning",
  cleaning_task: "cleaning",
  cleaning_evaluation: "cleaning",
  dough_plan: "dough",
  dough_judgement: "dough",
  // Data (layers: data, sales, company)
  entry_day_summary: "data",
  entry_due: "data",
  daily_sales: "sales",
  weekly_goal: "meeting",
  // Maintenance
  tech_visit: "maintenance",
  ticket_opened: "maintenance",
  // Inventory
  inventory_count: "inventory",
  // Hiring (layer: hr)
  birthday: "birthday",
  last_working_day: "milestone",
  hiring_need: "milestone",
  // Notifications + Toolbox (layer: company)
  announcement: "meeting",
  calendar_event: "meeting",
  // Toolbox (layers: tasks, mine)
  task: "tasks",
  reminder: "reminders",
};

/** One event per store per day (or period) that rolls up many items. */
const SUMMARY_TYPES = new Set(["shift_day", "cleaning_day_summary", "cleaning_period_summary", "entry_day_summary"]);

const isStatus = (s: unknown): s is EventStatus => (EVENT_STATUSES as readonly unknown[]).includes(s);

/**
 * The names of an event's own Type that mean one of the types we already have (compared ignoring
 * case, spaces, "_" and "-"): the twelve standard types (`DEFAULT_TYPES`, which the server holds by
 * default) plus a few spellings people type. "Tasks" and "My reminders" are standard types too since
 * 2026-12-01: an EVENT labelled that way files under that chip (a real task or reminder is never
 * affected — only `calendar_event` goes through here).
 */
const TYPE_ALIASES: Readonly<Record<string, CategoryKey>> = {
  tasks: "tasks",
  task: "tasks",
  "my reminders": "reminders",
  reminders: "reminders",
  reminder: "reminders",
  maintenance: "maintenance",
  staff: "shift",
  shift: "shift",
  shifts: "shift",
  cleaning: "cleaning",
  dough: "dough",
  data: "data",
  "data entry": "data",
  inventory: "inventory",
  sales: "sales",
  birthday: "birthday",
  birthdays: "birthday",
  team: "milestone",
  milestone: "milestone",
  milestones: "milestone",
  meeting: "meeting",
  meetings: "meeting",
  company: "meeting",
};

/**
 * Where an event with its own Type goes (the "Type" a super admin types in "Add to the calendar",
 * `extra.category`; user-requested 2026-11-30): a name that is one of our types (Cleaning, Meeting…)
 * files it there; any NEW name files it under "other", labelled with what they typed. No Type → null:
 * the event keeps its usual place.
 */
export function customTypeOf(raw: unknown): { category: CategoryKey; label: string | null } | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const known = TYPE_ALIASES[raw.normalize("NFKC").toLowerCase().replace(/[\s_-]+/g, " ").trim()];
  return known ? { category: known, label: null } : { category: "other", label: humanize(raw.trim()) };
}

/** "deep_clean" → "Deep clean". */
function humanize(value: string): string {
  const s = value.replace(/[_-]+/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface FeedMapContext {
  /** store_number → display name (the user's store list). */
  storeNames: ReadonlyMap<string, string>;
  /** Wall clock, for events that are still running. */
  now: number;
}

/**
 * Times in the calendar's convention (local wall-clock `Date`s, all-day `end`
 * = the midnight after the last day — see `types.ts`).
 *
 * All-day: the feed's `date`/`date_end` ARE the days, so they are used as-is,
 * never shifted by a time zone. Timed: `start`/`end` are UTC instants, shown in
 * the viewer's local time. A timed event with no `end` (still on the clock, a
 * visit with only a start) gets a stand-in end and `openEnded`: an hour after
 * the start, or — while it is still running — just past now.
 */
function times(ev: FeedEvent, now: number) {
  if (ev.all_day || !ev.start) {
    if (!isDayKey(ev.date)) return null;
    const first = fromKey(ev.date);
    const last = isDayKey(ev.date_end) ? fromKey(ev.date_end) : first;
    return { start: first, end: addDays(last < first ? first : last, 1), allDay: true, openEnded: false };
  }
  const start = new Date(ev.start);
  if (Number.isNaN(+start)) return null;
  const end = ev.end ? new Date(ev.end) : null;
  if (end && !Number.isNaN(+end) && +end > +start) return { start, end, allDay: false, openEnded: false };
  const running = ev.status === "in_progress";
  const stand = Math.max(+start + 60 * MINUTE, running ? now + 15 * MINUTE : 0);
  return { start, end: new Date(stand), allDay: false, openEnded: !ev.end };
}

/** `created_by` when the feed sends it (top level, or in `extra`): a user id, as a string. */
function createdByOf(ev: FeedEvent, extra: Record<string, unknown> | undefined): string | undefined {
  const v = ev.created_by ?? extra?.created_by;
  return typeof v === "number" || (typeof v === "string" && v.trim()) ? String(v) : undefined;
}

export function toCalendarEvent(ev: FeedEvent, origin: FeedSource, ctx: FeedMapContext): CalendarEvent | null {
  const base = CATEGORY_BY_TYPE[ev.type];
  if (!base || typeof ev.id !== "string") return null;
  const t = times(ev, ctx.now);
  if (!t) return null;

  const status = isStatus(ev.status) ? ev.status : undefined;
  const needsAction = status === "overdue" || status === "missed";
  const extra = ev.extra && typeof ev.extra === "object" ? ev.extra : undefined;
  const companyWide = ev.store == null;
  const code = ev.store ?? "";

  // A Toolbox event may carry its own Type ("Inspection"): a new one is filed under "Other" and shown
  // by that name (like a user event's `typeLabel`); one of our own names files it there.
  const custom = ev.type === "calendar_event" ? customTypeOf(extra?.category) : null;
  const category: CategoryKey = custom?.category ?? base;
  // A category switched off for now (`HIDDEN_CATEGORIES`) never reaches any view, the Today panel or the badge.
  if (HIDDEN_CATEGORIES.includes(category)) return null;

  // People that are dashboard users (not employees/technicians), keeping their ids and roles.
  const users = (ev.people ?? []).flatMap((p) =>
    p?.kind === "user" && p.id != null && typeof p.name === "string"
      ? [{ id: String(p.id), name: p.name, ...(typeof p.role === "string" && p.role ? { role: p.role } : {}) }]
      : [],
  );
  const scope = isScope(extra?.scope) ? extra.scope : undefined;

  return {
    id: ev.id,
    category,
    title: ev.title || humanize(ev.type),
    start: t.start,
    end: t.end,
    allDay: t.allDay,
    openEnded: t.openEnded || undefined,
    store: { code, name: companyWide ? "" : (ctx.storeNames.get(code) ?? code) },
    companyWide: companyWide || undefined,
    people: (ev.people ?? []).map((p) => p?.name).filter((n): n is string => typeof n === "string" && n.length > 0),
    status,
    // Roll-ups and "already handled" items fill lanes last and add no dots,
    // so the day's dots point at what still needs someone (CALENDAR-EVENT-PRIORITY.md).
    // A summary stops being routine the moment it carries an overdue/missed item.
    routine: ev.type === "daily_sales" || status === "done" || (SUMMARY_TYPES.has(ev.type) && !needsAction) || undefined,
    typeLabel: custom?.label ?? undefined,
    scope,
    users: users.length ? users : undefined,
    assignee: scope === "people" ? assigneeOf(ev.id, users) : undefined,
    createdBy: createdByOf(ev, extra),
    source: "system",
    origin,
    feedType: ev.type,
    layer: typeof ev.layer === "string" ? ev.layer : undefined,
    link: typeof ev.link === "string" ? ev.link : undefined,
    counts: ev.counts ?? undefined,
    extra,
  };
}

/**
 * Who a "Chosen people" copy is for: the person named with role "assignee", else the
 * user in the id (`toolbox:task:19:user:900002`), named from the people list when it
 * is there. A plain event for chosen people is ONE item with no assignee.
 */
function assigneeOf(id: string, users: readonly { id: string; name: string; role?: string }[]): { id: string; name: string } | undefined {
  const named = users.find((u) => u.role === "assignee");
  if (named) return { id: named.id, name: named.name };
  const parts = id.split(":");
  const userId = parts[3] === "user" ? parts[4] : undefined;
  if (!userId) return undefined;
  return { id: userId, name: users.find((u) => u.id === userId)?.name ?? "" };
}

export function isSummaryEvent(ev: CalendarEvent): boolean {
  return !!ev.feedType && SUMMARY_TYPES.has(ev.feedType);
}
