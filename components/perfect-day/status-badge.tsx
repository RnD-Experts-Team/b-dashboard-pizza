"use client";

import { useTranslations } from "next-intl";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import { cn } from "@/lib/utils";
import type { DisplayStatus } from "@/types/perfect-day.types";
import { toneOf } from "@/lib/perfect-day/palette";

/** The status colours of lib/perfect-day/palette.ts, text only: soon sky, due amber, late and missed rose, done emerald, waiting violet. */
const TONE = (status: DisplayStatus): string => toneOf(status).text;

export function StatusIcon({ status, className }: { status: DisplayStatus; className?: string }) {
  const Icon = STATUS_ICON[status];
  return (
    <Icon
      aria-hidden="true"
      className={cn("size-4 shrink-0", TONE(status), className)}
    />
  );
}

/** Small text label of the status, tinted for soon / due / late. */
export function StatusLabel({ status, className }: { status: DisplayStatus; className?: string }) {
  const t = useTranslations("perfectDay.status");
  return <span className={cn("text-[11px] font-medium", TONE(status), className)}>{t(status)}</span>;
}

export const statusTone = (status: DisplayStatus): string => TONE(status);
