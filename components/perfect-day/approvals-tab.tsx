"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthStore } from "@/lib/auth/auth.store";
import { GROUP_ROW_LIMIT, MS_PER_MINUTE, POLL_MS } from "@/lib/perfect-day/constants";
import { CATEGORY_ICON, STATUS_ICON } from "@/lib/perfect-day/icons";
import { approvalsByStore } from "@/lib/perfect-day/sort";
import { timeMs } from "@/lib/perfect-day/status";
import { cn } from "@/lib/utils";
import type { ApprovalTask, ApprovalsApi } from "@/types/perfect-day.types";
import { OverflowText } from "./overflow-text";
import { TaskDetail } from "./task-detail";
import { useDurationText } from "./use-when-text";
import { TONES } from "@/lib/perfect-day/palette";
import { AreaTile } from "./area-tile";

/** Wide enough for the list and the open report side by side: the first one is picked for you. */
const DESKTOP_QUERY = "(min-width: 1280px)";
const LOADING_ROWS = 4;
const NO_TASK = () => undefined;

/**
 * The stores the caller may approve at: those that pass the approvals rule
 * (`GET /engine/approvals`, probed per store with the numeric id), as store NUMBERS.
 */
export function useApprovalStores(): string[] {
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  return useMemo(
    () =>
      overviewStores
        .filter((s) => s.isActive && canAccessRoute({ service: "Data", method: "GET", path: "/engine/approvals", storeId: s.id }))
        .map((s) => s.storeId ?? s.id),
    [overviewStores, canAccessRoute],
  );
}

/** Minutes since each report was sent; the clock ticks with the list's polling. */
function useNowMs(): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), POLL_MS);
    return () => window.clearInterval(id);
  }, []);
  return nowMs;
}

function ApprovalRow({ task, nowMs, selected, onSelect }: { task: ApprovalTask; nowMs: number; selected: boolean; onSelect: () => void }) {
  const t = useTranslations("perfectDay");
  const duration = useDurationText();
  const Category = CATEGORY_ICON[task.template.category];
  const Waiting = STATUS_ICON.waiting_approval;
  const requested = timeMs(task.approval.requested_at);
  const ago = duration(requested === null ? 0 : Math.max(0, Math.floor((nowMs - requested) / MS_PER_MINUTE)));
  const reporter = task.completed_by?.name;
  const name = task.report_type ? `${task.template.name} · ${task.report_type.label}` : task.template.name;
  const trail = reporter ? t("approval.from", { name: reporter, ago }) : ago;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      data-task-id={task.id}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-start transition-colors",
        selected ? "border-border bg-muted" : "border-transparent hover:bg-muted/60",
      )}
    >
      <AreaTile area={task.template.category} icon={Category} />
      <OverflowText className="block min-w-0 flex-1 truncate text-xs font-medium" fullText={name}>
        {name}
      </OverflowText>
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] tabular-nums text-muted-foreground">
        <Waiting aria-hidden="true" className={cn("size-3.5", TONES.approve.text)} />
        {trail}
      </span>
    </button>
  );
}

interface StoreGroupProps {
  store: string;
  storeName: string | undefined;
  items: ApprovalTask[];
  nowMs: number;
  selectedId: number | null;
  onSelect: (id: number) => void;
}

/** One framed group per store, oldest request first, bounded at GROUP_ROW_LIMIT rows. */
function StoreGroup({ store, storeName, items, nowMs, selectedId, onSelect }: StoreGroupProps) {
  const t = useTranslations("perfectDay");
  const [showAll, setShowAll] = useState(false);
  const selectedIndex = items.findIndex((item) => item.id === selectedId);
  // The open report must never be hidden behind "Show all".
  const expanded = showAll || selectedIndex >= GROUP_ROW_LIMIT;
  const visible = expanded ? items : items.slice(0, GROUP_ROW_LIMIT);
  const heading = storeName ? t("approvals.storeHeading", { store, name: storeName }) : store;
  return (
    <section aria-label={heading} className="space-y-1 rounded-xl border border-border p-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span className="truncate">{heading}</span>
        <span className="rounded-full bg-muted px-1.5 py-px text-[10px] tabular-nums normal-case tracking-normal">{items.length}</span>
      </h3>
      <ul className="space-y-0.5">
        {visible.map((task) => (
          <li key={task.id}>
            <ApprovalRow task={task} nowMs={nowMs} selected={task.id === selectedId} onSelect={() => onSelect(task.id)} />
          </li>
        ))}
      </ul>
      {items.length > GROUP_ROW_LIMIT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="block px-1 text-start text-[11px] text-muted-foreground transition-colors hover:text-foreground"
        >
          {showAll ? t("showLess") : t("showAll", { count: items.length })}
        </button>
      )}
    </section>
  );
}

interface ApprovalsTabProps {
  approvals: ApprovalsApi;
  /** The report open on the end side; `?task=` of the page. */
  selectedId: number | null;
  onSelect: (id: number | null) => void;
}

/** To approve: the reports waiting for the caller's OK across their stores, with the decision on the end side. */
export function ApprovalsTab({ approvals, selectedId, onSelect }: ApprovalsTabProps) {
  const t = useTranslations("perfectDay");
  const overviewStores = useAuthStore((s) => s.overviewStores);
  const nowMs = useNowMs();
  const { items, loading, error, refetch } = approvals;

  const groups = useMemo(() => [...approvalsByStore(items).entries()], [items]);
  const selected = items.find((task) => task.id === selectedId) ?? null;
  const firstId = items[0]?.id ?? null;
  const settled = !loading && !error;

  // Wide screen: when nothing is open, or the open report was just decided, the next one opens.
  useEffect(() => {
    if (!settled || selected !== null || firstId === null) return;
    if (window.matchMedia(DESKTOP_QUERY).matches) onSelect(firstId);
  }, [settled, selected, firstId, onSelect]);

  const storeName = (store: string): string | undefined => overviewStores.find((o) => (o.storeId ?? o.id) === store)?.name;

  /** TaskDetail toasts the outcome: "Approved · …", and the server's message on a 409 ("Already decided by …"). */
  const decideFor = (task: ApprovalTask) => ({
    approve: () => approvals.approve(task),
    reject: (reason: string) => approvals.reject(task, reason),
  });

  if (loading && items.length === 0) {
    return (
      <div className="max-w-md space-y-2" aria-busy="true">
        {Array.from({ length: LOADING_ROWS }, (_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="space-y-2 text-center">
        <p role="alert" className="text-xs text-destructive">
          {t("approvals.error")}
        </p>
        <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => void refetch()}>
          {t("approvals.retry")}
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    const Empty = STATUS_ICON.waiting_approval;
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed py-16 text-center text-muted-foreground">
        <Empty aria-hidden="true" className="size-5" />
        <p className="text-xs">{t("approvals.empty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="status" className="text-[11px] text-muted-foreground">
          {t("staleNotice")}
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[minmax(420px,42%)_minmax(0,1fr)]">
        <div className="space-y-3">
          {groups.map(([store, rows]) => (
            <StoreGroup key={store} store={store} storeName={storeName(store)} items={rows} nowMs={nowMs} selectedId={selectedId} onSelect={onSelect} />
          ))}
        </div>
        <div className="min-w-0 rounded-xl border border-border bg-card p-3 lg:sticky lg:top-2 lg:self-start">
          {selected ? (
            <TaskDetail task={selected} status={selected.status} nowMs={nowMs} readOnly onOpenTask={NO_TASK} decide={decideFor(selected)} />
          ) : (
            <p className="py-10 text-center text-xs text-muted-foreground">{t("approvals.pick")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
