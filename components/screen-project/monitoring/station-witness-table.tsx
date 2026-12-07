"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Pager, ReportTable, TD, usePaged } from "@/components/maintenance-tickets/analytics/analytics-sections";
import { cn } from "@/lib/utils";
import { formatDuration, percent } from "@/lib/screen-usage/format";
import type { UsageScreenRow } from "@/lib/screen-usage/types";
import { stationWitnessOf, type StationWitness } from "@/lib/screen-usage/witness";
import { useSortable } from "./use-sortable";

/**
 * What every station reported about ITSELF (docs/SCREEN-PROJECT.md §17): how long it
 * was online, how long its page was really shown or hidden, whether its speaker was
 * heard, whether its camera or microphone was unplugged, whether its link is tied to a
 * device, and whether another device tried the link.
 *
 * One row per station, whatever the screens view above shows: device binding and
 * refused joins belong to one station and cannot be added up by screen name.
 */
type WitnessRow = StationWitness & {
  station_id: number;
  name: string;
  store: string | null;
  /** For sorting: a bound station's binding time, "" when no device is bound. */
  bound: string;
};

const TEXT_KEYS: (keyof WitnessRow & string)[] = ["name", "store"];
const PAGE_SIZE = 10;
/** Hidden or silent for more than this share of the time online is shown as a problem. */
const MOSTLY = 50;

const NUM = cn(TD, "text-end tabular-nums");
const PROBLEM = "font-semibold text-red-600 dark:text-red-400";
const shortDate = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

export function StationWitnessTable({ screens }: { screens: UsageScreenRow[] }) {
  const t = useTranslations("screenMonitoring");
  const witnessRows = useMemo<WitnessRow[]>(
    () =>
      screens.map((s) => {
        const witness = stationWitnessOf(s);
        return { ...witness, station_id: s.station_id, name: s.name, store: s.store, bound: witness.deviceBoundAt ?? "" };
      }),
    [screens],
  );
  const { rows, head } = useSortable(witnessRows, "hiddenShare", TEXT_KEYS);
  const paged = usePaged(rows, rows.length, PAGE_SIZE);
  /** A duration, or a dash for a station that never reported. */
  const time = (seconds: number, row: WitnessRow) => (row.online > 0 ? formatDuration(seconds) : "—");

  return (
    <ReportTable
      id="witness"
      title={t("sections.witness")}
      count={witnessRows.length}
      unit={t("units.stations")}
      description={t("sections.witnessHint", {
        reporting: witnessRows.filter((r) => r.online > 0).length,
        bound: witnessRows.filter((r) => r.deviceBoundAt !== null).length,
        total: witnessRows.length,
      })}
    >
      <table className="w-full text-sm [&_td]:whitespace-nowrap">
        <thead className="border-b bg-muted/40">
          <tr>
            {head("name", t("columns.screen"))}
            {head("store", t("columns.store"))}
            {head("bound", t("columns.device"))}
            {head("rejectedJoins", t("columns.rejected"))}
            {head("online", t("columns.stationOnline"), "text-end")}
            {head("shownShare", t("columns.shownShare"), "text-end")}
            {head("shown", t("columns.shown"), "text-end")}
            {head("hidden", t("columns.hidden"), "text-end")}
            {head("heard", t("columns.stationHeard"), "text-end")}
            {head("silent", t("columns.stationSilent"), "text-end")}
            {head("covered", t("columns.stationCovered"), "text-end")}
            {head("cameraMissing", t("columns.cameraMissing"), "text-end")}
            {head("micMissing", t("columns.micMissing"), "text-end")}
            {head("cameraSwitchedOff", t("columns.stationCamSwitchedOff"), "text-end")}
            {head("micSwitchedOff", t("columns.stationMicSwitchedOff"), "text-end")}
          </tr>
        </thead>
        <tbody className="divide-y">
          {paged.rows.map((r) => (
            <tr key={r.station_id} className="hover:bg-muted/30">
              <td className={cn(TD, "font-medium")}>{r.name}</td>
              <td className={cn(TD, "text-muted-foreground")}>{r.store}</td>
              <td className={TD}>
                {r.deviceBoundAt ? (
                  <span className="text-xs tabular-nums">{t("witness.bound", { at: shortDate(r.deviceBoundAt) })}</span>
                ) : (
                  <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">{t("witness.notBound")}</span>
                )}
              </td>
              <td className={TD}>
                {r.rejectedJoins > 0 ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-700 dark:text-red-400"
                    title={t("witness.rejectedTitle")}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t("witness.rejected", { count: r.rejectedJoins })}
                    {r.lastRejectedAt && <span className="font-normal tabular-nums">· {shortDate(r.lastRejectedAt)}</span>}
                  </span>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </td>
              <td className={NUM}>
                {r.online > 0 ? formatDuration(r.online) : <span className="text-xs text-muted-foreground">{t("witness.noReport")}</span>}
              </td>
              <td className={cn(NUM, "font-semibold")}>{percent(r.shown, r.online)}</td>
              <td className={NUM}>
                {time(r.shown, r)}
                {r.uncheckedDisplay > 0 && (
                  <span className="block text-xs font-normal text-muted-foreground">{t("witness.unchecked", { duration: formatDuration(r.uncheckedDisplay) })}</span>
                )}
              </td>
              <td className={cn(NUM, r.hiddenShare > MOSTLY && "font-semibold text-red-600 dark:text-red-400", r.hidden > 0 && r.hiddenShare <= MOSTLY && "text-amber-700 dark:text-amber-400")}>
                {time(r.hidden, r)}
              </td>
              <td className={NUM}>
                {time(r.heard, r)}
                {r.uncheckedAudio > 0 && (
                  <span className="block text-xs font-normal text-muted-foreground">{t("witness.unchecked", { duration: formatDuration(r.uncheckedAudio) })}</span>
                )}
              </td>
              <td className={cn(NUM, r.silentShare > MOSTLY && "font-semibold text-red-600 dark:text-red-400", r.silent > 0 && r.silentShare <= MOSTLY && "text-amber-700 dark:text-amber-400")}>
                {time(r.silent, r)}
              </td>
              <td className={cn(NUM, r.covered > 0 && "text-amber-700 dark:text-amber-400")}>{time(r.covered, r)}</td>
              <td className={cn(NUM, r.cameraMissing > 0 && PROBLEM)}>{r.cameraMissing > 0 ? formatDuration(r.cameraMissing) : "—"}</td>
              <td className={cn(NUM, r.micMissing > 0 && PROBLEM)}>{r.micMissing > 0 ? formatDuration(r.micMissing) : "—"}</td>
              <td className={cn(NUM, r.cameraSwitchedOff > 0 && "text-amber-700 dark:text-amber-400")}>{r.cameraSwitchedOff > 0 ? formatDuration(r.cameraSwitchedOff) : "—"}</td>
              <td className={cn(NUM, r.micSwitchedOff > 0 && "text-amber-700 dark:text-amber-400")}>{r.micSwitchedOff > 0 ? formatDuration(r.micSwitchedOff) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
    </ReportTable>
  );
}
