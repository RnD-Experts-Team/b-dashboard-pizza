"use client";

import { useLocale, useTranslations } from "next-intl";
import { TONES, type Tone } from "@/lib/perfect-day/palette";
import { MS_PER_DAY, addDays, dayStart, formatDate, formatTimeOnly } from "@/lib/perfect-day/trigger-time";
import { cn } from "@/lib/utils";
import type { TriggerPreviewOccurrence } from "@/types/perfect-day-admin.types";

/** The bar spans the task's day and the next, longer when a moment falls outside them. */
const WINDOW_DAYS = 2;
const TAIL_HOURS = 6;
const MS_PER_HOUR = 3_600_000;
const TAIL_MS = TAIL_HOURS * MS_PER_HOUR;
const FULL = 100;
/** A label this close to an end is tucked in (left-aligned at the start, right-aligned at the end). */
const EDGE_PERCENT = 10;
const FAR_EDGE_PERCENT = 90;
/** Two labels on one lane closer than this (share of the bar) would touch, so the second takes another lane. */
const MIN_GAP_PERCENT = 20;

/** Where a label can go: below the bar, above it, or on a second row below. */
interface Lane {
  above: boolean;
  /** The tick's height: a second row below hangs lower. */
  tick: string;
}
const LANES: readonly Lane[] = [
  { above: false, tick: "h-3" },
  { above: true, tick: "h-3" },
  { above: false, tick: "h-[26px]" },
];
const SECOND_ROW = 2;

interface Mark {
  key: "shows" | "due" | "late";
  tone: Tone;
  at: number;
}

const BAR: Record<Mark["key"], string> = {
  shows: "bg-sky-500/30 dark:bg-sky-400/30",
  due: "bg-amber-500/35 dark:bg-amber-400/30",
  late: "bg-rose-500/30 dark:bg-rose-400/30",
};

/** Where a label sits against its mark: tucked in at the ends so it never leaves the bar. */
function shiftOf(percent: number): string {
  if (percent < EDGE_PERCENT) return "translateX(0)";
  return percent > FAR_EDGE_PERCENT ? "translateX(-100%)" : "translateX(-50%)";
}

/** Moments at the same instant share one label ("Shows 9:33 AM · Due 9:33 AM"). */
interface MarkGroup {
  at: number;
  tone: Tone;
  keys: Mark["key"][];
}

/** One mark group with its place on the bar (percent) and the lane its label takes. */
interface PlacedGroup extends MarkGroup {
  percent: number;
  lane: number;
}

const groupMarks = (marks: Mark[]): MarkGroup[] =>
  marks.reduce<MarkGroup[]>((acc, m) => {
    const last = acc.at(-1);
    if (last && last.at === m.at) return [...acc.slice(0, -1), { ...last, tone: m.tone, keys: [...last.keys, m.key] }];
    return [...acc, { at: m.at, tone: m.tone, keys: [m.key] }];
  }, []);

/** Each label takes the first lane where it keeps its distance from the labels already there. */
const placeGroups = (groups: MarkGroup[], pct: (ms: number) => number): PlacedGroup[] =>
  groups.reduce<PlacedGroup[]>((acc, g) => {
    const percent = pct(g.at);
    const free = LANES.findIndex((_, lane) => acc.filter((x) => x.lane === lane).every((x) => Math.abs(percent - x.percent) >= MIN_GAP_PERCENT));
    return [...acc, { ...g, percent, lane: free === -1 ? LANES.length - 1 : free }];
  }, []);

interface Props {
  occurrence: TriggerPreviewOccurrence;
  /** The preview store's zone. */
  zone: string;
}

/** The first task on a two-day line: when it shows, when it is due, when it turns late. */
export function TriggerTimeline({ occurrence, zone }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const locale = useLocale();

  const shows = Date.parse(occurrence.appears.utc);
  const due = Date.parse(occurrence.due.utc);
  const late = occurrence.late ? Date.parse(occurrence.late.utc) : null;
  const start = dayStart(occurrence.business_date, zone);
  // A task due before its day starts (the "born late" trap) widens the line to the left, so due and late stay apart.
  const lo = Math.min(start, shows, due);
  const hi = Math.max(start + WINDOW_DAYS * MS_PER_DAY, due + TAIL_MS, (late ?? due) + TAIL_MS);
  const pct = (ms: number): number => Math.max(0, Math.min(FULL, ((ms - lo) / (hi - lo)) * FULL));

  const marks: Mark[] = [
    { key: "shows" as const, tone: "next" as Tone, at: shows },
    { key: "due" as const, tone: "due" as Tone, at: due },
    ...(late === null ? [] : [{ key: "late" as const, tone: "late" as Tone, at: late }]),
  ].sort((a, b) => a.at - b.at);

  // Midnights of the store inside the bar, labelled with their date; the first label is the bar's own start.
  const midnights = Array.from({ length: WINDOW_DAYS + 3 }, (_, k) => addDays(occurrence.business_date, k - 1)).map((date) => ({
    date,
    at: dayStart(date, zone),
  }));
  const inBar = midnights.filter((m) => m.at >= lo && m.at < hi);

  const segments: Array<{ key: Mark["key"]; from: number; to: number }> = [
    { key: "shows", from: shows, to: due },
    ...(late === null ? [] : [{ key: "due" as const, from: due, to: late }, { key: "late" as const, from: late, to: Math.min(hi, late + TAIL_MS) }]),
  ];

  const placed = placeGroups(groupMarks(marks), pct);
  const twoRows = placed.some((g) => g.lane === SECOND_ROW);
  const text = (g: MarkGroup): string => g.keys.map((key) => t(`triggerPreview.timeline.${key}`, { time: formatTimeOnly(g.at, zone, locale) })).join(" · ");

  const label = marks.map((m) => `${t(`triggerPreview.timeline.${m.key}`, { time: formatTimeOnly(m.at, zone, locale) })}`).join(", ");

  return (
    <div role="img" aria-label={label} dir="ltr">
      <div className={cn("relative", twoRows ? "h-[78px]" : "h-16")}>
        <div className="absolute inset-x-0 top-[25px] h-2 rounded bg-muted" />
        {segments.map((s) => (
          <div
            key={s.key}
            className={cn("absolute top-[25px] h-2", BAR[s.key])}
            style={{ left: `${pct(s.from)}%`, width: `${Math.max(0, pct(s.to) - pct(s.from))}%` }}
          />
        ))}
        {inBar.map((m) => (
          <div key={m.date} className="absolute top-5 h-[18px] border-l border-dashed border-muted-foreground/50" style={{ left: `${pct(m.at)}%` }} />
        ))}
        {placed.map((g) => {
          const lane = LANES[g.lane];
          return (
            <div
              key={g.keys.join("-")}
              className={cn("absolute flex w-0.5 -ml-px", lane.above ? "top-0 flex-col-reverse" : "top-[33px] flex-col")}
              style={{ left: `${g.percent}%` }}
            >
              <div className={cn("w-0.5", lane.tick, TONES[g.tone].fill)} />
              {/* w-max: the label is as wide as its text, so the shift centres it on the mark (or tucks it in at an end). */}
              <div
                className={cn("w-max whitespace-nowrap text-[11px] font-semibold leading-[13px]", TONES[g.tone].text)}
                style={{ transform: shiftOf(g.percent) }}
              >
                {text(g)}
              </div>
            </div>
          );
        })}
      </div>
      <div className="relative h-3.5 text-[11px] text-muted-foreground" aria-hidden="true">
        {inBar.map((m) => (
          <span key={m.date} className="absolute whitespace-nowrap" style={{ left: `${pct(m.at)}%`, transform: shiftOf(pct(m.at)) }}>
            {formatDate(m.date, locale)}
          </span>
        ))}
      </div>
    </div>
  );
}
