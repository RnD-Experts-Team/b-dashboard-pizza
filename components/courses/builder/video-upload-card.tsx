"use client";

import { CheckCircle2, Circle, Film, Loader2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/courses/format";
import type { VideoUploadProgress } from "@/lib/hooks/use-course-video-upload";

export type UploadPhase = "reading" | "uploading" | "joining" | "cancelling";

/** A soft light that sweeps across (reversed in RTL, still when motion is reduced). */
function Sheen({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 bg-linear-to-r from-transparent via-foreground/10 to-transparent",
        "animate-[upload-sheen_1.8s_ease-in-out_infinite] rtl:animate-[upload-sheen-rtl_1.8s_ease-in-out_infinite] motion-reduce:animate-none",
        className,
      )}
    />
  );
}

const STEPS = ["reading", "uploading", "joining"] as const;

/**
 * The upload while it runs: a picture-shaped skeleton (what the lesson will become),
 * the percent, a bar with a moving light, "sent of total · speed · time left", and
 * three steps (Reading → Uploading → Finishing) so it never looks frozen. The server
 * work after the last byte can take seconds for a large file: that step says so.
 */
export function VideoUploadCard({
  phase,
  fileName,
  progress,
  shrunk,
  onCancel,
}: {
  phase: UploadPhase;
  fileName: string;
  progress: VideoUploadProgress;
  /** The connection forced smaller pieces. */
  shrunk: boolean;
  onCancel: () => void;
}) {
  const t = useTranslations("courses.builder.video");
  const locale = useLocale();

  const cancelling = phase === "cancelling";
  const percent = phase === "joining" ? 100 : phase === "uploading" ? progress.percent : 0;
  const current = STEPS.indexOf(phase === "cancelling" ? "reading" : phase);

  const left =
    phase === "uploading" && progress.bytesPerSecond && progress.total > progress.loaded
      ? Math.ceil((progress.total - progress.loaded) / progress.bytesPerSecond)
      : null;
  const eta = left === null ? null : left < 60 ? t("etaSeconds", { count: Math.max(1, left) }) : t("etaMinutes", { count: Math.ceil(left / 60) });

  const headline =
    phase === "reading" ? t("reading") : phase === "joining" ? t("joining") : cancelling ? t("cancelling") : t("uploading");

  return (
    <div
      className={cn("overflow-hidden rounded-xl border bg-card transition-opacity", cancelling && "opacity-60")}
      aria-live="polite"
      aria-busy
    >
      <div className="flex items-start gap-4 p-4">
        {/* The picture the lesson will have, as a skeleton. */}
        <div className="relative hidden aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-muted sm:block" aria-hidden>
          <div className="absolute inset-0 flex items-center justify-center">
            <Film className="h-6 w-6 text-muted-foreground/50" />
          </div>
          <Sheen />
          <span className="absolute inset-x-2 bottom-2 h-1 rounded-full bg-foreground/10" />
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-sm font-medium">
                {fileName}
              </p>
              <p className="text-xs text-muted-foreground">{headline}</p>
            </div>
            {(phase === "uploading" || phase === "joining") && (
              <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 px-2" onClick={onCancel}>
                <X className="me-1 h-3.5 w-3.5" />
                {t("cancelUpload")}
              </Button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-heading text-2xl font-semibold leading-none tabular-nums">
                {phase === "reading" ? "…" : `${percent}%`}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {phase === "uploading" &&
                  [
                    t("sentOf", { loaded: formatBytes(progress.loaded, locale), total: formatBytes(progress.total, locale) }),
                    progress.bytesPerSecond ? t("speed", { speed: formatBytes(progress.bytesPerSecond, locale) }) : null,
                    eta,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={t("progressLabel")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={phase === "reading" ? undefined : percent}
              className="relative h-2.5 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  "relative h-full overflow-hidden rounded-full bg-primary transition-[width] duration-300 ease-out",
                  phase === "reading" && "w-1/4 animate-pulse",
                )}
                style={phase === "reading" ? undefined : { width: `${Math.max(percent, 2)}%` }}
              >
                <Sheen className="via-background/40" />
              </div>
            </div>
          </div>

          {shrunk && phase === "uploading" && (
            <p className="text-[11px] text-muted-foreground">{t("smaller", { size: formatBytes(progress.chunkSize, locale) })}</p>
          )}
        </div>
      </div>

      {/* Where we are, so a long wait still looks alive. */}
      <ol className="flex items-center gap-4 border-t bg-muted/30 px-4 py-2 text-xs" aria-label={t("stepsLabel")}>
        {STEPS.map((step, i) => {
          const done = !cancelling && i < current;
          const active = !cancelling && i === current;
          return (
            <li
              key={step}
              aria-current={active ? "step" : undefined}
              className={cn("flex items-center gap-1.5", active ? "font-medium text-foreground" : "text-muted-foreground")}
            >
              {done ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden />
              ) : active ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
              ) : (
                <Circle className="h-3.5 w-3.5 opacity-50" aria-hidden />
              )}
              {t(`steps.${step}`)}
            </li>
          );
        })}
        <li className="ms-auto hidden text-[11px] text-muted-foreground md:block" aria-hidden>
          {t("keepOpen")}
        </li>
      </ol>
    </div>
  );
}
