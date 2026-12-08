"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { eachDayOfInterval, format, parseISO } from "date-fns";
import {
  AlertTriangle, CalendarClock, Camera, Clock, Ear, EyeOff, Lightbulb, Mic, MonitorCheck, MonitorOff, MonitorPlay, Store, UserCheck, Users, X,
} from "lucide-react";
import { AnalyticsCard, CardEmpty } from "@/components/maintenance-tickets/analytics/analytics-card";
import { AnalyticsBarChart } from "@/components/maintenance-tickets/analytics/analytics-bar-chart";
import { KpiTile, type Kpi } from "@/components/maintenance-tickets/analytics/analytics-kpis";
import { Pager, ReportTable, TD, TH, usePaged } from "@/components/maintenance-tickets/analytics/analytics-sections";
import { deliveryOf, flagsOf, orZero, stationWitnessOf } from "@/lib/screen-usage/witness";
import { scrollToSection } from "@/lib/maintenance-tickets/scroll-to-section";
import { cn } from "@/lib/utils";
import { USAGE_COLORS, formatDuration, formatShare, percent, share, toHours } from "@/lib/screen-usage/format";
import type { UsageReport, UsageScreenRow, UsageStoreRow, UsageUserRow } from "@/lib/screen-usage/types";
import { MANAGER_DAILY_TARGET_S, openSeconds, startedDays, storeOpenHours } from "@/lib/screen-usage/open-hours";
import { groupScreens, screenKey, type ScreenGroup } from "@/lib/screen-usage/screen-groups";
import { useAuthStore } from "@/lib/auth/auth.store";
import { daysToInstants } from "@/lib/maintenance-tickets/local-range";
import { BreakdownChart, DailyPresenceChart, HoursHeatmap, ScreenSharesChart, SegmentedToggle, type ChartBasis } from "./usage-charts";
import { SplitKpiTile, type SplitKpi, type SplitKpiHalf } from "./split-kpi-tile";
import { ManagersTable } from "./managers-table";
import { ManagerSheet } from "./manager-sheet";
import { MetricDefinitions, MetricNote } from "./metric-definitions";
import { StationWitnessTable } from "./station-witness-table";
import { useSortable } from "./use-sortable";
import { ColumnsToggle, MoreDetails } from "./more-details";

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
/** Below this, a manager's share of time is noise, not a finding. */
const MIN_ON_SCREEN_FOR_RANKING = 30 * 60;
/**
 * Station-witness findings (docs/SCREEN-PROJECT.md §17). A manager is named when the store
 * could not see (or hear) them for at least this share of their present (or talking) time
 * AND at least this long: a few blocked minutes are not a finding.
 */
const BLOCKED_MIN_SHARE = 20;
const BLOCKED_MIN_SECONDS = 900; // 15 minutes
/** A station is named when it was hidden (or silent) for more than this share of its time online, once it was online this long. */
const STATION_MOSTLY_SHARE = 50;
const STATION_MIN_ONLINE_SECONDS = 1800; // 30 minutes
/** Same page size as the managers table above it. */
const STORES_PAGE_SIZE = 10;
/** Screens per page of the presence-by-screen chart, so it never needs a long scroll. */
const SCREEN_CHART_PAGE_SIZE = 10;
/** Screens shown one per name over every store, or one per station in each store. */
type ScreenView = "all" | "store";
/** The presence-by-screen chart's hint, by screen view and chart basis. */
const SHARES_HINT: Record<ScreenView, Record<ChartBasis, string>> = {
  all: { open: "sections.screenSharesHintOpenAll", connected: "sections.screenSharesHintConnectedAll" },
  store: { open: "sections.screenSharesHintOpen", connected: "sections.screenSharesHintConnected" },
};

/**
 * The monitoring report, laid out like the maintenance analytics page: the
 * headline numbers, the charts that answer "when / how present / how
 * communicative", a few plain-language findings, then every detail in tables.
 */
export function MonitoringReport({
  report,
  stores,
  startDate,
  endDate,
}: {
  report: UsageReport;
  /** Store numbers in scope. */
  stores: string[];
  startDate: string;
  endDate: string;
}) {
  const t = useTranslations("screenMonitoring");
  const [openUser, setOpenUser] = useState<UsageUserRow | null>(null);
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const k = report.totals;

  // Store opening hours come from the stores' metadata the auth calls already loaded.
  const { openByStore, openByDay, chartDays, openSoFar } = useMemo(() => {
    const from = Date.parse(report.range.from);
    const end = Date.parse(report.range.to);
    // Hours still to come are not owed yet; a refetched report (new range object) moves "now" on.
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    const to = Math.min(end, now);
    const hours = new Map((overviewStores ?? []).map((s) => [s.storeId, storeOpenHours(s.metadata)]));
    const inScope = stores.flatMap((code) => {
      const h = hours.get(code);
      return h ? [[code, h] as const] : [];
    });
    const byStore = Object.fromEntries(inScope.map(([code, h]) => [code, openSeconds(h, from, to)])) as Record<string, number>;
    // The report lists only days with activity; a day nobody connected still owed its open hours.
    const seen = new Map(report.days.map((d) => [d.date, d]));
    const lastDay = format(new Date(Math.min(end - 1, now)), "yyyy-MM-dd");
    const days = lastDay < startDate
      ? report.days
      : eachDayOfInterval({ start: parseISO(startDate), end: parseISO(lastDay) }).map((date) => {
          const key = format(date, "yyyy-MM-dd");
          return seen.get(key) ?? { date: key, on_screen: 0, present: 0, talking: 0, managers: 0 };
        });
    // The daily chart's days are the viewer's local days, like the report's own.
    const byDay = Object.fromEntries(
      days.map((d) => {
        const day = daysToInstants(d.date, d.date);
        const dayFrom = day ? Math.max(Date.parse(day.from), from) : 0;
        const dayTo = day ? Math.min(Date.parse(day.to), to) : 0;
        return [d.date, inScope.reduce((sum, [, h]) => sum + openSeconds(h, dayFrom, dayTo), 0)];
      }),
    ) as Record<string, number>;
    return { openByStore: byStore, openByDay: byDay, chartDays: days, openSoFar: end > now };
  }, [overviewStores, stores, report.range, report.days, startDate]);
  const openTotal = Object.values(openByStore).reduce((a, b) => a + b, 0);
  const withHours = report.stores.filter((s) => s.store in openByStore);
  const openConnected = withHours.reduce((a, s) => a + s.on_screen, 0);
  const openPresent = withHours.reduce((a, s) => a + s.present, 0);
  const openTalking = withHours.reduce((a, s) => a + s.talking, 0);
  const hasOpenHours = openTotal > 0;
  const [basis, setBasis] = useState<ChartBasis>("open");
  const chartBasis: ChartBasis = hasOpenHours ? basis : "connected";
  const managerTarget = MANAGER_DAILY_TARGET_S * startedDays(startDate, endDate);
  // Screens: one per name over every store (the default), or one per station in each store.
  const [screenView, setScreenView] = useState<ScreenView>("all");
  /** In the each-store view, only the stations of this screen (a screenKey), picked from the all-stores table. */
  const [screenFilter, setScreenFilter] = useState<string | null>(null);
  const screenGroups = useMemo(() => groupScreens(report.screens, openByStore), [report.screens, openByStore]);
  const showScreen = (group: ScreenGroup) => {
    setScreenFilter(group.key);
    setScreenView("store");
  };
  const changeScreenView = (view: ScreenView) => {
    setScreenFilter(null);
    setScreenView(view);
  };
  const filteredGroup = screenGroups.find((g) => g.key === screenFilter) ?? null;
  const avgOnScreen = k.managers ? k.on_screen / k.managers : 0;

  // The priority numbers: present and talking out of the stores' open hours, then out of connected time.
  const ofOpen = (part: number): SplitKpiHalf => ({
    caption: t(openSoFar ? "kpi.ofOpenSoFar" : "kpi.ofOpen"),
    value: percent(part, openTotal),
    note: hasOpenHours ? t("kpi.partOf", { part: formatDuration(part), whole: formatDuration(openTotal) }) : t("kpi.noOpenHours"),
  });
  const ofConnected = (part: number): SplitKpiHalf => ({
    caption: t("kpi.ofConnected"),
    value: percent(part, k.on_screen),
    note: t("kpi.partOf", { part: formatDuration(part), whole: formatDuration(k.on_screen) }),
  });
  // How much of the present and talking time the watched stations confirmed. Time with no station
  // report is "not verified": shown as such, never as blocked.
  const delivery = deliveryOf(k);
  const noWitness = t("kpi.noWitness");
  const witnessedPresent = delivery.delivered + delivery.blocked > 0;
  const witnessedTalking = delivery.heard + delivery.unheard > 0;
  const witnessHalf = (caption: string, part: number, whole: number, witnessed: boolean, note: string): SplitKpiHalf => ({
    caption,
    value: witnessed ? percent(part, whole) : "—",
    note: witnessed ? note : noWitness,
  });
  const witnessKpis: SplitKpi[] = [
    {
      label: t("kpi.reached"),
      icon: MonitorCheck,
      tint: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
      halves: [
        witnessHalf(t("kpi.delivered"), delivery.delivered, k.present, witnessedPresent,
          t("kpi.ofPresent", { part: formatDuration(delivery.delivered), whole: formatDuration(k.present) })),
        witnessHalf(t("kpi.blocked"), delivery.blocked, k.present, witnessedPresent,
          t("kpi.blockedNote", { blocked: formatDuration(delivery.blocked), notVerified: formatDuration(delivery.presentNotVerified) })),
      ],
      target: "managers",
    },
    {
      label: t("kpi.heardInStore"),
      icon: Ear,
      tint: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      halves: [
        witnessHalf(t("kpi.heard"), delivery.heard, k.talking, witnessedTalking,
          t("kpi.ofTalking", { part: formatDuration(delivery.heard), whole: formatDuration(k.talking) })),
        witnessHalf(t("kpi.unheard"), delivery.unheard, k.talking, witnessedTalking,
          t("kpi.blockedNote", { blocked: formatDuration(delivery.unheard), notVerified: formatDuration(delivery.talkingNotVerified) })),
      ],
      target: "managers",
    },
  ];

  const splitKpis: SplitKpi[] = [
    {
      label: t("kpi.present"),
      icon: UserCheck,
      tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      halves: [ofOpen(openPresent), ofConnected(k.present)],
      target: "presence",
    },
    {
      label: t("kpi.talking"),
      icon: Mic,
      tint: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
      halves: [ofOpen(openTalking), ofConnected(k.talking)],
      target: "mic",
    },
  ];

  const kpis: Kpi[] = [
    {
      label: t("kpi.openCovered"),
      value: percent(openConnected, openTotal),
      icon: Store,
      tint: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
      note:
        openTotal > 0
          ? t(openSoFar ? "kpi.openCoveredNoteSoFar" : "kpi.openCoveredNote", {
              connected: formatDuration(openConnected),
              open: formatDuration(openTotal),
              count: Object.keys(openByStore).length,
            })
          : t("kpi.openCoveredNone"),
      target: "stores",
    },
    {
      label: t("kpi.managerTarget"),
      value: percent(avgOnScreen, managerTarget),
      icon: Clock,
      tint: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      note: t("kpi.managerTargetNote", { avg: formatDuration(avgOnScreen), target: formatDuration(managerTarget) }),
      target: "managers",
    },
    {
      label: t("kpi.managers"),
      value: k.managers,
      icon: Users,
      tint: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
      note: t("kpi.managersNote", { visits: k.visits }),
      target: "managers",
    },
    {
      label: t("kpi.onScreen"),
      value: formatDuration(k.on_screen),
      icon: MonitorPlay,
      tint: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
      note: t("kpi.onScreenNote", { avg: formatDuration(avgOnScreen) }),
    },
    {
      label: t("kpi.away"),
      value: formatDuration(k.away),
      icon: EyeOff,
      tint: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      note: t("kpi.awayNote", { noFace: formatDuration(k.no_face), covered: formatDuration(k.covered) }),
      target: "camera",
    },
    {
      label: t("kpi.kicks"),
      value: k.kicks,
      icon: AlertTriangle,
      tint: "bg-red-500/10 text-red-600 dark:text-red-400",
      note: t("kpi.kicksNote"),
      target: "managers",
    },
  ];

  const findings = useMemo(() => {
    const out: { text: string; target?: string; tone?: "good" | "warn" }[] = [];
    const ranked = report.users.filter((u) => u.on_screen >= MIN_ON_SCREEN_FOR_RANKING);
    if (ranked.length > 0) {
      const byShare = [...ranked].sort((a, b) => share(b.present, b.on_screen) - share(a.present, a.on_screen));
      const best = byShare[0];
      out.push({ text: t("glance.mostPresent", { name: best.name, share: percent(best.present, best.on_screen) }), target: "managers", tone: "good" });
      if (byShare.length > 1) {
        const worst = byShare[byShare.length - 1];
        out.push({ text: t("glance.leastPresent", { name: worst.name, share: percent(worst.present, worst.on_screen) }), target: "managers", tone: "warn" });
      }
    }
    let peak = { day: 0, hour: 0, seconds: 0 };
    report.hours.present.forEach((row, day) => row.forEach((seconds, hour) => {
      if (seconds > peak.seconds) peak = { day, hour, seconds };
    }));
    if (peak.seconds > 0) {
      out.push({ text: t("glance.peakHour", { day: t(`daysLong.${DAY_KEYS[peak.day]}`), hour: `${String(peak.hour).padStart(2, "0")}:00` }), target: "hours" });
    }
    const top = report.screens[0];
    if (top && top.main > 0) out.push({ text: t("glance.topScreen", { name: top.name, store: top.store ?? "", duration: formatDuration(top.main) }), target: "screens" });
    const topGroup = [...screenGroups].sort((a, b) => b.main - a.main)[0];
    if (topGroup && topGroup.main > 0 && topGroup.stores > 1) {
      out.push({
        text: t("glance.topScreenAll", {
          name: topGroup.name,
          stores: topGroup.stores,
          duration: formatDuration(topGroup.main),
          share: formatShare(topGroup.present_open_share),
        }),
        target: "screens",
      });
    }
    const neglected = report.screens.filter((s) => s.main === 0).length;
    if (neglected > 0) out.push({ text: t("glance.neglected", { count: neglected, total: report.screens.length }), target: "screens", tone: "warn" });
    const trouble = k.no_face + k.covered;
    if (trouble > 0) out.push({ text: t("glance.cameraTrouble", { duration: formatDuration(trouble) }), target: "camera", tone: "warn" });
    if (k.dead_mic > 0) out.push({ text: t("glance.deadMic", { duration: formatDuration(k.dead_mic) }), target: "mic", tone: "warn" });

    // Station witness: managers the store could not see or hear, stations hidden or silent, links another device tried.
    const deliveries = report.users.map((u) => ({ u, d: deliveryOf(u) }));
    const blocked = deliveries
      .filter(({ u, d }) => d.blocked >= BLOCKED_MIN_SECONDS && share(d.blocked, u.present + d.blocked) >= BLOCKED_MIN_SHARE)
      .sort((a, b) => b.d.blocked - a.d.blocked);
    if (blocked.length > 0) {
      out.push({
        text: t("glance.blocked", { count: blocked.length, share: BLOCKED_MIN_SHARE, name: blocked[0].u.name, duration: formatDuration(blocked[0].d.blocked) }),
        target: "managers",
        tone: "warn",
      });
    }
    const unheard = deliveries
      .filter(({ u, d }) => d.unheard >= BLOCKED_MIN_SECONDS && share(d.unheard, u.talking + d.unheard) >= BLOCKED_MIN_SHARE)
      .sort((a, b) => b.d.unheard - a.d.unheard);
    if (unheard.length > 0) {
      out.push({
        text: t("glance.unheard", { count: unheard.length, share: BLOCKED_MIN_SHARE, name: unheard[0].u.name, duration: formatDuration(unheard[0].d.unheard) }),
        target: "managers",
        tone: "warn",
      });
    }
    const stations = report.screens.map((s) => ({ s, w: stationWitnessOf(s) }));
    const longOnline = stations.filter(({ w }) => w.online >= STATION_MIN_ONLINE_SECONDS);
    const hidden = longOnline.filter(({ w }) => w.hiddenShare > STATION_MOSTLY_SHARE).sort((a, b) => b.w.hiddenShare - a.w.hiddenShare);
    if (hidden.length > 0) {
      out.push({
        text: t("glance.stationsHidden", { count: hidden.length, name: hidden[0].s.name, store: hidden[0].s.store ?? "", share: formatShare(hidden[0].w.hiddenShare) }),
        target: "witness",
        tone: "warn",
      });
    }
    const silent = longOnline.filter(({ w }) => w.silentShare > STATION_MOSTLY_SHARE).sort((a, b) => b.w.silentShare - a.w.silentShare);
    if (silent.length > 0) {
      out.push({
        text: t("glance.stationsSilent", { count: silent.length, name: silent[0].s.name, store: silent[0].s.store ?? "", share: formatShare(silent[0].w.silentShare) }),
        target: "witness",
        tone: "warn",
      });
    }
    const noCamera = stations.filter(({ w }) => w.cameraMissing > 0).sort((a, b) => b.w.cameraMissing - a.w.cameraMissing);
    if (noCamera.length > 0) {
      out.push({
        text: t("glance.cameraMissing", { count: noCamera.length, name: noCamera[0].s.name, store: noCamera[0].s.store ?? "", duration: formatDuration(noCamera[0].w.cameraMissing) }),
        target: "witness",
        tone: "warn",
      });
    }
    const noMic = stations.filter(({ w }) => w.micMissing > 0).sort((a, b) => b.w.micMissing - a.w.micMissing);
    if (noMic.length > 0) {
      out.push({
        text: t("glance.micMissing", { count: noMic.length, name: noMic[0].s.name, store: noMic[0].s.store ?? "", duration: formatDuration(noMic[0].w.micMissing) }),
        target: "witness",
        tone: "warn",
      });
    }
    const tried = stations
      .filter(({ w }) => w.rejectedJoins > 0)
      .sort((a, b) => (b.w.lastRejectedAt ?? "").localeCompare(a.w.lastRejectedAt ?? ""));
    if (tried.length > 0) {
      out.push({
        text: t("glance.linksTried", {
          count: tried.length,
          attempts: tried.reduce((sum, { w }) => sum + w.rejectedJoins, 0),
          name: tried[0].s.name,
          store: tried[0].s.store ?? "",
        }),
        target: "witness",
        tone: "warn",
      });
    }

    // Manager-side flags: presence that is in doubt.
    const flagged = report.users.map((u) => flagsOf(u));
    const totalFlags = flagsOf(k);
    const virtualUsers = flagged.filter((f) => f.virtualCam > 0).length;
    const staticUsers = flagged.filter((f) => f.staticFace > 0).length;
    if (staticUsers > 0) out.push({ text: t("glance.staticFace", { count: staticUsers, duration: formatDuration(totalFlags.staticFace) }), target: "managers", tone: "warn" });
    if (virtualUsers > 0) out.push({ text: t("glance.virtualCam", { count: virtualUsers, duration: formatDuration(totalFlags.virtualCam) }), target: "managers", tone: "warn" });
    if (totalFlags.unverified > 0) out.push({ text: t("glance.unverified", { duration: formatDuration(totalFlags.unverified) }), target: "camera", tone: "warn" });
    return out;
  }, [report, k, t, screenGroups]);

  // Each screen's present and talking time, out of its store's open hours and out of its own connected time.
  const screenRows = useMemo<ScreenRowView[]>(
    () =>
      report.screens.map((s) => {
        const open = s.store === null ? null : (openByStore[s.store] ?? null);
        const ofOpen = (seconds: number) => (open === null ? null : share(seconds, open));
        return {
          ...s,
          open_hours: open,
          present_open_share: ofOpen(s.present),
          talking_open_share: ofOpen(s.talking),
          present_connected_share: share(s.present, s.connected),
          talking_connected_share: share(s.talking, s.connected),
        };
      }),
    [report.screens, openByStore],
  );

  const onScreen = k.on_screen;
  const byOpen = chartBasis === "open";

  // The stations shown in the each-store view: all of them, or one screen's picked from the all-stores table.
  const storeScreenRows = useMemo(
    () => (screenFilter === null ? screenRows : screenRows.filter((s) => screenKey(s.name) === screenFilter)),
    [screenRows, screenFilter],
  );
  const allStores = screenView === "all";

  // The per-screen chart: screens that were in a main tile, highest presence first, a page at a time.
  const shareRows = useMemo(() => {
    const source = allStores
      ? screenGroups.map((g) => ({ ...g, label: t("screenView.storesCount", { name: g.name, count: g.stores }) }))
      : storeScreenRows.map((s) => ({ ...s, label: `${s.name} · ${s.store ?? ""}` }));
    return source
      .filter((s) => s.connected > 0)
      .map((s) => ({
        label: s.label,
        present: (byOpen ? s.present_open_share : s.present_connected_share) ?? 0,
        talking: (byOpen ? s.talking_open_share : s.talking_connected_share) ?? 0,
      }))
      .sort((a, b) => b.present - a.present);
  }, [allStores, screenGroups, storeScreenRows, byOpen, t]);
  const topScreenRows = allStores
    ? screenGroups.filter((g) => g.main > 0).sort((a, b) => b.main - a.main).map((g) => ({ label: g.name, value: toHours(g.main) }))
    : storeScreenRows.filter((s) => s.main > 0).sort((a, b) => b.main - a.main).map((s) => ({ label: `${s.name} · ${s.store ?? ""}`, value: toHours(s.main) }));
  const sharesPaged = usePaged(shareRows, shareRows.length, SCREEN_CHART_PAGE_SIZE);
  // Of open hours, the donuts gain the open time nobody was connected for, so they add up to the open hours.
  const notConnected = byOpen
    ? [{ label: t("legend.notConnected"), seconds: Math.max(0, openTotal - onScreen), color: USAGE_COLORS.gap }]
    : [];
  const totalLabel = t(byOpen ? "columns.openHours" : "columns.onScreen");
  const cameraSlices = [
    { label: t("legend.present"), seconds: report.camera.present, color: USAGE_COLORS.good },
    { label: t("how.blocked.term"), seconds: orZero(report.camera.blocked), color: USAGE_COLORS.blocked },
    { label: t("legend.noFace"), seconds: report.camera.no_face, color: USAGE_COLORS.attention },
    { label: t("legend.covered"), seconds: report.camera.covered, color: USAGE_COLORS.problem },
    { label: t("legend.unverified"), seconds: orZero(report.camera.unverified), color: USAGE_COLORS.unverified },
    { label: t("legend.cameraOff"), seconds: report.camera.off, color: USAGE_COLORS.off },
    ...notConnected,
  ];
  const micSlices = [
    { label: t("legend.talking"), seconds: report.mic.talking, color: USAGE_COLORS.good },
    { label: t("legend.silent"), seconds: report.mic.silent, color: USAGE_COLORS.attention },
    { label: t("legend.deadMic"), seconds: report.mic.dead, color: USAGE_COLORS.problem },
    { label: t("legend.micOff"), seconds: report.mic.off, color: USAGE_COLORS.off },
    ...notConnected,
  ];

  return (
    <div className="@container space-y-6">
      <div className="grid gap-4 @2xl:grid-cols-2">
        {splitKpis.map((kpi) => <SplitKpiTile key={kpi.label} kpi={kpi} />)}
      </div>

      {hasOpenHours && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-muted-foreground">{t("charts.basis")}</span>
          <SegmentedToggle
            label={t("charts.basis")}
            value={basis}
            onChange={setBasis}
            options={[
              { value: "open", label: t(openSoFar ? "kpi.ofOpenSoFar" : "kpi.ofOpen") },
              { value: "connected", label: t("kpi.ofConnected") },
            ]}
          />
        </div>
      )}

      <AnalyticsCard id="presence" icon={CalendarClock} title={t("sections.daily")} description={t("sections.dailyHint")}>
        {report.days.length > 0 || byOpen ? (
          <DailyPresenceChart days={chartDays} openByDay={byOpen ? openByDay : null} />
        ) : (
          <CardEmpty icon={CalendarClock}>{t("empty")}</CardEmpty>
        )}
        <div className="mt-4 space-y-1.5 border-t pt-4">
          <MetricNote metric="present" />
        </div>
      </AnalyticsCard>

      <ManagersTable users={report.users} targetSeconds={managerTarget} onOpen={setOpenUser} />

      <StoresCard report={report} openByStore={openByStore} openSoFar={openSoFar} />

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{t("screenView.label")}</span>
        <SegmentedToggle
          label={t("screenView.label")}
          value={screenView}
          onChange={changeScreenView}
          options={[
            { value: "all", label: t("screenView.all") },
            { value: "store", label: t("screenView.store") },
          ]}
        />
        {!allStores && filteredGroup && (
          <button
            type="button"
            onClick={() => setScreenFilter(null)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border bg-muted/50 px-3 py-1 text-sm hover:bg-muted"
          >
            {t("screenView.only", { name: filteredGroup.name })}
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">{t("screenView.clear")}</span>
          </button>
        )}
      </div>

      {allStores ? (
        <ScreenGroupsTable groups={screenGroups} openSoFar={openSoFar} onOpen={showScreen} />
      ) : (
        <ScreensTable report={report} rows={storeScreenRows} openSoFar={openSoFar} />
      )}

      <MoreDetails>
        <div className="grid grid-cols-2 gap-4 @2xl:grid-cols-4">
          {witnessKpis.map((kpi) => <SplitKpiTile key={kpi.label} kpi={kpi} />)}
          {kpis.map((kpi) => <KpiTile key={kpi.label} kpi={kpi} />)}
        </div>

        <MetricDefinitions />

        <div className="grid gap-6 @4xl:grid-cols-2">
          <AnalyticsCard id="hours" icon={Clock} title={t("sections.hours")} description={t("sections.hoursHint")}>
            <HoursHeatmap present={report.hours.present} away={report.hours.away} />
            <div className="mt-4 space-y-1.5 border-t pt-4">
              <MetricNote metric="timeZone" />
            </div>
          </AnalyticsCard>
          <AnalyticsCard id="camera" icon={Camera} title={t("sections.camera")} description={t("sections.cameraHint")} center>
            {onScreen > 0 || byOpen ? <BreakdownChart slices={cameraSlices} totalLabel={totalLabel} /> : <CardEmpty icon={Camera}>{t("empty")}</CardEmpty>}
            <div className="mt-4 space-y-1.5 border-t pt-4">
              <MetricNote metric="present" />
              <MetricNote metric="noFace" />
              <MetricNote metric="covered" />
              <MetricNote metric="unverified" />
              <MetricNote metric="cameraOff" />
            </div>
          </AnalyticsCard>
          <AnalyticsCard id="mic" icon={Mic} title={t("sections.mic")} description={t("sections.micHint")} center>
            {onScreen > 0 || byOpen ? <BreakdownChart slices={micSlices} totalLabel={totalLabel} /> : <CardEmpty icon={Mic}>{t("empty")}</CardEmpty>}
            <div className="mt-4 space-y-1.5 border-t pt-4">
              <MetricNote metric="talking" />
              <MetricNote metric="silent" />
              <MetricNote metric="deadMic" />
            </div>
          </AnalyticsCard>
        </div>

        {findings.length > 0 && (
          <AnalyticsCard icon={Lightbulb} title={t("sections.glance")} flush>
            <ul className="divide-y">
              {findings.map((f) => (
                <li key={f.text}>
                  <button
                    type="button"
                    disabled={!f.target}
                    onClick={() => f.target && scrollToSection(f.target)}
                    className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-start text-sm hover:bg-muted/30 disabled:cursor-default"
                  >
                    <span
                      className={cn(
                        "h-2 w-2 shrink-0 rounded-full",
                        f.tone === "good" ? "bg-teal-600" : f.tone === "warn" ? "bg-amber-600" : "bg-blue-600",
                      )}
                      aria-hidden="true"
                    />
                    {f.text}
                  </button>
                </li>
              ))}
            </ul>
          </AnalyticsCard>
        )}

        <StationWitnessTable screens={report.screens} />

        <div className="grid gap-6 @4xl:grid-cols-2">
          <AnalyticsCard
            icon={MonitorPlay}
            title={t("sections.topScreens")}
            description={t(allStores ? "sections.topScreensHintAll" : "sections.topScreensHint")}
            center
          >
            {topScreenRows.length > 0 ? (
              <AnalyticsBarChart
                title={t("sections.topScreens")}
                rows={topScreenRows}
                valueLabel={t("units.hours")}
                format={(v) => `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })}h`}
              />
            ) : (
              <CardEmpty icon={MonitorOff}>{t("noScreenTime")}</CardEmpty>
            )}
          </AnalyticsCard>

          <AnalyticsCard
            id="screen-shares"
            icon={UserCheck}
            title={t("sections.screenShares")}
            description={t(SHARES_HINT[allStores ? "all" : "store"][chartBasis])}
            center
          >
            {sharesPaged.total > 0 ? (
              <>
                <ScreenSharesChart rows={sharesPaged.rows} />
                <Pager
                  page={sharesPaged.page}
                  pages={sharesPaged.pages}
                  from={sharesPaged.from}
                  to={sharesPaged.to}
                  total={sharesPaged.total}
                  onPage={sharesPaged.setPage}
                />
              </>
            ) : (
              <CardEmpty icon={MonitorOff}>{t("noScreenTime")}</CardEmpty>
            )}
          </AnalyticsCard>
        </div>
      </MoreDetails>

      <ManagerSheet
        key={openUser?.user_id ?? "none"}
        user={openUser}
        stores={stores}
        startDate={startDate}
        endDate={endDate}
        onClose={() => setOpenUser(null)}
      />
    </div>
  );
}

/** A store row with its opening hours in the range and shares of them (null: none set in the store's metadata). */
type StoreRowView = UsageStoreRow & {
  open_hours: number | null;
  open_share: number | null;
  present_open_share: number | null;
  talking_open_share: number | null;
};

/** A screen row with present and talking as shares of its store's open hours (null: none set) and of its connected time. */
type ScreenRowView = UsageScreenRow & {
  open_hours: number | null;
  present_open_share: number | null;
  talking_open_share: number | null;
  present_connected_share: number;
  talking_connected_share: number;
};

const STORE_TEXT_KEYS: (keyof StoreRowView)[] = ["store"];
const GROUP_TEXT_KEYS: (keyof ScreenGroup & string)[] = ["name"];
const SCREENS_PAGE_SIZE = 10;

/** The lowest and highest store's present share of open hours, or one figure when every store shows the same. */
function StoreRange({ group: g }: { group: ScreenGroup }) {
  const t = useTranslations("screenMonitoring");
  if (!g.low || !g.high) return "—";
  const low = formatShare(g.low.share);
  const high = formatShare(g.high.share);
  if (low === high) return t("columns.rangeSame", { share: low });
  return t("columns.rangeValue", { low, lowStore: g.low.store, high, highStore: g.high.store });
}

/** Each screen added up over every store that has it; a row opens that screen store by store. */
function ScreenGroupsTable({
  groups,
  openSoFar,
  onOpen,
}: {
  groups: ScreenGroup[];
  /** The range runs past now: open hours count only up to now. */
  openSoFar: boolean;
  onOpen: (group: ScreenGroup) => void;
}) {
  const t = useTranslations("screenMonitoring");
  const [all, setAll] = useState(false);
  const { rows, head } = useSortable(groups, "present_open_share", GROUP_TEXT_KEYS);
  const paged = usePaged(rows, rows.length, SCREENS_PAGE_SIZE);
  const maxMain = Math.max(1, ...groups.map((g) => g.main));
  return (
    <ReportTable
      id="screens"
      title={t("sections.screens")}
      count={groups.length}
      unit={t("units.screens")}
      description={
        <span className="flex flex-wrap items-center justify-between gap-3">
          <span>{t("sections.screensAllHint", { watched: groups.filter((g) => g.main > 0).length, total: groups.length })}</span>
          <ColumnsToggle all={all} onChange={setAll} />
        </span>
      }
    >
      <table className="w-full text-sm [&_td]:whitespace-nowrap">
        <thead className="border-b bg-muted/40">
          <tr>
            {head("name", t("columns.screen"))}
            {head("present_open_share", t("columns.presentOpenShare"), "text-end")}
            {head("talking_open_share", t("columns.talkingOpenShare"), "text-end")}
            {head("present", t("columns.present"), "text-end")}
            {head("talking", t("columns.talking"), "text-end")}
            {all && (
              <>
            {head("watched_stores", t("columns.storesWatched"), "text-end")}
            <th className={cn(TH, "text-end")}>{t("columns.storeRange")}</th>
            {head("present_connected_share", t("columns.presentConnectedShare"), "text-end")}
            {head("talking_connected_share", t("columns.talkingConnectedShare"), "text-end")}
            {head("connected", t("columns.connectedInMain"), "text-end")}
            {head("open_hours", t(openSoFar ? "columns.openHoursSoFar" : "columns.openHours"), "text-end")}
            {head("main", t("columns.mainTile"), "min-w-48")}
            {head("mic", t("columns.micOpen"), "text-end")}
            {head("camera", t("columns.camera"), "text-end")}
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {paged.rows.map((g) => (
            <tr
              key={g.key}
              tabIndex={0}
              onClick={() => onOpen(g)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen(g)}
              className="cursor-pointer hover:bg-muted/30 focus-visible:bg-muted/30 focus-visible:outline-none"
              title={t("screenView.openHint")}
            >
              <td className={cn(TD, "font-medium")}>
                {g.name}
                {g.main === 0 && (
                  <span className="ms-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-400">
                    {t("neverWatched")}
                  </span>
                )}
              </td>
              <td className={cn(TD, "text-end font-semibold tabular-nums")}>{formatShare(g.present_open_share)}</td>
              <td className={cn(TD, "text-end font-semibold tabular-nums")}>{formatShare(g.talking_open_share)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(g.present)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(g.talking)}</td>
              {all && (
                <>
              <td className={cn(TD, "text-end tabular-nums", g.watched_stores < g.stores && "text-amber-700 dark:text-amber-400")}>
                {t("columns.ofStores", { watched: g.watched_stores, total: g.stores })}
              </td>
              <td className={cn(TD, "text-end text-xs tabular-nums text-muted-foreground")}>
                <StoreRange group={g} />
              </td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatShare(g.present_connected_share)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatShare(g.talking_connected_share)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(g.connected)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{g.open_hours === null ? "—" : formatDuration(g.open_hours)}</td>
              <td className={TD}>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${share(g.main, maxMain)}%` }} />
                  </div>
                  <span className="w-16 text-end text-xs tabular-nums">{formatDuration(g.main)}</span>
                </div>
              </td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(g.mic)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(g.camera)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
    </ReportTable>
  );
}
const SCREEN_TEXT_KEYS: (keyof ScreenRowView & string)[] = ["name", "store"];

function StoresCard({
  report,
  openByStore,
  openSoFar,
}: {
  report: UsageReport;
  openByStore: Record<string, number>;
  /** The range runs past now: open hours count only up to now. */
  openSoFar: boolean;
}) {
  const t = useTranslations("screenMonitoring");
  const withOpen = useMemo<StoreRowView[]>(
    () =>
      report.stores.map((s) => {
        const open = openByStore[s.store] ?? null;
        const ofOpen = (seconds: number) => (open === null ? null : share(seconds, open));
        return {
          ...s,
          open_hours: open,
          open_share: ofOpen(s.on_screen),
          present_open_share: ofOpen(s.present),
          talking_open_share: ofOpen(s.talking),
        };
      }),
    [report.stores, openByStore],
  );
  const [all, setAll] = useState(false);
  const { rows, head } = useSortable(withOpen, "present_open_share", STORE_TEXT_KEYS);
  const paged = usePaged(rows, rows.length, STORES_PAGE_SIZE);

  return (
    <AnalyticsCard
      id="stores"
      icon={Store}
      title={t("sections.stores")}
      count={rows.length}
      action={<ColumnsToggle all={all} onChange={setAll} />}
      flush
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm [&_td]:whitespace-nowrap [&_td]:px-3 [&_th]:px-3">
          <thead className="border-b bg-muted/40">
            <tr>
              {head("store", t("columns.store"))}
              {head("present_open_share", t("columns.presentOpenShare"), "text-end")}
              {head("talking_open_share", t("columns.talkingOpenShare"), "text-end")}
              {head("present", t("columns.present"), "text-end")}
              {head("talking", t("columns.talking"), "text-end")}
              {all && (
                <>
              {head("open_share", t("columns.openShare"), "text-end")}
              {head("on_screen", t("columns.onScreen"), "text-end")}
              {head("open_hours", t(openSoFar ? "columns.openHoursSoFar" : "columns.openHours"), "text-end")}
              {head("managers", t("columns.managers"), "text-end")}
              {head("kicks", t("columns.kicks"), "text-end")}
                </>
              )}
            </tr>
          </thead>
          <tbody className="divide-y">
            {paged.rows.map((s) => (
              <tr key={s.store} className="hover:bg-muted/30">
                <td className={cn(TD, "font-medium")}>{s.store}</td>
                <td className={cn(TD, "text-end font-semibold tabular-nums")}>{s.open_hours === null ? "—" : percent(s.present, s.open_hours)}</td>
                <td className={cn(TD, "text-end font-semibold tabular-nums")}>{s.open_hours === null ? "—" : percent(s.talking, s.open_hours)}</td>
                <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.present)}</td>
                <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.talking)}</td>
                {all && (
                  <>
                <td className={cn(TD, "text-end tabular-nums")}>{s.open_hours === null ? "—" : percent(s.on_screen, s.open_hours)}</td>
                <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.on_screen)}</td>
                <td className={cn(TD, "text-end tabular-nums")}>{s.open_hours === null ? "—" : formatDuration(s.open_hours)}</td>
                <td className={cn(TD, "text-end tabular-nums")}>{s.managers}</td>
                <td className={cn(TD, "text-end tabular-nums", s.kicks > 0 && "text-red-600 dark:text-red-400")}>{s.kicks || "—"}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
    </AnalyticsCard>
  );
}

function ScreensTable({
  report,
  rows: screenRows,
  openSoFar,
}: {
  report: UsageReport;
  rows: ScreenRowView[];
  /** The range runs past now: open hours count only up to now. */
  openSoFar: boolean;
}) {
  const t = useTranslations("screenMonitoring");
  const [all, setAll] = useState(false);
  const { rows, head } = useSortable(screenRows, "present_open_share", SCREEN_TEXT_KEYS);
  const paged = usePaged(rows, rows.length, SCREENS_PAGE_SIZE);
  const maxMain = Math.max(1, ...report.screens.map((s) => s.main));
  const ofOpen = (seconds: number, open: number | null) => (open === null ? "—" : percent(seconds, open));
  return (
    <ReportTable
      id="screens"
      title={t("sections.screens")}
      count={screenRows.length}
      unit={t("units.screens")}
      description={
        <span className="flex flex-wrap items-center justify-between gap-3">
          <span>{t("sections.screensHint", { watched: screenRows.filter((s) => s.main > 0).length, total: screenRows.length })}</span>
          <ColumnsToggle all={all} onChange={setAll} />
        </span>
      }
    >
      <table className="w-full text-sm [&_td]:whitespace-nowrap">
        <thead className="border-b bg-muted/40">
          <tr>
            {head("name", t("columns.screen"))}
            {head("store", t("columns.store"))}
            {head("present_open_share", t("columns.presentOpenShare"), "text-end")}
            {head("talking_open_share", t("columns.talkingOpenShare"), "text-end")}
            {head("present", t("columns.present"), "text-end")}
            {head("talking", t("columns.talking"), "text-end")}
            {all && (
              <>
            {head("present_connected_share", t("columns.presentConnectedShare"), "text-end")}
            {head("talking_connected_share", t("columns.talkingConnectedShare"), "text-end")}
            {head("connected", t("columns.connectedInMain"), "text-end")}
            {head("open_hours", t(openSoFar ? "columns.openHoursSoFar" : "columns.openHours"), "text-end")}
            {head("main", t("columns.mainTile"), "min-w-48")}
            {head("mic", t("columns.micOpen"), "text-end")}
            {head("camera", t("columns.camera"), "text-end")}
            {head("managers", t("columns.managers"), "text-end")}
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y">
          {paged.rows.map((s) => (
            <tr key={s.station_id} className="hover:bg-muted/30">
              <td className={cn(TD, "font-medium")}>
                {s.name}
                {s.main === 0 && (
                  <span className="ms-2 rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-normal text-amber-700 dark:text-amber-400">
                    {t("neverWatched")}
                  </span>
                )}
              </td>
              <td className={cn(TD, "text-muted-foreground")}>{s.store}</td>
              <td className={cn(TD, "text-end font-semibold tabular-nums")}>{ofOpen(s.present, s.open_hours)}</td>
              <td className={cn(TD, "text-end font-semibold tabular-nums")}>{ofOpen(s.talking, s.open_hours)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.present)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.talking)}</td>
              {all && (
                <>
              <td className={cn(TD, "text-end tabular-nums")}>{percent(s.present, s.connected)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{percent(s.talking, s.connected)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.connected)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{s.open_hours === null ? "—" : formatDuration(s.open_hours)}</td>
              <td className={TD}>
                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-blue-600" style={{ width: `${(s.main / maxMain) * 100}%` }} />
                  </div>
                  <span className="w-16 text-end text-xs tabular-nums">{formatDuration(s.main)}</span>
                </div>
              </td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.mic)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{formatDuration(s.camera)}</td>
              <td className={cn(TD, "text-end tabular-nums")}>{s.managers}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <Pager page={paged.page} pages={paged.pages} from={paged.from} to={paged.to} total={paged.total} onPage={paged.setPage} />
    </ReportTable>
  );
}
