"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, CircleSlash, Hourglass, Star, type LucideIcon } from "lucide-react";
import { points, share, signedPoints } from "@/lib/kpi/format";
import { isKnownCategory, readableKey } from "@/lib/kpi/disputes";
import { cn } from "@/lib/utils";
import type { DisputeStatus } from "@/types/kpi.types";

/**
 * Small grey text a step darker than the app's default, so notes stay readable on
 * the grey canvas (at least 4.5:1). Anything portaled (a dialog, a popover) leaves
 * the page's element tree and has to carry this itself.
 */
export const KPI_TONE =
  "[--muted-foreground:color-mix(in_oklab,var(--foreground)_64%,var(--background))] dark:[--muted-foreground:color-mix(in_oklab,var(--foreground)_72%,var(--background))]";

/** Every control on the KPI pages is 44px tall: a comfortable tap on a phone. */
export const KPI_CONTROL = "h-11 rounded-lg px-4 text-sm font-semibold";

/** A soft arrival for a panel that replaces another one. */
export const KPI_ENTER = "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300";

const GREEN = "text-emerald-700 dark:text-emerald-400";
const RED = "text-red-700 dark:text-red-400";
const AMBER = "text-amber-800 dark:text-amber-300";

export const KPI_TEXT = { green: GREEN, red: RED, amber: AMBER } as const;

/* ── Surfaces ────────────────────────────────────────────────────────────── */

export function KpiCard({ className, ...props }: React.ComponentProps<"section">) {
  return <section data-slot="kpi-card" className={cn("min-w-0 overflow-clip rounded-lg border bg-card", className)} {...props} />;
}

export function KpiCardHeader({
  title,
  note,
  children,
  className,
}: {
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3.5 sm:px-5 sm:py-4", className)}>
      <div className="min-w-0">
        <h2 className="font-heading text-lg leading-tight font-semibold text-balance">{title}</h2>
        {note && <p className="mt-1 text-[13px] text-muted-foreground">{note}</p>}
      </div>
      {children}
    </div>
  );
}

type NoticeTone = "warning" | "error" | "success" | "neutral";

const NOTICE: Record<NoticeTone, string> = {
  warning: "border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-200",
  error: "border-red-300/70 bg-red-50 text-red-800 dark:border-red-400/30 dark:bg-red-400/10 dark:text-red-200",
  success: "border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200",
  neutral: "bg-muted/60 text-foreground",
};

/** One calm line of news, with an action beside it when there is one. */
export function KpiNotice({
  tone,
  icon: Icon,
  children,
  action,
  className,
  role,
}: {
  tone: NoticeTone;
  icon?: LucideIcon;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
  role?: "alert" | "status";
}) {
  return (
    <div
      role={role}
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-lg border px-4 py-3 text-sm", NOTICE[tone], KPI_ENTER, className)}
    >
      <div className="flex min-w-0 flex-1 basis-60 items-start gap-2.5">
        {Icon && <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />}
        <div className="min-w-0 wrap-anywhere">{children}</div>
      </div>
      {action}
    </div>
  );
}

/** The message under a form field. */
export function KpiFieldError({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className={cn("text-[13px] font-medium wrap-anywhere", RED, "motion-safe:animate-in motion-safe:fade-in-0")}>
      {children}
    </p>
  );
}

/* ── Numbers ─────────────────────────────────────────────────────────────── */

/**
 * A number that eases in when it changes. It never counts through values in
 * between: for a moment those would read as somebody's score.
 */
export function KpiNumber({ value, className, signed = false }: { value: number | null; className?: string; signed?: boolean }) {
  return (
    <span
      key={String(value)}
      className={cn(
        "inline-block tabular-nums motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-500",
        className,
      )}
    >
      {signed ? signedPoints(value) : points(value)}
    </span>
  );
}

/** Green with a plus, red with a minus, grey for nothing. The sign says it without the colour. */
export function KpiDelta({ value, className }: { value: number | null; className?: string }) {
  const tone = !value ? "text-muted-foreground" : value > 0 ? cn(GREEN, "font-semibold") : cn(RED, "font-semibold");
  return <KpiNumber value={value} signed className={cn(tone, className)} />;
}

/* ── The points bar and its legend ───────────────────────────────────────── */

export type BarPart = "earned" | "returned" | "lost";

const PART_FILL: Record<BarPart, string> = {
  earned: "bg-neutral-700 dark:bg-neutral-300",
  returned: "bg-emerald-500 dark:bg-emerald-500",
  lost: "bg-border",
};

const GROW = "h-full w-(--w) transition-[width,opacity] duration-500 ease-out starting:w-0 motion-reduce:transition-none";

/** Earned, then given back, on a track that is what was lost. Widths ease from one week to the next. */
export function PointsBar({
  score,
  returned,
  max,
  highlight,
}: {
  score: number | null;
  returned: number;
  max: number | null;
  highlight: BarPart | null;
}) {
  const dim = (part: BarPart) => (highlight && highlight !== part ? "opacity-25" : "opacity-100");
  return (
    <div aria-hidden className="relative flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full">
      <div className={cn("absolute inset-0 transition-opacity duration-300", PART_FILL.lost, dim("lost"))} />
      <div className={cn("relative", GROW, PART_FILL.earned, dim("earned"))} style={{ "--w": `${share(score, max)}%` } as React.CSSProperties} />
      <div className={cn("relative", GROW, PART_FILL.returned, dim("returned"))} style={{ "--w": `${share(returned, max)}%` } as React.CSSProperties} />
    </div>
  );
}

/** The legend answers back: point at a colour (or press it) and only that part stays lit. */
export function PointsLegend({
  highlight,
  onHighlight,
  className,
}: {
  highlight: BarPart | null;
  onHighlight: (part: BarPart | null) => void;
  className?: string;
}) {
  const t = useTranslations("kpi.legend");
  return (
    <div className={cn("-mx-2 flex flex-wrap", className)}>
      {(["earned", "returned", "lost"] as const).map((part) => (
        <button
          key={part}
          type="button"
          aria-pressed={highlight === part}
          onPointerEnter={(event) => event.pointerType === "mouse" && onHighlight(part)}
          onPointerLeave={(event) => event.pointerType === "mouse" && onHighlight(null)}
          onClick={() => onHighlight(highlight === part ? null : part)}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground outline-none transition-colors",
            "hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            highlight === part && "text-foreground",
          )}
        >
          <span aria-hidden className={cn("h-2.5 w-3.5 rounded-[3px]", PART_FILL[part])} />
          {t(part)}
        </button>
      ))}
    </div>
  );
}

/* ── Chips ───────────────────────────────────────────────────────────────── */

const STATUS: Record<DisputeStatus, { icon: LucideIcon; className: string }> = {
  approved: { icon: CheckCircle2, className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-300" },
  pending: { icon: Hourglass, className: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300" },
  rejected: { icon: CircleSlash, className: "bg-muted text-foreground" },
};

export function KpiChip({ icon: Icon, className, children }: { icon?: LucideIcon; className?: string; children: ReactNode }) {
  return (
    <span className={cn("inline-flex min-h-6.5 max-w-full items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold", className)}>
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

export function DisputeChip({ status, className }: { status: DisputeStatus; className?: string }) {
  const t = useTranslations("kpi.status");
  const { icon, className: tone } = STATUS[status];
  return (
    <KpiChip
      key={status}
      icon={icon}
      className={cn(tone, "motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-90 motion-safe:duration-300", className)}
    >
      {t(status)}
    </KpiChip>
  );
}

export function StoreOfMonthChip({ className }: { className?: string }) {
  const t = useTranslations("kpi.common");
  return (
    <KpiChip icon={Star} className={cn("bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300 [&_svg]:fill-current", className)}>
      {t("storeOfMonth")}
    </KpiChip>
  );
}

/** A category's name; one we don't know yet is still shown, in readable words. */
export function useCategoryName(): (id: string) => string {
  const t = useTranslations("kpi.categories");
  return (id) => (isKnownCategory(id) ? t(id) : readableKey(id));
}
