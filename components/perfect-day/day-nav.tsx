"use client";

import { useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { addDaysIso, todayIso } from "@/lib/dough-sauce/dates";

const FIRST_YEAR = 2020;
const YEARS_AHEAD = 2;
/** A date part ("07") is padded to this many digits. */
const DATE_PART_WIDTH = 2;
/** The days next to today that get a name instead of a date: [offset in days, text key]. */
const RELATIVE_DAYS = [
  [0, "today"],
  [-1, "yesterday"],
  [1, "tomorrow"],
] as const;

/** "YYYY-MM-DD" as a local Date (never `new Date(iso)`, which reads UTC). */
function localDate(iso: string): Date {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toIso(date: Date): string {
  const pad = (n: number): string => String(n).padStart(DATE_PART_WIDTH, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

interface DayNavProps {
  /** The day shown, YYYY-MM-DD. */
  value: string;
  /** True when the page follows the store's own today (no `?date=`). */
  followsToday: boolean;
  /** `null` goes back to the store's today. */
  onChange: (iso: string | null) => void;
}

/** ‹ Today · Mon, Dec 7 ›: the label opens the calendar; the arrows step one day. */
export function DayNav({ value, followsToday, onChange }: DayNavProps) {
  const t = useTranslations("perfectDay.day");
  const locale = useLocale();
  const [open, setOpen] = useState(false);

  const label = useMemo(() => {
    const date = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(localDate(value));
    const today = followsToday ? value : todayIso();
    const relativeKey = RELATIVE_DAYS.find(([offset]) => value === addDaysIso(today, offset))?.[1];
    return relativeKey ? `${t(relativeKey)} · ${date}` : date;
  }, [value, followsToday, locale, t]);

  const step = (days: number) => onChange(addDaysIso(value, days));

  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={t("label")}>
      <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => step(-1)} aria-label={t("previous")}>
        <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden="true" />
      </Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-xs font-medium tabular-nums" aria-label={t("pick")}>
            <CalendarDays className="size-3.5 text-muted-foreground" aria-hidden="true" />
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar
            mode="single"
            selected={localDate(value)}
            defaultMonth={localDate(value)}
            onSelect={(date) => {
              if (!date) return;
              onChange(toIso(date));
              setOpen(false);
            }}
            captionLayout="dropdown"
            fromYear={FIRST_YEAR}
            toYear={new Date().getFullYear() + YEARS_AHEAD}
            initialFocus
          />
          {!(followsToday || value === todayIso()) && (
            <div className="border-t p-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 w-full text-xs"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                {t("backToToday")}
              </Button>
            </div>
          )}
        </PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => step(1)} aria-label={t("next")}>
        <ChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
      </Button>
    </div>
  );
}
