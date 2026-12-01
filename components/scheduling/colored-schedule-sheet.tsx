"use client";

import { forwardRef } from "react";
import type { ScheduleEmployee, Shift, WeekInfo } from "@/types/scheduling.types";

/**
 * The colored employee schedule — a timetable made for the staff noticeboard,
 * never shown on screen. The page renders it off-screen only while capturing it
 * as a PNG.
 *
 * Built for reading from a distance: a light grey page, a white table with a
 * clear line around every cell, large names and times, and one shift color
 * throughout. Every row looks the same — no striping — so nothing reads as
 * more important than anything else. It carries only what staff need: who
 * works when. No hours, totals, labels, notes, drafts, leave or markers.
 *
 * Its colors are fixed print colors, not theme tokens, so the image looks the
 * same whatever theme the manager is using.
 */

/** "8 AM", "8:30 AM", "12 PM" — shorter than the grid's "8:00 AM" for big type. */
function compactTime(time: string): string {
  const [hStr, m] = time.split(":");
  const h = Number(hStr);
  const suffix = h >= 12 && h < 24 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === "00" ? `${h12} ${suffix}` : `${h12}:${m} ${suffix}`;
}

/** The fixed width the image is laid out at. */
export const COLORED_SHEET_WIDTH = 1400;

/**
 * Fixed print palette. Neutrals carry a slight blue tint toward the shift
 * color, so the page reads as one considered surface instead of white boxes on
 * grey; the shift blocks share the header's navy, so the table reads as one set.
 */
const INK = {
  page: "#DCE2EB", // page ground
  surface: "#EEF1F6", // day cells
  nameCol: "#E3E8EF", // employee column
  line: "#B9C3D1", // every grid line
  header: "#1B2537", // header row and week chip
  headerLine: "#334158",
  text: "#111827",
  muted: "#5B6678",
  shift: "#1B2537", // shift block — the same navy as the header row
} as const;

export const ColoredScheduleSheet = forwardRef<
  HTMLDivElement,
  {
    storeName: string;
    week: WeekInfo;
    employees: ScheduleEmployee[];
    shifts: Shift[];
  }
>(function ColoredScheduleSheet({ storeName, week, employees, shifts }, ref) {
  const byCell = new Map<string, Shift[]>();
  for (const s of shifts) {
    const key = `${s.employeeId}-${s.dayIndex}`;
    byCell.set(key, [...(byCell.get(key) ?? []), s]);
  }
  for (const list of byCell.values()) {
    list.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  const cell = { border: `1px solid ${INK.line}` };
  const headCell = { border: `1px solid ${INK.headerLine}` };

  return (
    <div
      ref={ref}
      style={{ width: COLORED_SHEET_WIDTH, background: INK.page, color: INK.text }}
      className="px-10 py-9"
    >
      {/* Header: where, and which week */}
      <div className="mb-6 flex items-center justify-between gap-6">
        <div>
          <p className="font-heading text-4xl font-bold leading-none tracking-tight">
            {storeName}
          </p>
          <p
            className="mt-2 text-base font-semibold uppercase tracking-[0.18em]"
            style={{ color: INK.muted }}
          >
            Weekly schedule
          </p>
        </div>
        <p
          className="rounded-full px-6 py-2.5 text-xl font-semibold tabular-nums text-white"
          style={{ background: INK.header }}
        >
          {week.label}
        </p>
      </div>

      <div
        className="overflow-hidden rounded-xl"
        style={{ border: `2px solid ${INK.header}`, background: INK.surface }}
      >
        <table className="w-full table-fixed border-collapse">
          <colgroup>
            <col style={{ width: 240 }} />
            {week.dayNamesShort.map((d) => (
              <col key={d} />
            ))}
          </colgroup>
          <thead>
            <tr style={{ background: INK.header, color: "#FFFFFF" }}>
              <th
                style={headCell}
                className="px-5 py-3.5 text-left text-sm font-semibold uppercase tracking-[0.14em]"
              >
                Employee
              </th>
              {week.dayNamesShort.map((d, i) => (
                <th key={d} style={headCell} className="px-2 py-3 text-center">
                  <span className="block text-xs font-semibold uppercase tracking-[0.16em] opacity-70">
                    {d}
                  </span>
                  <span className="block text-2xl font-bold leading-tight tabular-nums">
                    {week.dayDates[i] ?? ""}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {employees.map((emp) => (
              <tr key={emp.id}>
                <td
                  style={{ ...cell, background: INK.nameCol }}
                  className="px-5 py-3.5 align-middle"
                >
                  <span className="block truncate text-lg font-bold leading-tight">
                    {emp.name}
                  </span>
                  {emp.role && (
                    <span
                      className="mt-0.5 block truncate text-sm font-medium"
                      style={{ color: INK.muted }}
                    >
                      {emp.role}
                    </span>
                  )}
                </td>
                {week.dayNamesShort.map((d, day) => {
                  const shiftsHere = byCell.get(`${emp.id}-${day}`) ?? [];
                  return (
                    <td key={d} style={cell} className="px-2 py-2.5 align-middle">
                      {/* A day off stays empty: the absence of a block says it. */}
                      {shiftsHere.length > 0 && (
                        <div className="flex flex-col gap-1.5">
                          {shiftsHere.map((s) => (
                            <span
                              key={s.id}
                              className="block rounded-md px-2 py-2.5 text-center text-base font-bold leading-tight tabular-nums text-white"
                              style={{ background: INK.shift }}
                            >
                              {compactTime(s.startTime)} – {compactTime(s.endTime)}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});
