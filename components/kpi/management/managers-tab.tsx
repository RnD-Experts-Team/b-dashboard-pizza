"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ChevronRight, SearchX, TriangleAlert, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWide } from "@/lib/hooks/use-wide";
import { NO_NUMBER, momentDay, points, shortDay, weekdayDay } from "@/lib/kpi/format";
import { changedSincePaid, paidSummary, sortManagers, type ManagerSort } from "@/lib/kpi/managers";
import { cn } from "@/lib/utils";
import type { ManagerKpi, PeriodKpiResponse } from "@/types/kpi.types";
import { KpiMessage } from "../shared/kpi-states";
import { KPI_CONTROL, KpiCard, KpiDelta, KpiNotice, KpiNumber } from "../shared/kpi-ui";
import { useKpiManagement } from "./context";
import { DetailSheet } from "./detail-sheet";
import { ListSearch } from "./list-search";

const ROW =
  "@[640px]/kpi:grid @[640px]/kpi:grid-cols-[minmax(140px,1fr)_52px_60px_60px_68px_60px_92px] @[640px]/kpi:items-center @[640px]/kpi:gap-x-2";

/** Room for the details beside the list. */
const SIDE_BY_SIDE = 960;

export function usePositionName(): (position: string) => string {
  const t = useTranslations("kpi.position");
  return (position) => (position === "Doubler" ? t("doubler") : position === "Store Manager" ? t("manager") : position);
}

export function ManagersTab({ data }: { data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.managers");
  const locale = useLocale();
  const { goTo } = useKpiManagement();
  const [ref, wide] = useWide(SIDE_BY_SIDE);
  const [query, setQuery] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [sort, setSort] = useState<{ by: ManagerSort; descending: boolean }>({ by: "kpi", descending: true });
  const [picked, setPicked] = useState<number | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const summary = useMemo(() => paidSummary(data.managers), [data.managers]);
  const needle = useDeferredValue(query).trim().toLowerCase();
  const shown = useMemo(() => {
    const rows = data.managers.filter(
      (m) =>
        (!onlyChanged || changedSincePaid(m)) &&
        (!needle || m.name.toLowerCase().includes(needle) || m.weeks.some((w) => w.stores.some((s) => s.store.includes(needle)))),
    );
    return sortManagers(rows, sort.by, sort.descending);
  }, [data.managers, needle, onlyChanged, sort]);

  const selected = shown.find((m) => m.user_id === picked) ?? shown[0] ?? null;

  if (data.managers.length === 0) {
    return <KpiMessage icon={Users} title={t("empty.title")} body={t("empty.body")} />;
  }

  const sortBy = (by: ManagerSort) =>
    setSort((now) => (now.by === by ? { by, descending: !now.descending } : { by, descending: by !== "name" }));

  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-4">
      {/* Against estimates nearly everybody "changed": that would be a false alarm. */}
      {summary.changed.length > 0 && !data.final_labor_unavailable && (
        <KpiNotice
          tone="warning"
          icon={TriangleAlert}
          action={
            <Button variant="link" className="h-9 px-0 font-semibold text-inherit" onClick={() => goTo("payments")}>
              {t("goToPayments")}
            </Button>
          }
        >
          <strong>{t("changed", { count: summary.changed.length })}</strong>{" "}
          {t("changedSince", { version: summary.version ?? 0, date: momentDay(summary.savedAt, locale) })}
        </KpiNotice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <ListSearch value={query} onChange={setQuery} placeholder={t("search")} className="flex-1 basis-56 @[640px]/kpi:max-w-80" />
        {summary.changed.length > 0 && (
          <Button
            variant="outline"
            aria-pressed={onlyChanged}
            className={cn(KPI_CONTROL, "bg-card font-medium", onlyChanged && "border-primary ring-1 ring-primary")}
            onClick={() => setOnlyChanged(!onlyChanged)}
          >
            {t("onlyChanged", { count: summary.changed.length })}
          </Button>
        )}
      </div>

      <div className="flex min-w-0 items-start gap-4">
        <KpiCard aria-label={t("title")} className="flex-1" data-guide-id="kpi-managers">
          <div className={cn("hidden border-b px-4 py-1.5 text-xs font-semibold text-muted-foreground", ROW)}>
            <SortButton label={t("col.manager")} by="name" sort={sort} onSort={sortBy} start />
            <SortButton label={t("col.base")} by="base" sort={sort} onSort={sortBy} />
            <span className="text-end">{t("col.flex")}</span>
            <span className="text-end">{t("col.bonus")}</span>
            <SortButton label={t("col.kpi")} by="kpi" sort={sort} onSort={sortBy} />
            <span className="text-end">{t("col.paid")}</span>
            <SortButton label={t("col.since")} by="difference" sort={sort} onSort={sortBy} />
          </div>
          {shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-14 text-center text-muted-foreground">
              <SearchX className="size-6" aria-hidden />
              {t("noMatch")}
            </div>
          ) : (
            <ul>
              {shown.map((manager) => (
                <ManagerRow
                  key={manager.user_id}
                  manager={manager}
                  selected={wide === true && manager === selected}
                  onSelect={() => {
                    setPicked(manager.user_id);
                    if (!wide) setSheetOpen(true);
                  }}
                />
              ))}
            </ul>
          )}
        </KpiCard>

        {wide && selected && (
          <KpiCard
            key={selected.user_id}
            aria-label={selected.name}
            data-guide-id="kpi-manager-detail"
            className="sticky top-0 max-h-[calc(100dvh-7rem)] w-80 shrink-0 overflow-y-auto p-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300"
          >
            <ManagerDetails manager={selected} data={data} />
          </KpiCard>
        )}
      </div>

      {wide === false && selected && (
        <DetailSheet open={sheetOpen} onClose={() => setSheetOpen(false)} title={selected.name}>
          <ManagerDetails manager={selected} data={data} />
        </DetailSheet>
      )}
    </div>
  );
}

function SortButton({
  label,
  by,
  sort,
  onSort,
  start = false,
}: {
  label: string;
  by: ManagerSort;
  sort: { by: ManagerSort; descending: boolean };
  onSort: (by: ManagerSort) => void;
  start?: boolean;
}) {
  const t = useTranslations("kpi.common");
  const on = sort.by === by;
  const Icon = sort.descending ? ArrowDown : ArrowUp;
  return (
    <button
      type="button"
      aria-label={t(on ? (sort.descending ? "sortedDown" : "sortedUp") : "sortBy", { column: label })}
      onClick={() => onSort(by)}
      className={cn(
        "flex min-h-8 min-w-0 items-center gap-1 rounded outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        start ? "justify-start text-start" : "justify-end text-end",
        on && "text-foreground",
      )}
    >
      {label}
      {on && <Icon className="size-3 shrink-0" aria-hidden />}
    </button>
  );
}

/** How far the KPI moved since it was paid, in the three states it can be in. */
function SincePaid({ manager, className }: { manager: ManagerKpi; className?: string }) {
  const t = useTranslations("kpi.managers");
  if (!manager.paid) return <span className={cn("text-muted-foreground", className)}>{t("notPaid")}</span>;
  if (!changedSincePaid(manager)) return <span className={cn("text-muted-foreground", className)}>{t("noChange")}</span>;
  return <KpiDelta value={manager.paid.difference} className={className} />;
}

function ManagerRow({ manager, selected, onSelect }: { manager: ManagerKpi; selected: boolean; onSelect: () => void }) {
  const t = useTranslations("kpi.managers");
  const positionName = usePositionName();
  const cell = "hidden text-end tabular-nums @[640px]/kpi:block";
  return (
    <li
      className={cn(
        "relative flex min-h-16 items-center gap-3 border-b px-4 py-3 transition-colors duration-200 last:border-b-0 hover:bg-muted/60 @[640px]/kpi:min-h-15 @[640px]/kpi:py-2",
        ROW,
        selected && "bg-muted hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-label={t("open", { name: manager.name })}
        aria-pressed={selected}
        onClick={onSelect}
        className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold wrap-anywhere">{manager.name}</span>
        <span className="block text-xs text-muted-foreground">{positionName(manager.position)}</span>
      </span>
      <span className={cell}>
        <span className="sr-only">{t("col.base")} </span>
        {points(manager.base)}
      </span>
      <span className={cell}>
        <span className="sr-only">{t("col.flex")} </span>
        <KpiDelta value={manager.flex} className="font-normal" />
      </span>
      <span className={cell}>
        <span className="sr-only">{t("col.bonus")} </span>
        <KpiDelta value={manager.bonus} className="font-normal" />
      </span>
      <span className="flex shrink-0 flex-col items-end leading-tight @[640px]/kpi:block @[640px]/kpi:text-end">
        <span className="sr-only">{t("col.kpi")} </span>
        <KpiNumber value={manager.kpi} className="text-[22px] font-bold @[640px]/kpi:text-lg" />
        {/* Phone: only what changed is worth a line here. */}
        {changedSincePaid(manager) && (
          <span className="text-xs @[640px]/kpi:hidden">
            <KpiDelta value={manager.paid?.difference ?? null} /> <span className="text-muted-foreground">{t("sincePaidShort")}</span>
          </span>
        )}
      </span>
      <span className={cn(cell, "text-muted-foreground")}>
        <span className="sr-only">{t("col.paid")} </span>
        {manager.paid ? points(manager.paid.kpi) : NO_NUMBER}
      </span>
      <span className={cell}>
        <SincePaid manager={manager} />
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground @[640px]/kpi:hidden rtl:rotate-180" aria-hidden />
    </li>
  );
}

function ManagerDetails({ manager, data }: { manager: ManagerKpi; data: PeriodKpiResponse }) {
  const t = useTranslations("kpi.managers");
  const locale = useLocale();
  const positionName = usePositionName();
  const ranStoreOfMonth = data.store_of_month !== null && (manager.bonus ?? 0) > 0;
  const part = (value: number | null, label: string) => (
    <span className="whitespace-nowrap">
      <strong>{points(value)}</strong> <span className="text-muted-foreground">{label}</span>
    </span>
  );
  const sign = (text: string) => (
    <span aria-hidden className="text-muted-foreground">
      {text}
    </span>
  );

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h2 className="font-heading text-xl leading-tight font-semibold wrap-anywhere">{manager.name}</h2>
        <p className="text-muted-foreground">
          {ranStoreOfMonth ? t("ranStoreOfMonth", { position: positionName(manager.position) }) : positionName(manager.position)}
        </p>
      </div>

      <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5 tabular-nums">
        {part(manager.base, t("part.base"))}
        {sign("+")}
        {part(manager.flex, t("part.flex"))}
        {sign("+")}
        {part(manager.bonus, t("part.bonus"))}
        <span className="inline-flex items-baseline gap-2.5">
          {sign("=")}
          <span className="sr-only">{t("col.kpi")}</span>
          <span className="font-heading text-[28px] leading-none font-semibold">{points(manager.kpi)}</span>
        </span>
      </p>

      {manager.paid && (
        <p className="rounded-md bg-muted px-3 py-2 text-[13px]">
          {t("paidOn", { kpi: points(manager.paid.kpi), version: manager.paid.version, date: momentDay(manager.paid.saved_at, locale) })}{" "}
          <SincePaid manager={manager} />
        </p>
      )}

      <div>
        <h3 className="mb-1 text-[13px] font-semibold">{t("weeksBehind")}</h3>
        {manager.weeks.length === 0 ? (
          <p className="text-muted-foreground">{t("noWeeks")}</p>
        ) : (
          <ul>
            {manager.weeks.map((week) => (
              <li key={week.week_start} className="flex items-baseline gap-3 border-b py-2 last:border-b-0">
                <span className="w-14 shrink-0">{shortDay(week.week_start, locale)}</span>
                <WeekStores week={week} />
                <strong className="tabular-nums">{points(week.score)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h3 className="mb-1 text-[13px] font-semibold">{t("flexDays")}</h3>
        {manager.days_off.length + manager.days_covered.length === 0 ? (
          <p className="text-muted-foreground">{t("noFlex")}</p>
        ) : (
          <ul>
            {[
              ...manager.days_off.map((day) => ({ ...day, text: t("wasOff", { date: weekdayDay(day.date, locale), name: day.name }) })),
              ...manager.days_covered.map((day) => ({ ...day, text: t("covered", { date: weekdayDay(day.date, locale), name: day.name }) })),
            ]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((day) => (
                <li key={`${day.id}-${day.text}`} className="flex items-baseline gap-3 border-b py-2 last:border-b-0">
                  <span className="min-w-0 flex-1 text-pretty wrap-anywhere">{day.text}</span>
                  <KpiDelta value={day.points} />
                </li>
              ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The store(s) behind a week. With several, each one's score, since the week is their average. */
function WeekStores({ week }: { week: ManagerKpi["weeks"][number] }) {
  const t = useTranslations("kpi.managers");
  const { storeName } = useKpiManagement();
  if (week.stores.length === 0) return <span className="min-w-0 flex-1 text-xs text-muted-foreground">{t("noStore")}</span>;
  return (
    <span className="min-w-0 flex-1 text-xs text-muted-foreground">
      {week.stores.map(({ store, final_score }) => (
        <span key={store} className="block wrap-anywhere">
          {storeName(store)}
          {week.stores.length > 1 && <span className="tabular-nums">: {points(final_score)}</span>}
        </span>
      ))}
    </span>
  );
}
