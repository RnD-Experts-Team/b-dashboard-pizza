"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, User, UserSearch } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/scheduling/constants";
import { todayIndexIn } from "@/lib/scheduling/week";
import {
  findCover,
  type CoverCandidate,
  type CoverShift,
} from "@/lib/scheduling/cover-finder";
import type {
  AvailabilityRule,
  ScheduleEmployee,
  TimeOffEntry,
  WeekInfo,
} from "@/types/scheduling.types";

/**
 * "Who can cover?" — pick a day and the hours that need covering, see who is
 * free then. Built for the moment someone doesn't come in.
 *
 * View only: the manager adds the shift in the grid as usual. Everything comes
 * from the week already loaded (what the planned grid shows, drafts included),
 * so it needs no request and answers instantly.
 */

const pad = (n: number) => String(n).padStart(2, "0");

/** The next full hour, and four hours after it. */
function defaultWindow(): { from: string; to: string } {
  const h = (new Date().getHours() + 1) % 24;
  return { from: `${pad(h)}:00`, to: `${pad((h + 4) % 24)}:00` };
}

const SECTIONS = [
  { key: "free", title: "Free", empty: "Nobody is free then." },
  { key: "working", title: "Working then" },
  { key: "off", title: "Off or unavailable" },
  { key: "notSetUp", title: "Not set up yet" },
] as const;

function CandidateRow({
  c,
  muted,
}: {
  c: CoverCandidate;
  muted?: boolean;
}) {
  return (
    <li
      className={cn(
        "flex items-start gap-2.5 rounded-md border bg-card px-2.5 py-2",
        muted && "opacity-70",
      )}
    >
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <User className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-sm font-medium">{c.employee.name}</span>
          {c.nearOvertime && (
            <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
              Near overtime
            </span>
          )}
        </div>
        <p className="truncate text-[11px] text-muted-foreground">
          {[c.employee.role, c.note].filter(Boolean).join(" · ")}
        </p>
      </div>
      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
        {c.weekHours.toFixed(1)}h
        <span className="hidden sm:inline"> this week</span>
      </span>
    </li>
  );
}

export function CoverFinderDialog({
  open,
  onOpenChange,
  week,
  employees,
  shifts,
  availability,
  timeOff,
  overtimeThreshold,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  week: WeekInfo;
  employees: ScheduleEmployee[];
  /** What the planned grid shows: saved shifts + drafts, minus staged moves. */
  shifts: CoverShift[];
  availability: AvailabilityRule[];
  timeOff: TimeOffEntry[];
  overtimeThreshold: number;
}) {
  const [dayIndex, setDayIndex] = useState(0);
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("13:00");
  const [query, setQuery] = useState("");

  // Fresh defaults every time it opens: today if it's in this week, the next hour.
  useEffect(() => {
    if (!open) return;
    const today = todayIndexIn(week);
    setDayIndex(today >= 0 ? today : 0);
    const w = defaultWindow();
    setFrom(w.from);
    setTo(w.to);
    setQuery("");
  }, [open, week]);

  const result = useMemo(
    () =>
      from && to
        ? findCover({
            employees,
            shifts,
            availability,
            timeOff,
            dayIndex,
            from,
            to,
            overtimeThreshold,
          })
        : null,
    [employees, shifts, availability, timeOff, dayIndex, from, to, overtimeThreshold],
  );

  const q = query.trim().toLowerCase();
  const filter = (list: CoverCandidate[]) =>
    q
      ? list.filter(
          (c) =>
            c.employee.name.toLowerCase().includes(q) ||
            c.employee.role.toLowerCase().includes(q),
        )
      : list;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="space-y-1 border-b px-4 pb-3 pt-4 sm:px-5">
          <DialogTitle className="flex items-center gap-2">
            <UserSearch className="h-4 w-4 text-muted-foreground" />
            Who can cover?
          </DialogTitle>
          <DialogDescription>
            Pick the day and the hours to cover. Free people with the fewest hours this
            week come first.
          </DialogDescription>
        </DialogHeader>

        {/* Controls — wrap onto two lines on a phone */}
        <div className="grid grid-cols-2 gap-2 border-b px-4 py-3 sm:grid-cols-[1fr_auto_auto] sm:px-5">
          <div className="col-span-2 space-y-1 sm:col-span-1">
            <Label htmlFor="cover-day" className="text-xs">
              Day
            </Label>
            <Select
              value={String(dayIndex)}
              onValueChange={(v) => setDayIndex(Number(v))}
            >
              <SelectTrigger id="cover-day" className="h-8 w-full text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {week.dayNames.map((name, i) => (
                  <SelectItem key={name} value={String(i)}>
                    {name} {week.dayDates[i] ?? ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="cover-from" className="text-xs">
              From
            </Label>
            <Input
              id="cover-from"
              type="time"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-8 w-full text-sm sm:w-32"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cover-to" className="text-xs">
              To
            </Label>
            <Input
              id="cover-to"
              type="time"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-8 w-full text-sm sm:w-32"
            />
          </div>
          <div className="relative col-span-2 sm:col-span-3">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or role..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 ps-8 text-sm"
            />
          </div>
        </div>

        {/* The list is the only part that scrolls */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3 sm:px-5">
          {!result ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Pick a start and an end time.
            </p>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                {week.dayNames[dayIndex]} {week.dayDates[dayIndex] ?? ""},{" "}
                {formatTime(from)} – {formatTime(to)}
              </p>
              {SECTIONS.map((section) => {
                const list = filter(result[section.key]);
                if (list.length === 0 && section.key !== "free") return null;
                return (
                  <section key={section.key} className="space-y-1.5">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {section.title}
                      <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums">
                        {list.length}
                      </span>
                    </h4>
                    {list.length === 0 ? (
                      <p className="rounded-md border border-dashed px-3 py-3 text-center text-xs text-muted-foreground">
                        {q ? "Nobody matches the search." : "Nobody is free then."}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {list.map((c) => (
                          <CandidateRow
                            key={c.employee.id}
                            c={c}
                            muted={section.key !== "free"}
                          />
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </>
          )}
        </div>

        <DialogFooter className="border-t px-4 py-3 sm:px-5">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
