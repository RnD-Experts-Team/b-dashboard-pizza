"use client";

import { Eye, Loader2, Megaphone, RotateCcw, UserCheck, UserPlus, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import type { AssignResult } from "@/types/courses.types";

interface PreviewCardProps {
  /** The last preview the server gave, if any. */
  result: AssignResult | null;
  /** The form changed since `result` was made. */
  stale: boolean;
  loading: boolean;
  /** "Send an announcement" is on: say what the people will get. */
  announce: boolean;
  /** The server knows self-started courses: say what assigning does to them. */
  selfHint?: boolean;
}

function Stat({
  icon: Icon,
  value,
  label,
  hint,
}: {
  icon: typeof Users;
  value: number;
  label: string;
  hint: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border bg-background/50 p-3">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="flex items-baseline gap-1.5">
          <span className="text-lg font-semibold tabular-nums leading-none">{value}</span>
          <span className="text-sm font-medium">{label}</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

/**
 * What pressing Assign would do, as the server counted it (a dry run, nothing is
 * written). `already` people keep their old due date and progress untouched;
 * `reactivate` people were unassigned before and come back with their progress.
 * When the form changes, the numbers stay but are marked out of date, because the
 * Assign button only follows a preview made for the inputs on screen.
 */
export function PreviewCard({ result, stale, loading, announce, selfHint }: PreviewCardProps) {
  const t = useTranslations("courses.assign.preview");

  return (
    <section
      aria-label={t("title")}
      aria-busy={loading}
      className="rounded-xl border bg-card p-4 shadow-sm"
      data-slot="assign-preview"
    >
      <h3 className="flex items-center gap-2 font-heading text-sm font-semibold">
        <Eye className="h-4 w-4 text-muted-foreground" aria-hidden />
        {t("title")}
      </h3>

      {loading && !result ? (
        <div className="mt-3 space-y-2" aria-hidden>
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-14 w-full rounded-lg" />
          <Skeleton className="h-14 w-full rounded-lg" />
        </div>
      ) : !result ? (
        <p className="mt-3 rounded-lg border border-dashed px-3 py-8 text-center text-xs text-muted-foreground">
          {t("empty")}
        </p>
      ) : (
        <div className={cn("mt-3 space-y-2 transition-opacity", (stale || loading) && "opacity-50")}>
          <p className="flex items-baseline gap-1.5 rounded-lg bg-muted/50 px-3 py-2">
            <span className="text-2xl font-semibold tabular-nums leading-none">{result.reaches}</span>
            <span className="text-sm">{t("reaches", { count: result.reaches })}</span>
          </p>
          <Stat icon={UserPlus} value={result.new} label={t("new")} hint={t("newHint")} />
          <Stat icon={UserCheck} value={result.already} label={t("already")} hint={t("alreadyHint")} />
          <Stat icon={RotateCcw} value={result.reactivate} label={t("reactivate")} hint={t("reactivateHint")} />
          {selfHint && <p className="px-1 text-xs text-muted-foreground">{t("selfHint")}</p>}
          <p className="flex items-start gap-2 px-1 pt-1 text-xs text-muted-foreground">
            <Megaphone className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
            {t(announce ? "announceOn" : "announceOff")}
          </p>
        </div>
      )}

      {result && stale && !loading && (
        <p role="status" className="mt-3 text-xs text-muted-foreground">
          {t("stale")}
        </p>
      )}
      {loading && result && (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
          {t("updating")}
        </p>
      )}
    </section>
  );
}
