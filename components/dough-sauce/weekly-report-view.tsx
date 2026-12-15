"use client";

import { Fragment, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  EyeOff,
  ImageDown,
  Loader2,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useIngredients, useWeeklyGrid, type StoreWeekResult } from "@/lib/hooks/use-dough-sauce";
import { todayIso } from "@/lib/dough-sauce/dates";
import type { WeekCell } from "@/lib/dough-sauce/week-cells";
import {
  INGREDIENT_KEYS,
  type IngredientKey,
  type QualityVerdict,
  type StickersVerdict,
} from "@/types/dough-sauce.types";
import {
  DsErrorState,
  WeekPicker,
  exportNodeAsPng,
  fmtGlanceQty,
  fmtPct,
  fmtQty,
  fmtSignedPct,
  round2,
  useDayFormatter,
  useIngredientLabel,
  useStoreNames,
  useSystemLabel,
} from "./ds-ui";
import { WeekCellsGrid } from "./week-cells-grid";
import { ColorfulReportSheet } from "./weekly-report-sheet";
import { JudgementNote, useJudgementSaver, type SaveJudgement } from "./weekly-grid-view";

const UNSET = "unset";
/**
 * Ideal column widths. They are used as proportions: the table fills its card and may shrink
 * to SHRINK of this total before it scrolls sideways, so a card a few pixels narrower than the
 * table never leaves the last column cut off.
 */
const W = { store: 124, plan: 46, cell: 36, stk: 46, dq: 48, score: 52, prev: 40, progress: 54 } as const;
const SHRINK = 0.95;
const NO_DAYS: ReadonlySet<string> = new Set();

type SortKey = "store" | "score";
type SortDir = "asc" | "desc";
interface SortState {
  key: SortKey;
  dir: SortDir;
}
/** Today's order: best score first — the order the hook already returns, so the default changes nothing. */
const DEFAULT_SORT: SortState = { key: "score", dir: "desc" };

type SortId = `${SortKey}-${SortDir}`;
const sortId = (s: SortState): SortId => `${s.key}-${s.dir}`;
/** Every order the Sort menu offers, the default first. */
const SORT_OPTIONS: SortState[] = [
  DEFAULT_SORT,
  { key: "score", dir: "asc" },
  { key: "store", dir: "asc" },
  { key: "store", dir: "desc" },
];
/** `label` is the full wording (menu, tooltips); `short` keeps the toolbar trigger narrow enough not to wrap the row. */
const SORT_LABEL = {
  "score-desc": { label: "sort.scoreDesc", short: "sort.short.scoreDesc" },
  "score-asc": { label: "sort.scoreAsc", short: "sort.short.scoreAsc" },
  "store-asc": { label: "sort.storeAsc", short: "sort.short.storeAsc" },
  "store-desc": { label: "sort.storeDesc", short: "sort.short.storeDesc" },
} as const satisfies Record<SortId, { label: string; short: string }>;

/**
 * What a header click does. Score (the default column) flips between best and lowest first. Store goes
 * low → high, high → low, then back to the default, so the ranked view is never more than a click away.
 */
function nextSort(s: SortState, key: SortKey): SortState {
  if (s.key !== key) return key === "store" ? { key, dir: "asc" } : DEFAULT_SORT;
  if (key === "score") return { key, dir: s.dir === "desc" ? "asc" : "desc" };
  return s.dir === "asc" ? { key, dir: "desc" } : DEFAULT_SORT;
}

/** A row's score, or null when it has none to compare (not started, or counts still loading). */
const sortScore = (r: StoreWeekResult) => (r.scored && !r.inactive ? r.breakdown.score : null);

/**
 * Store sorts on the store number (03795-00001…), compared numerically. Score sorts keep rows with
 * no score last in both directions — "no score" is not a low score. Equal values keep the incoming
 * (rank) order, since `sort` is stable.
 */
function sortRows(rows: StoreWeekResult[], { key, dir }: SortState): StoreWeekResult[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "store") return sign * a.store.localeCompare(b.store, undefined, { numeric: true });
    const sa = sortScore(a);
    const sb = sortScore(b);
    if (sa == null || sb == null) return sa == null ? (sb == null ? 0 : 1) : -1;
    // Float noise (0.6 × 7/21 vs 0.2) is a tie, the same rule the ranking uses.
    const d = sa - sb;
    return Math.abs(d) < 1e-9 ? 0 : sign * d;
  });
}

const toneBg = (score: number) =>
  score >= 0.8
    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400"
    : score >= 0.6
      ? "bg-amber-500/20 text-amber-700 dark:text-amber-400"
      : "bg-rose-500/20 text-rose-700 dark:text-rose-400";

/**
 * The weekly report on its own page: one row per store, every day × ingredient
 * visible at once. Headers are abbreviated (tooltips + a legend spell them out)
 * so the table fits without sideways scrolling.
 */
export function WeeklyReportView() {
  const t = useTranslations("doughSauce.report");
  const tw = useTranslations("doughSauce.weekly");
  const tc = useTranslations("doughSauce.common");
  const locale = useLocale();
  const systemLabel = useSystemLabel();
  const params = useSearchParams();
  const [weekStart, setWeekStart] = useState<string | undefined>(params.get("week") ?? undefined);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const reportRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // The colourful sheet only exists in the DOM (off-screen) while it is being exported.
  const [sheetOpen, setSheetOpen] = useState(false);
  const { ingredients, map, loaded } = useIngredients();
  const labelOf = useIngredientLabel(ingredients);
  const storeNames = useStoreNames();
  const day = useDayFormatter();
  const { weekly, error, results, loading, countsLoading, countsSummary, countsError, loadCounts, saveJudgement, reload } =
    useWeeklyGrid(weekStart, map, loaded);

  const selectedWeek = weekStart ?? weekly?.week.week_start;
  const allScored = countsSummary.allReady;
  const previous = (weekly?.previous_weeks ?? []).slice(0, 3).map((p) => p.week_no);
  const days = results[0]?.cells.days ?? [];

  // Days the specialist removed from the report. View only: scores and the x/7 plan count still use the whole week.
  const [removedDays, setRemovedDays] = useState<ReadonlySet<string>>(new Set());
  const dataDays = useMemo(() => {
    const s = new Set<string>();
    for (const r of results) {
      for (const c of r.cells.cells) {
        // A day with no plan still carries data when its night-before count was judged against a base.
        // A count that is in but not judged yet (its base isn't built) is data too — its figure is on screen.
        if (
          c.kind === "counted" ||
          c.kind === "missing" ||
          (c.kind === "awaiting" && c.count) ||
          (c.kind === "no-plan" && (c.ok != null || c.counted != null))
        )
          s.add(c.date);
      }
    }
    return s;
  }, [results]);
  // Only a day with nothing recorded for any store can go, and only once every store's counts are in
  // (before that a day can look empty just because its counts haven't loaded).
  const removable = useMemo(
    () => new Set(allScored ? days.filter((d) => !dataDays.has(d)) : []),
    [allScored, days, dataDays]
  );
  // A removed day that later gains data comes back by itself.
  const removedList = days.filter((d) => removedDays.has(d) && !dataDays.has(d));
  const shownDays = days.filter((d) => !removedList.includes(d));

  // store · plan · 3 per day · stk · dq · score · previous weeks · progress
  const colCount = 2 + shownDays.length * 3 + 2 + 1 + previous.length + 1;
  const tableTotal = tableWidth(shownDays.length, previous.length);
  const pct = (w: number) => `${(w / tableTotal) * 100}%`;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) => r.store.toLowerCase().includes(q) || (storeNames.get(r.store) ?? "").toLowerCase().includes(q)
    );
  }, [results, query, storeNames]);
  const sorted = useMemo(() => sortRows(visible, sort), [visible, sort]);
  const onSort = (key: SortKey) => setSort((s) => nextSort(s, key));

  const onExport = async (style: "colorful" | "current") => {
    setExporting(true);
    try {
      if (style === "colorful") {
        setSheetOpen(true);
        // let React mount the off-screen sheet before it is captured
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        if (!sheetRef.current) throw new Error("sheet");
        await exportNodeAsPng(sheetRef.current, `dough-sauce-report-${selectedWeek}-colorful.png`);
      } else {
        const card = reportRef.current;
        const scroller = scrollRef.current;
        if (!card) return;
        // The table can be wider than the card (it scrolls sideways on screen). A picture of the
        // card would cut off the last columns, so open it to the table's full width while capturing.
        const prevWidth = card.style.width;
        const prevOverflow = scroller?.style.overflow ?? "";
        if (scroller) {
          card.style.width = `${scroller.scrollWidth}px`;
          scroller.style.overflow = "visible";
          await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        }
        try {
          await exportNodeAsPng(card, `dough-sauce-report-${selectedWeek}.png`);
        } finally {
          card.style.width = prevWidth;
          if (scroller) scroller.style.overflow = prevOverflow;
        }
      }
      toast.success(tw("imageDownloaded"));
    } catch {
      toast.error(tw("imageFailed"));
    } finally {
      setSheetOpen(false);
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* One wrapping row: when space runs out only the controls that don't fit move down, and the export
          group stays pinned to the end (ms-auto) instead of the whole right side dropping as a block. */}
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href={`/${locale}/dashboard/dough-sauce?tab=weekly${selectedWeek ? `&week=${selectedWeek}` : ""}`}>
            <ArrowLeft className="me-1.5 h-4 w-4 rtl:rotate-180" />
            {t("back")}
          </Link>
        </Button>
        <WeekPicker
          weeks={weekly?.weeks ?? []}
          value={selectedWeek}
          onChange={(w) => {
            setWeekStart(w);
            setExpanded(null);
            setRemovedDays(new Set());
          }}
          disabled={loading}
        />
        <div className="relative w-full sm:w-52">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tw("searchPlaceholder")} className="ps-8" />
        </div>
        <Select
          value={sortId(sort)}
          onValueChange={(v) => setSort(SORT_OPTIONS.find((o) => sortId(o) === v) ?? DEFAULT_SORT)}
        >
          <SelectTrigger size="sm" aria-label={t("sort.label")} title={t(SORT_LABEL[sortId(sort)].label)}>
            <ArrowUpDown />
            <SelectValue>{t(SORT_LABEL[sortId(sort)].short)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((o) => (
              <SelectItem key={sortId(o)} value={sortId(o)}>
                {t(SORT_LABEL[sortId(o)].label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {removedList.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <EyeOff className="me-1.5 h-4 w-4" />
                {t("hiddenDays", { n: removedList.length })}
                <ChevronDown className="ms-1.5 h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {removedList.map((d) => (
                <DropdownMenuItem
                  key={d}
                  onSelect={() =>
                    setRemovedDays((s) => {
                      const next = new Set(s);
                      next.delete(d);
                      return next;
                    })
                  }
                >
                  {day.short(d)}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setRemovedDays(new Set())}>{t("showAllDays")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="ms-auto flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                disabled={exporting || !weekly || !allScored}
                title={allScored ? undefined : tw("exportNeedsScores")}
              >
                {exporting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <ImageDown className="me-2 h-4 w-4" />}
                {tw("exportImage")}
                <ChevronDown className="ms-1.5 h-3.5 w-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void onExport("colorful")}>{t("exportColorful")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void onExport("current")}>{t("exportCurrent")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button variant="outline" size="icon" onClick={reload} disabled={loading} aria-label={tc("refresh")}>
            <RefreshCw className={cn("h-4 w-4", (loading || countsLoading || countsSummary.basesPending > 0) && "animate-spin")} />
          </Button>
        </div>
      </div>

      {error && !weekly && <DsErrorState error={error} onRetry={reload} />}
      {loading && !weekly && !error && <Skeleton className="h-96 w-full" />}

      {countsLoading && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {tw("loadingCountsFor", { n: countsSummary.total - countsSummary.ready })}
        </p>
      )}
      {/* Counts are in, but unplanned days are still being checked against their base — scores are not final. */}
      {!countsLoading && countsSummary.basesPending > 0 && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {tw("checkingUnplanned", { n: countsSummary.basesPending })}
        </p>
      )}
      {countsError && (
        <div className="flex items-start gap-2 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {countsError.code === "FORBIDDEN"
              ? tw("countsForbidden")
              : tw("countsUnavailable", { system: systemLabel("inv"), message: countsError.message })}
          </span>
        </div>
      )}

      {weekly &&
        (visible.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-16 text-center">
            <p className="text-sm text-muted-foreground">{results.length === 0 ? tw("empty") : tw("emptyFiltered")}</p>
          </div>
        ) : (
          <Card ref={reportRef} className="gap-0 overflow-hidden p-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
              <p className="font-heading text-base font-semibold">
                {tw("reportTitle", {
                  week: weekly.week.label ?? tc("weekLabel", { week: weekly.week.week_no, year: weekly.week.fiscal_year }),
                })}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {day.short(weekly.week.week_start)} → {day.short(weekly.week.week_end)} · {visible.length}
              </p>
            </div>
            <div ref={scrollRef} className="overflow-x-auto">
              <table className="w-full table-fixed text-[11px]" style={{ minWidth: Math.round(tableTotal * SHRINK) }}>
                <colgroup>
                  <col style={{ width: pct(W.store) }} />
                  <col style={{ width: pct(W.plan) }} />
                  {shownDays.flatMap((d) => INGREDIENT_KEYS.map((k) => <col key={`${d}-${k}`} style={{ width: pct(W.cell) }} />))}
                  <col style={{ width: pct(W.stk) }} />
                  <col style={{ width: pct(W.dq) }} />
                  <col style={{ width: pct(W.score) }} />
                  {previous.map((n) => (
                    <col key={n} style={{ width: pct(W.prev) }} />
                  ))}
                  <col style={{ width: pct(W.progress) }} />
                </colgroup>
                <ReportHead
                  days={shownDays}
                  previous={previous}
                  labelOf={labelOf}
                  // The "current" export photographs this card — keep the remove buttons out of the picture.
                  removable={exporting ? NO_DAYS : removable}
                  onRemove={(d) => setRemovedDays((s) => new Set(s).add(d))}
                  sort={sort}
                  onSort={onSort}
                />
                <tbody>
                  {sorted.map((r) => (
                    <Fragment key={r.store}>
                      <ReportRow
                        row={r}
                        days={shownDays}
                        storeName={storeNames.get(r.store)}
                        weekStart={weekly.week.week_start}
                        expanded={expanded === r.store}
                        onToggle={() => {
                          const opening = expanded !== r.store;
                          setExpanded(opening ? r.store : null);
                          if (opening) void loadCounts(r.store);
                        }}
                        onSave={saveJudgement}
                      />
                      {expanded === r.store && (
                        <tr className="border-t bg-muted/20">
                          <td colSpan={colCount} className="p-3 sm:p-4">
                            <div className="grid gap-x-6 gap-y-5 lg:grid-cols-[1fr_280px]">
                              <div className="min-w-0">
                                {r.countsStatus === "ready" || r.countsStatus === "error" ? (
                                  <WeekCellsGrid cells={r.cells} ingredients={ingredients} />
                                ) : (
                                  <Skeleton className="h-44 w-full" />
                                )}
                              </div>
                              <JudgementNote row={r} weekStart={weekly.week.week_start} onSave={saveJudgement} />
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Legend labelOf={labelOf} previous={previous} inProgress={weekly.week.week_end >= todayIso()} />
          </Card>
        ))}

      {sheetOpen && weekly && (
        <div aria-hidden style={{ position: "fixed", left: -100000, top: 0, pointerEvents: "none" }}>
          <ColorfulReportSheet
            ref={sheetRef}
            rows={sorted}
            storeNames={storeNames}
            days={shownDays}
            dayCount={days.length}
            previous={previous}
            weekLabel={weekly.week.label ?? tc("weekLabel", { week: weekly.week.week_no, year: weekly.week.fiscal_year })}
            rangeLabel={`${day.short(weekly.week.week_start)} \u2192 ${day.short(weekly.week.week_end)}`}
            inProgress={weekly.week.week_end >= todayIso()}
          />
        </div>
      )}
    </div>
  );
}

const tableWidth = (days: number, prev: number) =>
  W.store + W.plan + days * 3 * W.cell + W.stk + W.dq + W.score + prev * W.prev + W.progress;

const GROUP_TH = "border-s border-border/60 px-0.5 py-1 text-center text-[10px] font-semibold uppercase tracking-wider";
const SUB_TH = "px-0.5 py-1 text-center text-[9px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground";

/**
 * A header label that sorts its column: ↑/↓ on the sorted column, a faint ↕ on the others. Its tooltip
 * names the order the click will switch to, so the way back to the default is never a guess.
 */
function SortButton({
  column,
  sort,
  onSort,
  label,
}: {
  column: SortKey;
  sort: SortState;
  onSort: (key: SortKey) => void;
  label: string;
}) {
  const t = useTranslations("doughSauce.report");
  const title = t("sort.next", { order: t(SORT_LABEL[sortId(nextSort(sort, column))].label) });
  const active = sort.key === column;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      title={title}
      className={cn(
        "inline-flex cursor-pointer items-center gap-0.5 uppercase transition-colors hover:text-foreground",
        active && "text-foreground"
      )}
    >
      {label}
      <Icon className={cn("h-2.5 w-2.5 shrink-0", !active && "opacity-50")} />
    </button>
  );
}

const ariaSort = (sort: SortState, column: SortKey) =>
  sort.key !== column ? "none" : sort.dir === "asc" ? "ascending" : "descending";

/** Two header rows: the group (day / Quality / Progress), then the abbreviated columns inside it. */
function ReportHead({
  days,
  previous,
  labelOf,
  removable,
  onRemove,
  sort,
  onSort,
}: {
  days: string[];
  previous: number[];
  labelOf: (k: IngredientKey) => string;
  /** Days with nothing recorded — the only ones that get a remove button. */
  removable: ReadonlySet<string>;
  onRemove: (day: string) => void;
  sort: SortState;
  onSort: (key: SortKey) => void;
}) {
  const t = useTranslations("doughSauce.report");
  const day = useDayFormatter();
  return (
    <thead className="bg-muted/40">
      <tr>
        <th
          rowSpan={2}
          aria-sort={ariaSort(sort, "store")}
          className={cn(SUB_TH, "sticky start-0 z-10 bg-muted px-2 text-start")}
        >
          <SortButton column="store" sort={sort} onSort={onSort} label={t("colStore")} />
        </th>
        <th rowSpan={2} className={SUB_TH} title={t("tipPlan")}>
          {t("colPlan")}
        </th>
        {days.map((d) => (
          <th key={d} colSpan={3} className={cn(GROUP_TH, "relative")}>
            {day.weekday(d)}
            <span className="block text-[9px] font-normal normal-case tracking-normal text-muted-foreground">
              {day.monthDay(d)}
            </span>
            {removable.has(d) && (
              <button
                type="button"
                onClick={() => onRemove(d)}
                title={t("hideDay", { day: `${day.weekday(d)} ${day.monthDay(d)}` })}
                aria-label={t("hideDay", { day: `${day.weekday(d)} ${day.monthDay(d)}` })}
                className="absolute end-0.5 top-0.5 rounded p-0.5 text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </th>
        ))}
        <th colSpan={2} className={GROUP_TH}>
          {t("groupQuality")}
        </th>
        <th colSpan={2 + previous.length} className={GROUP_TH}>
          {t("groupProgress")}
        </th>
      </tr>
      <tr className="border-b">
        {days.flatMap((d) =>
          INGREDIENT_KEYS.map((k, i) => (
            <th key={`${d}-${k}`} className={cn(SUB_TH, i === 0 && "border-s border-border/60")} title={labelOf(k)}>
              {t(`abbr.${k}`)}
            </th>
          ))
        )}
        <th className={cn(SUB_TH, "border-s border-border/60")} title={t("tipStk")}>
          {t("colStk")}
        </th>
        <th className={SUB_TH} title={t("tipDq")}>
          {t("colDq")}
        </th>
        <th aria-sort={ariaSort(sort, "score")} className={cn(SUB_TH, "border-s border-border/60")}>
          <SortButton column="score" sort={sort} onSort={onSort} label={t("colScore")} />
        </th>
        {previous.map((n) => (
          <th key={n} className={SUB_TH} title={t("tipPrev", { n })}>
            W{n}
          </th>
        ))}
        <th className={SUB_TH} title={t("tipProgress")}>
          {t("colProgress")}
        </th>
      </tr>
    </thead>
  );
}

/** Why the number in a cell's tooltip isn't what inventory recorded — only when it was divided to match the base. */
function convertedNote(
  t: ReturnType<typeof useTranslations>,
  raw: number | null,
  divisor: number,
  result: number | null
): string {
  return raw != null && result != null && divisor > 1
    ? `\n${t("convertedTitle", { raw: fmtQty(raw), divisor: fmtQty(divisor), result: fmtQty(result) })}`
    : "";
}

/** How the on-hand number was made, when a morning count was added to the night count. */
function morningNote(
  t: ReturnType<typeof useTranslations>,
  night: number | null,
  morning: number | null,
  rawMorning: number | null,
  morningDivisor: number
): string {
  if (morning == null) return "";
  const head = night != null ? t("morningNote", { night: fmtQty(night), morning: fmtQty(morning) }) : t("morningOnlyNote", { morning: fmtQty(morning) });
  return (
    `\n${head}` +
    (morningDivisor > 1 && rawMorning != null
      ? `\n${t("morningConvertedTitle", { raw: fmtQty(rawMorning), divisor: fmtQty(morningDivisor), result: fmtQty(morning) })}`
      : "")
  );
}

/**
 * One day × ingredient: did the count meet the BASE (the plan before its buffer)? Anything uncountable
 * is N/A, never 0 (rule 2). A day with no plan is judged the same way once its base is known and counts
 * toward the score like any other; its dashed edge is the only thing that says "nobody planned this".
 */
function ReportCell({ cell, first }: { cell?: WeekCell; first?: boolean }) {
  const t = useTranslations("doughSauce.weekly.cells");
  const day = useDayFormatter();
  // `first` = first ingredient of a day: a left rule groups the three cells of each day.
  const edge = first && "border-s border-border/60";
  const na = (cls?: string, title?: string) => (
    <td className={cn("px-0.5 py-1 text-center text-xs text-muted-foreground/30", edge, cls)} title={title}>
      {"\u2013"}
    </td>
  );
  if (!cell) return na();
  switch (cell.kind) {
    case "counted":
      return (
        // The report shows whether the day met its plan, not by how much — the number stays out of the cell.
        <td
          className={cn(
            "px-0.5 py-1 text-center",
            edge,
            cell.ok ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-rose-500/20 text-rose-700 dark:text-rose-400"
          )}
          title={
            t("countedTitle", {
              counted: fmtQty(cell.counted),
              on: day.monthDay(cell.countDate),
              base: fmtQty(round2(cell.base)),
              planned: fmtQty(round2(cell.planned)),
            }) +
            convertedNote(t, cell.morning == null ? cell.rawCounted : null, cell.divisor, cell.night) +
            morningNote(t, cell.night, cell.morning, cell.rawMorning, cell.morningDivisor)
          }
        >
          {cell.ok ? (
            <Check role="img" aria-label={t("legendOk")} className="mx-auto block h-3.5 w-3.5" strokeWidth={3} />
          ) : (
            <X role="img" aria-label={t("legendShort")} className="mx-auto block h-3.5 w-3.5" strokeWidth={3} />
          )}
        </td>
      );
    case "missing":
      return na("bg-amber-500/15 !text-amber-700 !font-bold dark:!text-amber-400", t("neverCounted"));
    case "awaiting": {
      // Counted, base not built yet: the report has no verdict to draw, so it shows the figure itself, plain and
      // unjudged. Once the real base arrives the cell becomes a ✓/✕ on its own.
      const c = cell.count;
      if (!c) return na(undefined, t(cell.reason === "base" ? "awaitingBase" : "awaiting"));
      return (
        <td
          className={cn("px-0.5 py-1 text-center text-[10px] font-medium tabular-nums text-foreground/80", edge)}
          title={
            t("awaitingBase") +
            convertedNote(t, c.morning == null ? c.rawCounted : null, c.divisor, c.night) +
            morningNote(t, c.night, c.morning, c.rawMorning, c.morningDivisor)
          }
        >
          {fmtGlanceQty(c.counted)}
        </td>
      );
    }
    case "no-plan":
      if (cell.counted != null && cell.base == null) {
        // Counted, but no base to judge it against yet: the figure, not a dash.
        return (
          <td
            className={cn("px-0.5 py-1 text-center text-[10px] font-medium tabular-nums text-foreground/80", edge)}
            title={t("noPlan") + convertedNote(t, cell.morning == null ? cell.rawCounted : null, cell.divisor, cell.night) + morningNote(t, cell.night, cell.morning, cell.rawMorning, cell.morningDivisor)}
          >
            {fmtGlanceQty(cell.counted)}
          </td>
        );
      }
      if (cell.ok == null || cell.counted == null || cell.base == null) return na(undefined, t("noPlan"));
      return (
        <td
          className={cn(
            "px-0.5 py-1 text-center outline-1 -outline-offset-2 outline-dashed",
            edge,
            cell.ok
              ? "bg-emerald-500/15 text-emerald-700 outline-emerald-500/40 dark:text-emerald-400"
              : "bg-rose-500/20 text-rose-700 outline-rose-500/40 dark:text-rose-400"
          )}
          title={
            t("unplannedTitle", {
              counted: fmtQty(cell.counted),
              on: day.monthDay(cell.countDate),
              base: fmtQty(round2(cell.base)),
            }) +
            convertedNote(t, cell.morning == null ? cell.rawCounted : null, cell.divisor, cell.night) +
            morningNote(t, cell.night, cell.morning, cell.rawMorning, cell.morningDivisor)
          }
        >
          {cell.ok ? (
            <Check role="img" aria-label={t("legendOk")} className="mx-auto block h-3.5 w-3.5" strokeWidth={3} />
          ) : (
            <X role="img" aria-label={t("legendShort")} className="mx-auto block h-3.5 w-3.5" strokeWidth={3} />
          )}
        </td>
      );
    default:
      return na(undefined, t("unavailable"));
  }
}

const COMPACT_TRIGGER = "h-6 w-full justify-center gap-0 px-0 text-[11px] [&>svg]:hidden";

function ReportRow({
  row,
  days,
  storeName,
  weekStart,
  expanded,
  onToggle,
  onSave,
}: {
  row: StoreWeekResult;
  /** The day columns on screen (removed days are left out). The x/7 count below still covers the whole week. */
  days: string[];
  storeName?: string;
  weekStart: string;
  expanded: boolean;
  onToggle: () => void;
  onSave: SaveJudgement;
}) {
  const t = useTranslations("doughSauce.weekly");
  const tr = useTranslations("doughSauce.report");
  const { saving, save, canJudge } = useJudgementSaver(row, weekStart, onSave);
  const pending = !row.judgement?.complete;
  const dayCount = row.cells.days.length;
  const byId = new Map(row.cells.cells.map((c) => [`${c.date}|${c.key}`, c]));

  return (
    <tr className={cn("border-t transition-colors hover:bg-muted/30", expanded && "bg-muted/20")}>
      <td className={cn("sticky start-0 z-10 px-1.5 py-0.5", expanded ? "bg-muted" : "bg-card")}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={t("toggleDetails", { store: row.store })}
          title={storeName ?? row.store}
          className="group flex w-full cursor-pointer items-center gap-1.5 text-start"
        >
          {!row.inactive && row.rank > 0 && (
            <span className="shrink-0 text-[10px] font-semibold tabular-nums text-muted-foreground">{row.rank}</span>
          )}
          <span className="min-w-0">
            <span className={cn("block truncate text-[11px] font-semibold leading-[14px] group-hover:underline", expanded && "underline")}>{storeName ?? row.store}</span>
            {storeName && <span className="block truncate text-[9px] leading-[11px] tabular-nums text-muted-foreground">{row.store}</span>}
          </span>
        </button>
      </td>
      <td className="px-0.5 text-center text-[10px] tabular-nums">
        <span className={cn("inline-flex items-center gap-0.5", row.daysConfirmed === 0 && "text-muted-foreground")}>
          {row.daysConfirmed >= dayCount && dayCount > 0 ? (
            <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <X className="h-3 w-3 text-rose-600 dark:text-rose-400" />
          )}
          {row.daysConfirmed}/{dayCount}
        </span>
      </td>

      {days.flatMap((d) =>
        INGREDIENT_KEYS.map((k, i) => <ReportCell key={`${d}-${k}`} cell={byId.get(`${d}|${k}`)} first={i === 0} />)
      )}

      <td className="border-s border-border/60 px-0.5">
        <Select
          value={row.judgement?.stickers_compliance ?? UNSET}
          onValueChange={(v) => save({ stickers_compliance: v === UNSET ? null : (v as StickersVerdict) })}
          disabled={saving || !canJudge}
        >
          <SelectTrigger className={COMPACT_TRIGGER} aria-label={tr("tipStk")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>{t("verdictUnset")}</SelectItem>
            <SelectItem value="yes">{t("stickersYes")}</SelectItem>
            <SelectItem value="no">{t("stickersNo")}</SelectItem>
          </SelectContent>
        </Select>
      </td>
      <td className="px-0.5">
        <Select
          value={row.judgement?.dough_quality ?? UNSET}
          onValueChange={(v) => save({ dough_quality: v === UNSET ? null : (v as QualityVerdict) })}
          disabled={saving || !canJudge}
        >
          <SelectTrigger className={COMPACT_TRIGGER} aria-label={tr("tipDq")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>{t("verdictUnset")}</SelectItem>
            <SelectItem value="pass">{t("qualityPass")}</SelectItem>
            <SelectItem value="fail">{t("qualityFail")}</SelectItem>
          </SelectContent>
        </Select>
      </td>

      <td
        className={cn(
          "relative border-s border-border/60 px-0.5 py-1 text-center tabular-nums",
          row.scored && !row.inactive && toneBg(row.breakdown.score)
        )}
      >
        {row.inactive ? (
          <span className="text-[9px] text-muted-foreground">{t("notStarted")}</span>
        ) : !row.scored ? (
          row.countsStatus === "error" ? (
            <button type="button" onClick={onToggle} className="text-[9px] text-muted-foreground underline-offset-2 hover:underline">
              {t("openToScore")}
            </button>
          ) : (
            <Loader2 className="mx-auto h-3 w-3 animate-spin text-muted-foreground" />
          )
        ) : (
          <>
            <span className="text-sm font-bold leading-4">{fmtPct(row.breakdown.score)}</span>
            {/* Some counted, unplanned days couldn't be checked against a base: the score leaves them out. */}
            {row.uncheckedDays > 0 && (
              <AlertTriangle
                role="img"
                aria-label={t("scoreIncomplete", { n: row.uncheckedDays })}
                className="absolute start-0.5 top-0.5 h-2.5 w-2.5 text-amber-600 dark:text-amber-400"
              >
                <title>{t("scoreIncomplete", { n: row.uncheckedDays })}</title>
              </AlertTriangle>
            )}
            {/* A corner dot, not a second line — a pending judgement must not make its row taller. */}
            {pending && (
              <span
                role="img"
                aria-label={t("judgementPending")}
                className="absolute end-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-amber-500 ring-1 ring-background"
                title={t("judgementPending")}
              />
            )}
          </>
        )}
      </td>
      {row.previousScores.map((s, i) => (
        <td key={i} className={cn("px-0.5 py-1 text-center text-[11px] font-medium tabular-nums", s != null && toneBg(s))}>
          {s == null ? <span className="text-muted-foreground/30">{"\u2013"}</span> : fmtPct(s)}
        </td>
      ))}
      <td className="px-0.5 py-1 text-center tabular-nums">
        {row.inactive || row.progress == null ? (
          <span className="text-muted-foreground">—</span>
        ) : Math.abs(row.progress) < 0.0005 ? (
          <span className="text-[10px] text-muted-foreground">{fmtSignedPct(0)}</span>
        ) : (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 text-[10px] font-semibold",
              row.progress > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            )}
          >
            {row.progress > 0 ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
            {fmtSignedPct(row.progress)}
          </span>
        )}
      </td>
    </tr>
  );
}

/** What every abbreviation means — the table itself stays terse. */
function Legend({
  labelOf,
  previous,
  inProgress,
}: {
  labelOf: (k: IngredientKey) => string;
  previous: number[];
  inProgress: boolean;
}) {
  const t = useTranslations("doughSauce.report");
  return (
    <div className="space-y-1.5 border-t bg-muted/20 px-4 py-3 text-[11px] text-muted-foreground">
      <p className="flex flex-wrap gap-x-4 gap-y-1">
        {INGREDIENT_KEYS.map((k) => (
          <span key={k}>
            <b className="text-foreground">{t(`abbr.${k}`)}</b> = {labelOf(k)}
          </span>
        ))}
        <span>
          <b className="text-foreground">{t("colPlan")}</b> = {t("tipPlan")}
        </span>
        <span>
          <b className="text-foreground">{t("colStk")}</b> = {t("tipStk")}
        </span>
        <span>
          <b className="text-foreground">{t("colDq")}</b> = {t("tipDq")}
        </span>
        <span>
          <b className="text-foreground">{t("colScore")}</b> = {t("tipScore")}
        </span>
        {previous.length > 0 && (
          <span>
            <b className="text-foreground">{previous.map((n) => `W${n}`).join(" ")}</b> = {t("tipPrevAll")}
          </span>
        )}
        <span>
          <b className="text-foreground">{t("colProgress")}</b> = {t("tipProgress")}
        </span>
      </p>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>{t("legendCell")}</span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-emerald-500/20" /> {t("legendOk")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-rose-500/25" /> {t("legendShort")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-amber-500/20" /> {t("legendMissing")}
        </span>
        <span>
          <b className="text-foreground/70">{"\u2013"}</b> = {t("legendNa")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-emerald-500/10 outline-1 -outline-offset-1 outline-dashed outline-emerald-500/40" />{" "}
          {t("legendUnplanned")}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> {t("legendPending")}
        </span>
        {inProgress && <span>{t("legendInProgress")}</span>}
      </p>
    </div>
  );
}
