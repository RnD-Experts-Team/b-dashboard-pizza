import { isValidLocale } from "@/lib/i18n/config";
import type { Notification } from "@/types/notification.types";

/**
 * The Data service's Report Builder notifications (in-app, channel web). Exact
 * types, not a prefix: `report_` is too generic a family to claim wholesale.
 * All four open the run page (or the schedules tab) from `action_url`.
 */
export const REPORT_NOTIFICATION_TYPES: ReadonlySet<string> = new Set([
  "report_ready",
  "report_failed",
  "report_delivery_failed",
  "report_schedule_paused",
]);

export function isReportNotification(notification: Notification): boolean {
  return REPORT_NOTIFICATION_TYPES.has(notification.type);
}

/** The Perfect Day types: a task came due or went late, a report needs an OK, was approved or was turned down. */
const PERFECT_DAY_TYPES: ReadonlySet<string> = new Set(["task_due", "task_late", "task_approval", "task_approved", "task_rejected"]);

export function isPerfectDayNotification(type: string): boolean {
  return PERFECT_DAY_TYPES.has(type);
}

// A store number, "03795-00012": digits and a dash only. Accepts "03795-00012", rejects "../x".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B1%2C10%7D-%5Cd%7B1%2C10%7D%24&testString=03795-00012
const STORE_NUMBER_RE = /^\d{1,10}-\d{1,10}$/;
// The one page tab a notification may open: `approve` (To approve). Anything else is dropped.
const APPROVE_TAB = "approve";
// A task id: digits only. Accepts "42", rejects "4a".
// Tester: https://regex101.com/?flavor=javascript&regex=%5E%5Cd%7B1%2C12%7D%24&testString=42
const TASK_ID_RE = /^\d{1,12}$/;

/**
 * Where a Perfect Day notification goes: the Perfect Day page on that store and
 * task. `action_url` is `/dashboard/perfect-day?store={store}&task={id}`, or
 * `?tab=approve&task={id}` for a report waiting for the caller's OK; only those
 * values are read (validated), the path and origin are never followed.
 */
export function getPerfectDayNotificationHref(locale: string, notification: Notification): string {
  const base = `/${locale}/dashboard/perfect-day`;
  try {
    const url = new URL(notification.action_url ?? "", "http://x");
    const store = url.searchParams.get("store") ?? "";
    const task = url.searchParams.get("task") ?? "";
    const tab = url.searchParams.get("tab") ?? "";
    const query = new URLSearchParams();
    if (tab === APPROVE_TAB) query.set("tab", APPROVE_TAB);
    if (STORE_NUMBER_RE.test(store)) query.set("store", store);
    if (TASK_ID_RE.test(task)) query.set("task", task);
    const qs = query.toString();
    return qs ? `${base}?${qs}` : base;
  } catch {
    return base;
  }
}

const REPORT_BUILDER_PATH = /^\/dashboard\/report-builder(?:\/runs\/[^/]+)?\/?$/;

/**
 * Where a Report Builder notification goes. `action_url` is
 * `{dashboard}/dashboard/report-builder/runs/{ulid}` or
 * `{dashboard}/dashboard/report-builder?tab=schedules`, absolute — or, when the
 * backend's dashboard URL is unset, a bare `/dashboard/...` path with no
 * locale. Only the path and query are used (the origin is never followed, so a
 * foreign host cannot redirect the browser), the current locale is added when
 * the path has none, and anything that is not the report-builder list or a run
 * page falls back to the list.
 */
export function getReportNotificationHref(
  actionUrl: string | null | undefined,
  locale: string
): string {
  const fallback = `/${locale}/dashboard/report-builder`;
  if (!actionUrl) return fallback;
  try {
    const url = new URL(actionUrl, "http://x");
    const parts = url.pathname.split("/").filter(Boolean);
    const hasLocale = parts.length > 0 && isValidLocale(parts[0]);
    const pathLocale = hasLocale ? parts[0] : locale;
    const rest = `/${(hasLocale ? parts.slice(1) : parts).join("/")}`;
    if (!REPORT_BUILDER_PATH.test(rest)) return fallback;
    return `/${pathLocale}${rest}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

/** A positive whole id from a notification's data, or null. */
function positiveId(raw: unknown): number | null {
  const id =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d+$/.test(raw)
        ? Number(raw)
        : null;
  return id !== null && Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Where an Announcements notification (`announcement.*`) goes: the Announcements
 * page, scrolled to that announcement's post when the notification carries its
 * id (`data.announcement_id`, read by the page as `?announcement=`). A mention
 * in a comment (`announcement.comment.mention`) also carries `data.comment_id`:
 * the post's comments open on that comment (`&comment=`). A reply
 * (`announcement.comment.reply`, or a mention in a reply) also carries
 * `data.parent_id`: the comments open on the parent and its replies on the
 * reply (`&comment=PARENT&reply=ID`). A missing or malformed id opens the
 * plain page. Only ids (digits) ever reach the URL.
 */
export function getAnnouncementNotificationHref(locale: string, notification: Notification): string {
  const base = `/${locale}/dashboard/announcements`;
  const id = positiveId(notification.data?.announcement_id);
  if (id === null) return base;
  const comment = positiveId(notification.data?.comment_id);
  if (comment === null) return `${base}?announcement=${id}`;
  const parent = positiveId(notification.data?.parent_id);
  return parent !== null
    ? `${base}?announcement=${id}&comment=${parent}&reply=${comment}`
    : `${base}?announcement=${id}&comment=${comment}`;
}

/** The day a Calendar notification is about ("YYYY-MM-DD"): a `date` / `due_date` field, else the first ISO date in its text. */
function calendarNotificationDay(notification: Notification): string | null {
  const data = notification.data ?? {};
  for (const v of [data.date, data.due_date, data.due_on]) {
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  }
  // `calendar_assigned` says it in words: "… gave you a task, due 2026-11-19 17:00 UTC."
  return /\b(\d{4}-\d{2}-\d{2})\b/.exec(notification.body ?? "")?.[1] ?? null;
}

/**
 * Where a Calendar notification (`calendar_*`) takes you:
 * - `calendar_reminder` made from an event's card carries that event's page as
 *   `action_url` (`/dashboard/...`): followed, as long as it is an in-app
 *   dashboard path — never a URL taken from the notification;
 * - anything else — `calendar_assigned` ("New task: …" / "New event: …" for a
 *   "Chosen people" item, FRONTEND_CALENDAR_CHANGES 2026-11-18, whose
 *   `action_url` `/toolbox/calendar/{id}` is a Toolbox page, not ours), or a
 *   reminder with no page — opens the Calendar, on the item's day when the
 *   notification names one (the page ignores a `?date=` it can't read).
 */
export function getCalendarNotificationHref(locale: string, notification: Notification): string {
  const url = notification.action_url ?? "";
  if (/^\/dashboard(\/[\w%.~-]*)*(\?[^#\s]*)?$/.test(url)) return `/${locale}${url}`;
  const day = calendarNotificationDay(notification);
  return `/${locale}/dashboard/calendar${day ? `?date=${day}` : ""}`;
}

/**
 * Map a notification to the dashboard page segment it belongs to, e.g.
 * "hiring-request" for `/{locale}/dashboard/hiring-request`. Mirrors the
 * routing branches in notification-item.tsx's handleClick — single source
 * of truth so the sidebar dot and click-routing never disagree.
 *
 * Only explicitly-recognized types return a segment. A type with no branch
 * here returns null on purpose — an uncoded type must never guess a sidebar
 * page (or a click target) from action_url; it should just display safely
 * until someone adds an explicit branch for it.
 */
export function getNotificationPageSegment(notification: Notification): string | null {
  const { type } = notification;
  if (type.startsWith("announcement")) return "announcements";
  // task_due / task_late / task_approval / task_approved / task_rejected (Perfect Day) open the Perfect Day page on that task.
  if (isPerfectDayNotification(type)) return "perfect-day";
  if (
    type.startsWith("hiring_request") ||
    type.startsWith("shirt_milestone") ||
    type.startsWith("separation_request")
  ) {
    return "hiring-request";
  }
  if (type.startsWith("employee_promoted")) return "employees";
  // cleaning_task_created / cleaning_task_completed / cleaning_evaluation_ready
  // all deep-link into the Cleaning Chart tabs rather than a dedicated page.
  if (type.startsWith("cleaning_")) return "cleaning-chart";
  // break_milestone_reached / break_allowance_exceeded open the Breaks day view.
  if (type.startsWith("break_")) return "break-logger";
  // ticket_created / _responded / _fixed / _closed / _reopened /
  // _status_changed / _participant_added all open the ticket page.
  if (type.startsWith("ticket_")) return "tickets";
  // maintenance_ticket_created / _updated open the maintenance ticket.
  if (type.startsWith("maintenance_")) return "maintenance-tickets";
  // calendar_reminder (a Calendar reminder coming due) and calendar_assigned (a "Chosen
  // people" task or event given to you) belong to the Calendar page.
  if (type.startsWith("calendar_")) return "calendar";
  // report_ready / _failed / _delivery_failed / _schedule_paused open the run
  // page (or the schedules tab) of the Report Builder.
  if (REPORT_NOTIFICATION_TYPES.has(type)) return "report-builder";
  // course_assigned / course_due_soon / course_overdue open the learner's course page.
  if (type.startsWith("course_")) return "courses";
  return null;
}

/**
 * Where a Courses notification (`course_assigned`, `course_due_soon`,
 * `course_overdue`) takes you: the learner's page for that course.
 *
 * ToolboxPizza sends `action_url` `/toolbox/courses/{courseId}` (the prefix is
 * its own setting, `TOOLBOX_COURSES_ACTION_URL`) — a page of another app, never
 * followed. Only the course id is used: a numeric `data.course_id` first, else the
 * id read from that path. With neither, the list of the person's courses.
 */
export function getCourseNotificationHref(locale: string, notification: Notification): string {
  const fromData = Number(notification.data?.course_id);
  let courseId = Number.isInteger(fromData) && fromData > 0 ? fromData : NaN;
  if (!Number.isFinite(courseId)) {
    const match = /\/courses\/(\d{1,12})(?:[/?#]|$)/.exec(notification.action_url ?? "");
    courseId = match ? Number(match[1]) : NaN;
  }
  return Number.isFinite(courseId)
    ? `/${locale}/dashboard/courses/${courseId}`
    : `/${locale}/dashboard/courses`;
}
