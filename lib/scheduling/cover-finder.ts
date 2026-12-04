/**
 * "Who can cover?" — who is free on a day between two times.
 *
 * Built for the moment somebody doesn't show up: the manager picks the day and
 * the hours that need covering, and gets everyone sorted into four groups.
 *
 *   free       not scheduled at any moment of the window, no leave, no block —
 *              lowest weekly hours first, so the suggestion doesn't push
 *              someone into overtime
 *   working    already has a shift that overlaps the window
 *   off        on leave that day, or marked unavailable then
 *   notSetUp   can't be scheduled yet
 *
 * "Scheduled" is what the planned grid shows: saved shifts plus unsaved drafts,
 * minus staged moves — the caller passes that list. Times are compared on a
 * three-day axis, so an overnight shift from the day before that runs into the
 * window counts, and so does a window that itself runs past midnight.
 *
 * Pure; advisory like every other availability check on this page.
 */

import type {
  AvailabilityRule,
  ScheduleEmployee,
  TimeOffEntry,
} from "@/types/scheduling.types";
import { formatTime } from "./constants";
import { blockReasonFor } from "./shift-drag";

export interface CoverShift {
  employeeId: string;
  dayIndex: number;
  startTime: string;
  endTime: string;
  /** Length in minutes, for the weekly hours. */
  minutes: number;
}

export interface CoverCandidate {
  employee: ScheduleEmployee;
  weekHours: number;
  /** Within NEAR_OVERTIME_HOURS of the overtime threshold already. */
  nearOvertime: boolean;
  /** One line of context: their shifts that day, the clash, or the reason. */
  note: string;
}

export interface CoverResult {
  free: CoverCandidate[];
  working: CoverCandidate[];
  off: CoverCandidate[];
  notSetUp: CoverCandidate[];
}

/** How close to the threshold counts as "near overtime". */
export const NEAR_OVERTIME_HOURS = 4;

function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** A range on its own day, an end at or before the start meaning overnight. */
function span(start: string, end: string): [number, number] {
  const s = toMinutes(start);
  let e = toMinutes(end);
  if (e <= s) e += 1440;
  return [s, e];
}

const range = (s: CoverShift) => `${formatTime(s.startTime)} – ${formatTime(s.endTime)}`;

export function findCover({
  employees,
  shifts,
  availability,
  timeOff,
  dayIndex,
  from,
  to,
  overtimeThreshold,
}: {
  employees: ScheduleEmployee[];
  shifts: CoverShift[];
  availability: AvailabilityRule[];
  timeOff: TimeOffEntry[];
  dayIndex: number;
  from: string;
  to: string;
  overtimeThreshold: number;
}): CoverResult {
  const [ws, we] = span(from, to);
  const result: CoverResult = { free: [], working: [], off: [], notSetUp: [] };

  const hours: Record<string, number> = {};
  for (const s of shifts) {
    hours[s.employeeId] = (hours[s.employeeId] ?? 0) + s.minutes / 60;
  }

  for (const employee of employees) {
    const mine = shifts.filter((s) => s.employeeId === employee.id);
    const weekHours = hours[employee.id] ?? 0;
    const candidate = (note: string): CoverCandidate => ({
      employee,
      weekHours,
      nearOvertime: weekHours >= overtimeThreshold - NEAR_OVERTIME_HOURS,
      note,
    });

    if (!employee.synced) {
      result.notSetUp.push(candidate("Still being set up — can't be scheduled yet"));
      continue;
    }

    // Shifts of the day before, the day and the day after, placed on one axis
    // where the chosen day runs from 0 to 1440.
    const clash = mine.find((s) => {
      const offset = (s.dayIndex - dayIndex) * 1440;
      if (Math.abs(s.dayIndex - dayIndex) > 1) return false;
      const [ss, se] = span(s.startTime, s.endTime);
      return ss + offset < we && ws < se + offset;
    });
    if (clash) {
      const when = clash.dayIndex === dayIndex ? "" : clash.dayIndex < dayIndex ? " (from the day before)" : " (the next day)";
      result.working.push(candidate(`Working ${range(clash)}${when}`));
      continue;
    }

    const blocked = blockReasonFor(employee, dayIndex, from, to, availability, timeOff);
    if (blocked) {
      result.off.push(candidate(blocked));
      continue;
    }

    const today = mine
      .filter((s) => s.dayIndex === dayIndex)
      .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime));
    result.free.push(
      candidate(today.length ? `Also works ${today.map(range).join(", ")}` : "Off all day"),
    );
  }

  result.free.sort((a, b) => a.weekHours - b.weekHours);
  return result;
}
