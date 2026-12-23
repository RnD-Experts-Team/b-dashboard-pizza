"use client";

import { useId, useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocale, useTranslations } from "next-intl";
import { CalendarCheck2, Check, Loader2, Plus, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { kpiService } from "@/lib/api/services/kpi.service";
import { useFlexSuggestions } from "@/lib/hooks/use-kpi";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import { useKpiWrite } from "@/lib/hooks/use-kpi-write";
import { toKpiError } from "@/lib/kpi/errors";
import { shortDay, weekdayDay } from "@/lib/kpi/format";
import { recordedFlexDays, type RecordedFlexDay } from "@/lib/kpi/managers";
import { addDaysTo } from "@/lib/kpi/periods";
import { playSfx } from "@/lib/uisfx/play";
import { cn } from "@/lib/utils";
import type { FlexDayInput, FlexSuggestion, PeriodKpiResponse } from "@/types/kpi.types";
import { KpiSelect, type KpiOption } from "../shared/kpi-picker";
import { KpiLoading } from "../shared/kpi-states";
import { KPI_CONTROL, KpiCard, KpiCardHeader, KpiChip, KpiDelta, KpiFieldError, KpiNotice } from "../shared/kpi-ui";
import { useKpiManagement, useRefreshableList } from "./context";

const DAYS_IN_WEEK = 7;

/** Everyone for the pickers, with this period's managers first and marked. */
export function usePeopleOptions(data: PeriodKpiResponse): KpiOption[] {
  const t = useTranslations("kpi.position");
  const { people } = useKpiManagement();
  return useMemo(() => {
    const managers = new Map(data.managers.map((m) => [m.user_id, m]));
    const known = new Map(data.managers.map((m) => [m.user_id, m.name]));
    for (const person of people.data ?? []) if (!known.has(person.id)) known.set(person.id, person.name);
    return [...known]
      .map(([id, name]) => {
        const manager = managers.get(id);
        const hint = manager ? (manager.position === "Doubler" ? t("doubler") : t("manager")) : undefined;
        return { value: String(id), label: name, hint };
      })
      .sort((a, b) => Number(!!b.hint) - Number(!!a.hint) || a.label.localeCompare(b.label));
  }, [data.managers, people.data, t]);
}

/** The list of names failed: the pickers say so and offer another try. */
export function usePeopleFailure() {
  const { people } = useKpiManagement();
  const errorText = useKpiErrorText();
  return people.error ? { message: errorText(people.error), onRetry: people.retry } : null;
}

export function FlexTab({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.flex");
  const { period, refreshPeriod } = useKpiManagement();
  const errorText = useKpiErrorText();
  const suggestions = useFlexSuggestions(period, true);
  useRefreshableList(suggestions.refresh);
  const recorded = useMemo(() => recordedFlexDays(data), [data]);

  // Only the numbers load again. The suggestions stay as they are, with "Added" on
  // the days that were, and are asked for anew the next time this tab opens.
  const reload = refreshPeriod;

  return (
    <div className="flex min-w-0 flex-col gap-4 @[900px]/kpi:flex-row @[900px]/kpi:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div data-guide-id="kpi-suggestions" className="flex min-w-0 flex-col gap-4">
          {suggestions.error ? (
            <KpiNotice
              tone="error"
              icon={TriangleAlert}
              role="alert"
              action={
                suggestions.error.retryable && (
                  <Button variant="outline" className="h-10 bg-card text-foreground" onClick={suggestions.retry}>
                    {t("tryAgain")}
                  </Button>
                )
              }
            >
              <strong>{t("suggestionsFailed")}</strong> {errorText(suggestions.error)}
            </KpiNotice>
          ) : suggestions.loading ? (
            <KpiLoading className="flex flex-col gap-3 rounded-lg border bg-card p-5">
              <Skeleton className="h-6 w-4/5" />
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </KpiLoading>
          ) : suggestions.data?.length ? (
            <AnimatePresence initial={false}>
              {suggestions.data.map((suggestion) => (
                <motion.div
                  key={`${suggestion.user_id}-${suggestion.week_start}`}
                  layout="position"
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.25 }}
                  className="min-w-0 overflow-hidden"
                >
                  <SuggestionCard suggestion={suggestion} data={data} recorded={recorded} reload={reload} />
                </motion.div>
              ))}
            </AnimatePresence>
          ) : (
            <p className="flex items-center gap-2.5 rounded-lg border border-dashed border-foreground/20 bg-card px-4 py-4 text-muted-foreground">
              <CalendarCheck2 className="size-4.5 shrink-0" aria-hidden />
              {t("noSuggestions")}
            </p>
          )}
        </div>
        <RecordedDays days={recorded} reload={reload} />
      </div>
      <AddFlexDay data={data} reload={reload} />
    </div>
  );
}

function SuggestionCard({
  suggestion,
  data,
  recorded,
  reload,
}: {
  suggestion: FlexSuggestion;
  data: PeriodKpiResponse;
  recorded: RecordedFlexDay[];
  reload: () => Promise<boolean>;
}) {
  const t = useTranslations("kpi.flex");
  const locale = useLocale();
  const { storeName } = useKpiManagement();
  return (
    <KpiCard aria-label={t("suggestionFor", { name: suggestion.name })} className="p-4 sm:p-5">
      <h2 className="font-heading text-xl leading-snug font-semibold text-pretty wrap-anywhere">
        {t("question", { name: suggestion.name, off: suggestion.days_off, extra: suggestion.extra_days })}
      </h2>
      <p className="mt-0.5 mb-3 wrap-anywhere text-muted-foreground">
        {t("weekAndStores", {
          from: shortDay(suggestion.week_start, locale),
          to: shortDay(addDaysTo(suggestion.week_start, DAYS_IN_WEEK - 1), locale),
          stores: suggestion.stores.map(storeName).join(", ") || t("noStore"),
        })}
      </p>
      <ul>
        {suggestion.days.map((day) => (
          <SuggestedDay
            key={day.date}
            day={day}
            suggestion={suggestion}
            data={data}
            added={recorded.some((item) => item.date === day.date && item.absent?.user_id === suggestion.user_id)}
            reload={reload}
          />
        ))}
      </ul>
    </KpiCard>
  );
}

function SuggestedDay({
  day,
  suggestion,
  data,
  added,
  reload,
}: {
  day: FlexSuggestion["days"][number];
  suggestion: FlexSuggestion;
  data: PeriodKpiResponse;
  added: boolean;
  reload: () => Promise<boolean>;
}) {
  const t = useTranslations("kpi.flex");
  const locale = useLocale();
  const errorText = useKpiErrorText();
  const everyone = usePeopleOptions(data);
  const failed = usePeopleFailure();
  const { people } = useKpiManagement();
  const save = useKpiWrite();
  const only = day.covered_by.length === 1 ? String(day.covered_by[0].user_id) : null;
  const [picked, setPicked] = useState<string | null>(only);
  const label = weekdayDay(day.date, locale);

  // Nobody listed as covering still leaves the question open: then anyone can be picked.
  const options =
    day.covered_by.length > 0
      ? day.covered_by.map((person) => ({ value: String(person.user_id), label: person.name }))
      : everyone.filter((option) => option.value !== String(suggestion.user_id));

  const add = async () => {
    if (!picked) return;
    const ok = await save.run(async () => {
      await kpiService.addFlexDay({ date: day.date, absent_user_id: suggestion.user_id, covering_user_id: Number(picked) });
      await reload();
    });
    if (ok) {
      playSfx("success");
      toast.success(t("addedToast", { name: suggestion.name, date: label }));
    }
  };

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t py-2.5 last:pb-0">
      <strong className="shrink-0 basis-full @[560px]/kpi:basis-28">{label}</strong>
      {only ? (
        <span className="min-w-0 flex-1 wrap-anywhere">{t("coveredBy", { name: day.covered_by[0].name })}</span>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="hidden shrink-0 @[560px]/kpi:inline">{t("coveredByLabel")}</span>
          <KpiSelect
            options={options}
            value={picked}
            onChange={setPicked}
            placeholder={t("pickPerson")}
            searchPlaceholder={t("searchName")}
            ariaLabel={t("whoCoveredOn", { date: label })}
            loading={day.covered_by.length === 0 && people.loading}
            failed={failed}
            disabled={added || save.busy}
          />
        </span>
      )}
      {added ? (
        // As tall as the button it replaces, so the list doesn't move under the next press.
        <span className="flex h-11 items-center">
          <KpiChip icon={Check} className="bg-emerald-100 text-emerald-800 motion-safe:animate-in motion-safe:zoom-in-90 dark:bg-emerald-400/15 dark:text-emerald-300">
            {t("added")}
          </KpiChip>
        </span>
      ) : (
        <Button
          variant="outline"
          className={cn(KPI_CONTROL, "bg-card")}
          aria-label={t("addDay", { date: label })}
          disabled={save.busy || !picked}
          onClick={() => void add()}
        >
          {save.busy ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />}
          {t("add")}
        </Button>
      )}
      {save.error && (
        <div className="basis-full">
          <KpiFieldError>{errorText(save.error)}</KpiFieldError>
        </div>
      )}
    </li>
  );
}

function RecordedDays({ days, reload }: { days: RecordedFlexDay[]; reload: () => Promise<boolean> }) {
  const t = useTranslations("kpi.flex");
  const locale = useLocale();
  const errorText = useKpiErrorText();
  const [removing, setRemoving] = useState<number | null>(null);

  const remove = async (day: RecordedFlexDay) => {
    setRemoving(day.id);
    try {
      await kpiService.removeFlexDay(day.id);
      await reload();
      const { absent, covering } = day;
      toast.success(t("removedToast", { name: absent?.name ?? "", date: weekdayDay(day.date, locale) }), {
        action:
          absent && covering
            ? {
                label: t("undo"),
                onClick: () => void restore({ date: day.date, absent_user_id: absent.user_id, covering_user_id: covering.user_id }),
              }
            : undefined,
      });
    } catch (err) {
      toast.error(t("removeFailed"), { description: errorText(toKpiError(err)) });
    } finally {
      setRemoving(null);
    }
  };

  const restore = async (input: FlexDayInput) => {
    try {
      await kpiService.addFlexDay(input);
      await reload();
      toast.success(t("restored"));
    } catch (err) {
      toast.error(t("restoreFailed"), { description: errorText(toKpiError(err)) });
    }
  };

  return (
    <KpiCard aria-label={t("recorded")} data-guide-id="kpi-recorded">
      <KpiCardHeader title={t("recorded")} />
      {days.length === 0 ? (
        <p className="px-4 py-6 text-muted-foreground sm:px-5">{t("noneRecorded")}</p>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {days.map((day) => (
              <motion.li
                key={day.id}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="overflow-hidden border-b last:border-b-0"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
                  <strong className="w-28 shrink-0">{weekdayDay(day.date, locale)}</strong>
                  <div className="flex min-w-0 flex-1 basis-52 flex-wrap gap-x-5 gap-y-1">
                    {day.absent && (
                      <span className="wrap-anywhere">
                        {t("wasOff", { name: day.absent.name })} {day.absent.points !== null && <KpiDelta value={day.absent.points} />}
                      </span>
                    )}
                    {day.covering && (
                      <span className="wrap-anywhere">
                        {t("didCover", { name: day.covering.name })} {day.covering.points !== null && <KpiDelta value={day.covering.points} />}
                      </span>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    className={cn(KPI_CONTROL, "-me-2 px-3 text-red-700 hover:text-red-700 dark:text-red-400 dark:hover:text-red-400")}
                    disabled={removing !== null}
                    aria-label={t("removeDay", { name: day.absent?.name ?? "", date: weekdayDay(day.date, locale) })}
                    onClick={() => void remove(day)}
                  >
                    {removing === day.id ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
                    {t("remove")}
                  </Button>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </KpiCard>
  );
}

function AddFlexDay({ data, reload }: { data: PeriodKpiResponse; reload: () => Promise<boolean> }) {
  const t = useTranslations("kpi.flex");
  const tPeriod = useTranslations("kpi.period");
  const locale = useLocale();
  const id = useId();
  const errorText = useKpiErrorText();
  const { people } = useKpiManagement();
  const everyone = usePeopleOptions(data);
  const failed = usePeopleFailure();
  const save = useKpiWrite();
  const [date, setDate] = useState<string | null>(null);
  const [absent, setAbsent] = useState<string | null>(null);
  const [covering, setCovering] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  // Only the period's own days: its weeks can be changed by hand, so a calendar would offer wrong ones.
  const days = useMemo(
    () =>
      data.weeks.flatMap((week) =>
        Array.from({ length: DAYS_IN_WEEK }, (_, i) => addDaysTo(week.week_start, i)).map((day) => ({
          value: day,
          label: weekdayDay(day, locale),
          hint: tPeriod("range", { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) }),
        })),
      ),
    [data.weeks, locale, tPeriod],
  );

  const failure = save.error;
  const problem = (value: string | null, field: string) => failure?.fieldMessage(field) ?? (tried && !value ? t("required") : null);
  const outside = failure
    ? failure.code === "VALIDATION"
      ? failure.messageOutside("date", "absent_user_id", "covering_user_id")
      : errorText(failure)
    : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (!date || !absent || !covering) return;
    const ok = await save.run(async () => {
      await kpiService.addFlexDay({ date, absent_user_id: Number(absent), covering_user_id: Number(covering) });
      await reload();
    });
    if (!ok) return;
    playSfx("success");
    toast.success(t("addedToast", { name: everyone.find((p) => p.value === absent)?.label ?? "", date: weekdayDay(date, locale) }));
    setTried(false);
    setDate(null);
    setAbsent(null);
    setCovering(null);
  };

  const field = (name: "date" | "absent" | "covering", label: string, control: React.ReactNode, message: string | null) => (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={`${id}-${name}`} className="font-semibold">
        {label}
      </label>
      {control}
      <KpiFieldError id={`${id}-${name}-note`}>{message}</KpiFieldError>
    </div>
  );
  const without = (other: string | null) => everyone.map((option) => (option.value === other ? { ...option, disabled: true } : option));
  const picker = { searchPlaceholder: t("searchName"), placeholder: t("pickPerson"), loading: people.loading, failed, disabled: save.busy };

  return (
    <KpiCard aria-label={t("byHand")} data-guide-id="kpi-add-flex" className="w-full p-4 sm:p-5 @[900px]/kpi:w-80 @[900px]/kpi:shrink-0">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div>
          <h2 className="font-heading text-lg leading-tight font-semibold">{t("byHand")}</h2>
          <p className="mt-0.5 text-muted-foreground">{t("byHandHint")}</p>
        </div>
        {field(
          "date",
          t("date"),
          <KpiSelect
            id={`${id}-date`}
            options={days}
            value={date}
            onChange={setDate}
            placeholder={t("pickDay")}
            searchPlaceholder={t("searchDay")}
            invalid={!!problem(date, "date")}
            describedBy={`${id}-date-note`}
            disabled={save.busy}
          />,
          problem(date, "date"),
        )}
        {field(
          "absent",
          t("whoOff"),
          <KpiSelect
            {...picker}
            id={`${id}-absent`}
            options={without(covering)}
            value={absent}
            onChange={setAbsent}
            invalid={!!problem(absent, "absent_user_id")}
            describedBy={`${id}-absent-note`}
          />,
          problem(absent, "absent_user_id"),
        )}
        {field(
          "covering",
          t("whoCovered"),
          <KpiSelect
            {...picker}
            id={`${id}-covering`}
            options={without(absent)}
            value={covering}
            onChange={setCovering}
            invalid={!!problem(covering, "covering_user_id")}
            describedBy={`${id}-covering-note`}
          />,
          problem(covering, "covering_user_id"),
        )}
        {outside && (
          <KpiNotice tone="error" icon={TriangleAlert} role="alert">
            {outside}
          </KpiNotice>
        )}
        <Button type="submit" className={cn(KPI_CONTROL, "w-full")} disabled={save.busy}>
          {save.busy && <Loader2 className="animate-spin" aria-hidden />}
          {t("submit")}
        </Button>
        <p className="text-xs text-pretty text-muted-foreground">{t("rule")}</p>
      </form>
    </KpiCard>
  );
}
