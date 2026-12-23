"use client";

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock, Hourglass, LogIn, PlugZap, RotateCw, SearchX, ServerCrash, ShieldOff, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useKpiErrorText } from "@/lib/hooks/use-kpi-error-text";
import type { KpiError, KpiErrorCode } from "@/lib/kpi/errors";
import { cn } from "@/lib/utils";
import { KPI_CONTROL, KPI_ENTER } from "./kpi-ui";

const ICON: Record<KpiErrorCode, LucideIcon> = {
  NOT_AUTHENTICATED: LogIn,
  FORBIDDEN: ShieldOff,
  NOT_FOUND: SearchX,
  VALIDATION: ServerCrash,
  RATE_LIMITED: Hourglass,
  UNAVAILABLE: PlugZap,
  TOO_LARGE: ServerCrash,
  TIMEOUT: Clock,
  NETWORK: WifiOff,
  SERVER: ServerCrash,
  CANCELLED: ServerCrash,
  UNKNOWN: ServerCrash,
};

/** An outlined box with one message in the middle: nothing here, or not yet. */
export function KpiMessage({
  icon: Icon,
  title,
  body,
  children,
  className,
  role,
}: {
  icon?: LucideIcon;
  title: ReactNode;
  body?: ReactNode;
  children?: ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  return (
    <div
      role={role}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-foreground/20 bg-card px-5 py-14 text-center sm:py-18",
        KPI_ENTER,
        className,
      )}
    >
      {Icon && <Icon className="mb-1 size-7 text-muted-foreground" strokeWidth={1.75} aria-hidden />}
      <h2 className="font-heading text-xl font-semibold text-balance">{title}</h2>
      {body && <p className="max-w-[46ch] text-sm text-pretty wrap-anywhere text-muted-foreground">{body}</p>}
      {children && <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

/**
 * A part of the page that could not load. The message is the backend's own when it
 * has one ("Hiring isn't answering"), and Try again shows only when it can help.
 * It never leaves a 0 behind.
 */
export function KpiErrorState({ error, onRetry, className }: { error: KpiError; onRetry?: () => void; className?: string }) {
  const t = useTranslations("kpi.errors");
  const locale = useLocale();
  const errorText = useKpiErrorText();
  return (
    <KpiMessage role="alert" icon={ICON[error.code]} title={t(`${error.code}.title`)} body={errorText(error)} className={className}>
      {error.code === "NOT_AUTHENTICATED" && (
        <Button className={KPI_CONTROL} onClick={() => window.location.assign(`/${locale}/auth/login`)}>
          {t("signIn")}
        </Button>
      )}
      {error.retryable && onRetry && (
        <Button variant="outline" className={cn(KPI_CONTROL, "bg-card")} onClick={onRetry}>
          <RotateCw aria-hidden />
          {t("tryAgain")}
        </Button>
      )}
    </KpiMessage>
  );
}

/** Grey shapes where the numbers will be, and a word for screen readers. */
export function KpiLoading({ children, className }: { children: ReactNode; className?: string }) {
  const t = useTranslations("kpi.common");
  return (
    <div role="status" className={className}>
      <span className="sr-only">{t("loading")}</span>
      {children}
    </div>
  );
}

export function KpiRowsSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("overflow-clip rounded-lg border bg-card", className)}>
      <div className="border-b px-5 py-4">
        <Skeleton className="h-5 w-40" />
      </div>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center gap-5 border-b px-5 py-4 last:border-b-0">
          <Skeleton className="h-4 w-1/4 min-w-24" />
          <Skeleton className="h-2.5 flex-1 rounded-full" />
          <Skeleton className="h-4 w-12" />
        </div>
      ))}
    </div>
  );
}
