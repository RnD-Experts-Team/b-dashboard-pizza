/**
 * The dispute rules the screens need, in one place. The server stays the
 * referee: these only decide what to offer before asking it.
 */
import type { DisputePage, KpiLine, ScoreDispute, StoreKpiWeek } from "@/types/kpi.types";

/** The `line` of a dispute about the penalty (it belongs to the whole week). */
export const PENALTY_LINE = "non_negotiable";

export const MAX_REASON_LENGTH = 5000;

/** Every category and the most it can give back, in percent. */
export const DISPUTE_CATEGORIES = [
  { id: "upper_mgmt", max: 100 },
  { id: "unexpected_non_pne", max: 100 },
  { id: "sales_increase", max: 100 },
  { id: "blueline_shortage", max: 70 },
  { id: "pne_maintenance", max: 50 },
] as const;

export type DisputeCategoryId = (typeof DISPUTE_CATEGORIES)[number]["id"];

export function isKnownCategory(id: string): id is DisputeCategoryId {
  return DISPUTE_CATEGORIES.some((category) => category.id === id);
}

/** A category we don't know has no limit of ours: the server checks it. */
export const categoryMax = (id: string): number => DISPUTE_CATEGORIES.find((category) => category.id === id)?.max ?? 100;

export const disputeFor = (week: StoreKpiWeek, line: string): ScoreDispute | null =>
  week.disputes.find((dispute) => dispute.line === line) ?? null;

/** A Dispute button shows when the line lost points and nobody has disputed it yet. */
export const canDisputeLine = (week: StoreKpiWeek, line: KpiLine): boolean => line.lost > 0 && !disputeFor(week, line.key);

export const canDisputePenalty = (week: StoreKpiWeek): boolean =>
  week.non_negotiable.penalty > 0 && !disputeFor(week, PENALTY_LINE);

/** "food_cost" → "Food cost", for a line whose week isn't loaded. */
export function readableKey(key: string): string {
  const words = key.replace(/[_-]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}

export interface DisputeFacts {
  /** The line's own label, null when the week isn't loaded. */
  label: string | null;
  lost: number;
  max: number | null;
}

/** A dispute doesn't carry its points, so they are read from the week it is about. */
export function factsFor(week: StoreKpiWeek | null | undefined, lineKey: string): DisputeFacts | null {
  if (!week) return null;
  if (lineKey === PENALTY_LINE) return { label: null, lost: week.non_negotiable.penalty, max: null };
  const line = week.lines.find((item) => item.key === lineKey);
  return line ? { label: line.label, lost: line.lost, max: line.max } : null;
}

/** Keeps a percent inside 0..limit, as a whole number. */
export function clampPercent(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, Math.round(value)));
}

/** What was typed as a percent. Whole numbers only, so "33.5" is 33 and never 335; Arabic digits count too. */
export function readPercent(typed: string): number {
  const western = typed.replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660));
  return Number(/\d+/.exec(western)?.[0] ?? 0);
}

/*
 * After a decision the lists on screen are corrected here instead of asked for
 * again: deciding twenty in a row must not cost twenty reloads.
 */

/** A decided dispute leaves the waiting list, whichever of its pages is open. */
export function withoutDispute(page: DisputePage, id: number): DisputePage {
  const total = Math.max(0, page.total - 1);
  return {
    ...page,
    data: page.data.filter((dispute) => dispute.id !== id),
    total,
    last_page: Math.max(1, Math.ceil(total / Math.max(1, page.per_page))),
  };
}

/** In the full list it stays, with its answer. */
export const withDispute = (page: DisputePage, updated: ScoreDispute): DisputePage => ({
  ...page,
  data: page.data.map((dispute) => (dispute.id === updated.id ? updated : dispute)),
});

const RUNNING_LOW = 3;

/** Only when this page is nearly empty and the server has more is it worth asking for the next ones. */
export const needsMoreDisputes = (page: DisputePage): boolean =>
  page.data.length < RUNNING_LOW && page.total > (page.current_page - 1) * page.per_page + page.data.length;
