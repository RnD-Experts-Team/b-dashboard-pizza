"use client";

import { useDeferredValue, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { CalendarClock, Loader2, Pencil, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { kpiService } from "@/lib/api/services/kpi.service";
import { useDraft, useListDraft } from "@/lib/hooks/use-draft";
import { useKpiStores } from "@/lib/hooks/use-kpi";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import { useKpiWrite } from "@/lib/hooks/use-kpi-write";
import { toKpiError, type KpiError } from "@/lib/kpi/errors";
import { shortDay, weekdayDay } from "@/lib/kpi/format";
import { ranKey, whoRan } from "@/lib/kpi/managers";
import { addDaysTo, addableWeeks, dayKey, periodKey } from "@/lib/kpi/periods";
import { doublerIds, fillOf, ranList, sameMembers, withDoublers, withEdit, withRan, withWeeks } from "@/lib/kpi/setup";
import { playSfx } from "@/lib/uisfx/play";
import { cn } from "@/lib/utils";
import type { KpiPerson, KpiWeek, PeriodKpiResponse } from "@/types/kpi.types";
import { KpiDialogContent } from "../shared/kpi-dialog";
import { KpiMultiSelect, KpiSelect } from "../shared/kpi-picker";
import { KPI_CONTROL, KPI_TONE, KpiCard, KpiCardHeader, KpiNotice } from "../shared/kpi-ui";
import { useKpiManagement } from "./context";
import { usePeopleFailure, usePeopleOptions } from "./flex-tab";
import { ListSearch } from "./list-search";

const SEARCH_FROM = 8;
/** A save replaces a whole list, so it is built on one no older than this: somebody else may have changed it. */
const LIST_AGE_MS = 2 * 60_000;
const DAYS_IN_WEEK = 7;

/** Every sentence a refused save can carry: its fields first, then its message. */
function useSaveMessage(): (error: KpiError | null) => string | null {
  const errorText = useKpiErrorText();
  return (error) => (error ? (Object.values(error.fields)[0]?.[0] ?? errorText(error)) : null);
}

export function SetupTab({ data }: { data: PeriodKpiResponse }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-4">
        <WeeksCard data={data} />
        <StoreOfMonthCard data={data} />
        <DoublersCard data={data} />
      </div>
      <WhoRanCard data={data} />
    </div>
  );
}

/** One setting: its title, its control, and Save only once something has changed. */
function SettingCard({
  title,
  hint,
  dirty,
  blocked,
  busy,
  error,
  onSave,
  onReset,
  children,
  guideId,
}: {
  title: string;
  hint: string;
  dirty: boolean;
  /** Why it can't be saved as it is. */
  blocked?: string | null;
  busy: boolean;
  error: KpiError | null;
  onSave: () => void;
  onReset: () => void;
  children: ReactNode;
  guideId?: string;
}) {
  const t = useTranslations("kpi.setup");
  const message = useSaveMessage()(error);
  return (
    <KpiCard aria-label={title} data-guide-id={guideId} className="flex flex-col gap-3.5 p-4 sm:p-5">
      <div>
        <h2 className="font-heading text-lg leading-tight font-semibold">{title}</h2>
        <p className="mt-0.5 text-pretty text-muted-foreground">{hint}</p>
      </div>
      {children}
      {message && (
        <KpiNotice tone="error" icon={TriangleAlert} role="alert">
          {message}
        </KpiNotice>
      )}
      <AnimatePresence initial={false}>
        {dirty && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="-mx-1 overflow-hidden"
          >
            {/* The inner padding leaves room for the focus rings. */}
            <div className="flex flex-col gap-2 p-1">
              {blocked && <p className="text-[13px] text-muted-foreground">{blocked}</p>}
              <div className="flex gap-2">
                <Button variant="outline" className={cn(KPI_CONTROL, "flex-1 bg-card")} disabled={busy} onClick={onReset}>
                  {t("undo")}
                </Button>
                <Button className={cn(KPI_CONTROL, "flex-1")} disabled={busy || !!blocked} onClick={onSave}>
                  {busy && <Loader2 className="animate-spin" aria-hidden />}
                  {t("save")}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </KpiCard>
  );
}

type Shown = (data: PeriodKpiResponse) => PeriodKpiResponse;

/**
 * Saves one setting. `action` resolves to how the saved value looks in the numbers on
 * screen: it is shown at once, so neither the old value nor a failed reload can bring
 * the old list back for the next save to send again. Then the KPIs load anew.
 */
function useSaveSetting() {
  const { kpi, refreshPeriod } = useKpiManagement();
  const write = useKpiWrite();
  const save = async (action: () => Promise<Shown>, done: () => void, message: string) => {
    const ok = await write.run(async () => {
      try {
        kpi.patch(await action(), true);
      } catch (err) {
        // It may have been saved after all, so the next save looks at the list again first.
        if (toKpiError(err).mayHaveLanded) kpi.expire();
        throw err;
      }
    });
    if (!ok) return;
    done();
    playSfx("success");
    toast.success(message);
    void refreshPeriod();
  };
  return { ...write, save };
}

function WeeksCard({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.setup.weeks");
  const tPeriod = useTranslations("kpi.period");
  const locale = useLocale();
  const id = useId();
  const { period, kpi, drafts } = useKpiManagement();
  const saved = useMemo(() => data.weeks.map((week) => week.week_start), [data.weeks]);
  const draft = useListDraft<string>(drafts, `weeks:${periodKey(period)}`, saved);
  const chosen = [...draft.value].sort();
  const { save, busy, error, clearError } = useSaveSetting();

  const range = (start: string) => tPeriod("range", { from: shortDay(start, locale), to: shortDay(addDaysTo(start, 6), locale) });
  const moved = addableWeeks(period, chosen);
  const change = (weeks: string[]) => {
    clearError();
    draft.change(weeks);
  };
  const submit = async (): Promise<Shown> => {
    const fresh = await kpi.latest(LIST_AGE_MS);
    const weeks = withEdit(fresh.weeks.map((week) => week.week_start), draft.edit).sort();
    const now = await kpiService.setWeeks(period, weeks);
    return (numbers) => withWeeks(numbers, now, dayKey(new Date()));
  };

  return (
    <SettingCard
      title={t("title")}
      hint={t("hint")}
      guideId="kpi-setup-weeks"
      dirty={draft.dirty}
      blocked={chosen.length === 0 ? t("needOne") : null}
      busy={busy}
      error={error}
      onReset={() => {
        clearError();
        draft.reset();
      }}
      onSave={() => void save(submit, draft.reset, t("saved"))}
    >
      <ul>
        <AnimatePresence initial={false}>
          {chosen.map((start) => (
            <motion.li
              key={start}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="overflow-hidden border-b"
            >
              <div className="flex min-h-11 items-center gap-2">
                <span className="min-w-0 flex-1 font-medium">
                  {range(start)}
                  {!saved.includes(start) && <span className="ms-2 text-xs font-normal text-muted-foreground">{t("new")}</span>}
                </span>
                <button
                  type="button"
                  aria-label={t("remove", { week: range(start) })}
                  disabled={busy}
                  onClick={() => change(chosen.filter((week) => week !== start))}
                  className="grid size-11 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-40"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-add`} className="font-semibold">
          {t("add")}
        </label>
        <KpiSelect
          id={`${id}-add`}
          options={moved.map(({ week_start, from }) => ({
            value: week_start,
            label: range(week_start),
            hint: from ? t("from", { period: from.period }) : undefined,
          }))}
          value={null}
          onChange={(start) => change([...chosen, start])}
          placeholder={t("choose")}
          searchPlaceholder={t("search")}
          disabled={busy}
        />
      </div>
    </SettingCard>
  );
}

function StoreOfMonthCard({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.setup.storeOfMonth");
  const id = useId();
  const { period, storeName, drafts } = useKpiManagement();
  const { stores } = useKpiStores();
  const draft = useDraft<string | null>(drafts, `store-of-month:${periodKey(period)}`, data.store_of_month);
  const { save, busy, error, clearError } = useSaveSetting();

  // The period's own stores, plus any the dashboard knows that aren't in it yet.
  const options = useMemo(() => {
    const numbers = new Set([...data.stores.map((s) => s.store), ...stores.map((s) => s.number)]);
    if (data.store_of_month) numbers.add(data.store_of_month);
    const rows = [...numbers].map((number) => {
      const name = storeName(number);
      return { value: number, label: name, hint: name === number ? undefined : number };
    });
    return [{ value: "", label: t("nobody") }, ...rows.sort((a, b) => a.label.localeCompare(b.label))];
  }, [data.stores, data.store_of_month, stores, storeName, t]);

  const submit = async (): Promise<Shown> => {
    await kpiService.setStoreOfMonth(period, draft.value);
    return (numbers) => ({ ...numbers, store_of_month: draft.value });
  };

  return (
    <SettingCard
      title={t("title")}
      hint={t("hint")}
      guideId="kpi-setup-store"
      dirty={draft.dirty}
      busy={busy}
      error={error}
      onReset={() => {
        clearError();
        draft.reset();
      }}
      onSave={() => void save(submit, draft.reset, t("saved"))}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-store`} className="font-semibold">
          {t("store")}
        </label>
        <KpiSelect
          id={`${id}-store`}
          options={options}
          value={draft.value ?? ""}
          onChange={(value) => {
            clearError();
            draft.change(value || null);
          }}
          placeholder={t("nobody")}
          searchPlaceholder={t("search")}
          disabled={busy}
        />
      </div>
    </SettingCard>
  );
}

function DoublersCard({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.setup.doublers");
  const id = useId();
  const { period, people, kpi, drafts } = useKpiManagement();
  const options = usePeopleOptions(data);
  const failed = usePeopleFailure();
  const saved = useMemo(() => doublerIds(data).map(String), [data]);
  const draft = useListDraft<string>(drafts, `doublers:${periodKey(period)}`, saved);
  const { save, busy, error, clearError } = useSaveSetting();
  const change = (next: string[]) => {
    clearError();
    draft.change(next);
  };
  const submit = async (): Promise<Shown> => {
    const fresh = await kpi.latest(LIST_AGE_MS);
    const now = await kpiService.setDoublers(period, withEdit(doublerIds(fresh).map(String), draft.edit).map(Number));
    return (numbers) => withDoublers(numbers, now);
  };

  return (
    <SettingCard
      title={t("title")}
      hint={t("hint")}
      guideId="kpi-setup-doublers"
      dirty={draft.dirty}
      busy={busy}
      error={error}
      onReset={() => {
        clearError();
        draft.reset();
      }}
      onSave={() => void save(submit, draft.reset, t("saved"))}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-people`} className="font-semibold">
          {t("people")}
        </label>
        <KpiMultiSelect
          id={`${id}-people`}
          options={options}
          value={draft.value}
          onChange={change}
          placeholder={t("nobody")}
          searchPlaceholder={t("search")}
          loading={people.loading}
          failed={failed}
          disabled={busy}
        />
      </div>
      <PickedPeople ids={draft.value} options={options} onRemove={(value) => change(draft.value.filter((v) => v !== value))} disabled={busy} />
    </SettingCard>
  );
}

/** Everyone picked, by name, each with its own way out. */
function PickedPeople({
  ids,
  options,
  onRemove,
  disabled,
}: {
  ids: readonly string[];
  options: readonly { value: string; label: string }[];
  onRemove: (value: string) => void;
  disabled: boolean;
}) {
  const t = useTranslations("kpi.setup");
  if (ids.length === 0) return null;
  const names = new Map(options.map((option) => [option.value, option.label]));
  return (
    <ul className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
      {ids.map((id) => (
        <li key={id} className="flex max-w-full items-center rounded-full bg-muted ps-3 text-[13px] font-medium motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-95">
          <span className="truncate" title={names.get(id)}>{names.get(id) ?? `#${id}`}</span>
          <button
            type="button"
            disabled={disabled}
            aria-label={t("removePerson", { name: names.get(id) ?? id })}
            onClick={() => onRemove(id)}
            className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-40"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

interface Cell {
  week: KpiWeek;
  store: string;
}

const ROW = "@[760px]/kpi:grid @[760px]/kpi:grid-cols-(--cols) @[760px]/kpi:items-stretch @[760px]/kpi:gap-x-1.5";

function WhoRanCard({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.setup.whoRan");
  const tPeriod = useTranslations("kpi.period");
  const locale = useLocale();
  const { storeName } = useKpiManagement();
  const [query, setQuery] = useState("");
  const [cell, setCell] = useState<Cell | null>(null);
  const needle = useDeferredValue(query).trim().toLowerCase();
  const ran = useMemo(() => whoRan(data), [data]);

  const stores = useMemo(
    () =>
      data.stores
        .map((s) => ({ number: s.store, name: storeName(s.store) }))
        .filter(({ number, name }) => !needle || number.toLowerCase().includes(needle) || name.toLowerCase().includes(needle))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.stores, needle, storeName],
  );
  const range = (week: KpiWeek) => tPeriod("range", { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) });
  const style = { "--cols": `minmax(150px,1fr) repeat(${data.weeks.length}, minmax(120px,1.2fr))` } as React.CSSProperties;

  return (
    <KpiCard aria-label={t("title")} data-guide-id="kpi-who-ran" style={style}>
      <KpiCardHeader title={t("title")} note={t("hint")}>
        {data.stores.length > SEARCH_FROM && (
          <ListSearch value={query} onChange={setQuery} placeholder={t("search")} className="w-full @[640px]/kpi:w-64" />
        )}
      </KpiCardHeader>
      <div className="overflow-x-auto">
        <div className="@[760px]/kpi:min-w-fit">
          <div aria-hidden className={cn("hidden border-b px-5 py-2.5 text-xs font-semibold text-muted-foreground", ROW)}>
            <span>{t("store")}</span>
            {data.weeks.map((week) => (
              <span key={week.week_start} className="px-2.5">
                {range(week)}
              </span>
            ))}
          </div>
          {stores.length === 0 ? (
            <p className="px-5 py-10 text-center text-muted-foreground">{data.stores.length === 0 ? t("noStores") : t("noMatch")}</p>
          ) : (
            <ul>
              {stores.map(({ number, name }) => (
                <li key={number} className={cn("border-b px-4 py-3 last:border-b-0 @[760px]/kpi:px-5 @[760px]/kpi:py-1", ROW)}>
                  <div className="mb-1.5 min-w-0 self-center @[760px]/kpi:mb-0">
                    <p className="font-semibold wrap-anywhere">{name}</p>
                    {name !== number && <p className="text-xs text-muted-foreground tabular-nums">{number}</p>}
                  </div>
                  {data.weeks.map((week) => {
                    const people = ran.get(ranKey(week.week_start, number)) ?? [];
                    const names = people.map((person) => person.name).join(", ");
                    return (
                      <button
                        key={week.week_start}
                        type="button"
                        aria-label={t("edit", { store: name, week: range(week), names: names || t("nobody") })}
                        onClick={() => setCell({ week, store: number })}
                        className="group flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-start outline-none transition-colors duration-200 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        <span className="w-14 shrink-0 text-xs text-muted-foreground @[760px]/kpi:hidden">{shortDay(week.week_start, locale)}</span>
                        <span className={cn("min-w-0 flex-1 wrap-anywhere", !names && "text-muted-foreground")}>{names || t("nobody")}</span>
                        <Pencil
                          className="size-3.5 shrink-0 text-muted-foreground transition-opacity @[760px]/kpi:opacity-0 @[760px]/kpi:group-hover:opacity-100 @[760px]/kpi:group-focus-visible:opacity-100"
                          aria-hidden
                        />
                      </button>
                    );
                  })}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <WhoRanDialog data={data} cell={cell} current={cell ? (ran.get(ranKey(cell.week.week_start, cell.store)) ?? []) : []} onClose={() => setCell(null)} />
    </KpiCard>
  );
}

function WhoRanDialog({ data, cell, current, onClose }: { data: PeriodKpiResponse; cell: Cell | null; current: KpiPerson[]; onClose: () => void }) {
  // The last cell stays while the dialog animates away. Every opening is a new form:
  // one that was cancelled must not come back with its edit, ready to be saved.
  const [shown, setShown] = useState<{ cell: Cell; current: KpiPerson[]; opening: number } | null>(null);
  if (cell && cell !== shown?.cell) setShown({ cell, current, opening: (shown?.opening ?? 0) + 1 });
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={cell !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      {shown && (
        <WhoRanForm
          key={shown.opening}
          data={data}
          cell={shown.cell}
          current={shown.current}
          onBusy={setBusy}
          onClose={onClose}
        />
      )}
    </Dialog>
  );
}

function WhoRanForm({
  data,
  cell,
  current,
  onBusy,
  onClose,
}: {
  data: PeriodKpiResponse;
  cell: Cell;
  current: KpiPerson[];
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const t = useTranslations("kpi.setup.whoRan");
  const tSetup = useTranslations("kpi.setup");
  const locale = useLocale();
  const id = useId();
  const { people, storeName, kpi } = useKpiManagement();
  const options = usePeopleOptions(data);
  const failed = usePeopleFailure();
  const saved = current.map((person) => String(person.id));
  const [picked, setPicked] = useState(saved);
  const { save, busy, error } = useSaveSetting();
  const message = useSaveMessage()(error);
  const unchanged = sameMembers(picked, saved);
  const { store, week } = cell;
  const fill = fillOf(week, dayKey(new Date()));
  const range = { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) };
  const [askingNobody, setAskingNobody] = useState(false);
  const saveButton = useRef<HTMLButtonElement>(null);

  const submit = async () => {
    onBusy(true);
    await save(
      async () => {
        const now = whoRan(await kpi.latest(LIST_AGE_MS)).get(ranKey(week.week_start, store)) ?? [];
        const ids = ranList(now.map((person) => String(person.id)), saved, picked).map(Number);
        const names = new Map([...options.map(({ value, label }) => [Number(value), label] as const), ...now.map(({ id, name }) => [id, name] as const)]);
        const kept = await kpiService.setStoreManagers(week.week_start, store, ids);
        return (numbers) => withRan(numbers, week.week_start, store, kept.map((id) => ({ id, name: names.get(id) ?? `#${id}` })));
      },
      onClose,
      t("saved"),
    );
    onBusy(false);
  };

  return (
    <KpiDialogContent
      title={t("question", { store: storeName(store) })}
      description={t("weekOf", range)}
      locked={busy}
      className="sm:max-w-[480px]"
      footer={
        <>
          {message && (
            <KpiNotice tone="error" icon={TriangleAlert} role="alert">
              {message}
            </KpiNotice>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" className={cn(KPI_CONTROL, "flex-1 bg-card sm:flex-none")} disabled={busy} onClick={onClose}>
              {tSetup("cancel")}
            </Button>
            <Button
              ref={saveButton}
              className={cn(KPI_CONTROL, "flex-1 sm:flex-none")}
              disabled={busy || unchanged}
              onClick={() => (picked.length === 0 ? setAskingNobody(true) : void submit())}
            >
              {busy && <Loader2 className="animate-spin" aria-hidden />}
              {tSetup("save")}
            </Button>
          </div>
        </>
      }
    >
      {/* On every day, never only on some: a saved list is final, and a name left out loses their KPI. */}
      <KpiNotice tone="warning" icon={TriangleAlert}>
        <strong>{t("fullList.title")}</strong> {t("fullList.body")}
      </KpiNotice>
      {fill && (
        <KpiNotice tone="neutral" icon={CalendarClock}>
          {fill === "later" ? t("wait.later", { date: weekdayDay(addDaysTo(week.week_start, DAYS_IN_WEEK), locale) }) : t("wait.recent")}
        </KpiNotice>
      )}
      <div className="flex min-w-0 flex-col gap-1.5 pb-2">
        <label htmlFor={`${id}-people`} className="font-semibold">
          {t("people")}
        </label>
        <KpiMultiSelect
          id={`${id}-people`}
          options={options}
          value={picked}
          onChange={setPicked}
          placeholder={t("nobody")}
          searchPlaceholder={t("searchPeople")}
          loading={people.loading}
          failed={failed}
          disabled={busy}
        />
        <p className="mb-1.5 text-xs text-muted-foreground">{t("emptyMeans")}</p>
        <PickedPeople ids={picked} options={options} disabled={busy} onRemove={(value) => setPicked(picked.filter((v) => v !== value))} />
      </div>
      <AlertDialog open={askingNobody} onOpenChange={setAskingNobody}>
        <AlertDialogContent
          className={cn("gap-5 rounded-xl bg-card sm:max-w-[420px]", KPI_TONE)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            saveButton.current?.focus();
          }}
        >
          <AlertDialogHeader className="text-start">
            <AlertDialogTitle className="text-xl leading-tight wrap-anywhere">{t("askNobody.title", { store: storeName(store) })}</AlertDialogTitle>
            <AlertDialogDescription className="text-pretty">{t("askNobody.body", range)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className={cn(KPI_CONTROL, "bg-card")}>{t("askNobody.back")}</AlertDialogCancel>
            <AlertDialogAction className={KPI_CONTROL} onClick={() => void submit()}>
              {t("askNobody.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </KpiDialogContent>
  );
}
