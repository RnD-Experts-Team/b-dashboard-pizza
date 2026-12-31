"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";
import { Pager, ReportTable, SectionError, TD, usePaged } from "@/components/maintenance-tickets/analytics/analytics-sections";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useKioskStations } from "@/lib/hooks/use-kiosk-stations";
import { KIT_PROBLEMS, kitRowsOf, type KitProblem, type KitRow } from "@/lib/station-witness/kit-status";
import { useSortable } from "./use-sortable";
import { DEAD_MIC_ZERO_SECONDS, MIN_AUDIBLE_LEVEL } from "@/lib/station-witness/decisions";
import { kitPageSortOf, parseKitPage, type KitPage } from "@/lib/station-witness/kit-page";
import { kitWifiSortOf, parseKitWifi, type KitWifi } from "@/lib/station-witness/kit-wifi";

/**
 * Stations kit (HQ only, shared contract §8, docs/SCREEN-PROJECT.md §17): one row per
 * station of the selected stores with the state of the station kit on its PC, problems
 * first: not linked, old kit (never reported), not reporting for 3 minutes, outdated, fine.
 * The screen, speaker and microphone columns are the kit's last facts, as Windows saw them.
 * The page column is the kit's page-health guard's view of the station page (kit 2026.12.16.1:
 * in its call, camera live, still reporting) and the kit's last restart of the browser.
 *
 * Anyone who is not HQ gets a 403 from ScreensPizza and sees nothing at all.
 */

const PAGE_SIZE = 10;
const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const LOW_LEVEL = MIN_AUDIBLE_LEVEL * PERCENT;
const KNOWN_UPDATER_STATES = ["ok", "applying", "rolled_back", "verify_failed", "error"];

const PROBLEM_TONE: Record<KitProblem, string> = {
  not_linked: "bg-red-500/10 text-red-700 dark:text-red-400",
  old_kit: "bg-red-500/10 text-red-700 dark:text-red-400",
  not_reporting: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  outdated: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  fine: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
};

const BAD = "text-red-600 dark:text-red-400";
const MUTED = "text-muted-foreground";
/**
 * A row with one sortable value per column. Numbers sort highest first on the first click,
 * so each one is "more of a problem" or "more recent" when higher: the default order
 * (severity, then the problems-first order kitRowsOf already gave) stays worst first.
 */
type SortableKitRow = KitRow & {
  severity: number;
  linked_sort: number;
  kit_sort: string;
  last_seen_sort: number;
  screen_sort: number;
  page: KitPage;
  page_sort: number;
  wifi: KitWifi;
  wifi_sort: number;
  speaker_sort: number;
  mic_sort: number;
  updater_sort: string;
};

const TEXT_KEYS: (keyof SortableKitRow & string)[] = ["store", "name", "kit_sort", "updater_sort"];
/** Kit versions compared part by part as numbers: "2026.12.9.3" before "2026.12.10.1". */
const VERSION_PAD = 6;
const kitSortOf = (kit: string | null) =>
  kit ? kit.split(".").map((part) => part.padStart(VERSION_PAD, "0")).join(".") : "";

function sortableOf(row: KitRow): SortableKitRow {
  const display = row.parsed?.display;
  const speaker = row.parsed?.speakers.find((s) => s.default);
  const mic = row.parsed?.mic;
  const micTrouble = !mic ? -1 : !mic.present ? 2 : mic.muted || mic.zeroFor >= DEAD_MIC_ZERO_SECONDS ? 1 : 0;
  const page = parseKitPage(row.facts);
  return {
    ...row,
    severity: KIT_PROBLEMS.length - 1 - KIT_PROBLEMS.indexOf(row.problem),
    linked_sort: row.linked ? 1 : 0,
    kit_sort: kitSortOf(row.kit),
    last_seen_sort: row.last_seen ? Date.parse(row.last_seen) : 0,
    // How many screen facts are wrong (-1: no facts).
    screen_sort: display
      ? Number(!display.front) + Number(!display.fullscreen) + Number(display.monitors < 1) + Number(display.displayOn === false)
      : -1,
    // Silent, not in call, camera off, unknown, OK; the longest first within each (-1: no facts).
    page,
    page_sort: row.parsed ? kitPageSortOf(page) : -1,
    wifi: parseKitWifi(row.facts),
    wifi_sort: kitWifiSortOf(parseKitWifi(row.facts)),
    // The speaker's volume, 0 when muted (-1: no facts or no speaker).
    speaker_sort: speaker ? (speaker.muted ? 0 : speaker.level) : -1,
    mic_sort: micTrouble,
    updater_sort: row.updater?.state ?? "",
  };
}

const shortDate = (iso: string) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

function ScreenCell({ row }: { row: KitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  const d = row.parsed?.display;
  if (!d) return <span className={MUTED}>—</span>;
  const parts = [
    { text: d.front ? t("screen.front") : t("screen.notFront"), bad: !d.front },
    { text: d.fullscreen ? t("screen.fullscreen") : t("screen.notFullscreen"), bad: !d.fullscreen },
    { text: t("screen.monitors", { count: d.monitors }), bad: d.monitors < 1 },
    ...(d.displayOn === false ? [{ text: t("screen.displayOff"), bad: true }] : []),
  ];
  return (
    <span className="text-xs">
      {parts.map((p, i) => (
        <span key={p.text} className={cn(p.bad && BAD)}>
          {i > 0 && " · "}
          {p.text}
        </span>
      ))}
    </span>
  );
}

/** The link the station's call rides on: drops are what take a station out of its call. */
function WifiCell({ row }: { row: SortableKitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  const { state, signal, band, drops1h, drops24h, hardened, adapter, powerSave } = row.wifi;
  if (state === "unknown") return <span className={MUTED}>—</span>;
  if (state === "wired") return <span className="text-xs">{t("wifi.wired")}</span>;
  const link = [signal !== null ? `${signal}%` : null, band ? t("wifi.band", { band }) : null].filter(Boolean).join(" · ");
  return (
    <span className="text-xs" title={adapter ?? undefined}>
      <span className={cn("block", state === "weak" && BAD)}>{link || t("wifi.on")}</span>
      <span className={cn("block", state === "dropping" ? BAD : MUTED)}>{t("wifi.drops", { hour: drops1h ?? 0, day: drops24h ?? 0 })}</span>
      {hardened && <span className={cn("block", MUTED)}>{t("wifi.hardened")}</span>}
      {!hardened && powerSave === true && <span className={cn("block", MUTED)}>{t("wifi.powerSave")}</span>}
    </span>
  );
}

function PageCell({ row }: { row: SortableKitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  if (!row.parsed) return <span className={MUTED}>—</span>;
  const { state, since, lastRestart } = row.page;
  const sinceText = since ? shortDate(since) : "?";
  const label =
    state === "ok" || state === "unknown" ? t(`page.${state}`) : t(`page.${state}`, { since: sinceText });
  return (
    <span className="text-xs">
      <span className={cn("block", state === "unknown" && MUTED, state !== "ok" && state !== "unknown" && BAD)}>{label}</span>
      {lastRestart && (
        <span className={cn("block", MUTED)} title={lastRestart.reason}>
          {t("page.restarted", { at: shortDate(lastRestart.at) })}
        </span>
      )}
    </span>
  );
}

function SpeakerCell({ row }: { row: KitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  if (!row.parsed) return <span className={MUTED}>—</span>;
  const speaker = row.parsed.speakers.find((s) => s.default);
  if (!speaker) return <span className={cn("text-xs", BAD)}>{t("speaker.none")}</span>;
  return (
    <span className="text-xs">
      <span className="block max-w-56 truncate" title={speaker.name}>{speaker.name}</span>
      <span className={cn(speaker.level < LOW_LEVEL && BAD)}>{t("speaker.level", { level: Math.round(speaker.level) })}</span>
      {speaker.muted && <span className={BAD}> · {t("speaker.muted")}</span>}
    </span>
  );
}

function MicCell({ row }: { row: KitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  const mic = row.parsed?.mic;
  if (!mic) return <span className={MUTED}>—</span>;
  if (!mic.present) return <span className={cn("text-xs", BAD)}>{t("mic.missing")}</span>;
  const dead = mic.zeroFor >= DEAD_MIC_ZERO_SECONDS;
  return (
    <span className="text-xs">
      <span className="block max-w-56 truncate" title={mic.name}>{mic.name}</span>
      {mic.muted && <span className={BAD}>{t("mic.muted")}</span>}
      {dead && <span className={BAD}>{t("mic.dead", { minutes: Math.floor(mic.zeroFor / SECONDS_PER_MINUTE) })}</span>}
      {!mic.muted && !dead && <span className={MUTED}>{t("mic.ok")}</span>}
    </span>
  );
}

function UpdaterCell({ row }: { row: KitRow }) {
  const t = useTranslations("screenMonitoring.kit");
  const state = row.updater?.state;
  if (!state) return <span className={MUTED}>—</span>;
  const label = KNOWN_UPDATER_STATES.includes(state) ? t(`updater.${state}`) : state;
  const bad = state === "rolled_back" || state === "verify_failed" || state === "error";
  return (
    <span className={cn("text-xs", bad && BAD)} title={row.updater?.note ?? undefined}>
      {label}
    </span>
  );
}

export function StationsKitTable({ stores }: { stores: string[] }) {
  const t = useTranslations("screenMonitoring.kit");
  const tm = useTranslations("screenMonitoring");
  const { access, data, isLoading, failed, refetch } = useKioskStations(stores);
  const kitRows = useMemo(() => kitRowsOf(data?.stations ?? []).map(sortableOf), [data]);
  const { rows, head } = useSortable(kitRows, "severity", TEXT_KEYS);
  const paged = usePaged(rows, rows.length, PAGE_SIZE);

  if (access !== "allowed") return null;
  const problems = rows.filter((r) => r.problem !== "fine").length;

  return (
    <ReportTable
      id="stations-kit"
      title={t("title")}
      count={rows.length}
      unit={tm("units.stations")}
      description={
        <span className="inline-flex flex-wrap items-center gap-2">
          {data?.current_version
            ? t("hint", { problems, total: rows.length, version: data.current_version })
            : t("hintNoVersion", { problems, total: rows.length })}
          <Button variant="ghost" size="sm" className="h-6 px-2" onClick={refetch} disabled={isLoading}>
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} aria-hidden="true" />
            <span className="sr-only">{tm("refresh")}</span>
          </Button>
        </span>
      }
    >
      {failed && <SectionError message={t("loadError")} />}
      {rows.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-muted-foreground">{isLoading ? "…" : t("empty")}</p>
      ) : (
        <>
          <table className="w-full text-sm [&_td]:whitespace-nowrap">
            <thead className="border-b bg-muted/40">
              <tr>
                {head("severity", t("columns.status"))}
                {head("store", t("columns.store"))}
                {head("name", t("columns.station"))}
                {head("linked_sort", t("columns.linked"))}
                {head("kit_sort", t("columns.kit"))}
                {head("last_seen_sort", t("columns.lastSeen"))}
                {head("screen_sort", t("columns.screen"))}
                {head("page_sort", t("columns.page"))}
                {head("wifi_sort", t("columns.wifi"))}
                {head("speaker_sort", t("columns.speaker"))}
                {head("mic_sort", t("columns.mic"))}
                {head("updater_sort", t("columns.updater"))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {paged.rows.map((r) => (
                <tr key={`${r.store}:${r.station_id}`} className="hover:bg-muted/30">
                  <td className={TD}>
                    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", PROBLEM_TONE[r.problem])}>
                      {t(`problem.${r.problem}`)}
                    </span>
                  </td>
                  <td className={cn(TD, MUTED)}>{r.store}</td>
                  <td className={cn(TD, "font-medium")}>{r.name}</td>
                  <td className={TD}>
                    <span className={cn("text-xs", !r.linked && BAD)}>{r.linked ? t("linked.yes") : t("linked.no")}</span>
                  </td>
                  <td className={cn(TD, "tabular-nums text-xs")}>
                    {r.kit ?? <span className={MUTED}>{t("never")}</span>}
                  </td>
                  <td className={cn(TD, "tabular-nums text-xs", !r.online && r.last_seen && BAD)}>
                    {r.last_seen ? shortDate(r.last_seen) : <span className={MUTED}>{t("never")}</span>}
                  </td>
                  <td className={TD}><ScreenCell row={r} /></td>
                  <td className={TD}><PageCell row={r} /></td>
                  <td className={TD}><WifiCell row={r} /></td>
                  <td className={TD}><SpeakerCell row={r} /></td>
                  <td className={TD}><MicCell row={r} /></td>
                  <td className={TD}><UpdaterCell row={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
        </>
      )}
    </ReportTable>
  );
}
