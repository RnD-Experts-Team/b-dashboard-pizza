"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { HardDrive, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CleaningError, cleaningService } from "@/lib/api/services/cleaning.service";
import { formatBytes } from "@/lib/cleaning/media";
import type { MediaUsage } from "@/types/cleaning.types";

/** A labelled number tile. */
function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "warn";
}) {
  return (
    <div className="rounded-lg border bg-card/50 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-0.5 text-lg font-semibold tabular-nums",
          tone === "warn" && "text-amber-700 dark:text-amber-400"
        )}
      >
        {value}
      </p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * How much space proof photos and videos use, what compression saved, and what
 * the next nightly sweep will archive (`GET /cleaning/media/usage`).
 *
 * Read-only — the sweep itself is a scheduled server command, so there is
 * nothing here to press. Loads when mounted (the tab is only mounted while it is
 * open) and again whenever `refreshKey` changes, so saving the retention
 * settings above immediately updates "next sweep".
 */
export function StorageUsagePanel({ refreshKey }: { refreshKey: number }) {
  const t = useTranslations("cleaningChart.settingsDialog.storage.usage");
  const [usage, setUsage] = useState<MediaUsage | null>(null);
  const [error, setError] = useState<CleaningError | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      setUsage(await cleaningService.getMediaUsage(signal));
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof CleaningError ? err : new CleaningError("Something went wrong.", "UNKNOWN"));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  const totals = usage?.totals;
  const sweep = usage?.nextSweep;

  return (
    <section className="space-y-3 rounded-lg border p-4" aria-busy={loading}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 font-heading text-sm font-semibold">
          <HardDrive className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t("title")}
        </h4>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => void load()}
          disabled={loading}
          aria-label={t("refresh")}
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
        </Button>
      </div>

      {error && !usage ? (
        <p className="text-sm text-destructive">
          {error.code === "FORBIDDEN" ? t("noAccess") : t("loadFailed")}
          {error.code !== "FORBIDDEN" && (
            <span className="block text-xs text-muted-foreground">{error.message}</span>
          )}
        </p>
      ) : !totals ? (
        <div className="grid grid-cols-3 gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Stat
              label={t("files")}
              value={totals.files.toLocaleString()}
              hint={t("videos", { count: totals.videos })}
            />
            <Stat label={t("used")} value={totals.human || formatBytes(totals.bytes)} />
            <Stat
              label={t("saved")}
              value={totals.savedHuman || formatBytes(totals.savedBytes)}
              hint={t("savedPercent", { percent: totals.savedPercent.toFixed(1) })}
            />
          </div>

          {/* Saved share: how much smaller than the originals. */}
          <div
            role="progressbar"
            aria-label={t("saved")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(totals.savedPercent)}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-green-500"
              style={{ width: `${Math.min(100, Math.max(0, totals.savedPercent))}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={t("archived")} value={totals.archived.toLocaleString()} />
            <Stat label={t("purged")} value={totals.purged.toLocaleString()} />
            <Stat label={t("processing")} value={totals.processing.toLocaleString()} />
            <Stat
              label={t("failed")}
              value={totals.failed.toLocaleString()}
              tone={totals.failed > 0 ? "warn" : undefined}
              hint={totals.failed > 0 ? t("failedHint") : undefined}
            />
          </div>

          {usage.bySource.length > 0 && (
            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                {t("bySource")}
              </p>
              <ul className="divide-y rounded-lg border text-sm">
                {usage.bySource.map((source) => (
                  <li key={source.key} className="flex items-center justify-between gap-2 px-3 py-1.5">
                    <span>
                      {t.has(`sources.${source.key}`) ? t(`sources.${source.key}`) : source.key}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {[source.files != null ? source.files.toLocaleString() : null, source.human]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sweep && (
            <div className="rounded-lg bg-muted/40 p-3 text-xs leading-relaxed">
              <p className="font-medium text-foreground">{t("nextSweep")}</p>
              {sweep.enabled ? (
                <>
                  <p className="text-muted-foreground">
                    {sweep.deleteAfterDays > 0
                      ? t("sweepOnWithDelete", {
                          archive: sweep.archiveAfterDays,
                          days: sweep.deleteAfterDays,
                        })
                      : t("sweepOn", { archive: sweep.archiveAfterDays })}
                  </p>
                  <p className="text-muted-foreground">
                    {sweep.dueNow > 0 ? t("dueNow", { count: sweep.dueNow }) : t("noneDue")}
                  </p>
                </>
              ) : (
                <p className="text-muted-foreground">{t("sweepOff")}</p>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
