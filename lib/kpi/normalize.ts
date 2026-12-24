/**
 * Reads what the Data API sent into the types the screens use, once, at the edge.
 *
 * Two things it protects against:
 *  - a decimal that arrives as text ("59.50"): it becomes a number, so nothing
 *    downstream concatenates it;
 *  - a missing number: it stays `null` ("nothing to show yet"), and is NEVER
 *    turned into 0, because a 0 here reads as somebody's pay.
 * It does no maths on scores.
 */
import type {
  DisputeFile,
  DisputePage,
  DisputeStatus,
  FlexSuggestion,
  KpiLine,
  KpiPayment,
  KpiPenalty,
  KpiPerson,
  KpiWeek,
  ManagerFlexDay,
  ManagerKpi,
  ManagerPaid,
  ManagerWeek,
  PaymentManager,
  PeriodKpiResponse,
  ScoreDispute,
  StoreKpi,
  StoreKpiResponse,
  StoreKpiWeek,
} from "@/types/kpi.types";

import { KpiError } from "./errors";

type Raw = Record<string, unknown>;

const obj = (value: unknown): Raw => (value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {});
const isObj = (value: unknown): value is Raw => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObj) : []);

/**
 * The rows of a `{ "data": [...] }` answer. Anything else is a broken answer, and an
 * error: read as an empty list it would say "nothing was ever paid", which is worse.
 */
function rowsOf(value: unknown): Raw[] {
  const data = obj(value).data;
  if (!Array.isArray(data)) throw new KpiError("SERVER");
  return list(data);
}

const text = (value: unknown): string => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const textOrNull = (value: unknown): string | null => text(value).trim() || null;

/** A number, or a number written as text; anything else is `null`, never 0. */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** For counts and amounts the API always sends (points lost, downtime): missing means none. */
const count = (value: unknown): number => toNumber(value) ?? 0;

/** Plain dates sometimes come with a time glued on: keep the day only. */
const day = (value: unknown): string => text(value).slice(0, 10);

const STATUSES: readonly DisputeStatus[] = ["pending", "approved", "rejected"];

export function toDispute(value: unknown): ScoreDispute {
  const raw = obj(value);
  const status = text(raw.status) as DisputeStatus;
  return {
    id: count(raw.id),
    store: text(raw.store),
    week_start: day(raw.week_start),
    line: text(raw.line),
    label: textOrNull(raw.label),
    lost: toNumber(raw.lost),
    max: toNumber(raw.max),
    category: text(raw.category),
    reason: text(raw.reason),
    status: STATUSES.includes(status) ? status : "pending",
    approved_percent: toNumber(raw.approved_percent),
    decision_note: textOrNull(raw.decision_note),
    submitted_by: textOrNull(raw.submitted_by),
    submitted_at: textOrNull(raw.submitted_at),
    decided_by: textOrNull(raw.decided_by),
    decided_at: textOrNull(raw.decided_at),
    files: list(raw.files).map(
      (file): DisputeFile => ({
        id: count(file.id),
        name: text(file.name),
        mime_type: text(file.mime_type),
        url: text(file.url),
      }),
    ),
  };
}

function toWeeks(value: unknown): KpiWeek[] {
  return list(value)
    .map((week) => ({ week_start: day(week.week_start), week_end: day(week.week_end), is_over: week.is_over === true }))
    .filter((week) => week.week_start)
    .sort((a, b) => a.week_start.localeCompare(b.week_start));
}

function toLine(raw: Raw): KpiLine {
  return {
    key: text(raw.key),
    label: text(raw.label) || text(raw.key),
    score: toNumber(raw.score),
    max: toNumber(raw.max),
    actual_percent: toNumber(raw.actual_percent),
    lost: count(raw.lost),
    returned: count(raw.returned),
  };
}

function toPenalty(value: unknown): KpiPenalty {
  const raw = obj(value);
  return { downtime: count(raw.downtime), other: count(raw.other), penalty: count(raw.penalty), returned: count(raw.returned) };
}

function toStoreWeek(raw: Raw): StoreKpiWeek {
  return {
    week_start: day(raw.week_start),
    score: toNumber(raw.score),
    final_score: toNumber(raw.final_score),
    // Only an explicit `false` warns: a missing flag is not a reason to doubt a score.
    has_final_labor: raw.has_final_labor !== false,
    final_labor_unavailable: raw.final_labor_unavailable === true,
    lines: list(raw.lines).map(toLine),
    non_negotiable: toPenalty(raw.non_negotiable),
    disputes: list(raw.disputes).map(toDispute),
  };
}

/** The flag comes at the top and on each week: either one is enough to call the scores estimates. */
const isEstimated = (raw: Raw, stores: readonly StoreKpi[]): boolean =>
  raw.final_labor_unavailable === true || stores.some((store) => store.weeks.some((week) => week.final_labor_unavailable));

export function toStoreKpi(value: unknown): StoreKpi {
  const raw = obj(value);
  return { store: text(raw.store), kpi: toNumber(raw.kpi), weeks: list(raw.weeks).map(toStoreWeek) };
}

export function toStoreKpiResponse(value: unknown): StoreKpiResponse {
  const raw = obj(value);
  if (!isObj(raw.store)) throw new KpiError("SERVER");
  const store = toStoreKpi(raw.store);
  return {
    year: count(raw.year),
    period: count(raw.period),
    weeks: toWeeks(raw.weeks),
    is_store_of_month: raw.is_store_of_month === true,
    final_labor_unavailable: isEstimated(raw, [store]),
    store,
  };
}

function toFlexDays(value: unknown): ManagerFlexDay[] {
  return list(value).map((raw) => ({
    id: count(raw.id),
    date: day(raw.date),
    user_id: count(raw.user_id),
    name: text(raw.name),
    points: toNumber(raw.points),
  }));
}

function toPaid(value: unknown): ManagerPaid | null {
  if (!isObj(value)) return null;
  return {
    version: count(value.version),
    base: toNumber(value.base),
    flex: toNumber(value.flex),
    bonus: toNumber(value.bonus),
    kpi: toNumber(value.kpi),
    saved_at: textOrNull(value.saved_at),
    difference: toNumber(value.difference),
  };
}

function toManagerWeek(raw: Raw): ManagerWeek {
  return {
    week_start: day(raw.week_start),
    score: toNumber(raw.score),
    stores: list(raw.stores).map((s) => ({ store: text(s.store), final_score: toNumber(s.final_score) })),
  };
}

function toManager(raw: Raw): ManagerKpi {
  return {
    user_id: count(raw.user_id),
    name: text(raw.name),
    position: text(raw.position),
    base: toNumber(raw.base),
    flex: toNumber(raw.flex),
    bonus: toNumber(raw.bonus),
    kpi: toNumber(raw.kpi),
    paid: toPaid(raw.paid),
    weeks: list(raw.weeks).map(toManagerWeek),
    days_off: toFlexDays(raw.days_off),
    days_covered: toFlexDays(raw.days_covered),
  };
}

export function toPeriodKpiResponse(value: unknown): PeriodKpiResponse {
  const raw = obj(value);
  if (!Array.isArray(raw.stores) || !Array.isArray(raw.managers)) throw new KpiError("SERVER");
  const stores = list(raw.stores).map(toStoreKpi);
  return {
    year: count(raw.year),
    period: count(raw.period),
    weeks: toWeeks(raw.weeks),
    store_of_month: textOrNull(raw.store_of_month),
    final_labor_unavailable: isEstimated(raw, stores),
    stores,
    managers: list(raw.managers).map(toManager),
  };
}

export function toDisputePage(value: unknown): DisputePage {
  const raw = obj(value);
  const data = rowsOf(value).map(toDispute);
  return {
    data,
    current_page: toNumber(raw.current_page) ?? 1,
    last_page: Math.max(1, toNumber(raw.last_page) ?? 1),
    per_page: toNumber(raw.per_page) ?? data.length,
    total: toNumber(raw.total) ?? data.length,
  };
}

export function toPeople(value: unknown): KpiPerson[] {
  return rowsOf(value)
    .map((raw) => ({ id: count(raw.id), name: text(raw.name) }))
    .filter((person) => person.id > 0 && person.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function toSuggestions(value: unknown): FlexSuggestion[] {
  return rowsOf(value).map((raw) => ({
    week_start: day(raw.week_start),
    user_id: count(raw.user_id),
    name: text(raw.name),
    stores: Array.isArray(raw.stores) ? raw.stores.map(text).filter(Boolean) : [],
    days_off: count(raw.days_off),
    extra_days: count(raw.extra_days),
    days: list(raw.days).map((d) => ({
      date: day(d.date),
      covered_by: list(d.covered_by).map((p) => ({ user_id: count(p.user_id), name: text(p.name) })),
    })),
  }));
}

/**
 * What a Setup save answers with: "the saved value, in the same shape you sent". It is
 * what the screen shows next, so an answer without it falls back to what was sent.
 */
export function savedIds(value: unknown, sent: readonly number[]): number[] {
  const ids = obj(value).user_ids;
  return Array.isArray(ids) ? ids.map(toNumber).filter((id): id is number => id !== null) : [...sent];
}

export function savedWeeks(value: unknown, sent: readonly string[]): string[] {
  const weeks = obj(value).weeks;
  if (!Array.isArray(weeks)) return [...sent];
  const starts = weeks.map((week) => day(isObj(week) ? week.week_start : week)).filter(Boolean);
  return starts.length === weeks.length ? starts : [...sent];
}

export function toPayments(value: unknown): KpiPayment[] {
  return rowsOf(value)
    .map((raw): KpiPayment => {
      const by = isObj(raw.saved_by) ? raw.saved_by : null;
      return {
        version: count(raw.version),
        saved_at: textOrNull(raw.saved_at),
        saved_by: by ? { user_id: toNumber(by.user_id), name: text(by.name) } : null,
        managers: list(raw.managers).map(
          (m): PaymentManager => ({
            user_id: count(m.user_id),
            name: text(m.name),
            position: text(m.position),
            base: toNumber(m.base),
            flex: toNumber(m.flex),
            bonus: toNumber(m.bonus),
            kpi: toNumber(m.kpi),
          }),
        ),
      };
    })
    .sort((a, b) => b.version - a.version);
}
