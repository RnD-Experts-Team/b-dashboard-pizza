"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { useParams } from "next/navigation";
import { format, subDays, formatDistanceToNow, getISOWeek, parseISO } from "date-fns";
import html2canvas from "html2canvas-pro";
import { useWbrCard } from "@/lib/hooks/use-wbr-card";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useManagerDashboard } from "@/lib/hooks/use-manager-dashboard";
import { useHooksWbr } from "@/lib/hooks/use-hooks-wbr";
import { useMoneyOwed } from "@/lib/hooks/use-money-owed";
import { StoreGoals, DaySummaryStats } from "@/components/dspr";
import { V1DashboardSkeleton } from "./v1-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Store,
  Calendar as CalendarIcon,
  Clock,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Camera,
  ImageDown,
  LayoutTemplate,
  MoreVertical,
  RefreshCw,
  ShieldAlert,
  Pizza,
  ExternalLink,
  HelpCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { WeekSelect } from "@/components/shared/week-select";
import { StoreSelect, WithStoreSelect } from "@/components/shared/store-select";
import {
  businessWeekOptions,
  businessWeekStart,
  clampWeekEnd,
  type BusinessWeek,
} from "@/lib/utils/business-week";
import { buildDsprReportHtml } from "@/components/dspr/dspr-report-template";
import { buildDsprDailyReportHtml } from "@/components/dspr/dspr-daily-report-template";
import {
  DsprDailyReportDialog,
  type DsprReportValues,
} from "@/components/dspr/dspr-daily-report-dialog";
import { PageGuide, type GuideStep } from "@/components/shared/page-guide";
import { DASHBOARD_V1_GUIDE_STEPS } from "./dashboard-v1-guide-config";
import { V1Section } from "./v1-section";
import {
  V1SalesTrendCard,
  V1SalesHistoryCard,
  // V1ChannelMixCard — merged into V1HourlyChannelsCard's "By Channel" tab.
  V1HourlyChannelsCard,
  V1PerfectDayCard,
  V1BootsOnTheGroundCard,
  V1StoreScoreCard,
  V1SalesGuestsChannelsCard,
  V1ChannelSalesWeeklyCard,
  V1OrdersVsSalesCard,
  V1PortalGaugeCard,
  V1HnrCard,
  V1LaborCard,
  V1GoToCard,
  V1PortalWeeklyCard,
  V1NonNegotiableCard,
  V1HnrPlusCard,
  V1TopItemsCard,
  V1TopIngredientsCard,
  V1PromoCard,
  V1LtoCard,
  V1CurrentEmployeesCard,
  V1BirthdayCard,
  V1HighHoursCard,
  V1AveragePayCard,
  V1CashControlCard,
  V1TransferInOutCard,
  V1MoneyOwedCard,
  V1ComplaintsCard,
  V1FeedbacksCard,
  V1MaintenanceCard,
  V1CleaningReviewCard,
  V1GoerReviewCard,
  V1CustomerServiceCard,
  V1PortioningCard,
} from "./cards";

/** Format a Date to YYYY-MM-DD (API-compatible format) */
function toApiDate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function ForbiddenWelcomeScreen() {
  return (
    <Card className="overflow-hidden border">
      <CardContent className="p-5 sm:p-8">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-orange-500/10 ring-1 ring-orange-400/30 sm:h-20 sm:w-20">
            <Pizza className="h-8 w-8 text-orange-600 sm:h-10 sm:w-10" />
          </div>
          <h2 className="text-xl font-semibold tracking-tight sm:text-3xl">
            Welcome to Area 14
          </h2>
          <p className="mt-2 max-w-xl text-sm text-muted-foreground sm:text-base">
            Here you can see details about your stores.
          </p>
          <div className="mt-5 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button variant="outline" asChild className="w-full sm:w-auto">
              <a
                href="https://tasks.rdexperts.tech/support-ticket"
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="me-2 h-4 w-4" />
                Contact Support
              </a>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Dashboard V1 — an optimized, color-organized take on the DSPR dashboard.
 * Reuses the exact same data wiring as DsprDashboard (same hooks, store, date,
 * endpoints) and lays widgets out in labeled, color-coded category sections
 * built from a unified card system.
 */
interface DashboardV1Props {
  /** Controlled date — pass this + onSelectedDateChange to sync the date across multiple mounted dashboard UIs (e.g. the main/V1 toggle). Uncontrolled (defaults to yesterday) when omitted. */
  selectedDate?: Date;
  onSelectedDateChange?: (date: Date) => void;
}

export function DashboardV1({
  selectedDate: controlledDate,
  onSelectedDateChange,
}: DashboardV1Props = {}) {
  const {
    data,
    wbrData,
    isLoading,
    isRefreshing,
    error,
    lastFetchedAt,
    refetch,
    refresh,
    isStale,
    selectedStore,
  } = useWbrCard();

  const params = useParams();
  const locale = (params?.locale as string) || "en";

  const [internalDate, setInternalDate] = useState<Date>(subDays(new Date(), 1));
  const selectedDate = controlledDate ?? internalDate;
  const setSelectedDate = onSelectedDateChange ?? setInternalDate;
  const [dateOpen, setDateOpen] = useState(false);

  const handleDateSelect = useCallback(
    (date: Date | undefined) => {
      if (!date) return;
      setSelectedDate(date);
      setDateOpen(false);
      refetch(toApiDate(date));
    },
    [refetch, setSelectedDate],
  );

  // Week picker: a week means its Monday, or yesterday (the latest selectable day) if it's still running.
  const latestDay = toApiDate(subDays(new Date(), 1));
  const weekOptions = useMemo(() => businessWeekOptions(latestDay), [latestDay]);
  const handleWeekSelect = useCallback(
    (week: BusinessWeek) => handleDateSelect(parseISO(clampWeekEnd(week, latestDay))),
    [handleDateSelect, latestDay],
  );

  const storeId = selectedStore?.storeId ?? selectedStore?.id ?? null;
  const storeNumericId = selectedStore?.id ?? null;
  const selectedDateRef = useRef(selectedDate);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  useEffect(() => {
    if (storeId) {
      refetch(toApiDate(selectedDateRef.current));
    }
  }, [storeId, refetch]);

  const managerDashboard = useManagerDashboard(storeId, toApiDate(selectedDate));

  // Complaints and employee feedback: `view complaints`, held globally or at this store.
  const canSeeComplaints = useAuthStore(
    (s) =>
      s.hasPermission("view complaints") ||
      (storeNumericId !== null && (s.storePermissions[String(storeNumericId)]?.has("view complaints") ?? false)),
  );
  const hooksWbr = useHooksWbr(storeId, toApiDate(selectedDate));
  // Money owed: the Perfect Day reports through Data (no longer hooks).
  const moneyOwed = useMoneyOwed(storeId, toApiDate(selectedDate));

  const handleRefreshAll = useCallback(() => {
    refetch(toApiDate(selectedDate));
    managerDashboard.refetch();
    hooksWbr.refetch();
    moneyOwed.refetch();
  }, [refetch, selectedDate, managerDashboard, hooksWbr, moneyOwed]);

  const lastUpdatedLabel = useMemo(() => {
    if (!lastFetchedAt) return null;
    return formatDistanceToNow(lastFetchedAt, { addSuffix: true });
  }, [lastFetchedAt]);

  // ── Page guide ────────────────────────────────────────────────────────────
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideSteps, setGuideSteps] = useState<GuideStep[]>(DASHBOARD_V1_GUIDE_STEPS);

  /**
   * Drop steps whose spotlight target isn't currently on the page before
   * opening. The topbar steps are conditional — DriveThruButton renders nothing
   * without a drive-thru station and Screens access — and PageGuide bails out
   * of measuring a missing element, which would leave the previous step's
   * highlight box stranded on screen with the wrong caption beside it.
   */
  const handleOpenGuide = useCallback(() => {
    setGuideSteps(
      DASHBOARD_V1_GUIDE_STEPS.filter(
        (s) => s.noHighlight || document.querySelector(`[data-guide-id="${s.id}"]`) !== null,
      ),
    );
    setGuideOpen(true);
  }, []);

  // ── Screenshot ────────────────────────────────────────────────────────
  const dashboardRef = useRef<HTMLDivElement>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isCapturingReport, setIsCapturingReport] = useState(false);
  const [isCapturingDsprDailyReport, setIsCapturingDsprDailyReport] = useState(false);
  const [dsprDailyReportDialogOpen, setDsprDailyReportDialogOpen] = useState(false);

  const handleScreenshot = useCallback(async () => {
    if (!dashboardRef.current || isCapturing) return;
    setIsCapturing(true);
    const node = dashboardRef.current;
    const btn = node.querySelector<HTMLElement>("[data-screenshot-btn]");
    const ignored = node.querySelectorAll<HTMLElement>("[data-screenshot-ignore]");
    if (btn) btn.style.display = "none";
    ignored.forEach((el) => (el.style.display = "none"));
    try {
      const isDark = document.documentElement.classList.contains("dark");
      const bgColor = isDark ? "#09090b" : "#ffffff";
      await new Promise((r) => setTimeout(r, 400));
      const canvas = await html2canvas(node, {
        scale: 4,
        useCORS: true,
        allowTaint: true,
        backgroundColor: bgColor,
        logging: false,
        removeContainer: true,
        imageTimeout: 5000,
      });
      if (btn) btn.style.display = "";
      ignored.forEach((el) => (el.style.display = ""));
      const storeName = selectedStore?.name ?? selectedStore?.id ?? "dashboard";
      const dateStr = format(selectedDate, "yyyy-MM-dd");
      const link = document.createElement("a");
      link.download = `DashboardV1-${storeName}-${dateStr}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err: unknown) {
      if (btn) btn.style.display = "";
      ignored.forEach((el) => (el.style.display = ""));
      console.error("Screenshot failed:", err);
    } finally {
      setIsCapturing(false);
    }
  }, [isCapturing, selectedStore, selectedDate]);

  // ── Screenshot the printable "Focus on the Five" HTML report as a PNG ───
  // Renders the report off-screen in a hidden iframe (so its own fonts/CSS
  // apply), waits for it to finish loading, then captures it with the same
  // html2canvas approach as the live dashboard screenshot.
  const handleScreenshotReport = useCallback(async () => {
    if (!data || isCapturingReport) return;
    setIsCapturingReport(true);

    const html = buildDsprReportHtml(data, selectedDate);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.top = "0";
    iframe.style.left = "-99999px";
    iframe.style.width = "1180px";
    iframe.style.height = "2000px";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    try {
      await new Promise<void>((resolve, reject) => {
        iframe.onload = () => resolve();
        iframe.onerror = () => reject(new Error("Failed to render report"));
        iframe.srcdoc = html;
      });

      const doc = iframe.contentDocument;
      const dashboardEl = doc?.querySelector<HTMLElement>(".dashboard");
      if (!doc || !dashboardEl) throw new Error("Report content did not render");

      try {
        await doc.fonts?.ready;
      } catch {
        // ignore — fall through to the fixed delay below
      }
      await new Promise((r) => setTimeout(r, 600));

      iframe.style.height = `${dashboardEl.scrollHeight}px`;
      await new Promise((r) => setTimeout(r, 50));

      const canvas = await html2canvas(dashboardEl, {
        scale: 3,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#efefef",
        logging: false,
        imageTimeout: 8000,
      });

      const storeName = selectedStore?.storeId ?? selectedStore?.id ?? "store";
      const dateStr = format(selectedDate, "yyyy-MM-dd");
      const link = document.createElement("a");
      link.download = `DashboardV1-Report-${storeName}-${dateStr}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error("Report screenshot failed:", err);
    } finally {
      document.body.removeChild(iframe);
      setIsCapturingReport(false);
    }
  }, [data, isCapturingReport, selectedDate, selectedStore]);

  // ── Screenshot the "DSPR Report" HTML report as a PNG ───────────────────
  // Same off-screen iframe + html2canvas flow as the other reports, for the
  // day-level HnR Special / Portal / Customer Service / Total Tips recap.
  const handleGenerateDsprDailyReport = useCallback(async (values: DsprReportValues) => {
    if (!data || isCapturingDsprDailyReport) return;
    setIsCapturingDsprDailyReport(true);

    const html = buildDsprDailyReportHtml(
      {
        data,
        storeId: storeId ?? "store",
        employeeName: values.employeeName,
        employeeImageDataUrl: values.employeeImageDataUrl,
        footerMessage: values.footerMessage,
      },
      selectedDate,
    );
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.top = "0";
    iframe.style.left = "-99999px";
    iframe.style.width = "900px";
    iframe.style.height = "2000px";
    iframe.style.border = "none";
    document.body.appendChild(iframe);

    try {
      await new Promise<void>((resolve, reject) => {
        iframe.onload = () => resolve();
        iframe.onerror = () => reject(new Error("Failed to render report"));
        iframe.srcdoc = html;
      });

      const doc = iframe.contentDocument;
      const dashboardEl = doc?.querySelector<HTMLElement>(".dashboard");
      if (!doc || !dashboardEl) throw new Error("Report content did not render");

      try {
        await Promise.all([
          doc.fonts?.load("700 40px Oswald"),
          doc.fonts?.load("600 22px Oswald"),
          doc.fonts?.load("500 14px Inter"),
          doc.fonts?.load("700 13px Inter"),
        ]);
        await doc.fonts?.ready;
      } catch {
        // ignore — fall through to the fixed delay below
      }
      await new Promise((r) => setTimeout(r, 600));

      iframe.style.height = `${dashboardEl.scrollHeight}px`;
      await new Promise((r) => setTimeout(r, 50));

      const canvas = await html2canvas(dashboardEl, {
        scale: 3,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#efefef",
        logging: false,
        imageTimeout: 8000,
      });

      const storeName = storeId ?? "store";
      const dateStr = format(selectedDate, "yyyy-MM-dd");
      const link = document.createElement("a");
      link.download = `DSPR-Daily-Report-${storeName}-${dateStr}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (err) {
      console.error("DSPR report screenshot failed:", err);
    } finally {
      document.body.removeChild(iframe);
      setIsCapturingDsprDailyReport(false);
    }
  }, [data, isCapturingDsprDailyReport, selectedDate, storeId]);

  // ── Loading / empty / error states ──────────────────────────────────────
  if (isLoading && !data) {
    return <V1DashboardSkeleton />;
  }

  if (!selectedStore) {
    return (
      <WithStoreSelect>
        <Card className="border-2 border-dashed border-muted-foreground/25">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <div className="rounded-full bg-muted p-2.5">
              <Store className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="space-y-1">
              <h3 className="text-xs font-semibold">No Store Selected</h3>
              <p className="max-w-sm text-[11px] text-muted-foreground">
                Pick a store above or from the sidebar to view its dashboard.
              </p>
            </div>
          </CardContent>
        </Card>
      </WithStoreSelect>
    );
  }

  if (error && !data) {
    if (error.code === "FORBIDDEN") {
      return (
        <WithStoreSelect>
          <ForbiddenWelcomeScreen />
        </WithStoreSelect>
      );
    }
    return (
      <WithStoreSelect>
        <Card className="border-2 border-destructive/30 bg-destructive/5">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-8 text-center">
            <ShieldAlert className="h-7 w-7 text-destructive" />
            <div className="space-y-1">
              <h3 className="text-sm font-semibold">Couldn’t load the report</h3>
              <p className="max-w-md text-xs text-muted-foreground">{error.message}</p>
            </div>
            <Button size="sm" onClick={handleRefreshAll}>
              <RefreshCw className="me-1.5 h-4 w-4" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      </WithStoreSelect>
    );
  }

  if (!data) {
    return (
      <WithStoreSelect>
        <Card className="border-2 border-dashed border-muted-foreground/25">
          <CardContent className="flex flex-col items-center justify-center gap-2 py-8 text-center">
            <CalendarIcon className="h-6 w-6 text-muted-foreground" />
            <p className="max-w-sm text-[11px] text-muted-foreground">
              No data available for this store. Select a date to load the report.
            </p>
            <Button size="sm" onClick={() => refetch(toApiDate(selectedDate))}>
              <RefreshCw className="me-1.5 h-4 w-4" />
              Load Report
            </Button>
          </CardContent>
        </Card>
      </WithStoreSelect>
    );
  }

  // ── Success ─────────────────────────────────────────────────────────────
  const { filtering, sales, top, day, goal_metrics, store_score, goer_review } = data;

  const weekLabel = `Week ${getISOWeek(parseISO(filtering.week_start))} (${format(parseISO(filtering.week_start), "MMM d")} → ${format(parseISO(filtering.week_end), "MMM d")})`;

  return (
    <div ref={dashboardRef} className={cn("space-y-2", isRefreshing && "relative")}>
      {isRefreshing && (
        <div className="absolute left-0 right-0 top-0 z-10" data-screenshot-ignore="true">
          <div className="h-0.5 overflow-hidden rounded-full bg-primary/30">
            <div className="h-full w-1/3 animate-[shimmer_1.5s_ease-in-out_infinite] rounded-full bg-primary" />
          </div>
        </div>
      )}

      {/* ── Header bar ──────────────────────────────────────────────────── */}
      <div data-guide-id="v1-header" data-report-target="header" className="flex flex-wrap items-center gap-1">
        <StoreSelect />

        <Popover open={dateOpen} onOpenChange={setDateOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-6 gap-1 text-xs font-medium">
              <CalendarIcon className="h-3 w-3" />
              {format(selectedDate, "MMM d, yyyy")}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-auto p-0" align="start">
            <Calendar
              mode="single"
              selected={selectedDate}
              onSelect={handleDateSelect}
              disabled={(date) => date > subDays(new Date(), 1)}
              defaultMonth={selectedDate}
            />
          </PopoverContent>
        </Popover>

        <WeekSelect
          weeks={weekOptions}
          value={businessWeekStart(toApiDate(selectedDate))}
          onChange={handleWeekSelect}
          placeholder="Week"
          compact
        />

        <div className="flex-1" />

        {error && data && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge
                variant="destructive"
                className="cursor-pointer gap-1 text-xs"
                onClick={handleRefreshAll}
                role="button"
                tabIndex={0}
              >
                <AlertTriangle className="h-3 w-3" />
                Refresh failed — tap to retry
              </Badge>
            </TooltipTrigger>
            <TooltipContent>{error.message}</TooltipContent>
          </Tooltip>
        )}

        <div className="flex items-center gap-1">
          {isStale && !isRefreshing && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge
                  variant="outline"
                  className="cursor-pointer gap-1 border-amber-300 text-xs text-amber-600 dark:border-amber-800 dark:text-amber-400"
                  onClick={handleRefreshAll}
                  role="button"
                  tabIndex={0}
                >
                  <Clock className="h-3 w-3" />
                  Stale
                </Badge>
              </TooltipTrigger>
              <TooltipContent>Data may be outdated. Click to refresh.</TooltipContent>
            </Tooltip>
          )}

          {lastUpdatedLabel && !isRefreshing && (
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <CheckCircle2 className="h-3 w-3 text-green-500" />
              {lastUpdatedLabel}
            </span>
          )}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleRefreshAll}
                disabled={isRefreshing}
              >
                {isRefreshing ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{isRefreshing ? "Refreshing…" : "Refresh report"}</TooltipContent>
          </Tooltip>

          {/* Guide trigger — hidden from screenshots, it's chrome, not data. */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                data-screenshot-ignore="true"
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={handleOpenGuide}
                aria-label="Open page guide"
              >
                <HelpCircle className="h-3 w-3" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Page guide</TooltipContent>
          </Tooltip>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                data-screenshot-btn
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="Export options"
              >
                {isCapturing || isCapturingReport || isCapturingDsprDailyReport ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <MoreVertical className="h-3 w-3" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={handleScreenshot} disabled={isCapturing}>
                <Camera className="h-3.5 w-3.5 me-2" />
                {isCapturing ? "Capturing…" : "Screenshot (Ultra HD)"}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleScreenshotReport} disabled={!data || isCapturingReport}>
                <ImageDown className="h-3.5 w-3.5 me-2" />
                {isCapturingReport ? "Capturing…" : "Report screenshot (PNG)"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => setDsprDailyReportDialogOpen(true)}
                disabled={!data || isCapturingDsprDailyReport}
              >
                <LayoutTemplate className="h-3.5 w-3.5 me-2" />
                {isCapturingDsprDailyReport ? "Capturing…" : "DSPR Report (PNG)"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <DsprDailyReportDialog
        open={dsprDailyReportDialogOpen}
        onOpenChange={setDsprDailyReportDialogOpen}
        onGenerate={handleGenerateDsprDailyReport}
        isGenerating={isCapturingDsprDailyReport}
        employees={managerDashboard.data?.employees}
      />

      {/* ── KPI hero ─────────────────────────────────────────────────────── */}
      <div data-guide-id="v1-summary">
        <DaySummaryStats day={day} />
      </div>

      {/* ── Store goals ribbon ───────────────────────────────────────────── */}
      {/* <StoreGoals sales={sales} day={day} goalMetrics={goal_metrics} /> */}

      {/* ── Sales & Trends ───────────────────────────────────────────────── */}
      <V1Section category="sales" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-sales">
        <V1SalesTrendCard sales={sales} laborWeekToDateByDay={day.labor_week_to_date_by_day} span={2} />
        <V1StoreScoreCard
          upsellingScore={day.upselling_score}
          goalMetrics={goal_metrics}
          storeScore={store_score}
          weeklyLaborEntries={managerDashboard.weeklyLabor?.entries}
          date={selectedDate}
          span={1}
        />
        {/* V1ChannelMixCard was here — now the "By Channel" tab of V1HourlyChannelsCard below.
        <V1ChannelMixCard
          today={day.total_sales}
          weekly={day.total_sales_week_to_date_avg}
          span={1}
        />
        */}
        {/* Top priority: Boots on the Ground, Sales/Guests/Channels, then Perfect Day. */}
        <V1BootsOnTheGroundCard stores={storeId ? [storeId] : []} day={toApiDate(selectedDate)} span={1} />
        {/* LC Audits: in the first section because it is among the most important things on the page. */}
        <V1GoerReviewCard key={filtering.store} store={filtering.store} data={goer_review} />
        <V1SalesGuestsChannelsCard
          customers={wbrData?.["customer-count-and-sales"]}
          channels={wbrData?.["phone-and-adjusted-sales"]}
          isLoading={isLoading}
          span={1}
        />
        <V1PerfectDayCard span={1} />
        <V1HourlyChannelsCard
          hourly={day.hourly_sales_and_channels}
          weekly={day.hourly_sales_and_channels_week_to_date_avg}
          hourlyWeeklySum={day.hourly_sales_and_channels_week_to_date_sum}
          channelToday={day.total_sales}
          channelWeekly={day.total_sales_week_to_date_avg}
          channelWeeklySum={day.total_sales_week_to_date}
          span={2}
        />
        <V1OrdersVsSalesCard data={wbrData?.["orders-vs-sales"]} isLoading={isLoading} span={2} />
        <V1ChannelSalesWeeklyCard data={wbrData?.["channel-sales"]} isLoading={isLoading} span={2} />
        <V1SalesHistoryCard data={wbrData?.["sales-history"]} isLoading={isLoading} span={4} />
      </V1Section>

      {/* ── Operations & Speed ───────────────────────────────────────────── */}
      <V1Section category="operations" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-operations">
        <V1PortalGaugeCard portal={day.portal} span={1} />
        <V1HnrCard
          hnr={day.hnr}
          weeklyHnr={day.hnr_week_to_date}
          weeklyAvgHnr={day.hnr_week_to_date_avg}
          importantItemsHnr={day.important_items_hnr}
          weeklyImportantItemsHnr={day.important_items_hnr_week_to_date}
          weeklyAvgImportantItemsHnr={day.important_items_hnr_week_to_date_avg}
          span={1}
        />
        <V1LaborCard
          value={day.labor}
          weeklyValue={day.labor_week_to_date}
          weeklyAvgValue={day.labor_week_to_date_avg}
          weeklyLaborEntries={managerDashboard.weeklyLabor?.entries}
          laborWeekToDateByDay={day.labor_week_to_date_by_day}
          span={1}
        />
        <V1GoToCard data={wbrData?.["go-to"]} isLoading={isLoading} span={1} />
        <V1PortalWeeklyCard data={wbrData?.["portal-weekly"]} isLoading={isLoading} span={2} />
        <V1NonNegotiableCard data={wbrData?.["non-negotiable-reports"]} isLoading={isLoading} span={2} />
        <V1HnrPlusCard data={wbrData?.["hnr-plus"]} isLoading={isLoading} span={4} />
      </V1Section>

      {/* ── Menu & Product ───────────────────────────────────────────────── */}
      <V1Section category="menu" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-menu">
        <V1TopItemsCard
          items={top.top_5_items_sales_for_day}
          weeklyItems={top.top_5_items_sales_week_to_date}
          weeklyAvgItems={top.top_5_items_sales_week_to_date_avg}
          countItems={top.top_5_items_count_for_day}
          weeklyCountItems={top.top_5_items_count_week_to_date}
          weeklyAvgCountItems={top.top_5_items_count_week_to_date_avg}
          upselling={day.upselling}
          span={1}
        />
        <V1TopIngredientsCard
          mainIngredients={top?.ingredients?.main_5_ingredients_usage ?? []}
          paperIngredients={top?.ingredients?.top_paper_5_ingredients_usage ?? []}
          usedIngredients={top?.ingredients?.top_3_ingredients_used ?? []}
          highVarianceIngredients={top?.ingredients?.top_5_ingredients_variance_high}
          lowVarianceIngredients={top?.ingredients?.top_5_ingredients_variance_low}
          span={1}
        />
        <V1PromoCard data={wbrData?.promo} isLoading={isLoading} span={1} />
        <V1LtoCard data={wbrData?.lto} isLoading={isLoading} span={1} />
      </V1Section>

      {/* ── People & Labor ───────────────────────────────────────────────── */}
      <V1Section category="people" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-people">
        <V1CurrentEmployeesCard managerDashboard={managerDashboard} span={2} />
        <V1HighHoursCard
          data={managerDashboard.highHoursEmployees}
          isLoading={managerDashboard.isLoading}
          span={2}
        />
        <V1BirthdayCard managerDashboard={managerDashboard} span={2} />
        <V1AveragePayCard
          data={managerDashboard.averageHourlyPay}
          weeklyLaborEntries={managerDashboard.weeklyLabor?.entries}
          isLoading={managerDashboard.isLoading}
          span={2}
        />
      </V1Section>

      {/* ── Finance & Cash ───────────────────────────────────────────────── */}
      <V1Section category="finance" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-finance">
        <V1CashControlCard data={wbrData?.["cash-control"]} isLoading={isLoading} span={1} />
        <V1TransferInOutCard
          data={wbrData?.["transfer-in-out"]}
          storeId={storeId}
          isLoading={isLoading}
          span={1}
        />
        <V1MoneyOwedCard data={moneyOwed.data} isLoading={moneyOwed.isLoading} forbidden={moneyOwed.forbidden} span={2} />
      </V1Section>

      {/* ── Quality & Voice of Customer ──────────────────────────────────── */}
      <V1Section category="quality" weekLabel={weekLabel} gridClassName="gap-[7px]" guideId="v1-quality">
        {/* The QA ratings card was removed here (2026-11-07). Full width keeps the rows even. */}
        <V1MaintenanceCard span={4} />
        {canSeeComplaints && (
          <>
            <V1ComplaintsCard data={hooksWbr.data?.complaints} isLoading={hooksWbr.isLoading} span={2} />
            <V1FeedbacksCard data={hooksWbr.data?.feedbacks} isLoading={hooksWbr.isLoading} span={2} />
          </>
        )}
        <V1CleaningReviewCard data={wbrData?.["cleaning-review"]} isLoading={isLoading} span={2} />
        <V1CustomerServiceCard data={wbrData?.["customer-service"]} isLoading={isLoading} span={2} />
        <V1PortioningCard data={wbrData?.portioning} isLoading={isLoading} span={4} />
      </V1Section>

      <PageGuide
        steps={guideSteps}
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
