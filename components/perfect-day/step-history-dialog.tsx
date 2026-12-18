"use client";

import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { AlertCircle, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { PerfectDayError, perfectDayService } from "@/lib/api/services/perfect-day.service";
import { ACTION_ICON } from "@/lib/perfect-day/icons";
import { formatTimestamp } from "@/lib/utils/date-display";
import { cn } from "@/lib/utils";
import type { Step, StepVersion } from "@/types/perfect-day.types";
import type { EmployeeList } from "./answer-field";
import { useSummaryText } from "./step-card";

const HistoryIcon = ACTION_ICON.stepHistory;
/** "Thu 09:31": the day and the clock of a version. */
const VERSION_TIME_PATTERN = "EEE HH:mm";
const SKELETON_ROWS = ["current", "replaced"];

type VersionKind = "current" | "replaced" | "mistaken";

const kindOf = (version: StepVersion): VersionKind => {
  if (version.is_mistaken) return "mistaken";
  return version.superseded_at ? "replaced" : "current";
};

const isCanceled = (err: unknown): boolean => axios.isCancel(err) || (err instanceof Error && err.name === "CanceledError");

interface Loaded {
  key: string;
  versions: StepVersion[];
  error: string | null;
}

/** The saved versions of one step, newest first; loading until the answer for the current key arrives. */
function useStepHistory(store: string, taskId: number, stepId: number, enabled: boolean) {
  const [result, setResult] = useState<Loaded | null>(null);
  const [revision, setRevision] = useState(0);
  const key = `${store}|${taskId}|${stepId}|${revision}`;

  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    const load = async () => {
      try {
        const versions = await perfectDayService.getStepHistory(store, taskId, stepId, controller.signal);
        setResult({ key, versions, error: null });
      } catch (err: unknown) {
        if (isCanceled(err)) return;
        setResult({ key, versions: [], error: err instanceof PerfectDayError ? err.message : "" });
      }
    };
    void load();
    return () => controller.abort();
  }, [enabled, store, taskId, stepId, key]);

  const reload = useCallback(() => setRevision((n) => n + 1), []);
  const settled = result?.key === key;
  return { loading: enabled && !settled, versions: settled ? result.versions : [], error: settled ? result.error : null, reload };
}

function VersionRow({ step, version, employees }: { step: Step; version: StepVersion; employees: EmployeeList }) {
  const t = useTranslations("perfectDay.stepHistory");
  const kind = kindOf(version);
  const summary = useSummaryText({ ...step, result: version }, employees);
  const current = kind === "current";
  const stamp = formatTimestamp(current ? version.updated_at : (version.superseded_at ?? version.updated_at), VERSION_TIME_PATTERN);
  return (
    <div className={cn("rounded-md border p-3", current ? "border-primary/40 bg-primary/5" : "border-border/60 bg-muted/30")}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <Badge variant={current ? "default" : "secondary"} className={cn("text-[10px]", !current && "text-muted-foreground")}>
          {t(kind)}
        </Badge>
        <span className="text-[10px] tabular-nums text-muted-foreground">{t("by", { name: version.user?.name ?? "", time: stamp })}</span>
      </div>
      <p className={cn("break-words text-sm", kind !== "current" && "text-muted-foreground", kind === "mistaken" && "line-through decoration-muted-foreground/50")}>
        {summary || t("noAnswer")}
      </p>
      {version.note && <p className="mt-1.5 whitespace-pre-wrap break-words text-xs text-muted-foreground">{version.note}</p>}
    </div>
  );
}

interface StepHistoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Store NUMBER and task of the step. */
  store: string;
  taskId: number;
  step: Step;
  employees: EmployeeList;
}

/** "Changed 2×": every saved version of a step's answer, tagged Current, Replaced or Marked mistaken. */
export function StepHistoryDialog({ open, onOpenChange, store, taskId, step, employees }: StepHistoryDialogProps) {
  const t = useTranslations("perfectDay.stepHistory");
  const { loading, versions, error, reload } = useStepHistory(store, taskId, step.id, open);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HistoryIcon className="size-4 text-muted-foreground" aria-hidden="true" />
            {step.title}
          </DialogTitle>
          <DialogDescription>{t("title")}</DialogDescription>
        </DialogHeader>

        {loading && (
          <div className="space-y-2 py-1" aria-busy="true">
            {SKELETON_ROWS.map((row) => (
              <Skeleton key={row} className="h-16 w-full rounded-md" />
            ))}
          </div>
        )}

        {!loading && error !== null && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <AlertCircle className="size-8 text-destructive/60" aria-hidden="true" />
            <p role="alert" className="text-sm text-muted-foreground">
              {error || t("error")}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="me-2 size-3.5" aria-hidden="true" />
              {t("retry")}
            </Button>
          </div>
        )}

        {!loading && error === null && !versions.length && <p className="py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>}

        {!loading && error === null && versions.length > 0 && (
          <ul className="space-y-2">
            {versions.map((version) => (
              <li key={version.id}>
                <VersionRow step={step} version={version} employees={employees} />
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
