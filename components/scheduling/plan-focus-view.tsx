"use client";

import { startTransition, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "framer-motion";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  Minimize2,
  Search,
  Store,
  UserSearch,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useDocumentFullscreen } from "@/lib/hooks/use-document-fullscreen";
import { todayIndexIn } from "@/lib/scheduling/week";
import type { Basis, WeekPlan } from "@/lib/scheduling/day-plan";
import type { ScheduleStats, WeekInfo } from "@/types/scheduling.types";
import { ScheduleGrid, type ScheduleGridProps } from "./schedule-grid-new";
import { DayFocusPanel, type DayDetailsTab } from "./day-focus-panel";
import { Tooltip, TooltipContent, TooltipTrigger } from "./delayed-tooltip";

/**
 * Planning in full screen — the Planned schedule with the room to work.
 *
 * The same schedule as the page, not a copy: it is handed the page grid's own
 * props and handlers, so drafts, staged moves, Save, the warning dialogs and
 * the unsaved-changes guard all behave exactly as they do on the page, and
 * whatever is done here is there when the view closes.
 *
 *   top bar     pinned: the week, the store, search, department, Who can
 *               cover?, the week's numbers (behind a button) and Exit
 *   day panel   the selected day against a usual week, large; scrolls away
 *   grid        all seven days at full width — no sideways scroll on a laptop;
 *               a day header click selects the day, its sort is a small arrow
 *   draft bar   pinned to the bottom while there is something to save
 *
 * Mechanics:
 *   - Portalled to <body> as `fixed inset-0 z-50`, mounted before any dialog it
 *     opens, so dialogs, menus, tooltips and toasts (also portalled, later)
 *     layer above it. The page underneath is made `inert` by the manager.
 *   - The browser's own full screen is asked for on the DOCUMENT, never on this
 *     element (see `useDocumentFullscreen`). A refusal leaves a covering view.
 *   - Opening pushes a `#plan` history entry, so the browser's Back closes it.
 *   - Esc closes it, but never while a dialog or menu has the key: Radix layers
 *     claim it first and mark it handled. Esc in browser full screen leaves the
 *     full screen only (the browser keeps that key), and the view stays.
 *   - Narrower than 1024px it closes, with a toast: it is a laptop view.
 *   - Fades and scales in from 98.5%; no motion under reduced motion.
 */

const MIN_WIDTH_QUERY = "(min-width: 1024px)";
const HISTORY_HASH = "#plan";
/** Open views, so a StrictMode remount keeps the history entry its first mount pushed. */
let liveViews = 0;
/** Whether the "#plan" entry on top is one this view pushed (not one left by a reload). */
let ownsEntry = false;
const onPlanEntry = () => window.location.hash === HISTORY_HASH;

/** Keys typed into these are theirs, not the view's. */
function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  return !!el.closest("input, textarea, select, [contenteditable='true']");
}

/** Widgets that use the arrow keys themselves (roving focus, menus, sliders). */
function ownsArrowKeys(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return !!el.closest(
    // Radix roving-focus items (toggle groups, tabs) move with the arrows themselves.
    "[data-radix-collection-item], [role='radiogroup'], [role='tablist'], [role='menu'], [role='listbox'], [role='slider'], [role='grid']",
  );
}

/** A dialog, popover or menu other than this view is open. */
function anotherLayerOpen(): boolean {
  return !!document.querySelector(
    "[role='dialog'][data-state='open']:not([data-plan-focus]), [role='alertdialog'][data-state='open'], [role='menu'][data-state='open']",
  );
}

export interface PlanFocusViewProps {
  open: boolean;
  onClose: () => void;
  storeName: string;
  /** Week controls, already guarded by the page's unsaved-changes check. */
  week: WeekInfo;
  isCurrentWeek: boolean;
  isRefetching: boolean;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onToday: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  department: string;
  departmentOptions: string[];
  onDepartmentChange: (value: string) => void;
  onFindCover: () => void;
  stats: ScheduleStats;
  weekIsSettling: boolean;
  plan: WeekPlan | null;
  planLoading: boolean;
  planError: string | null;
  onPlanRetry: () => void;
  basis: Basis;
  onBasisChange: (basis: Basis) => void;
  /** Picker for which weeks are averaged, shown beside the odd-days switch. */
  weeksControl?: ReactNode;
  /** The page grid's props, as-is. */
  gridProps: ScheduleGridProps;
  /** The page's failure alerts: the page is out of sight while this is open. */
  alerts: ReactNode;
  /** Changes waiting to save, and the page's own Save / Cancel bar. */
  draftCount: number;
  draftBar: ReactNode;
}

export function PlanFocusView(props: PlanFocusViewProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) return null;
  return createPortal(
    <AnimatePresence>{props.open && <FocusShell key="plan-focus" {...props} />}</AnimatePresence>,
    document.body,
  );
}

/**
 * The animated layer. While it fades out it lets clicks through and is inert;
 * reopened mid-fade, framer-motion brings the SAME instance back rather than
 * mounting a new one, so the view's open-time work (history entry, full screen,
 * listeners) follows `present`, not mounting.
 */
function FocusShell(props: PlanFocusViewProps) {
  const present = useIsPresent();
  const reduce = useReducedMotion();
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Plan the week in full screen"
      data-plan-focus=""
      inert={!present || undefined}
      // A fade only: scaling a full-screen layer full of cards made the opening stutter.
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduce ? 0.1 : 0.16, ease: "easeOut" }}
      className={cn("fixed inset-0 z-50 bg-background", !present && "pointer-events-none")}
    >
      <FocusBody {...props} present={present} />
    </motion.div>
  );
}

function FocusBody({
  present,
  onClose,
  storeName,
  week,
  isCurrentWeek,
  isRefetching,
  onPrevWeek,
  onNextWeek,
  onToday,
  search,
  onSearchChange,
  department,
  departmentOptions,
  onDepartmentChange,
  onFindCover,
  stats,
  weekIsSettling,
  plan,
  planLoading,
  planError,
  onPlanRetry,
  basis,
  onBasisChange,
  weeksControl,
  gridProps,
  alerts,
  draftCount,
  draftBar,
}: PlanFocusViewProps & { present: boolean }) {
  const fullscreen = useDocumentFullscreen();
  const exitRef = useRef<HTMLButtonElement>(null);

  // ── The selected day: today when it is in this week, else the first day ──
  const todayIndex = todayIndexIn(week);
  const [selectedDay, setSelectedDay] = useState(() => Math.max(0, todayIndex));

  // ── The grid comes in just after the view has painted ──
  // Building the whole schedule a second time in the same frame as the fade is
  // what made opening lag. The bar and the top bar come first; the grid follows
  // a frame later, as a low-priority update, with a placeholder of its size meanwhile.
  const [gridReady, setGridReady] = useState(false);
  useEffect(() => {
    if (!present || gridReady) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => startTransition(() => setGridReady(true)));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [present, gridReady]);
  const [weekShown, setWeekShown] = useState(week.start);
  if (weekShown !== week.start) {
    setWeekShown(week.start);
    setSelectedDay(Math.max(0, todayIndex));
  }
  const lastDay = Math.max(0, week.fullDates.length - 1);
  const selectDay = (i: number) => setSelectedDay(Math.min(lastDay, Math.max(0, i)));

  // ── Hours lit in the day chart, for the grid to fade who isn't working then ──
  const [focusHours, setFocusHours] = useState<number[] | null>(null);

  // ── The day chart: closed every time the view opens ──
  const [detailsOpen, setDetailsOpen] = useState(false);
  /** Which half of the chart shows on a screen too narrow for both. */
  const [detailsTab, setDetailsTab] = useState<DayDetailsTab>("plan");
  // Reopened mid-fade, the same instance comes back: close the chart for it too.
  const [wasPresent, setWasPresent] = useState(present);
  if (wasPresent !== present) {
    setWasPresent(present);
    if (present) setDetailsOpen(false);
  }

  // ── Closing: Exit, Back, Esc, and a window too narrow ──
  // Keep the latest close in a ref, so listeners attach once.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const requestClose = () => {
    // Our history entry is on top: going back pops it, and popstate closes.
    if (ownsEntry && onPlanEntry()) {
      window.history.back();
      return;
    }
    closeRef.current();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;

  useEffect(() => {
    if (!present) return;
    liveViews += 1;
    // The entry is known by its URL, not by a history-state flag: Next rewrites
    // the entry's state whenever its router updates, but it keeps the URL it was
    // told about, and its patched pushState tells it about this one.
    if (!ownsEntry || !onPlanEntry()) {
      // A "#plan" still in the URL from a reload is not ours to go back from.
      if (onPlanEntry()) {
        window.history.replaceState({}, "", window.location.pathname + window.location.search);
      }
      window.history.pushState({}, "", HISTORY_HASH);
      ownsEntry = true;
    }
    const onPop = () => {
      if (onPlanEntry()) return;
      ownsEntry = false;
      closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      liveViews -= 1;
      window.removeEventListener("popstate", onPop);
      // Gone without going Back (the page unmounted): take the entry off, so
      // Back doesn't land on a dead "#plan". Deferred, because StrictMode
      // unmounts and remounts at once in development, and the remount keeps it.
      setTimeout(() => {
        if (liveViews > 0) return;
        const goBack = ownsEntry && onPlanEntry();
        ownsEntry = false;
        if (goBack) window.history.back();
      }, 0);
    };
  }, [present]);

  useEffect(() => {
    if (!present) return;
    void fullscreen.enter();
    exitRef.current?.focus({ preventScroll: true });
    return () => void fullscreen.exit();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [present]);

  useEffect(() => {
    if (!present) return;
    const mq = window.matchMedia(MIN_WIDTH_QUERY);
    const onChange = () => {
      if (mq.matches) return;
      toast("Full screen planning needs a wider window", {
        description: "Back on the page — everything you changed is still there.",
      });
      requestCloseRef.current();
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [present]);

  // ── Keys: Esc closes, ← → move between days ──
  // On `window` in the bubbling phase, so any widget that handles the key first
  // (a dialog, a menu, the odd-day chart's own Esc) stops or claims it.
  useEffect(() => {
    if (!present) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (anotherLayerOpen()) return;

      if (e.key === "Escape") {
        if (isTypingTarget(e.target)) {
          (e.target as HTMLElement).blur();
          return;
        }
        e.preventDefault();
        requestCloseRef.current();
        return;
      }

      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (isTypingTarget(e.target) || ownsArrowKeys(e.target)) return;
      const rtl = document.documentElement.dir === "rtl";
      const step = (e.key === "ArrowRight") !== rtl ? 1 : -1;
      e.preventDefault();
      setSelectedDay((d) => Math.min(lastDay, Math.max(0, d + step)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lastDay, present]);

  return (
    <div className="h-full overflow-y-auto overscroll-contain [scrollbar-gutter:stable] scroll-pt-32">
      {/* ── Top bar ── */}
      <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 xl:gap-3 xl:px-6">
        <div className="flex shrink-0 items-center gap-1.5">
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={onPrevWeek} aria-label="Previous week">
            <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
          <div className="flex items-center gap-2 rounded-md border bg-card px-3 py-1.5">
            {isRefetching ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : (
              <Calendar className="h-4 w-4 text-muted-foreground" />
            )}
            <span className="whitespace-nowrap text-sm font-medium">{week.label}</span>
          </div>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={onNextWeek} aria-label="Next week">
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
          {!isCurrentWeek && (
            <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={onToday}>
              Today
            </Button>
          )}
        </div>

        {storeName && (
          <div className="hidden min-w-0 items-center gap-1.5 text-sm text-muted-foreground xl:flex">
            <Store className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium text-foreground">{storeName}</span>
          </div>
        )}

        <div className="ms-auto flex min-w-0 items-center gap-2">
          <div className="relative w-40 xl:w-56">
            <Search className="absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search employees..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="h-8 w-full ps-8 text-sm"
              aria-label="Search employees"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 max-w-40 gap-1.5 text-sm">
                <Filter className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{department}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {departmentOptions.map((dept) => (
                <DropdownMenuItem key={dept} onSelect={() => onDepartmentChange(dept)} className="cursor-pointer gap-2">
                  {dept === department && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                  <span className={dept === department ? "font-medium" : "ps-3.5"}>{dept}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-sm" onClick={onFindCover} aria-label="Who can cover?">
                <UserSearch className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="hidden xl:inline">Who can cover?</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              Find who is free to cover a day and time
            </TooltipContent>
          </Tooltip>

          <Button ref={exitRef} variant="default" size="sm" className="h-8 gap-1.5 text-sm" onClick={requestClose}>
            <Minimize2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Exit full screen</span>
          </Button>
        </div>
      </header>

      <div className="px-4 pb-4 xl:px-6">
        <div className="space-y-2 pt-4 empty:hidden">{alerts}</div>

        <div className="pb-4 pt-4">
          <DayFocusPanel
            week={week}
            dayIndex={selectedDay}
            todayIndex={todayIndex}
            onSelectDay={selectDay}
            plan={plan}
            planLoading={planLoading}
            planError={planError}
            onPlanRetry={onPlanRetry}
            basis={basis}
            onBasisChange={onBasisChange}
            weeksControl={weeksControl}
            stats={stats}
            weekIsSettling={weekIsSettling}
            open={detailsOpen}
            onOpenChange={setDetailsOpen}
            tab={detailsTab}
            onTabChange={setDetailsTab}
            onFocusHours={setFocusHours}
          />
        </div>

        {!gridReady ? (
          <div aria-hidden className="h-[60vh] animate-pulse rounded-lg border bg-muted/30" />
        ) : (
        <ScheduleGrid
          {...gridProps}
          layout="focus"
          weekPlan={null}
          weekPlanLoading={false}
          employeeView={false}
          selectedDay={selectedDay}
          onSelectDay={selectDay}
          // A chip kept lit in a closed chart shouldn't keep fading the grid.
          focusHours={detailsOpen ? focusHours : null}
        />
        )}
      </div>

      {/* ── Draft bar, pinned while there is something to save ── */}
      <AnimatePresence>
        {draftCount > 0 && (
          <motion.div
            key="drafts"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
            className="sticky bottom-0 z-40 px-4 pb-3 xl:px-6"
          >
            <div className={cn("rounded-lg bg-background shadow-lg ring-1 ring-border/60")}>{draftBar}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
