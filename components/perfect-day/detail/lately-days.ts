import { timeMs } from "@/lib/perfect-day/status";
import type { TaskInstance } from "@/types/perfect-day.types";

/** How a day went for one task: on time, done late, missed, skipped, still open, or no such task that day. */
export type DayMark = "onTime" | "late" | "overdue" | "missed" | "skipped" | "open" | "none";

export interface LatelyDay {
  /** "YYYY-MM-DD". */
  iso: string;
  mark: DayMark;
  today: boolean;
}

/** The squares show this many days: today and the six before. */
export const LATELY_DAYS = 7;

/** The worse mark wins when a day holds more than one of the task: missed, late, open, skipped, on time. */
const SEVERITY: readonly DayMark[] = ["missed", "overdue", "late", "open", "skipped", "onTime", "none"];
const worse = (a: DayMark, b: DayMark): DayMark => (SEVERITY.indexOf(a) <= SEVERITY.indexOf(b) ? a : b);

/** Open past its late time is overdue today and missed on an earlier day; done after it is late. */
function markOf(task: TaskInstance, nowMs: number, today: boolean): DayMark {
  const late = timeMs(task.late_at);
  const pastLate = task.status === "open" && late !== null && nowMs >= late;
  const finished = task.status === "done" || task.status === "waiting_approval" || task.status === "rejected";
  const marks: Array<[boolean, DayMark]> = [
    [task.status === "missed", "missed"],
    [pastLate && !today, "missed"],
    [pastLate, "overdue"],
    [finished && task.was_late, "late"],
    [finished, "onTime"],
    [task.status === "skipped", "skipped"],
    [task.status === "open", "open"],
  ];
  return marks.find(([applies]) => applies)?.[1] ?? "none";
}

/** One entry per day, oldest first: the fetched tasks of the template, with today read from the task itself. */
export function buildLatelyDays(days: readonly string[], fetched: readonly TaskInstance[], current: TaskInstance, nowMs: number): LatelyDay[] {
  const today = days[days.length - 1];
  return days.map((iso) => {
    const isToday = iso === today;
    const own = fetched.filter((task) => task.business_date === iso && task.id !== current.id && task.status !== "cancelled");
    const tasks = isToday ? [...own, current] : own;
    return { iso, today: isToday, mark: tasks.reduce<DayMark>((mark, task) => worse(mark, markOf(task, nowMs, isToday)), "none") };
  });
}

/** Days before today on which the task ran, and how many of them it was late or missed. */
export function latelyTally(days: readonly LatelyDay[]): { ran: number; bad: number } {
  const before = days.filter((day) => !day.today && day.mark !== "none");
  return { ran: before.length, bad: before.filter((day) => day.mark === "late" || day.mark === "missed" || day.mark === "overdue").length };
}
