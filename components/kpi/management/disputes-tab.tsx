"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { CheckCheck, ChevronLeft, ChevronRight, Inbox, Loader2, MousePointerClick, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { kpiService } from "@/lib/api/services/kpi.service";
import type { DraftShelf } from "@/lib/hooks/use-draft";
import { usePeriodKpi, useScoreDisputes } from "@/lib/hooks/use-kpi";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import { useKpiWrite } from "@/lib/hooks/use-kpi-write";
import { useWide } from "@/lib/hooks/use-wide";
import {
  DISPUTE_CATEGORIES,
  PENALTY_LINE,
  categoryMax,
  clampPercent,
  factsFor,
  isKnownCategory,
  needsMoreDisputes,
  readPercent,
  readableKey,
  withDispute,
  withoutDispute,
  type DisputeFacts,
} from "@/lib/kpi/disputes";
import { momentDay, points, shortDay } from "@/lib/kpi/format";
import { currentPeriod, samePeriod, usualPeriodOf, type PeriodRef } from "@/lib/kpi/periods";
import { playSfx } from "@/lib/uisfx/play";
import { cn } from "@/lib/utils";
import type { DecisionInput, PeriodKpiResponse, ScoreDispute } from "@/types/kpi.types";
import { DisputeFiles } from "../shared/dispute-files";
import { KpiSelect } from "../shared/kpi-picker";
import { KpiErrorState, KpiLoading } from "../shared/kpi-states";
import { DisputeChip, KPI_CONTROL, KPI_TEXT, KpiCard, KpiFieldError, KpiNotice, useCategoryName } from "../shared/kpi-ui";
import { useKpiManagement, useRefreshableList } from "./context";
import { DetailSheet } from "./detail-sheet";

const SIDE_BY_SIDE = 860;
const STEP = 5;

/**
 * A dispute names its line by key and carries no points, so both come from the KPI
 * of the week it is about: the period already loaded when that week is in it, else
 * the period it belongs to. That is loaded whole, once, and then answers for every
 * other dispute of it, where asking store by store would cost a request for each.
 */
function useDisputeFacts(dispute: ScoreDispute | null): { facts: DisputeFacts | null; loading: boolean } {
  const { kpi } = useKpiManagement();
  const [older, setOlder] = useState<PeriodRef | null>(null);
  const weekIn = (data: PeriodKpiResponse | null) =>
    dispute ? data?.stores.find((s) => s.store === dispute.store)?.weeks.find((w) => w.week_start === dispute.week_start) : undefined;

  const loaded = weekIn(kpi.data);
  const wanted = dispute && !loaded && !kpi.loading ? usualPeriodOf(dispute.week_start) : null;
  // Kept once asked for: the next dispute is often from the same period.
  if (wanted && !samePeriod(wanted, older)) setOlder(wanted);
  const other = usePeriodKpi(older ?? currentPeriod(), older !== null);

  if (!dispute) return { facts: null, loading: false };
  const week = loaded ?? weekIn(other.data);
  return { facts: factsFor(week, dispute.line), loading: !week && (kpi.loading || (wanted !== null && other.loading)) };
}

function useLineName(): (line: string, facts: DisputeFacts | null) => string {
  const t = useTranslations("kpi.store.penalty");
  return (line, facts) => (line === PENALTY_LINE ? t("title") : (facts?.label ?? readableKey(line)));
}

export function DisputesTab() {
  const t = useTranslations("kpi.disputes");
  const { waiting, numbersMoved, goTo, drafts, reopen } = useKpiManagement();
  const errorText = useKpiErrorText();
  const [ref, wide] = useWide(SIDE_BY_SIDE);
  const [pending, setPending] = useState(true);
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<ScoreDispute | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The first waiting ones are already loaded, for the badge on the tab.
  const onFirst = pending && page === 1;
  const others = useScoreDisputes(pending, page, !onFirst);
  const list = onFirst ? waiting : others;
  useRefreshableList(list.refresh);

  const { freshen } = waiting;
  useEffect(() => freshen(), [freshen]);

  const rows = list.data?.data ?? [];
  const lastPage = list.data?.last_page ?? 1;
  const total = list.data?.total ?? 0;
  // Deciding the last one on a page leaves it empty: step back to one that has some.
  useEffect(() => {
    if (list.data && page > list.data.last_page) setPage(list.data.last_page);
  }, [list.data, page]);

  // Beside the list one is always open. It is pinned as soon as it shows: a newer dispute
  // arriving at the top must not take its place under somebody's half-written note.
  if (wide && picked === null && rows.length > 0) setPicked(rows[0]);
  const selected = picked && (rows.find((row) => row.id === picked.id) ?? picked);
  const facts = useDisputeFacts(selected);

  const show = (nextPending: boolean) => {
    setPending(nextPending);
    setPage(1);
    setPicked(null);
    setSheetOpen(false);
  };

  const openPage = (next: number) => {
    // Decided ones left gaps that the server has filled from the next page: without
    // loading this one again, those would be on neither page.
    if (onFirst && list.data && list.data.data.length < list.data.per_page) void waiting.refresh();
    setPage(next);
    setPicked(null);
  };

  const openDecided = useCallback((dispute: ScoreDispute) => {
    setPending(false);
    setPage(1);
    setPicked(dispute);
    setSheetOpen(true);
  }, []);
  // "Change it" was pressed after this tab had been left.
  useEffect(() => {
    const again = reopen.current;
    if (!again) return;
    reopen.current = null;
    openDecided(again);
  }, [reopen, openDecided]);

  // A decision can come back after the list was switched, so it looks at what is open then.
  const open = useRef({ pending, onFirst, picked, list, rows, wide });
  const here = useRef(true);
  useEffect(() => {
    open.current = { pending, onFirst, picked, list, rows, wide };
  });
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  const onDecided = (before: ScoreDispute, updated: ScoreDispute) => {
    const approved = updated.status === "approved";
    playSfx("success");
    toast.success(approved ? t("approvedToast", { percent: points(updated.approved_percent) }) : t("rejectedToast"), {
      description: t("decidedToastBody"),
      // At the top: the bottom corner is where the next dispute's Approve button is.
      position: "top-center",
      action: {
        label: t("change"),
        onClick: () => {
          if (here.current) return openDecided(updated);
          reopen.current = updated;
          goTo("disputes");
        },
      },
    });

    const now = open.current;
    if (before.status === "pending") {
      waiting.patch((data) => withoutDispute(data, updated.id));
      if (now.pending) {
        if (!now.onFirst) others.patch((data) => withoutDispute(data, updated.id));
        if (now.list.data && needsMoreDisputes(withoutDispute(now.list.data, updated.id))) void now.list.refresh();
      }
    }
    if (!now.pending) others.patch((data) => withDispute(data, updated));
    // Among the waiting ones it is done, so the one that takes its place opens; among all it stays, updated.
    if (now.picked?.id === updated.id) {
      if (!now.pending) setPicked(updated);
      else if (now.wide) {
        const rest = now.rows.filter((row) => row.id !== updated.id);
        const at = now.rows.findIndex((row) => row.id === updated.id);
        setPicked(rest[Math.min(Math.max(at, 0), rest.length - 1)] ?? null);
      } else setSheetOpen(false);
    }
    numbersMoved(updated.week_start);
  };

  return (
    <div ref={ref} className="flex min-w-0 items-start gap-4">
      <KpiCard aria-label={t("list")} data-guide-id="kpi-dispute-list" className={cn(wide ? "w-[min(24rem,42%)] shrink-0" : "flex-1")}>
        <div role="group" aria-label={t("which")} className="flex items-center gap-1 border-b px-3 py-2.5">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={pending === value}
              onClick={() => show(value)}
              className={cn(
                "h-11 rounded-md px-3.5 font-semibold outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring",
                pending === value ? "bg-muted" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value ? t("waiting") : t("all")}
            </button>
          ))}
          {list.data && <span className="ms-auto pe-1.5 text-xs text-muted-foreground tabular-nums">{t("total", { count: total })}</span>}
        </div>

        {list.error ? (
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center" role="alert">
            <p className="wrap-anywhere text-muted-foreground">{errorText(list.error)}</p>
            {list.error.retryable && (
              <Button variant="outline" className={cn(KPI_CONTROL, "bg-card")} onClick={list.retry}>
                {t("tryAgain")}
              </Button>
            )}
          </div>
        ) : list.loading || (rows.length === 0 && list.refreshing) ? (
          <KpiLoading>
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="flex flex-col gap-2 border-b px-4 py-3.5 last:border-b-0">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3.5 w-2/5" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            ))}
          </KpiLoading>
        ) : rows.length === 0 && total > 0 ? (
          // The next ones couldn't be loaded: never say "nothing waiting" while there are some.
          <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
            <p className="text-muted-foreground">{t("moreWaiting", { count: total })}</p>
            <Button variant="outline" className={cn(KPI_CONTROL, "bg-card")} onClick={list.retry}>
              {t("showThem")}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-14 text-center text-pretty text-muted-foreground">
            {pending ? <CheckCheck className="size-6" aria-hidden /> : <Inbox className="size-6" aria-hidden />}
            {pending ? t("nothingWaiting") : t("nothingAtAll")}
          </div>
        ) : (
          <ul className={cn("transition-opacity duration-200", list.refreshing && "opacity-70")} aria-busy={list.refreshing}>
            {rows.map((dispute) => (
              <DisputeRow
                key={dispute.id}
                dispute={dispute}
                showStatus={!pending}
                selected={wide === true && dispute.id === selected?.id}
                onSelect={() => {
                  setPicked(dispute);
                  setSheetOpen(true);
                }}
              />
            ))}
          </ul>
        )}

        {lastPage > 1 && (
          <div className="flex items-center justify-between border-t px-2 py-1.5">
            <Button variant="ghost" size="icon" className="size-11" aria-label={t("previousPage")} disabled={page <= 1} onClick={() => openPage(page - 1)}>
              <ChevronLeft className="rtl:rotate-180" aria-hidden />
            </Button>
            <span className="text-[13px] text-muted-foreground tabular-nums">{t("page", { page, last: lastPage })}</span>
            <Button variant="ghost" size="icon" className="size-11" aria-label={t("nextPage")} disabled={page >= lastPage} onClick={() => openPage(page + 1)}>
              <ChevronRight className="rtl:rotate-180" aria-hidden />
            </Button>
          </div>
        )}
      </KpiCard>

      {wide &&
        (selected ? (
          <KpiCard
            key={selected.id}
            aria-label={t("decision")}
            data-guide-id="kpi-decision"
            className="flex-1 p-6 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300"
          >
            <Decision key={decisionKey(selected)} dispute={selected} onDecided={onDecided} drafts={drafts} {...facts} />
          </KpiCard>
        ) : (
          !list.loading &&
          !list.error && (
            <div className="flex min-h-72 flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-foreground/20 px-6 text-center text-muted-foreground">
              <MousePointerClick className="size-6" aria-hidden />
              {pending ? t("allDone") : t("pick")}
            </div>
          )
        ))}

      {wide === false && (
        <DetailSheet open={sheetOpen && picked !== null} onClose={() => setSheetOpen(false)} title={t("decision")}>
          {selected && <Decision key={decisionKey(selected)} dispute={selected} onDecided={onDecided} drafts={drafts} {...facts} />}
        </DetailSheet>
      )}
    </div>
  );
}

function DisputeRow({
  dispute,
  showStatus,
  selected,
  onSelect,
}: {
  dispute: ScoreDispute;
  showStatus: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations("kpi.disputes");
  const locale = useLocale();
  const { kpi, storeName } = useKpiManagement();
  const lineName = useLineName();
  // Only from what is already loaded: a list must not start a request per row.
  const week = kpi.data?.stores.find((s) => s.store === dispute.store)?.weeks.find((w) => w.week_start === dispute.week_start);
  return (
    <li className="border-b last:border-b-0 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300">
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          "flex w-full min-w-0 flex-col gap-1 px-4 py-3.5 text-start outline-none transition-colors duration-200 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          selected && "bg-muted hover:bg-muted",
        )}
      >
        <strong className="wrap-anywhere">
          {t("rowTitle", { line: lineName(dispute.line, factsFor(week, dispute.line)), date: shortDay(dispute.week_start, locale) })}
        </strong>
        <span className="wrap-anywhere">{storeName(dispute.store)}</span>
        <span className="text-xs text-muted-foreground">
          {[dispute.submitted_by, momentDay(dispute.submitted_at, locale)].filter(Boolean).join(", ")}
        </span>
        {/* Among the waiting ones every chip would say the same. */}
        {showStatus && <DisputeChip status={dispute.status} className="mt-1 self-start" />}
      </button>
    </li>
  );
}

/** A new answer starts the form again, so it shows what was decided and not what was typed before. */
const decisionKey = ({ id, status, approved_percent }: ScoreDispute) => `${id}:${status}:${approved_percent}`;

interface DecisionForm {
  category: string;
  percent: number;
  note: string;
}

function Decision({
  dispute,
  facts,
  loading,
  onDecided,
  drafts,
}: {
  dispute: ScoreDispute;
  facts: DisputeFacts | null;
  loading: boolean;
  onDecided: (before: ScoreDispute, updated: ScoreDispute) => void;
  /** Keeps a half-made decision while another dispute or tab is open. */
  drafts: DraftShelf;
}) {
  const t = useTranslations("kpi.disputes");
  const tDispute = useTranslations("kpi.dispute");
  const locale = useLocale();
  const id = useId();
  const { storeName } = useKpiManagement();
  const categoryName = useCategoryName();
  const lineName = useLineName();
  const errorText = useKpiErrorText();
  const save = useKpiWrite();

  const decided = dispute.status !== "pending";
  const draftKey = `decision:${decisionKey(dispute)}`;
  const [form, setForm] = useState<DecisionForm>(() => {
    const cap = categoryMax(dispute.category);
    const start = { category: dispute.category, percent: clampPercent(decided ? (dispute.approved_percent ?? 0) : cap, cap), note: dispute.decision_note ?? "" };
    return (drafts.get(draftKey) as DecisionForm | undefined) ?? start;
  });
  const { category, percent, note } = form;
  const max = categoryMax(category);
  const change = (part: Partial<DecisionForm>) => {
    const next = { ...form, ...part };
    drafts.set(draftKey, next);
    setForm(next);
  };
  /** The percent as it is being typed: "33." must stay on screen for the 5 of "33.5". */
  const [typed, setTyped] = useState<string | null>(null);
  const [sending, setSending] = useState<"approve" | "reject" | null>(null);

  const name = storeName(dispute.store);
  const options = DISPUTE_CATEGORIES.map(({ id: value, max: cap }) => ({ value: value as string, label: categoryName(value), hint: t("upTo", { percent: cap }) }));
  if (!isKnownCategory(dispute.category)) options.unshift({ value: dispute.category, label: categoryName(dispute.category), hint: "" });

  const changeCategory = (next: string) => {
    const cap = categoryMax(next);
    // At the old limit means "all of it", so it follows the new one; otherwise it only shrinks to fit.
    change({ category: next, percent: percent === max ? cap : clampPercent(percent, cap) });
    save.clearError();
  };

  const decide = async (approved: number) => {
    setSending(approved === 0 ? "reject" : "approve");
    const input: DecisionInput = { approved_percent: approved };
    if (category !== dispute.category) input.category = category;
    if (note.trim() || dispute.decision_note) input.note = note.trim();
    let updated: ScoreDispute | null = null;
    const ok = await save.run(async () => {
      updated = await kpiService.decideDispute(dispute, input);
    });
    setSending(null);
    if (!ok || !updated) return;
    drafts.delete(draftKey);
    onDecided(dispute, updated);
  };

  const failure = save.error;
  const outside = failure ? (failure.code === "VALIDATION" ? failure.messageOutside("approved_percent", "category", "note") : errorText(failure)) : null;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="font-heading text-[22px] leading-tight font-semibold wrap-anywhere">
            {t("rowTitle", { line: lineName(dispute.line, facts), date: shortDay(dispute.week_start, locale) })}
          </h2>
          <p className="mt-0.5 wrap-anywhere text-muted-foreground">
            {name === dispute.store ? name : `${name} (${dispute.store})`}
            <br />
            {tDispute("sent", { name: dispute.submitted_by ?? tDispute("somebody"), date: momentDay(dispute.submitted_at, locale) })}
          </p>
        </div>
        {loading ? (
          <Skeleton className="h-11 w-16" />
        ) : (
          facts && (
            <div className="text-end tabular-nums motion-safe:animate-in motion-safe:fade-in-0">
              <p className={cn("font-heading text-[26px] leading-tight font-semibold", facts.lost > 0 ? KPI_TEXT.red : "text-muted-foreground")}>
                {facts.lost > 0 ? points(-facts.lost) : "0"}
              </p>
              <p className="text-xs text-muted-foreground">{facts.max === null ? t("lost") : t("lostOf", { max: points(facts.max) })}</p>
            </div>
          )
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-[13px] font-semibold">{t("said")}</h3>
        {/* Their own words, in whichever language they wrote. */}
        <p dir="auto" className="max-w-[62ch] text-base rtl:max-w-none whitespace-pre-line wrap-anywhere">
          {dispute.reason}
        </p>
        {dispute.files.length > 0 ? <DisputeFiles files={dispute.files} /> : <p className="text-muted-foreground">{t("noFiles")}</p>}
      </div>

      {decided && (
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md bg-muted px-3 py-2 text-[13px]">
          <DisputeChip status={dispute.status} className="bg-card" />
          {t("decidedBy", {
            percent: points(dispute.approved_percent ?? 0),
            name: dispute.decided_by ?? tDispute("somebody"),
            date: momentDay(dispute.decided_at, locale),
          })}
        </p>
      )}

      <div className="flex min-w-0 flex-col gap-4.5 border-t pt-5">
        <div className="flex flex-wrap gap-x-6 gap-y-4">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
            <label htmlFor={`${id}-category`} className="font-semibold">
              {t("category")}
            </label>
            <KpiSelect
              id={`${id}-category`}
              options={options}
              value={category}
              onChange={changeCategory}
              placeholder={t("category")}
              searchPlaceholder={t("categorySearch")}
              invalid={!!failure?.fieldMessage("category")}
              disabled={save.busy}
            />
            <KpiFieldError>{failure?.fieldMessage("category")}</KpiFieldError>
            <p className="text-xs text-muted-foreground">{t("categoryHint")}</p>
          </div>

          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1.5">
            <label htmlFor={`${id}-percent`} className="font-semibold">
              {t("giveBack")}
            </label>
            <div className="flex h-11 items-center gap-4" dir="ltr">
              <Slider
                aria-label={t("giveBack")}
                min={0}
                max={max}
                step={STEP}
                value={[percent]}
                onValueChange={([next]) => change({ percent: next })}
                disabled={save.busy}
                className="h-11 flex-1 [&_[data-slot=slider-thumb]]:size-6"
              />
              <span className="flex h-11 shrink-0 items-center rounded-lg border bg-card pe-3 has-focus-visible:ring-2 has-focus-visible:ring-ring">
                <input
                  id={`${id}-percent`}
                  type="text"
                  inputMode="numeric"
                  value={typed ?? percent}
                  onChange={(event) => {
                    const next = readPercent(event.target.value);
                    setTyped(next > max ? null : event.target.value.slice(0, 5));
                    change({ percent: clampPercent(next, max) });
                  }}
                  onBlur={() => setTyped(null)}
                  onFocus={(event) => event.target.select()}
                  disabled={save.busy}
                  className="h-full w-12 bg-transparent ps-2 pe-1 text-end text-base font-semibold tabular-nums outline-none"
                />
                <span aria-hidden className="font-semibold">
                  %
                </span>
              </span>
            </div>
            <KpiFieldError>{failure?.fieldMessage("approved_percent")}</KpiFieldError>
            <p className="text-xs text-muted-foreground">{t("cap", { percent: max })}</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-note`} className="font-semibold">
            {t("note")} <span className="font-normal text-muted-foreground">{t("optional")}</span>
          </label>
          <Textarea
            dir="auto"
            id={`${id}-note`}
            rows={2}
            value={note}
            onChange={(event) => change({ note: event.target.value })}
            placeholder={t("noteHint")}
            disabled={save.busy}
            className="max-h-48 min-h-18 rounded-lg bg-card text-base sm:text-sm"
          />
          <KpiFieldError>{failure?.fieldMessage("note")}</KpiFieldError>
        </div>

        {outside && (
          <KpiNotice tone="error" icon={TriangleAlert} role="alert">
            {outside}
          </KpiNotice>
        )}

        {/* In the phone's sheet the buttons stay in view, however long the message is. */}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 in-data-[slot=sheet-content]:sticky in-data-[slot=sheet-content]:bottom-0 in-data-[slot=sheet-content]:-mx-5 in-data-[slot=sheet-content]:border-t in-data-[slot=sheet-content]:bg-card in-data-[slot=sheet-content]:px-5 in-data-[slot=sheet-content]:pt-2.5 in-data-[slot=sheet-content]:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <p className="flex-1 basis-48 text-[13px] text-muted-foreground">{decided ? t("canChange") : t("storeSees")}</p>
          <div className="flex w-full gap-2 sm:w-auto">
            <Button
              variant="outline"
              className={cn(KPI_CONTROL, "flex-1 bg-card sm:flex-none", KPI_TEXT.red)}
              disabled={save.busy}
              onClick={() => void decide(0)}
            >
              {sending === "reject" && <Loader2 className="animate-spin" aria-hidden />}
              {t("reject")}
            </Button>
            <Button className={cn(KPI_CONTROL, "flex-1 tabular-nums sm:flex-none")} disabled={save.busy || percent === 0} onClick={() => void decide(percent)}>
              {sending === "approve" && <Loader2 className="animate-spin" aria-hidden />}
              {percent === 0 ? t("approveNone") : t("approve", { percent })}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
