"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDoughSauceAccess } from "@/lib/hooks/use-dough-sauce-access";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  ImageDown,
  Info,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Store,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { StorePicker, type StoreOption } from "@/components/cleaning";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import { doughSauceService, DoughSauceError } from "@/lib/api/services/dough-sauce.service";
import { useIngredients, useStoreDailyPlan, useWeekdayHistory, type WeekdayHistory } from "@/lib/hooks/use-dough-sauce";
import { gapOf, plannedQty, targetQty, variance } from "@/lib/dough-sauce/formulas";
import { COUNT_DIVIDED_KEYS, MORNING_DIVIDED_KEYS } from "@/lib/dough-sauce/ingredient-map";
import { BASE_SAME_DAY_FROM, indexCounts } from "@/lib/dough-sauce/week-cells";
import { addDaysIso, todayIso, tomorrowIso, yesterdayIso } from "@/lib/dough-sauce/dates";
import {
  INGREDIENT_KEYS,
  type BaseIngredient,
  type IngredientKey,
  type PlanLine,
  type UnmappedItem,
} from "@/types/dough-sauce.types";
import {
  DsErrorState,
  MissingValue,
  PENDING_PILL,
  StepperInput,
  exportNodeAsPng,
  fmtGap,
  fmtQty,
  personName,
  round2,
  round4,
  useDateTimeFormatter,
  useDayFormatter,
  useIngredientLabel,
  useSystemLabel,
} from "./ds-ui";
import { DailyPlanSheet } from "./daily-plan-sheet";
import { RecipeDialog, type RecipeDraft } from "./recipe-dialog";

type Buffers = Record<IngredientKey, string>;
const EMPTY_BUFFERS: Buffers = { dough_18oz: "", dough_10oz: "", sauce: "" };
const UNMAPPED_PREVIEW = 5;
/** Table row order: sauce first, then the small dough, then the large. */
const ROW_ORDER: IngredientKey[] = ["sauce", "dough_10oz", "dough_18oz"];

/**
 * Rows shown in their own unit all the way across: sauce (containers: raw portions ÷ 80) and the
 * 10 OZ dough (raw portions ÷ 12), each using the server's `divisor`. A row left out keeps its raw
 * daily values, and its BASE carries the "÷ divisor" hint that explains the step from the AVERAGE.
 * Display only — the plan always comes from the server's `base`.
 */
const CONVERTED_KEYS: IngredientKey[] = ["sauce", "dough_10oz"];
const displayDivisor = (k: IngredientKey, base?: BaseIngredient) =>
  CONVERTED_KEYS.includes(k) && base && base.divisor > 0 ? base.divisor : 1;

/** A store's key for every Dough & Sauce path is its TEXT code, not the numeric id. */
function useStoreOptions(): StoreOption[] {
  const { overviewStores } = useAuthStore();
  return useMemo(
    () =>
      // A store without its TEXT code can't be addressed — the numeric id is a 404 (contract §9).
      (overviewStores ?? [])
        .filter((s) => !!s.storeId)
        .map((s) => ({
          id: Number(s.id),
          code: s.storeId as string,
          name: s.name,
        })),
    [overviewStores]
  );
}

/** Another tab asking the daily view to open a specific store/date. */
export interface DailyFocus {
  store: string;
  date: string;
  nonce: number;
}

export function DailyPlanView({ focus }: { focus?: DailyFocus | null }) {
  const t = useTranslations("doughSauce.daily");
  const tc = useTranslations("doughSauce.common");
  const openPerfectDayPanel = usePerfectDayPanelStore((s) => s.open);
  const systemLabel = useSystemLabel();
  const day = useDayFormatter();
  const dateTime = useDateTimeFormatter();
  const options = useStoreOptions();
  const { selectedStore } = useSelectedStoreStore();

  const [store, setStore] = useState<StoreOption | null>(null);
  const [date, setDate] = useState<string>(yesterdayIso());
  const [buffers, setBuffers] = useState<Buffers>(EMPTY_BUFFERS);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [recipeDraft, setRecipeDraft] = useState<Partial<RecipeDraft> | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  // The downloadable sheet only exists in the DOM (off-screen) while it is being exported.
  const [sheetOpen, setSheetOpen] = useState(false);

  const access = useDoughSauceAccess();
  // View-only for someone who may read this store's plan but has no POST rule for it.
  const canConfirmHere = !!store && access.can.confirmPlan(store.id);
  const { ingredients, map, loaded: mapReady } = useIngredients();
  const labelOf = useIngredientLabel(ingredients);
  const { plan, base, counts, loading, reload, confirm } = useStoreDailyPlan(
    store?.code ?? null,
    date,
    map,
    mapReady
  );

  // The morning count is answered by a Perfect Day task in the floating panel, which bumps `revision` after every write.
  // Without this the plan keeps the answer it loaded before the task was filled and still says "Not counted yet".
  const panelRevision = usePerfectDayPanelStore((s) => s.revision);
  const seenRevision = useRef(panelRevision);
  useEffect(() => {
    // Not while the buffers are being edited — reloading would throw those edits away; it runs once editing ends.
    if (seenRevision.current === panelRevision || editing) return;
    seenRevision.current = panelRevision;
    reload();
  }, [panelRevision, editing, reload]);

  // The 4 same weekdays before this day and their average — a reference only; the base itself is this day's own sales.
  const { history } = useWeekdayHistory(store?.code ?? null, date);

  // Default to the globally-selected store, else the first accessible one.
  useEffect(() => {
    if (store) return;
    if (selectedStore?.storeId) {
      setStore({ id: Number(selectedStore.id), code: selectedStore.storeId, name: selectedStore.name });
    } else if (options.length > 0) {
      setStore(options[0]);
    }
  }, [store, selectedStore, options]);

  // Opened from the All stores tab.
  useEffect(() => {
    if (!focus) return;
    const hit = options.find((o) => o.code === focus.store);
    setStore(hit ?? { id: -1, code: focus.store, name: focus.store });
    setDate(focus.date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  const planData = plan.data;
  const confirmed = !!planData?.confirmed;
  const showFrozen = confirmed && !editing;
  const maxPct = planData?.buffer_max_pct ?? 100;
  const confirmedBy = personName(planData?.confirmed_by);

  // The buffers this screen starts from: the stored plan's own when confirmed,
  // else the store's last-confirmed defaults.
  const initialBuffers = useMemo(() => {
    const next = { ...EMPTY_BUFFERS };
    if (!planData) return next;
    if (planData.confirmed) {
      for (const l of planData.lines) next[l.ingredient_key] = String(l.buffer_pct);
    } else if (planData.default_buffers) {
      for (const k of INGREDIENT_KEYS) {
        const v = planData.default_buffers[k];
        if (v != null) next[k] = String(v);
      }
    }
    return next;
  }, [planData]);

  // Start over only for a different store / date / plan state — NOT when the same plan is
  // refetched (refresh, a recipe was added), which would wipe the buffers being edited.
  const resetKey = `${store?.code ?? ""}|${date}|${planData ? `${planData.confirmed}|${planData.confirmed_at ?? ""}` : "none"}`;
  useEffect(() => {
    setBuffers(initialBuffers);
    setEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const dirty = INGREDIENT_KEYS.some((k) => buffers[k] !== initialBuffers[k]);

  const baseByKey = useMemo(() => {
    const m: Partial<Record<IngredientKey, BaseIngredient>> = {};
    for (const i of base.data?.ingredients ?? []) m[i.key] = i;
    return m;
  }, [base.data]);

  const bufferErrors = useMemo(() => {
    const errs: Partial<Record<IngredientKey, string>> = {};
    for (const k of INGREDIENT_KEYS) {
      const raw = buffers[k].trim();
      const n = Number(raw);
      if (raw === "" || !Number.isFinite(n)) errs[k] = t("bufferRequired");
      else if (n < 0 || n > maxPct) errs[k] = t("bufferRange", { max: maxPct });
    }
    return errs;
  }, [buffers, maxPct, t]);

  // Since 2026-11-03 the base is the day's OWN sales, built the next day (10:30 / 13:30). Until then the server answers with
  // null bases (days_found 0): that is "not built yet", never "sold 0".
  const nextDay = addDaysIso(date, 1);
  const baseWaiting =
    !!base.data && !base.error && (base.data.days_found === 0 || !INGREDIENT_KEYS.every((k) => Number.isFinite(baseByKey[k]?.base)));

  // Until the sales are built the plan can still be made on the AVERAGE of the 4 earlier same weekdays (in the row's unit,
  // exactly the Average column). It is an estimate, labelled as one, and only used when ALL three ingredients have one.
  const estimateByKey = useMemo(() => {
    const m: Partial<Record<IngredientKey, number>> = {};
    if (!baseWaiting || !history) return m;
    for (const k of INGREDIENT_KEYS) {
      const avg = history.average[k];
      const div = baseByKey[k]?.divisor ?? 1;
      if (avg != null && Number.isFinite(avg) && div > 0) m[k] = round4(avg / div);
    }
    return m;
  }, [baseWaiting, history, baseByKey]);
  const estimating = baseWaiting && INGREDIENT_KEYS.every((k) => estimateByKey[k] != null);
  // What a row is planned from: the real base, else (only while waiting) the estimate. Never 0 for a missing one (rule 2).
  const usableBase = (k: IngredientKey): number | null => {
    const b = baseByKey[k]?.base;
    return typeof b === "number" && Number.isFinite(b) ? b : estimating ? estimateByKey[k] ?? null : null;
  };

  const canConfirm =
    !!store &&
    !!planData &&
    !!base.data &&
    INGREDIENT_KEYS.every((k) => usableBase(k) != null && !bufferErrors[k]) &&
    !loading &&
    !saving;

  const onConfirm = async () => {
    if (!canConfirm) return;
    setSaving(true);
    try {
      await confirm({
        plan_date: date,
        // All three lines or none — a two-line plan is a 422 (§3.2).
        lines: INGREDIENT_KEYS.map((k) => ({
          ingredient_key: k,
          buffer_pct: Number(buffers[k]),
          planned_qty: round4(plannedQty(usableBase(k)!, Number(buffers[k]))),
        })),
      });
      toast.success(t("confirmed"));
    } catch (err) {
      toast.error(err instanceof DoughSauceError ? err.message : t("confirmFailed"));
    } finally {
      setSaving(false);
    }
  };

  const onExport = async () => {
    setExporting(true);
    try {
      setSheetOpen(true);
      // Let React mount the off-screen sheet, then wait for its photos: a picture taken before they load has holes.
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const sheet = sheetRef.current;
      if (!sheet) throw new Error("sheet");
      await Promise.all(Array.from(sheet.querySelectorAll("img"), (img) => img.decode().catch(() => undefined)));
      await exportNodeAsPng(sheet, `dough-sauce-${store?.code ?? "store"}-${date}.png`);
      toast.success(t("imageDownloaded"));
    } catch {
      toast.error(t("imageFailed"));
    } finally {
      setSheetOpen(false);
      setExporting(false);
    }
  };

  /*
   * ── The night-before count vs THIS day's base ──
   * The inventory taken on the night of the 12th is what has to meet the plan for the 13th, and it is
   * judged against that plan's BASE (before the buffer): the buffer is a production margin, not the
   * inventory target. From 2026-11-03 that base is the day's REAL one (its own sales, from the server) — a plan
   * confirmed earlier on the average does not change what a count is judged against, and until the day's sales are
   * built there is no base, so there is no verdict yet. Days before that keep their plan's stored base.
   */
  const today = todayIso();
  const tomorrow = tomorrowIso();
  const yesterday = yesterdayIso();
  const prevDay = addDaysIso(date, -1);
  const shortage = useMemo<PrevRow[] | null>(() => {
    if (!counts.data) return null;
    const idx = indexCounts(counts.data.data ?? [], map);
    const rows: PrevRow[] = [];
    for (const k of ROW_ORDER) {
      const line = planData?.confirmed && date < BASE_SAME_DAY_FROM ? planData.lines.find((l) => l.ingredient_key === k) : undefined;
      const serverBase = baseByKey[k]?.base;
      const target = line
        ? targetQty(line.planned_qty, line.buffer_pct, line.base_qty)
        : typeof serverBase === "number" && Number.isFinite(serverBase)
          ? round4(serverBase)
          : null;
      const row = idx.get(`${prevDay}|${k}`);
      // The 10 OZ dough is counted in single balls but its base is in units of 12 (the server's divisor), so
      // the count is divided the same way before it is compared. The sauce is counted in containers already.
      const divisor = COUNT_DIVIDED_KEYS.includes(k) && (baseByKey[k]?.divisor ?? 0) > 0 ? baseByKey[k]!.divisor : 1;
      const night = row ? round4(row.total_in_unit_1 / divisor) : null;
      // The first-shift manager's count of THIS day is typed in raw portions: the 10 OZ dough is divided by 12 and the
      // sauce by 80 (the base's divisor); the 18 OZ dough is used as typed. An answer (a real 0 included) REPLACES the
      // night count as what the day is judged on; no answer (null) means the night count is used.
      const morningDivisor = MORNING_DIVIDED_KEYS.includes(k) && (baseByKey[k]?.divisor ?? 0) > 0 ? baseByKey[k]!.divisor : 1;
      const rawMorning = base.data?.morning_count?.[k] ?? null;
      const morning = rawMorning != null ? round4(rawMorning / morningDivisor) : null;
      const counted = morning ?? night;
      rows.push({
        key: k,
        base: target,
        counted,
        night,
        morning,
        rawMorning,
        morningDivisor,
        rawCounted: row ? row.total_in_unit_1 : null,
        divisor,
        variance: counted != null && target != null ? variance(counted, target) : null,
      });
    }
    return rows.length > 0 ? rows : null;
  }, [counts.data, planData, baseByKey, map, prevDay, base.data?.morning_count]);
  const shortLines = shortage?.filter((s) => s.variance != null && s.variance < 0) ?? [];
  // A plan for today or later is still to be produced, so the previous day's
  // shortage is owed to it. For a day already gone it's just history.
  const makeUpTomorrow = date >= today;
  const makeUpByKey = useMemo(() => {
    const m: Partial<Record<IngredientKey, number>> = {};
    if (!makeUpTomorrow) return m;
    for (const s of shortLines) m[s.key] = round4(Math.abs(s.variance!));
    return m;
  }, [makeUpTomorrow, shortLines]);

  if (options.length === 0 && !store) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
        <Store className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium">{t("noStore")}</p>
      </div>
    );
  }

  const firstLoad = loading && !planData && !plan.error;
  const relative =
    date === today
      ? t("relToday")
      : date === yesterday
        ? t("relYesterday")
        : date === tomorrow
          ? t("relTomorrow")
          : date < today
            ? t("relPast")
            : null;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StorePicker options={options} value={store?.id ?? null} onChange={setStore} loading={options.length === 0} />
          <DatePicker value={date} onChange={(v) => v && setDate(v)} className="w-full sm:w-40" />
          <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
            {[
              { iso: yesterday, label: t("relYesterday"), hint: t("quickYesterdayHint") },
              { iso: today, label: t("relToday"), hint: t("quickTodayHint") },
              { iso: tomorrow, label: t("relTomorrow"), hint: t("quickTomorrowHint") },
            ].map((q) => (
              <button
                key={q.iso}
                type="button"
                title={q.hint}
                onClick={() => setDate(q.iso)}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  date === q.iso ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
        <Button variant="outline" size="icon" onClick={reload} disabled={loading || !store} aria-label={tc("refresh")}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </div>

      {firstLoad && (
        <DailySkeleton
          relative={relative}
          title={day.long(date)}
          store={store}
          prevLabel={day.short(prevDay)}
          labelOf={labelOf}
        />
      )}

      {/* [audit] down → nothing works. Say so plainly (§9). */}
      {plan.error && <DsErrorState error={plan.error} onRetry={reload} />}

      {planData && (
        <>
          {/* ① The previous day's count can't be read — the table below simply has no count column */}
          {counts.error && (
            <Notice tone="muted" icon={AlertTriangle}>
              {counts.error.code === "FORBIDDEN"
                ? t("countsForbidden")
                : t("countsUnavailable", { system: systemLabel("inv") })}
            </Notice>
          )}

          {/* [data] down → no base. Show the stored plan; disable Confirm. */}
          {base.error && (
            <Notice tone="warn" icon={AlertTriangle}>
              {base.error.code === "FORBIDDEN"
                ? t("baseForbidden")
                : t("baseUnavailable", { system: systemLabel("data"), message: base.error.message })}
            </Notice>
          )}

          {/* The base is built the next day — say so before anyone reads a table full of dashes. */}
          {!showFrozen && baseWaiting && (
            <Notice tone="warn" icon={Clock}>
              {estimating
                ? t("baseEstimating", { date: day.long(date), next: day.long(nextDay), weekday: base.data?.weekday ?? "" })
                : date > today
                  ? t("baseNotReadyFuture", { date: day.long(date) })
                  : t("baseNotReady", { date: day.long(date), next: day.long(nextDay) })}
            </Notice>
          )}

          {/* ② The plan. The downloadable picture is a separate sheet (DailyPlanSheet), not this card. */}
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <PlanCardHeader
                relative={relative}
                title={day.long(date)}
                store={store}
                status={
                  <div className="flex flex-col items-end gap-1.5">
                    <StatusPill
                      confirmed={confirmed}
                      editing={editing}
                      by={confirmedBy}
                      at={planData.confirmed_at ? dateTime(planData.confirmed_at) : null}
                    />
                    {!showFrozen && base.data && !base.error && <BaseChip ready={!baseWaiting} estimating={estimating} next={day.short(nextDay)} />}
                  </div>
                }
              />

              <PlanTable
                keys={ROW_ORDER}
                labelOf={labelOf}
                baseByKey={baseByKey}
                lines={planData.lines}
                frozen={showFrozen}
                history={history}
                waiting={baseWaiting}
                estimateByKey={estimating ? estimateByKey : {}}
                nextDayLabel={day.long(nextDay)}
                buffers={buffers}
                onBuffer={(k, v) => setBuffers((s) => ({ ...s, [k]: v }))}
                bufferErrors={bufferErrors}
                maxPct={maxPct}
                shortDay={day.monthDay}
                makeUpByKey={showFrozen ? makeUpByKey : {}}
                prevRows={counts.error ? null : shortage}
                prevDateLabel={day.short(prevDay)}
                morningCount={base.data?.morning_count}
                morningDateLabel={day.short(date)}
                weekday={base.data?.weekday}
              />

              {/* What the base IS, in plain words — it changed on 2026-11-03 and nobody should have to guess. One line stays
                  visible; the timeline and the fine print open on demand. */}
              {!showFrozen && base.data && (
                <div className="space-y-1.5 border-t bg-muted/20 px-4 py-3 text-xs text-muted-foreground sm:px-5">
                  <p className="flex items-start gap-1.5 text-foreground">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{t("explainBase", { date: day.long(date), next: day.long(nextDay) })}</span>
                  </p>
                  <details className="ps-5">
                    <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                      {t("explainBaseMore")}
                    </summary>
                    <ol className="mt-1.5 list-decimal space-y-1 ps-4">
                      <li>{t("explainStepSales", { date: day.long(date) })}</li>
                      <li>{t("explainStepBuilt", { next: day.long(nextDay) })}</li>
                      <li>{t("explainStepPlan")}</li>
                    </ol>
                    <ul className="mt-1.5 list-disc space-y-1 ps-4">
                      <li>{t("explainEstimate", { weekday: base.data.weekday })}</li>
                      <li>{t("explainCorrections")}</li>
                      <li>{t("explainReference", { weekday: base.data.weekday })}</li>
                    </ul>
                  </details>
                </div>
              )}

              {/* How the check is made, in plain words — the morning count is new to people. One formula line stays
                  visible; the rest opens on demand so the card isn't a wall of text. */}
              {base.data?.morning_count != null && (
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-t bg-muted/20 px-4 py-3 text-xs text-muted-foreground sm:px-5">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="flex items-start gap-1.5 text-foreground">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{t("explainFormula")}</span>
                    </p>
                    <details className="ps-5">
                      <summary className="cursor-pointer select-none text-muted-foreground hover:text-foreground">
                        {t("explainMore")}
                      </summary>
                      <ul className="mt-1.5 list-disc space-y-1 ps-4">
                        <li>{t("explainNight")}</li>
                        <li>{t("explainMorning")}</li>
                        <li>{t("explainNotCounted")}</li>
                      </ul>
                    </details>
                  </div>
                  {/* The answer is given in the store's Perfect Day tasks, not typed here: this opens them on this store. A day
                      that hasn't started has no morning count to enter yet. */}
                  {store && date <= today && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openPerfectDayPanel("tasks", { storeId: store.code })}
                    >
                      <Pencil className="me-1.5 h-3.5 w-3.5" />
                      {t("enterMorning")}
                    </Button>
                  )}
                </div>
              )}

              {shortLines.length > 0 && (
                <p className="border-t bg-muted/20 px-4 py-2 text-xs text-muted-foreground sm:px-5">
                  {makeUpTomorrow ? t("makeUpHint") : t("prevPastHint")}
                </p>
              )}

              {base.data && (
                <div className={PLAN_FOOT}>
                  <span className="inline-flex items-center gap-1.5">
                    <BarChart3 className="h-3.5 w-3.5" />
                    {history
                      ? t("sourceSummary", { weekday: base.data.weekday, found: history.found, lookback: history.dates.length })
                      : t("sourceSummaryNoHistory", { weekday: base.data.weekday })}
                  </span>
                  {/* The daily columns only exist on an unconfirmed plan, and only a converted row has the dotted numbers. */}
                  {!showFrozen && ROW_ORDER.some((k) => displayDivisor(k, baseByKey[k]) > 1) && (
                    <span className="inline-flex items-center gap-1.5">
                      <Info className="h-3.5 w-3.5" />
                      {t("unitNote")}
                    </span>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* ③ Confirm — the bar says what state the plan is in, then offers the next step */}
          <div className={CONFIRM_BAR}>
            {showFrozen && (
              <span className="me-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                {t("frozenNote")}
              </span>
            )}
            {!canConfirmHere && <span className="me-auto text-xs text-muted-foreground">{t("viewOnly")}</span>}
            {canConfirmHere && !showFrozen && baseWaiting && (
              <span className="me-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="h-3.5 w-3.5 shrink-0" />
                {estimating
                  ? t("confirmEstimate", { weekday: base.data?.weekday ?? "", next: day.long(nextDay) })
                  : t("confirmWaiting", { next: day.long(nextDay) })}
              </span>
            )}
            {canConfirmHere && !showFrozen && !baseWaiting && !dirty && <span className="me-auto text-xs text-muted-foreground">{t("confirmHint")}</span>}
            {canConfirmHere && !showFrozen && (!baseWaiting || estimating) && dirty && (
              <span className="me-auto inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                {t("unsaved")}
                <button
                  type="button"
                  onClick={() => setBuffers(initialBuffers)}
                  className="inline-flex items-center gap-1 text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  {t("resetBuffers")}
                </button>
              </span>
            )}
            {confirmed && (
              <Button variant="outline" onClick={onExport} disabled={exporting || editing || loading}>
                {exporting ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <ImageDown className="me-2 h-4 w-4" />}
                {t("exportImage")}
              </Button>
            )}
            {!canConfirmHere ? null : showFrozen ? (
              <Button variant="outline" onClick={() => setEditing(true)} disabled={!base.data || loading}>
                <Pencil className="me-2 h-4 w-4" />
                {t("editPlan")}
              </Button>
            ) : (
              <>
                {editing && (
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setEditing(false);
                      setBuffers(initialBuffers);
                    }}
                    disabled={saving}
                  >
                    {tc("cancel")}
                  </Button>
                )}
                <Button onClick={onConfirm} disabled={!canConfirm}>
                  {saving ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="me-2 h-4 w-4" />}
                  {editing ? t("reconfirm") : t("confirm")}
                </Button>
              </>
            )}
          </div>

          {/* ④ Unmapped items — the warning and its fix on the same card (§8.4) */}
          {base.data && base.data.unmapped.length > 0 && (
            <UnmappedCard
              items={base.data.unmapped}
              onAddRecipe={
                access.can.addRecipe
                  ? (item) =>
                      setRecipeDraft({
                        item_id: item.item_id,
                        menu_item_name: item.name,
                        menu_item_account: item.account,
                      })
                  : undefined
              }
            />
          )}
        </>
      )}

      {sheetOpen && planData && store && (
        <div aria-hidden style={{ position: "fixed", left: -100000, top: 0, pointerEvents: "none" }}>
          <DailyPlanSheet
            ref={sheetRef}
            weekday={day.weekday(date)}
            dateLabel={day.monthDay(date)}
            storeCode={store.code}
            // Total to make = the confirmed plan + whatever yesterday's shortage adds (same figure as the table's last column).
            totals={Object.fromEntries(
              ROW_ORDER.map((k) => {
                const line = planData.lines.find((l) => l.ingredient_key === k);
                return [k, line ? round4(line.planned_qty + (makeUpByKey[k] ?? 0)) : null];
              })
            )}
          />
        </div>
      )}

      <RecipeDialog
        mode="create"
        open={recipeDraft !== null}
        onOpenChange={(o) => !o && setRecipeDraft(null)}
        ingredients={ingredients}
        draft={recipeDraft ?? undefined}
        onCreate={async (payload) => {
          await doughSauceService.createRecipe(payload);
          reload();
        }}
      />
    </div>
  );
}

/* ── Pieces ────────────────────────────────────────────────────────────── */

function Notice({
  tone,
  icon: Icon,
  children,
}: {
  tone: "muted" | "warn" | "ok";
  icon: typeof AlertTriangle;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
        tone === "muted" && "border-dashed text-muted-foreground",
        tone === "warn" && "border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/15",
        tone === "ok" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 h-4 w-4 shrink-0",
          tone === "warn" && "text-amber-600 dark:text-amber-400"
        )}
      />
      <span>{children}</span>
    </div>
  );
}

interface PrevRow {
  key: IngredientKey;
  /** The target the count is judged against: this day's base, before the buffer. Null while the day's sales aren't built. */
  base: number | null;
  /** What was on hand: night count + morning count, in the base's unit. `variance` is measured from it. */
  counted: number | null;
  /** The night-before count alone (÷ divisor), and the morning count of this day (null = not counted). */
  night: number | null;
  morning: number | null;
  /** The morning count as typed, and what it was divided by (1 = not converted). */
  rawMorning: number | null;
  morningDivisor: number;
  /** The night count as inventory recorded it, and what it was divided by to match the base (1 = not converted). */
  rawCounted: number | null;
  divisor: number;
  variance: number | null;
}

/** Is this day's base built yet? Visible before anyone reads a table of numbers or dashes. */
function BaseChip({ ready, estimating, next }: { ready: boolean; estimating: boolean; next: string }) {
  const t = useTranslations("doughSauce.daily");
  if (!ready && estimating) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-amber-500/50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
        <Clock className="h-3.5 w-3.5" />
        {t("baseEstimateChip", { next })}
      </span>
    );
  }
  return ready ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="h-3.5 w-3.5" />
      {t("baseReadyChip")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-amber-500/50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
      <Clock className="h-3.5 w-3.5" />
      {t("baseNotReadyChip", { next })}
    </span>
  );
}

function StatusPill({
  confirmed,
  editing,
  by,
  at,
}: {
  confirmed: boolean;
  editing: boolean;
  by: string | null;
  at: string | null;
}) {
  const t = useTranslations("doughSauce.daily");
  if (editing) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", PENDING_PILL)}>
        <Pencil className="h-3.5 w-3.5" />
        {t("editingBadge")}
      </span>
    );
  }
  if (!confirmed) {
    return (
      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", PENDING_PILL)}>
        <CircleDashed className="h-3.5 w-3.5" />
        {t("notConfirmedBadge")}
      </span>
    );
  }
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {by ? t("confirmedBy", { name: by }) : t("confirmedBadge")}
      </span>
      {at && <span className="text-[10px] text-muted-foreground tabular-nums">{at}</span>}
    </div>
  );
}

/* Shared by PlanTable and DailySkeleton, so the loading state is built from the same cell styles. */
const NUM = "text-end tabular-nums";
const HEAD = "text-[10px] font-semibold uppercase tracking-wider";
const GROUP = "h-8 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground";
const PLAN_FOOT =
  "flex flex-wrap items-center gap-x-4 gap-y-1 border-t bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground sm:px-5";
const CONFIRM_BAR = "flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-muted/20 px-4 py-3";

/** Column title with a one-line "what is this" under it. */
function HeadHint({ hint, children }: { hint: string; children: React.ReactNode }) {
  return (
    <span className="flex flex-col items-end gap-0.5 whitespace-normal">
      <span>{children}</span>
      {/* May wrap: a long title or hint must never be what widens a column and pushes the table into a sideways scroll. */}
      <span className="max-w-28 text-end text-[9px] font-normal normal-case leading-tight tracking-normal text-muted-foreground">
        {hint}
      </span>
    </span>
  );
}

/**
 * The plan as a table — one row per ingredient, read left to right:
 * last count → source days → average → base + buffer → planned (→ make-up → total).
 * Rule 4 holds: a confirmed plan renders exactly what was stored, never base × current buffer.
 */
function PlanTable({
  keys,
  labelOf,
  baseByKey,
  lines,
  frozen,
  history,
  waiting,
  estimateByKey,
  nextDayLabel,
  buffers,
  onBuffer,
  bufferErrors,
  maxPct,
  shortDay,
  makeUpByKey,
  prevRows,
  prevDateLabel,
  morningCount,
  morningDateLabel,
  weekday,
}: {
  keys: IngredientKey[];
  labelOf: (k: IngredientKey) => string;
  baseByKey: Partial<Record<IngredientKey, BaseIngredient>>;
  lines: PlanLine[];
  frozen: boolean;
  /** The 4 same weekdays before this day and their average — a reference; null until loaded or when it can't be read. */
  history: WeekdayHistory | null;
  /** The day's sales aren't built yet, so its base is empty. */
  waiting: boolean;
  /** While waiting: the average of the earlier same weekdays, in the row's unit — what the plan is made on instead. */
  estimateByKey: Partial<Record<IngredientKey, number>>;
  /** The day the sales get built, already formatted — for the "—" tooltips. */
  nextDayLabel: string;
  buffers: Buffers;
  onBuffer: (k: IngredientKey, v: string) => void;
  bufferErrors: Partial<Record<IngredientKey, string>>;
  maxPct: number;
  shortDay: (iso: string) => string;
  /** Units short in the previous day's count, owed on top of this plan. */
  makeUpByKey: Partial<Record<IngredientKey, number>>;
  /** Null when the previous day can't be checked (no counts, or its plan wasn't confirmed). */
  prevRows: PrevRow[] | null;
  prevDateLabel: string;
  /** The first-shift manager's morning count for THIS day, per ingredient; undefined until the API serves it. */
  morningCount?: Partial<Record<IngredientKey, number | null>>;
  morningDateLabel: string;
  weekday?: string;
}) {
  const t = useTranslations("doughSauce.daily");
  const showCounted = prevRows != null;
  // The morning count rides along with the base call, so it shows even when the night counts couldn't load.
  const showMorning = morningCount != null;
  const sourceDates = history?.dates ?? [];
  const showSources = !frozen && sourceDates.length > 0 && Object.keys(baseByKey).length > 0;
  const notBuilt = waiting && !frozen ? t("notBuiltYet", { next: nextDayLabel }) : undefined;
  const showMakeUp = frozen && keys.some((k) => (makeUpByKey[k] ?? 0) > 0);

  return (
    <Table>
      <TableHeader>
        {/* Group labels — say what each block of columns is for. */}
        <TableRow className="hover:bg-transparent">
          <TableHead colSpan={1 + (showCounted ? 1 : 0)} className={cn(GROUP, "ps-4 sm:ps-5")}>
            {showCounted ? t("groupCheck") : ""}
          </TableHead>
          {showSources && (
            <TableHead colSpan={sourceDates.length + 1} className={cn(GROUP, "border-s text-center")}>
              {t("groupSources", { lookback: sourceDates.length, weekday: weekday ?? "" })}
            </TableHead>
          )}
          <TableHead colSpan={showMakeUp ? 5 : 3} className={cn(GROUP, "border-s text-center")}>
            {t("groupPlan")}
          </TableHead>
        </TableRow>
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableHead className="ps-4 text-[10px] font-semibold uppercase tracking-wider sm:ps-5">{t("colIngredient")}</TableHead>
          {showCounted && (
            <TableHead className={cn(NUM, HEAD)}>
              <HeadHint
                hint={
                  showMorning
                    ? t("hintOnHand", { night: prevDateLabel, morning: morningDateLabel })
                    : t("hintOnHandNight", { night: prevDateLabel })
                }
              >
                {t("colOnHand")}
              </HeadHint>
            </TableHead>
          )}
          {showSources &&
            sourceDates.map((d) => (
              <TableHead key={d} className={cn(NUM, "px-1.5 text-[10px] font-semibold tracking-wider")}>
                {shortDay(d)}
              </TableHead>
            ))}
          {showSources && (
            <TableHead className={cn(NUM, HEAD)}><HeadHint hint={t("hintAverage")}>{t("colAverage")}</HeadHint></TableHead>
          )}
          <TableHead className={cn(NUM, HEAD)}><HeadHint hint={t("hintBase")}>{t("colBase")}</HeadHint></TableHead>
          <TableHead className={cn(NUM, HEAD)}><HeadHint hint={t("hintBuffer")}>{t("colBuffer")}</HeadHint></TableHead>
          <TableHead className={cn(NUM, HEAD, !showMakeUp && "pe-4 sm:pe-5")}>
            <HeadHint hint={t("hintPlanned")}>{t("colPlanned")}</HeadHint>
          </TableHead>
          {showMakeUp && (
            <>
              <TableHead className={cn(NUM, "text-[10px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400")}>
                <HeadHint hint={t("hintMakeUp")}>{t("colMakeUp")}</HeadHint>
              </TableHead>
              <TableHead className={cn(NUM, "pe-4 text-[10px] font-semibold uppercase tracking-wider sm:pe-5")}><HeadHint hint={t("hintTotal")}>{t("colTotal")}</HeadHint></TableHead>
            </>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {keys.map((k) => {
          const label = labelOf(k);
          const base = baseByKey[k];
          // The API's daily values and average are raw portions; the server's `base` is already
          // divided. For a converted row (sauce, 10 OZ) the daily cells are shown in its unit, so the row
          // reads in one unit all the way to PLANNED. Display only — `base.base` still feeds the plan.
          const divisor = displayDivisor(k, base);
          const line = lines.find((l) => l.ingredient_key === k);
          const buffer = buffers[k];
          const bufferError = bufferErrors[k];
          const realBase = typeof base?.base === "number" && Number.isFinite(base.base) ? base.base : null;
          const estimate = !frozen && realBase == null ? estimateByKey[k] ?? null : null;
          const usable = realBase ?? estimate;
          const planned = frozen
            ? line?.planned_qty ?? null
            : usable != null && !bufferError
              ? plannedQty(usable, Number(buffer))
              : null;
          const baseValue = frozen ? line?.base_qty ?? null : usable;
          const bufferShown = frozen ? line?.buffer_pct ?? null : bufferError ? null : Number(buffer);
          const prev = prevRows?.find((r) => r.key === k);
          // Only a gap that survives the rounding counts: "short by 0" is a pass, not a shortage.
          const isShort = prev?.variance != null && prev.variance < 0 && gapOf(k, prev.variance) > 0;
          const isOver = prev?.variance != null && prev.variance > 0 && gapOf(k, prev.variance) > 0;
          const makeUp = makeUpByKey[k] ?? 0;

          return (
            <TableRow key={k}>
              <TableCell className="ps-4 sm:ps-5">
                <p className="font-medium">{label}</p>
                {base?.unit && <p className="text-[11px] text-muted-foreground">{base.unit}</p>}
              </TableCell>

              {/* The day-before check in ONE cell: what was on hand (big), how it adds up (small), and how far it is
                  from this day's base (the chip). Hover for the arithmetic and any unit conversion. */}
              {showCounted && (
                <TableCell className="whitespace-normal text-end">
                  {!prev || prev.counted == null ? (
                    <span className="inline-flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
                      <CircleDashed className="h-3.5 w-3.5" />
                      {t("prevNotCounted")}
                    </span>
                  ) : prev.base == null ? (
                    // Counted, but this day's base isn't built yet: the Daily plan stays quiet until the 10:30 sync
                    // (user-requested 2026-12-15). The figure is already visible in the weekly report and its full report.
                    <span className="inline-flex items-center justify-end gap-1.5 text-xs text-muted-foreground" title={t("onHandBaseWaiting")}>
                      <CircleDashed className="h-3.5 w-3.5" />
                      {t("prevSyncWaiting")}
                    </span>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="inline-flex cursor-help flex-col items-end gap-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={cn(
                                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                                isShort ? "bg-rose-500/15 text-rose-700 dark:text-rose-400" : "bg-muted text-muted-foreground"
                              )}
                            >
                              {/* Both directions show, as in the weekly grid: short is the one to act on, over is for information. */}
                              {prev.base == null
                                ? t("prevBaseWaiting")
                                : isShort
                                  ? t("prevShort", { by: fmtGap(k, Math.abs(prev.variance!)) })
                                  : isOver
                                    ? t("prevOver", { by: fmtGap(k, prev.variance!) })
                                    : t("prevMet")}
                            </span>
                            <span className="font-heading text-lg font-semibold leading-none tabular-nums">{fmtQty(prev.counted)}</span>
                          </div>
                          <span className="text-[11px] tabular-nums text-muted-foreground">
                            {prev.morning != null
                              ? prev.night != null
                                ? t("sumLine", { night: fmtQty(prev.night), morning: fmtQty(prev.morning) })
                                : t("sumMorningOnly", { morning: fmtQty(prev.morning) })
                              : showMorning
                                ? t("sumNoMorning", { night: fmtQty(prev.night!) })
                                : t("sumNightOnly", { night: fmtQty(prev.night!) })}
                          </span>
                        </div>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-72 whitespace-pre-line text-start">
                        {(prev.morning != null
                          ? prev.night != null
                            ? t("onHandTitle", {
                                night: fmtQty(prev.night),
                                morning: fmtQty(prev.morning),
                                base: prev.base != null ? fmtQty(prev.base) : "—",
                              })
                            : t("onHandTitleNoNight", { morning: fmtQty(prev.morning), base: prev.base != null ? fmtQty(prev.base) : "—" })
                          : t("onHandTitleNoMorning", { night: fmtQty(prev.night!), base: prev.base != null ? fmtQty(prev.base) : "—" })) +
                          (prev.base == null ? "\n" + t("onHandBaseWaiting") : "") +
                          (prev.morning == null && prev.divisor > 1 && prev.rawCounted != null
                            ? "\n" +
                              t("nightConverted", {
                                raw: fmtQty(prev.rawCounted),
                                divisor: fmtQty(prev.divisor),
                                result: fmtQty(prev.night!),
                              })
                            : "") +
                          (prev.morningDivisor > 1 && prev.rawMorning != null
                            ? "\n" +
                              t("morningConverted", {
                                raw: fmtQty(prev.rawMorning),
                                divisor: fmtQty(prev.morningDivisor),
                                result: fmtQty(prev.morning!),
                              })
                            : "")}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              )}

              {/* The source days — a day far out of line is how a manager spots bad data. */}
              {showSources &&
                sourceDates.map((d, i) => {
                  const v = history?.values[k]?.[i];
                  const shown = v == null ? "" : fmtQty(round2(v / divisor));
                  return (
                    <TableCell key={d} className={cn(NUM, "px-1.5 text-muted-foreground")}>
                      {v == null ? (
                        <MissingValue reason={t("noSalesThatDay")} />
                      ) : divisor > 1 ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {/* Dotted underline = "hover for the original portions". */}
                            <span className="cursor-help underline decoration-muted-foreground/40 decoration-dotted underline-offset-4">
                              {shown}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent>
                            {t("dailyCellTitle", {
                              raw: fmtQty(v),
                              divisor: fmtQty(divisor),
                              result: shown,
                              unit: base?.unit ?? "",
                            })}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        shown
                      )}
                    </TableCell>
                  );
                })}
              {showSources && (
                <TableCell className={NUM}>
                  {history?.average[k] != null ? fmtQty(round2(history.average[k]! / divisor)) : <MissingValue />}
                </TableCell>
              )}

              <TableCell className={NUM}>
                {baseValue == null ? (
                  <MissingValue reason={notBuilt} />
                ) : estimate != null ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-help italic text-amber-700 dark:text-amber-400">≈ {fmtQty(baseValue)}</span>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-64 text-start">
                      {t("estimateCellTitle", { weekday: weekday ?? "", next: nextDayLabel })}
                    </TooltipContent>
                  </Tooltip>
                ) : !frozen && base && base.divisor > 1 && base.values?.[0] != null ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span className="cursor-help underline decoration-muted-foreground/40 decoration-dotted underline-offset-4">
                        {fmtQty(baseValue)}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {t("baseCellTitle", {
                        raw: fmtQty(base.values[0]!),
                        divisor: fmtQty(base.divisor),
                        result: fmtQty(baseValue),
                        unit: base.unit ?? "",
                      })}
                    </TooltipContent>
                  </Tooltip>
                ) : (
                  fmtQty(baseValue)
                )}
                {/* A row whose daily cells stay raw still shows the step from AVERAGE to BASE. */}
                {!frozen && base && base.divisor > 1 && divisor === 1 && (
                  <span className="ms-1 text-[10px] font-normal text-muted-foreground">{t("divisor", { divisor: base.divisor })}</span>
                )}
              </TableCell>

              <TableCell className={NUM}>
                {frozen ? (
                  line?.buffer_pct != null ? `+${fmtQty(line.buffer_pct)}%` : <MissingValue />
                ) : (
                  <div className="flex flex-col items-end">
                    <StepperInput
                      value={buffer}
                      onChange={(v) => onBuffer(k, v)}
                      min={0}
                      max={maxPct}
                      invalid={!!bufferError}
                      label={t("bufferFor", { ingredient: label })}
                      suffix="%"
                      disabled={waiting && estimate == null}
                    />
                    {bufferError && buffer !== "" && <p className="mt-1 text-[10px] text-destructive">{bufferError}</p>}
                  </div>
                )}
              </TableCell>

              <TableCell className={cn(NUM, "bg-muted/20", !showMakeUp && "pe-4 sm:pe-5")}>
                <span className="font-heading text-xl font-semibold leading-none">
                  {planned != null ? fmtQty(planned) : <MissingValue reason={notBuilt} />}
                </span>
                {baseValue != null && planned != null && bufferShown != null && (
                  <p className="mt-1 whitespace-nowrap text-[10px] font-normal text-muted-foreground">
                    {t("calcShort", { base: fmtQty(baseValue), buffer: fmtQty(bufferShown) })}
                  </p>
                )}
              </TableCell>

              {showMakeUp && (
                <>
                  <TableCell className={cn(NUM, makeUp > 0 ? "font-medium text-rose-700 dark:text-rose-400" : "text-muted-foreground")}>
                    {makeUp > 0 ? `+${fmtQty(makeUp)}` : "—"}
                  </TableCell>
                  <TableCell className={cn(NUM, "pe-4 sm:pe-5")}>
                    <span className="font-heading text-xl font-semibold leading-none">
                      {planned != null ? fmtQty(round4(planned + makeUp)) : <MissingValue />}
                    </span>
                  </TableCell>
                </>
              )}
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

function UnmappedCard({ items, onAddRecipe }: { items: UnmappedItem[]; onAddRecipe?: (item: UnmappedItem) => void }) {
  const t = useTranslations("doughSauce.daily");
  const [showAll, setShowAll] = useState(false);
  const sorted = useMemo(() => [...items].sort((a, b) => b.quantity - a.quantity), [items]);
  const visible = showAll ? sorted : sorted.slice(0, UNMAPPED_PREVIEW);
  const total = items.reduce((a, i) => a + i.quantity, 0);

  return (
    <Card className="border-amber-500/40">
      <CardContent className="space-y-3 p-4">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-heading text-base font-semibold text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-4 w-4" />
            {t("unmappedTitle", { count: items.length, units: fmtQty(total) })}
          </p>
          <p className="text-xs text-muted-foreground">{t("unmappedDescription")}</p>
        </div>
        <ul className="divide-y rounded-md border bg-background">
          {visible.map((item) => (
            <li key={item.item_id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{item.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {item.item_id} · {item.account}
                </span>
              </span>
              <span className="flex items-center gap-3">
                <span className="text-sm font-semibold tabular-nums">{t("unmappedQty", { qty: fmtQty(item.quantity) })}</span>
                {onAddRecipe && (
                  <Button size="sm" variant="outline" onClick={() => onAddRecipe(item)}>
                    <Plus className="me-1 h-3.5 w-3.5" />
                    {t("addRecipe")}
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        {sorted.length > UNMAPPED_PREVIEW && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => setShowAll((s) => !s)}>
            <ChevronDown className={cn("me-1 h-4 w-4 transition-transform", showAll && "rotate-180")} />
            {showAll ? t("showLess") : t("showAll", { count: sorted.length })}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/** Plan card header. Everything but the status is known the moment a store and date are picked. */
function PlanCardHeader({
  relative,
  title,
  store,
  status,
}: {
  relative: string | null;
  title: string;
  store: StoreOption | null;
  status: React.ReactNode;
}) {
  const t = useTranslations("doughSauce.daily");
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b px-4 py-4 sm:px-5">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{t("planFor")}</span>
          {relative && (
            <span className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground">
              {relative}
            </span>
          )}
        </div>
        <h3 className="mt-1 font-heading text-2xl font-semibold tracking-tight">{title}</h3>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <Store className="h-3.5 w-3.5" />
          <span className="font-medium text-foreground">{store?.name}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] tabular-nums">{store?.code}</span>
        </p>
      </div>
      {status}
    </div>
  );
}

/** Source-day columns the loaded table shows (the base looks back over four same weekdays). */
const SKELETON_SOURCE_COLS = 4;

/** One line of text's worth of height with a bar in it, so a skeleton row is as tall as the real one. */
function Bar({ line, bar, className }: { line: string; bar: string; className?: string }) {
  return (
    <div className={cn("flex items-center justify-end", line, className)}>
      <Skeleton className={bar} />
    </div>
  );
}

/**
 * The loading state IS the layout: the header, the group labels, the column titles and the
 * ingredient names are real — they're known before any request returns — and only what
 * the server fills in is a bar. It draws the editable layout (the widest one); a confirmed
 * plan drops the source-day columns once it lands.
 */
function DailySkeleton({
  relative,
  title,
  store,
  prevLabel,
  labelOf,
}: {
  relative: string | null;
  title: string;
  store: StoreOption | null;
  prevLabel: string;
  labelOf: (k: IngredientKey) => string;
}) {
  const t = useTranslations("doughSauce.daily");
  const tc = useTranslations("doughSauce.common");
  const sources = Array.from({ length: SKELETON_SOURCE_COLS }, (_, i) => i);

  return (
    <div className="flex flex-col gap-4" role="status" aria-busy="true">
      <span className="sr-only">{tc("loading")}</span>

      <Card className="overflow-hidden">
        <CardContent className="p-0">
          <PlanCardHeader
            relative={relative}
            title={title}
            store={store}
            status={
              <div className="flex flex-col items-end gap-1">
                <Skeleton className="h-7 w-44 rounded-full" />
                <Skeleton className="h-2.5 w-24" />
              </div>
            }
          />

          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead colSpan={2} className={cn(GROUP, "ps-4 sm:ps-5")}>
                  {t("groupCheck")}
                </TableHead>
                <TableHead colSpan={SKELETON_SOURCE_COLS + 1} className={cn(GROUP, "border-s")}>
                  <Skeleton className="mx-auto h-2.5 w-44" />
                </TableHead>
                <TableHead colSpan={3} className={cn(GROUP, "border-s text-center")}>
                  {t("groupPlan")}
                </TableHead>
              </TableRow>
              <TableRow className="bg-muted/30 hover:bg-muted/30">
                <TableHead className={cn(HEAD, "ps-4 sm:ps-5")}>{t("colIngredient")}</TableHead>
                <TableHead className={cn(NUM, HEAD)}>{t("colCounted", { date: prevLabel })}</TableHead>
                {sources.map((i) => (
                  <TableHead key={i} className={NUM}>
                    <Skeleton className="ms-auto h-3 w-14" />
                  </TableHead>
                ))}
                <TableHead className={cn(NUM, HEAD)}>
                  <HeadHint hint={t("hintAverage")}>{t("colAverage")}</HeadHint>
                </TableHead>
                <TableHead className={cn(NUM, HEAD)}>
                  <HeadHint hint={t("hintBase")}>{t("colBase")}</HeadHint>
                </TableHead>
                <TableHead className={cn(NUM, HEAD)}>
                  <HeadHint hint={t("hintBuffer")}>{t("colBuffer")}</HeadHint>
                </TableHead>
                <TableHead className={cn(NUM, HEAD, "pe-4 sm:pe-5")}>
                  <HeadHint hint={t("hintPlanned")}>{t("colPlanned")}</HeadHint>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ROW_ORDER.map((k) => (
                <TableRow key={k} className="hover:bg-transparent">
                  <TableCell className="ps-4 sm:ps-5">
                    <p className="font-medium">{labelOf(k)}</p>
                    <Bar line="h-4" bar="h-2.5 w-14" className="justify-start" />
                  </TableCell>
                  <TableCell className={NUM}>
                    <Bar line="h-5" bar="h-3.5 w-8" />
                    <Bar line="h-4" bar="h-2.5 w-14" />
                  </TableCell>
                  {sources.map((i) => (
                    <TableCell key={i} className={NUM}>
                      <Bar line="h-5" bar="h-3.5 w-9" />
                    </TableCell>
                  ))}
                  <TableCell className={NUM}>
                    <Bar line="h-5" bar="h-3.5 w-10" />
                  </TableCell>
                  <TableCell className={NUM}>
                    <Bar line="h-5" bar="h-3.5 w-12" />
                  </TableCell>
                  <TableCell className={NUM}>
                    <Skeleton className="ms-auto h-9 w-32" />
                  </TableCell>
                  <TableCell className={cn(NUM, "bg-muted/20 pe-4 sm:pe-5")}>
                    <Bar line="h-5" bar="h-5 w-14" />
                    <Bar line="mt-1 h-3.5" bar="h-2.5 w-20" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <div className={PLAN_FOOT}>
            <span className="inline-flex items-center gap-1.5">
              <Skeleton className="h-3.5 w-3.5" />
              <Skeleton className="h-3 w-56" />
            </span>
          </div>
        </CardContent>
      </Card>

      <div className={CONFIRM_BAR}>
        <Skeleton className="me-auto h-3 w-64 max-w-full" />
        <Skeleton className="h-9 w-32" />
      </div>
    </div>
  );
}
