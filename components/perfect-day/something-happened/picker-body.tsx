"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { Search } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocaleDir } from "@/lib/hooks/use-locale-dir";
import { useServerNow } from "@/lib/hooks/use-store-tasks";
import { todayIso } from "@/lib/perfect-day/dates";
import { CATEGORY_ICON, STATUS_ICON } from "@/lib/perfect-day/icons";
import type { ReportInput, ReportItTemplate, TaskCategory, TaskInstance } from "@/types/perfect-day.types";
import { SEARCH_KEY, TYPING_TAGS } from "./constants";
import { errorText, filterTemplates, firstMatchPick, groupByArea, pickKey, pickLabel, recentPicks, reportsNewestFirst, type ReportPick } from "./logic";
import { ReportCard, ReportIcon } from "./report-card";
import { showReportedToast, type Translate } from "./report-toast";
import { ReportedToday } from "./reported-today";
import { useRecentReports } from "./use-recent-reports";
import { areaColors } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import { anyOfRoles } from "@/lib/perfect-day/roles";
import { AreaTile } from "../area-tile";

const StampIcon = STATUS_ICON.waiting_approval;
const NO_CLOCK_OFFSET = 0;

/** The two tabs of the picker: what to report, and what was reported today. */
type PickerTab = "report" | "today";

export interface PickerProps {
  tasks: TaskInstance[];
  reportIt: ReportItTemplate[];
  /** Scroll to this report's card and highlight it ("Report again"). */
  focusTemplateId?: number | null;
  /** Store NUMBER for the "Used recently" lookup; defaults to the store of `tasks`. */
  storeId?: string | null;
  report: (templateId: number, input: ReportInput) => Promise<TaskInstance>;
  cancel: (task: TaskInstance) => Promise<unknown>;
  onCreated: (task: TaskInstance) => void;
  /** The report exists: close the dialog / go back. */
  onDone: () => void;
  /** The 380 px panel: one column. */
  narrow: boolean;
  /** Receives the search box, so the host can focus it when it opens. */
  searchRef: RefObject<HTMLInputElement | null>;
}

interface FocusTarget {
  id: number;
}

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (TYPING_TAGS.includes(target.tagName) || target.isContentEditable);

/**
 * The picker itself, shared by the dialog and the panel view. "Report" has the search, the recent chips and
 * every report, one framed section per area (side by side in the dialog; one column with area filters in the
 * panel and on a phone). "Reported today" has the day's reports. Picking creates the report (`report`), calls `onDone`,
 * `onCreated`, and shows the Undo toast.
 */
export function PickerBody({ tasks, reportIt, focusTemplateId, storeId, report, cancel, onCreated, onDone, narrow, searchRef }: PickerProps) {
  const t = useTranslations("perfectDay.happened");
  const [tab, setTab] = useState<PickerTab>("report");
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<TaskCategory | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [localFocus, setLocalFocus] = useState<FocusTarget | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const nowMs = useServerNow(NO_CLOCK_OFFSET);
  const locale = useLocale();
  const dir = useLocaleDir();

  const store = storeId ?? tasks[0]?.store_id ?? null;
  const today = tasks[0]?.business_date ?? todayIso();
  const range = useRecentReports(true, store, today);
  const recent = useMemo(() => recentPicks([...tasks, ...range], reportIt), [tasks, range, reportIt]);
  const reportedToday = useMemo(() => reportsNewestFirst(tasks), [tasks]);

  const matches = useMemo(() => filterTemplates(reportIt, query), [reportIt, query]);
  const matchedAreas = useMemo(() => groupByArea(matches), [matches]);
  const searching = query.trim() !== "";
  // A search looks everywhere, whatever area was picked.
  const areas = area === null || searching ? matchedAreas : matchedAreas.filter(({ category }) => category === area);
  const hasStamp = matches.some((template) => template.types.some((type) => (type.approval_roles ?? []).length > 0));

  const propFocus = useMemo<FocusTarget | null>(() => (focusTemplateId == null ? null : { id: focusTemplateId }), [focusTemplateId]);
  const focus = localFocus ?? propFocus;
  const highlightedId = searching ? null : (focus?.id ?? null);

  useEffect(() => {
    if (focus === null) return;
    listRef.current?.querySelector(`[data-template-id="${focus.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focus]);

  // "/" jumps to the search box from anywhere in the picker, unless a field has the keys already.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== SEARCH_KEY || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [searchRef]);

  const pick = async ({ template, type }: ReportPick) => {
    if (busy !== null) return;
    setBusy(pickKey(template.id, type?.id));
    setError(null);
    try {
      const task = await report(template.id, type ? { reportTypeId: type.id } : {});
      onDone();
      onCreated(task);
      showReportedToast({ task, label: pickLabel(template, type), approvers: anyOfRoles(type?.approval_roles, locale), cancel, t: t as Translate });
    } catch (err) {
      setError(errorText(err, t("failed")));
    } finally {
      setBusy(null);
    }
  };

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !searching) return;
    e.preventDefault();
    const target = firstMatchPick(areas.flatMap((area) => area.templates), query);
    if (target) void pick(target);
    else listRef.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  };

  const reportAgain = (templateId: number) => {
    setTab("report");
    setQuery("");
    setArea(null);
    setLocalFocus({ id: templateId });
  };

  return (
    <Tabs value={tab} onValueChange={(next) => setTab(next as PickerTab)} dir={dir} className="gap-3 px-4.5 pb-4">
      <div className={narrow ? "flex flex-col gap-3" : "flex flex-wrap items-center gap-3"}>
        <TabsList className={cn("grid grid-cols-2", narrow ? "w-full" : "w-80")}>
          <TabsTrigger value="report">{t("tabs.report")}</TabsTrigger>
          <TabsTrigger value="today">{t("tabs.today", { count: reportedToday.length })}</TabsTrigger>
        </TabsList>
        {tab === "report" && (
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              placeholder={narrow ? t("searchShort") : t("search")}
              aria-label={t("searchLabel")}
              className="h-9 ps-9"
            />
            {!searching && (
              <kbd className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 rounded border border-border bg-muted px-1.5 text-[10px] text-muted-foreground">
                {SEARCH_KEY}
              </kbd>
            )}
          </div>
        )}
      </div>

      <TabsContent value="report" className="flex flex-col gap-3">
        {error && (
          <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}

        {!searching && recent.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("recent")}</p>
            <div className="flex flex-wrap gap-1.5">
              {recent.map((item) => (
                <button
                  key={pickKey(item.template.id, item.type?.id)}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void pick(item)}
                  className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-lg border border-input bg-background px-2.5 text-xs transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-60"
                >
                  <ReportIcon template={item.template} className="size-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{pickLabel(item.template, item.type)}</span>
                  {(item.type?.approval_roles ?? []).length > 0 && <StampIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {!searching && matchedAreas.length > 1 && (
          <div role="group" aria-label={t("filterLabel")} className={cn("flex flex-wrap gap-1.5", !narrow && "sm:hidden")}>
            <AreaFilter label={t("all")} count={matches.length} on={area === null} onClick={() => setArea(null)} />
            {matchedAreas.map(({ category, templates }) => (
              <AreaFilter key={category} area={category} label={t(`areas.${category}`)} count={templates.length} on={area === category} onClick={() => setArea(category)} />
            ))}
          </div>
        )}

        <div ref={listRef} className={narrow ? "flex flex-col gap-3" : "gap-3 sm:columns-2 lg:columns-3"}>
          {areas.map((area) => {
            const AreaIcon = CATEGORY_ICON[area.category];
            const colors = areaColors(area.category);
            return (
              <section key={area.category} className={cn("break-inside-avoid overflow-hidden rounded-xl bg-card", !narrow && "mb-3", colors.frame)}>
                <header className={cn("flex items-center gap-2 border-b border-border/60 px-3 py-1.5", colors.wash)}>
                  <AreaTile area={area.category} icon={AreaIcon} size="xs" />
                  <h3 className={cn("text-xs font-semibold", colors.headerText)}>{t(`areas.${area.category}`)}</h3>
                  <span className={cn("rounded-full px-1.5 text-[10px] font-semibold tabular-nums", colors.tile)}>
                    {area.templates.length}
                  </span>
                </header>
                <div className="divide-y divide-border/60">
                  {area.templates.map((template) => (
                    <ReportCard
                      key={template.id}
                      template={template}
                      busy={busy}
                      highlighted={template.id === highlightedId}
                      onPick={(item) => void pick(item)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
          {areas.length === 0 && (
            <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
              {t(searching ? "noMatch" : "none")}
            </p>
          )}
        </div>

        {hasStamp && (
          <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            <StampIcon className="size-3 shrink-0" aria-hidden="true" />
            {narrow ? t("legendShort") : t("legend")}
          </p>
        )}
      </TabsContent>

      <TabsContent value="today">
        <ReportedToday reports={reportedToday} reportIt={reportIt} narrow={narrow} nowMs={nowMs} onAgain={reportAgain} />
      </TabsContent>
    </Tabs>
  );
}

interface AreaFilterProps {
  /** Left out for "All". */
  area?: TaskCategory;
  label: string;
  count: number;
  on: boolean;
  onClick: () => void;
}

/** One area of the panel's filter: its icon, its name and how many reports it has. */
function AreaFilter({ area, label, count, on, onClick }: AreaFilterProps) {
  const colors = area ? areaColors(area) : null;
  const Icon = area ? CATEGORY_ICON[area] : null;
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-xs transition-colors",
        on ? cn("border-transparent font-semibold", colors?.tile ?? "bg-foreground text-background") : "border-input bg-background hover:bg-muted",
      )}
    >
      {Icon && <Icon className={cn("size-3 shrink-0", colors?.text)} aria-hidden="true" />}
      {label}
      <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}
