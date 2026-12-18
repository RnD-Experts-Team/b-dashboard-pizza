"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { GuideMoment, MarkKind, SpanKind, TimelineLine, TimelineMark } from "./times-guide-data";

/**
 * One timeline of the "How times work" guide: a bar with shows / due / late / missed marks, the store
 * clock's ticks under it and, where the example has them, Damascus ticks under those.
 *
 * RTL: the whole drawing is `dir="ltr"` (time runs left to right on every locale, like a clock face),
 * while each label sets `dir="auto"` so Arabic words still read right to left inside their own box.
 * The drawing is `aria-hidden`: the example's Result sentence is its text equivalent.
 */

const HOURS_IN_DAY = 24;
const HOURS_IN_HALF_DAY = 12;
const MINUTE_DIGITS = 2;
/** A mark closer than this to an end has its label start (left end) or end (right end) at the mark, so it is never clipped. */
const EDGE_START_PERCENT = 10;
const EDGE_END_PERCENT = 90;

type Translate = (key: string, values?: Record<string, string | number>) => string;
type LabelAlign = "start" | "center" | "end";

const LABEL_ALIGN: Record<LabelAlign, string> = {
  start: "self-start",
  center: "self-center",
  end: "self-end",
};

const MARK_TEXT: Record<MarkKind, string> = {
  shows: "text-sky-700 dark:text-sky-300",
  due: "text-amber-700 dark:text-amber-300",
  late: "text-rose-700 dark:text-rose-300",
  missed: "text-muted-foreground",
  event: "text-violet-700 dark:text-violet-300",
};

const MARK_LINE: Record<MarkKind, string> = {
  shows: "bg-sky-600 dark:bg-sky-400",
  due: "bg-amber-600 dark:bg-amber-400",
  late: "bg-rose-600 dark:bg-rose-400",
  missed: "bg-muted-foreground",
  event: "bg-violet-600 dark:bg-violet-400",
};

const SPAN_FILL: Record<SpanKind, string> = {
  shows: "bg-sky-300 dark:bg-sky-500/50",
  due: "bg-amber-300 dark:bg-amber-500/50",
  late: "bg-rose-300 dark:bg-rose-500/50",
};

function alignOf(percent: number): LabelAlign {
  if (percent < EDGE_START_PERCENT) return "start";
  if (percent > EDGE_END_PERCENT) return "end";
  return "center";
}

/** "7 PM", "2:30 PM", or with a weekday "Sat 7 PM"; the words and the AM/PM come from the locale. */
function formatMoment(moment: GuideMoment, t: Translate): string {
  const hour = moment.hour % HOURS_IN_DAY;
  const hour12 = hour % HOURS_IN_HALF_DAY || HOURS_IN_HALF_DAY;
  const minutes = String(moment.minute).padStart(MINUTE_DIGITS, "0");
  const hourText = moment.minute === 0 ? String(hour12) : `${hour12}:${minutes}`;
  const period = t(hour < HOURS_IN_HALF_DAY ? "clock.am" : "clock.pm");
  const time = t("clock.time", { hour: hourText, period });
  return moment.day ? t("clock.dayTime", { day: t(`days.${moment.day}`), time }) : time;
}

function Mark({ mark, t }: { mark: TimelineMark; t: Translate }) {
  return (
    <div
      className={cn(
        "absolute flex w-0.5 -translate-x-1/2",
        mark.above ? "top-[2px] flex-col-reverse" : "top-[44px] flex-col",
      )}
      style={{ left: `${mark.percent}%` }}
    >
      <div className={cn("h-[18px] w-0.5", MARK_LINE[mark.kind])} />
      <div
        dir="auto"
        className={cn(
          "w-max text-[11px] leading-[14px] font-semibold whitespace-nowrap",
          LABEL_ALIGN[alignOf(mark.percent)],
          MARK_TEXT[mark.kind],
        )}
      >
        {t(`marks.${mark.kind}`, { time: formatMoment(mark.at, t) })}
      </div>
    </div>
  );
}

function TickRow({ ticks, className, t }: { ticks: GuideMoment[]; className: string; t: Translate }) {
  return (
    <div className={cn("flex justify-between text-[11px]", className)}>
      {ticks.map((tick) => {
        const label = formatMoment(tick, t);
        return (
          <span key={`${label}-${tick.hour}`} dir="auto">
            {label}
          </span>
        );
      })}
    </div>
  );
}

export function TimesGuideTimeline({ line, name }: { line: TimelineLine; name: string }) {
  const t = useTranslations("perfectDayAdmin.guide");
  return (
    <div>
      <p className="text-muted-foreground mb-1 text-xs font-semibold">{name}</p>
      <div className="overflow-x-auto" aria-hidden="true">
        <div dir="ltr" className="min-w-[32rem] pb-1">
          <div className="relative h-[78px]">
            <div className="bg-muted absolute inset-x-0 top-[34px] h-2.5 rounded-full" />
            {line.spans.map((span) => (
              <div
                key={`${span.kind}-${span.from}`}
                className={cn("absolute top-[34px] h-2.5", SPAN_FILL[span.kind])}
                style={{ left: `${span.from}%`, width: `${span.to - span.from}%` }}
              />
            ))}
            {line.marks.map((mark) => (
              <Mark key={`${mark.kind}-${mark.percent}`} mark={mark} t={t} />
            ))}
          </div>
          <TickRow ticks={line.ticks} className="text-muted-foreground" t={t} />
          {line.damascusTicks ? (
            <TickRow ticks={line.damascusTicks} className="mt-0.5 text-violet-700 dark:text-violet-300" t={t} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
