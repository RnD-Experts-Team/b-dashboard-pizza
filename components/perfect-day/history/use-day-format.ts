"use client";

import { useMemo } from "react";
import { useLocale } from "next-intl";
import { localDateOf } from "@/lib/perfect-day/history";

export interface DayFormat {
  /** "Tuesday" */
  weekday: (iso: string) => string;
  /** "Tue" */
  weekdayShort: (iso: string) => string;
  /** "Dec 15" */
  monthDay: (iso: string) => string;
  /** "15" */
  dayNumber: (iso: string) => string;
}

/** Day names in the user's language, with Latin digits so numbers read alike everywhere. */
export function useDayFormat(): DayFormat {
  const locale = `${useLocale()}-u-nu-latn`;
  return useMemo(() => {
    const long = new Intl.DateTimeFormat(locale, { weekday: "long" });
    const short = new Intl.DateTimeFormat(locale, { weekday: "short" });
    const monthDay = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    const day = new Intl.DateTimeFormat(locale, { day: "numeric" });
    return {
      weekday: (iso) => long.format(localDateOf(iso)),
      weekdayShort: (iso) => short.format(localDateOf(iso)),
      monthDay: (iso) => monthDay.format(localDateOf(iso)),
      dayNumber: (iso) => day.format(localDateOf(iso)),
    };
  }, [locale]);
}
