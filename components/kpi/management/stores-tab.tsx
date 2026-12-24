"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Star, Store, TriangleAlert } from "lucide-react";
import { NO_NUMBER, points, shortDay } from "@/lib/kpi/format";
import { laborOf } from "@/lib/kpi/labor";
import { hasBegun } from "@/lib/kpi/periods";
import { cn } from "@/lib/utils";
import type { KpiWeek, PeriodKpiResponse, StoreKpi, StoreKpiWeek } from "@/types/kpi.types";
import { KpiMessage } from "../shared/kpi-states";
import { KPI_TEXT, KpiCard, KpiNumber } from "../shared/kpi-ui";
import { useKpiManagement } from "./context";
import { ListSearch } from "./list-search";

/** A search box is only worth its place on a longer list. */
const SEARCH_FROM = 8;

/** The columns depend on how many weeks the period has, so they travel as a variable. */
const ROW = "@[700px]/kpi:grid @[700px]/kpi:grid-cols-(--cols) @[700px]/kpi:items-center @[700px]/kpi:gap-x-3";

export function StoresTab({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.stores");
  const tPeriod = useTranslations("kpi.period");
  const locale = useLocale();
  const { storeName } = useKpiManagement();
  const [query, setQuery] = useState("");
  const needle = useDeferredValue(query).trim().toLowerCase();

  // Best first; a store without a KPI yet goes last.
  const shown = useMemo(
    () =>
      data.stores
        .filter((s) => !needle || s.store.toLowerCase().includes(needle) || storeName(s.store).toLowerCase().includes(needle))
        .sort((a, b) => (b.kpi ?? -Infinity) - (a.kpi ?? -Infinity) || a.store.localeCompare(b.store)),
    [data.stores, needle, storeName],
  );

  if (data.stores.length === 0) return <KpiMessage icon={Store} title={t("empty.title")} body={t("empty.body")} />;

  const style = { "--cols": `minmax(180px,1.8fr) repeat(${data.weeks.length}, minmax(84px,1fr)) minmax(84px,1fr)` } as React.CSSProperties;

  return (
    <div className="flex min-w-0 flex-col gap-4" style={style}>
      {data.stores.length > SEARCH_FROM && (
        <ListSearch value={query} onChange={setQuery} placeholder={t("search")} className="w-full @[640px]/kpi:max-w-80" />
      )}
      <KpiCard aria-label={t("title")} data-guide-id="kpi-stores">
        {/* More weeks than fit only happens after a hand edit: then this one table scrolls sideways. */}
        <div className="overflow-x-auto">
          <div className="@[700px]/kpi:min-w-fit">
            <div aria-hidden className={cn("hidden border-b px-5 py-3 text-xs font-semibold text-muted-foreground", ROW)}>
              <span>{t("col.store")}</span>
              {data.weeks.map((week) => (
                <span key={week.week_start} className="text-end">
                  {tPeriod("range", { from: shortDay(week.week_start, locale), to: shortDay(week.week_end, locale) })}
                </span>
              ))}
              <span className="text-end">{t("col.kpi")}</span>
            </div>
            {shown.length === 0 ? (
              <p className="px-5 py-12 text-center text-muted-foreground">{t("noMatch")}</p>
            ) : (
              <ul>
                {shown.map((store) => (
                  <StoreRow key={store.store} store={store} weeks={data.weeks} best={store.store === data.store_of_month} />
                ))}
              </ul>
            )}
          </div>
        </div>
      </KpiCard>
      <p className="text-[13px] text-pretty text-muted-foreground">{t("footnote")}</p>
    </div>
  );
}

function StoreRow({ store, weeks, best }: { store: StoreKpi; weeks: KpiWeek[]; best: boolean }) {
  const t = useTranslations("kpi.stores");
  const locale = useLocale();
  const { period, storeName } = useKpiManagement();
  const name = storeName(store.store);
  const byStart = new Map(store.weeks.map((week) => [week.week_start, week]));
  return (
    <li className={cn("relative flex flex-wrap items-center gap-x-3 gap-y-2.5 border-b px-4 py-3.5 transition-colors duration-200 last:border-b-0 has-[a:hover]:bg-muted/50 @[700px]/kpi:min-h-14 @[700px]/kpi:px-5 @[700px]/kpi:py-2", ROW, best && "bg-muted/60")}>
      <div className="min-w-0 flex-1 basis-40">
        {/* The link is stretched over the whole row, so on a phone all of it can be pressed. */}
        <Link
          href={`/${locale}/dashboard/store-kpi?store=${encodeURIComponent(store.store)}&year=${period.year}&period=${period.period}`}
          className="rounded font-semibold wrap-anywhere underline decoration-foreground/30 underline-offset-4 outline-none transition-colors after:absolute after:inset-0 hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {name}
        </Link>
        <div className="flex flex-wrap items-center gap-x-2.5 text-xs text-muted-foreground">
          {name !== store.store && <span className="tabular-nums">{store.store}</span>}
          {best && (
            <span className={cn("inline-flex items-center gap-1", KPI_TEXT.amber)}>
              <Star className="size-3 fill-current" aria-hidden />
              {t("best")}
            </span>
          )}
        </div>
      </div>

      {/* Phone: the KPI beside the name, the weeks in a strip under both. */}
      <span className="text-end @[700px]/kpi:order-last">
        <span className="sr-only">{t("col.kpi")} </span>
        <KpiNumber value={store.kpi} className="text-[22px] leading-tight font-bold @[700px]/kpi:text-lg" />
      </span>
      <ul className="grid w-full grid-cols-[repeat(auto-fit,minmax(64px,1fr))] gap-1.5 @[700px]/kpi:contents">
        {weeks.map((week) => (
          <li key={week.week_start} className="min-w-0 rounded-md bg-muted px-1 py-1.5 text-center @[700px]/kpi:bg-transparent @[700px]/kpi:p-0 @[700px]/kpi:text-end">
            <span className="block text-[11px] text-muted-foreground @[700px]/kpi:sr-only">{shortDay(week.week_start, locale)} </span>
            <WeekScore week={week} scored={byStart.get(week.week_start)} />
          </li>
        ))}
      </ul>
    </li>
  );
}

function WeekScore({ week, scored }: { week: KpiWeek; scored: StoreKpiWeek | undefined }) {
  const t = useTranslations("kpi.stores");
  if (!scored || scored.final_score === null) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>{NO_NUMBER}</span>
        <span className="sr-only">{week.is_over ? t("noScore") : hasBegun(week) ? t("running") : t("ahead")}</span>
      </span>
    );
  }
  const changed = scored.score !== null && scored.score !== scored.final_score;
  const labor = laborOf(scored);
  const laborNote = labor === "final" ? null : labor === "estimated" ? t("laborEstimate") : t("laborNote");
  return (
    <span className="inline-flex max-w-full flex-wrap items-baseline justify-center gap-x-1.5 tabular-nums @[700px]/kpi:justify-end">
      {laborNote && (
        <span title={laborNote} className={cn("relative z-1 self-center", KPI_TEXT.amber)}>
          <TriangleAlert className="size-3" aria-hidden />
          <span className="sr-only">{laborNote} </span>
        </span>
      )}
      {changed && <span className="text-[11px] text-muted-foreground @[700px]/kpi:text-xs">{t("was", { score: points(scored.score) })}</span>}
      <KpiNumber value={scored.final_score} className={changed ? cn("font-bold", (scored.final_score ?? 0) > (scored.score ?? 0) ? KPI_TEXT.green : KPI_TEXT.red) : undefined} />
    </span>
  );
}
