"use client";

import { useState } from "react";
import { MousePointerClick, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTaskDetailLoad } from "@/lib/hooks/use-task-history";
import { CATEGORY_ICON, templateIcon } from "@/lib/perfect-day/icons";
import { displayStatus } from "@/lib/perfect-day/status";
import type { WorstTask } from "@/lib/perfect-day/history";
import { TaskDetail } from "../task-detail";
import { TONES } from "@/lib/perfect-day/palette";
import { AreaTile } from "../area-tile";

interface DetailPaneProps {
  store: string;
  id: number;
  nowMs: number;
  onClose: () => void;
  /** A follow-up task the open one points to. */
  onOpen: (id: number) => void;
}

function DetailBody({ store, id, nowMs, onOpen, onRetry }: Omit<DetailPaneProps, "onClose"> & { onRetry: () => void }) {
  const t = useTranslations("perfectDay.history");
  const { task, error } = useTaskDetailLoad(store, id);
  if (error) {
    // A task that is not at this store (or not for this user) gets a sentence, never the engine's model message.
    const gone = error.code === "NOT_FOUND";
    return (
      <div className="space-y-2">
        <p role="alert" className="text-xs text-destructive">
          {gone ? t("taskGone") : error.message}
        </p>
        {!gone && (
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onRetry}>
            {t("retry")}
          </Button>
        )}
      </div>
    );
  }
  if (!task) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label={t("loadingTask")}>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-3 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  return <TaskDetail task={task} status={displayStatus(task, nowMs)} nowMs={nowMs} readOnly onOpenTask={onOpen} />;
}

/** The open task, read only: its steps, answers, proofs and step history. */
export function DetailPane({ store, id, nowMs, onClose, onOpen }: DetailPaneProps) {
  const t = useTranslations("perfectDay.history.pane");
  const [attempt, setAttempt] = useState(0);
  return (
    // No card around it: the task's own header is the frame.
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium text-muted-foreground">{t("open")}</p>
        <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px]" onClick={onClose}>
          <X className="size-3" aria-hidden="true" />
          {t("close")}
        </Button>
      </div>
      <DetailBody key={`${id}-${attempt}`} store={store} id={id} nowMs={nowMs} onOpen={onOpen} onRetry={() => setAttempt((n) => n + 1)} />
    </div>
  );
}

interface PaneHintProps {
  worst: readonly WorstTask[];
  onPick: (templateId: number) => void;
}

/** With nothing open: a short hint and the range's worst tasks, each a click that narrows the list to it. */
export function PaneHint({ worst, onPick }: PaneHintProps) {
  const t = useTranslations("perfectDay.history.pane");
  const tArea = useTranslations("perfectDayAdmin.category");
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-4">
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        <MousePointerClick className="size-4 shrink-0" aria-hidden="true" />
        {t("hint")}
      </p>
      <section aria-label={t("worstTitle")} className="space-y-1.5">
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("worstTitle")}</h3>
        {worst.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">{t("worstNone")}</p>
        ) : (
          <ul className="divide-y divide-border/60 overflow-clip rounded-lg border border-border">
            {worst.map((item) => {
              const Icon = templateIcon(item.icon) ?? CATEGORY_ICON[item.category];
              return (
                <li key={item.templateId}>
                  <button type="button" onClick={() => onPick(item.templateId)} className="flex w-full items-center gap-2.5 px-3 py-2 text-start transition-colors hover:bg-muted/40">
                    <AreaTile area={item.category} icon={Icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12.5px] font-medium">{item.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{tArea(item.category)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end text-[11px] tabular-nums">
                      {item.late > 0 && <span className={item.overdue > 0 ? TONES.late.text : TONES.due.text}>{t("late", { count: item.late })}</span>}
                      {item.missed > 0 && <span className={TONES.late.text}>{t("missed", { count: item.missed })}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {worst.length > 0 && <p className="text-[11px] text-muted-foreground">{t("worstHint")}</p>}
      </section>
    </div>
  );
}
