"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { mediaFromPhotos, resolvePhotoUrl } from "@/lib/cleaning/media";
import { reasonLabelKey } from "@/lib/cleaning/not-done";
import type { DueStatus, ItemValue, ChartVerdict } from "@/types/cleaning.types";
import { MediaThumbs } from "./media-thumbs";

// Kept as a named export of this module — it moved to `lib/cleaning/media` so
// the media components can share it without a circular import.
export { resolvePhotoUrl };

/** Shared table cell border — matches across Evaluation and Reports. */
export const cellBorder = "border-e border-border/70";
/** Shared table header cell classes. */
export const headerCell = "px-3 py-2 text-[11px] font-bold uppercase tracking-wide";

/**
 * Format an API date/datetime to a plain `YYYY-MM-DD`.
 * Handles bare dates and ISO datetimes ("2026-08-02T00:00:00.000000Z").
 */
export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const isoMatch = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Shared accent tokens — same recipe as components/maintenance-tickets/     */
/*  status-accent.ts: a small solid colour bar beside the label, no filled    */
/*  background. Calm on purpose (user-requested 2026-12-04, "a lot of colors"):*/
/*  the BAR carries the colour; the TEXT stays neutral and turns red only      */
/*  where something is actually wrong (overdue, fail). The normal waiting      */
/*  state ("pending") has no colour at all, so a long list isn't a wall of     */
/*  yellow and the few rows that need attention stand out.                    */
/* ────────────────────────────────────────────────────────────────────────── */

export interface CleaningAccent {
  /** Solid fill for the small colour dash. */
  bar: string;
  /** Foreground colour for the label/value text. */
  text: string;
}

const DUE_STATUS_ACCENT: Record<DueStatus, CleaningAccent> = {
  // The normal waiting state — nothing to signal, so no colour.
  pending: { bar: "bg-muted-foreground/50", text: "text-muted-foreground" },
  done: { bar: "bg-green-500", text: "text-foreground" },
  // Done, just after the deadline: the store cleaned, so an amber bar — never
  // red, which would tell them they lost something they did not.
  done_late: { bar: "bg-amber-500", text: "text-foreground" },
  overdue: { bar: "bg-red-500", text: "text-red-600 dark:text-red-400" },
  // Can't Do: the store ANSWERED, it did not go silent — so its own colour, and
  // not red. Text stays neutral like the other states.
  not_done: { bar: "bg-orange-600 dark:bg-orange-500", text: "text-foreground" },
};
/** Small accent-bar + text badge, matching the Maintenance Tickets status pill. */
export function AccentBadge({
  accent,
  label,
  className,
}: {
  accent: CleaningAccent;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1",
        className
      )}
    >
      <span className={cn("h-3 w-1 shrink-0 rounded-full", accent.bar)} />
      <span className={cn("text-[11px] font-semibold uppercase tracking-wide", accent.text)}>
        {label}
      </span>
    </span>
  );
}

export function StatusPill({ status }: { status: DueStatus }) {
  const t = useTranslations("cleaningChart.status");
  return <AccentBadge accent={DUE_STATUS_ACCENT[status]} label={t(status)} />;
}

/**
 * Why a task was declared "Can't do": the reason's name, then the manager's own
 * words in quotes when he wrote any ("Equipment down: “Service booked for
 * Sunday.”"). A reason code this client doesn't know is shown as it came rather
 * than as a missing translation. Renders nothing when there is neither.
 */
export function DeclaredReason({
  code,
  note,
  className,
}: {
  code: string | null | undefined;
  note: string | null | undefined;
  className?: string;
}) {
  const t = useTranslations("cleaningChart.notDone");
  const key = reasonLabelKey(code);
  const reason = key ? t(`reasons.${key}`) : (code ?? "");
  const text = note ? (reason ? t("reasonLine", { reason, note }) : `“${note}”`) : reason;
  if (!text) return null;
  return <p className={cn("text-xs text-muted-foreground", className)}>{text}</p>;
}

/* ── Evaluation / report value accents (Pass · Fail · Auto · N/A · Empty) ── */
export const VALUE_ACCENT: Record<ItemValue, CleaningAccent> = {
  pass: { bar: "bg-green-500", text: "text-foreground" },
  fail: { bar: "bg-red-500", text: "text-red-600 dark:text-red-400" },
  auto_fail: { bar: "bg-foreground/70", text: "text-foreground" },
  // "Doesn't apply" is not an outcome — grey, not a third colour.
  not_applicable: { bar: "bg-muted-foreground/50", text: "text-muted-foreground" },
  empty: { bar: "bg-muted-foreground/40", text: "text-muted-foreground" },
};
/** Chart verdicts reuse the item accents minus `auto_fail` — the backend
 *  rejects `auto_fail` on a chart task (it was arithmetically identical to
 *  `fail` there), and chart cells have no "empty" state either. */
export const VERDICT_ACCENT: Record<ChartVerdict, CleaningAccent> = {
  pass: VALUE_ACCENT.pass,
  fail: VALUE_ACCENT.fail,
  not_applicable: VALUE_ACCENT.not_applicable,
};

/**
 * Pass/Fail/Auto badge — display or interactive (pass an onClick). The same
 * compact pill renders identically wherever it's used (Evaluation grid,
 * Reports table) so the two pages read as one system.
 *
 * "Empty" is intentionally NOT a coloured badge — there's nothing to signal —
 * so it renders as a plain muted dash with no bar and no border.
 */
export function ValueBadge({
  value,
  onClick,
  disabled,
  className,
}: {
  value: ItemValue;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const t = useTranslations("cleaningChart.itemValue");
  if (value === "empty") {
    if (!onClick) {
      return (
        <span
          className={cn(
            "inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border bg-card px-2 py-1 text-muted-foreground/40",
            className
          )}
        >
          —
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={cn(
          "inline-flex min-h-8 min-w-8 items-center justify-center rounded-lg border bg-card px-2 py-1 text-muted-foreground/40 transition-colors hover:bg-muted/60 hover:text-muted-foreground disabled:opacity-50",
          className
        )}
      >
        —
      </button>
    );
  }

  const accent = VALUE_ACCENT[value];
  const content = (
    <>
      <span className={cn("h-3 w-1 shrink-0 rounded-full", accent.bar)} />
      <span className={cn("text-[11px] font-semibold uppercase tracking-wide", accent.text)}>
        {t(value)}
      </span>
    </>
  );

  if (!onClick) {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1",
          className
        )}
      >
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1 transition-colors hover:bg-muted/60 disabled:opacity-50",
        className
      )}
    >
      {content}
    </button>
  );
}

/**
 * One-decimal score formatting (migration guide §3): the API returns
 * `item_score`/`chart_score`/`final_score` as floats with one decimal, and
 * they must always display with one — `25.0%`/`66.7%`, never a bare `25%`
 * that a `45.9%` final score next to it would make read as a bug.
 */
export function formatScorePct(pct: number): string {
  return pct.toFixed(1);
}

/**
 * Threshold-coloured percentage text — shared between Evaluation and Reports.
 *
 * - "passOnly" — green when passing (≥80%), plain otherwise (Reports: only
 *                the pass score is coloured; nothing is coloured red).
 * - "failOnly" — red only when clearly failing (<50%), plain otherwise
 *                (Evaluation: score columns stay white except for a fail).
 * - "plain"    — always plain foreground text, no color at all.
 */
export function ScoreText({
  pct,
  className,
  variant = "passOnly",
}: {
  pct: number;
  className?: string;
  variant?: "passOnly" | "failOnly" | "plain";
}) {
  const tone =
    variant === "plain"
      ? "text-foreground"
      : variant === "failOnly"
        ? pct < 50
          ? "text-red-600 dark:text-red-400"
          : "text-foreground"
        : pct >= 80
          ? "text-green-600 dark:text-green-400"
          : "text-foreground";
  return (
    <span className={cn("font-semibold tabular-nums", tone, className)}>
      {formatScorePct(pct)}%
    </span>
  );
}

/**
 * Renders a plain muted "--" when the store hasn't been evaluated at all yet
 * (no inspection items scored AND no chart verdicts set) instead of a
 * misleading "0%" — a real 0% (something was scored and failed) still shows
 * as a real score via ScoreText.
 */
export function ScoreOrDash({
  pct,
  unevaluated,
  className,
  variant,
}: {
  pct: number;
  unevaluated: boolean;
  className?: string;
  variant?: "passOnly" | "failOnly" | "plain";
}) {
  if (unevaluated) {
    return <span className={cn("text-muted-foreground/40", className)}>--</span>;
  }
  return <ScoreText pct={pct} className={className} variant={variant} />;
}

/**
 * Legacy thumbnails for a bare URL list (`photos[]`). New screens should render
 * `media[]` with `MediaThumbs` directly — it knows about video, processing and
 * archived files. This wrapper just adapts an older URL-only source to it.
 */
export function PhotoThumbs({ photos }: { photos: string[] }) {
  if (!photos?.length) return null;
  return <MediaThumbs media={mediaFromPhotos(photos)} />;
}
