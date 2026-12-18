"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Clock,
  SearchX,
  ServerCrash,
  ShieldOff,
  WifiOff,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { CourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";

/* ── Error card ──────────────────────────────────────────────────────────── */

type ErrorKind = "forbidden" | "notFound" | "auth" | "network" | "timeout" | "server" | "generic";

const KIND_ICON: Record<ErrorKind, LucideIcon> = {
  forbidden: ShieldOff,
  notFound: SearchX,
  auth: ShieldOff,
  network: WifiOff,
  timeout: Clock,
  server: ServerCrash,
  generic: XCircle,
};

function errorKind(error: CourseError): ErrorKind {
  switch (error.code) {
    case "FORBIDDEN":
    case "USER_TOKEN_ONLY":
      return "forbidden";
    case "NOT_FOUND":
      return "notFound";
    case "NOT_AUTHENTICATED":
      return "auth";
    case "NETWORK":
      return "network";
    case "TIMEOUT":
      return "timeout";
    case "SERVER":
    case "AUTH_UNAVAILABLE":
    case "CONFIG_MISSING":
      return "server";
    default:
      return "generic";
  }
}

/**
 * A whole panel that could not load. A 404 is never "deleted": a course you may
 * not see answers 404 on purpose, so the wording says "not found, or no access".
 * Only failures a retry can fix get the Try again button.
 */
export function CoursesErrorState({
  error,
  onRetry,
  backHref,
  className,
}: {
  error: CourseError;
  onRetry?: () => void;
  /** Adds a "Back to courses" link (for a page that 404'd). */
  backHref?: string;
  className?: string;
}) {
  const t = useTranslations("courses.states");
  const errorText = useCourseErrorText();
  const kind = errorKind(error);
  const Icon = KIND_ICON[kind];

  return (
    <Card className={cn("border-destructive/40 animate-in fade-in-0", className)} role="alert">
      <CardHeader className="items-center text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
          <Icon className="h-6 w-6 text-destructive" aria-hidden />
        </div>
        <CardTitle className="font-heading font-semibold text-destructive">
          {t(`${kind}.title`)}
        </CardTitle>
        <CardDescription className="mx-auto max-w-md">
          {kind === "generic" ? errorText(error) : t(`${kind}.body`)}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap justify-center gap-2">
        {onRetry && (error.retryable || kind === "generic") && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("retry")}
          </Button>
        )}
        {backHref && (
          <Button variant="ghost" size="sm" asChild>
            <Link href={backHref}>{t("back")}</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

/* ── Empty state (dashed, muted icon, instructional copy) ────────────────── */

export function CoursesEmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-4 py-16 text-center animate-in fade-in-0",
        className,
      )}
    >
      <Icon className="h-8 w-8 text-muted-foreground" aria-hidden />
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {body && <p className="mx-auto max-w-sm text-xs text-muted-foreground">{body}</p>}
      </div>
      {action}
    </div>
  );
}

/* ── Skeletons ───────────────────────────────────────────────────────────── */

/** The words a screen reader announces while a skeleton stands in for content. */
export function useLoadingLabel(): string {
  return useTranslations("courses.states")("loading");
}

export function CoursesListSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-2" role="status" aria-busy="true" aria-label={loadingLabel}>
      {Array.from({ length: 6 }).map((_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  );
}

export function CourseBuilderSkeleton() {
  const loadingLabel = useLoadingLabel();
  return (
    <div className="space-y-4" role="status" aria-busy="true" aria-label={loadingLabel}>
      <Skeleton className="h-8 w-40" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[72px] w-full rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-10 w-72 max-w-full" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

/** Where the "Back to courses" link goes: the Manage tab of the Courses home. */
export function useManageHref(): string {
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  return `/${locale}/dashboard/courses?tab=manage`;
}
