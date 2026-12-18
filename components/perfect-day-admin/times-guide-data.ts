/**
 * Types of the "How times work" guide's worked examples. The examples themselves (moments and the
 * percentages that place each mark on its bar) live in `times-guide-examples.json`; every word comes from
 * the `perfectDayAdmin.guide` i18n namespace.
 */

import examplesJson from "./times-guide-examples.json";

export type GuideDay = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

/** A moment on a clock: 24-hour hour (24 = the midnight that ends the window), minutes, and an optional weekday. */
export interface GuideMoment {
  day?: GuideDay;
  hour: number;
  minute: number;
}

export type MarkKind = "shows" | "due" | "late" | "missed" | "event";

/** Which spans of the bar a colour covers. */
export type SpanKind = "shows" | "due" | "late";

export interface TimelineMark {
  /** Where the mark sits on the bar, 0 to 100. */
  percent: number;
  kind: MarkKind;
  /** Moment printed in the mark's label. */
  at: GuideMoment;
  /** True when the label sits above the bar (marks alternate so labels never overlap). */
  above: boolean;
}

export interface TimelineSpan {
  from: number;
  to: number;
  kind: SpanKind;
}

export interface TimelineLine {
  /** i18n key under `examples.<example>.lines`. */
  id: string;
  spans: TimelineSpan[];
  marks: TimelineMark[];
  /** Store-clock ticks under the bar. */
  ticks: GuideMoment[];
  /** Damascus ticks under those, where the example has them. */
  damascusTicks?: GuideMoment[];
}

export type ResultTone = "good" | "bad" | "event";

export interface GuideExample {
  /** i18n key under `examples`. */
  id: string;
  tone: ResultTone;
  lines: TimelineLine[];
}

export const EXAMPLES = examplesJson as GuideExample[];
