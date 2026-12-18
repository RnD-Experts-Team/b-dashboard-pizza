"use client";

import { ArrowUpRight, Flag, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { TONES, type Tone } from "@/lib/perfect-day/palette";
import { cn } from "@/lib/utils";
import type { ExceptionInfo, ExceptionState } from "@/types/perfect-day.types";

const STATE_TONE: Record<ExceptionState, Tone> = { open: "due", following_up: "due", resolved: "done", cancelled: "quiet" };

const numberText = (value: number | string | null): string | null => (value === null || value === "" ? null : String(value));

/**
 * What a "Resolve the exception" task is about, under its header: the step that raised it,
 * the rows flagged there now, who owns it and where it stands, and a way back to that task.
 */
export function ExceptionSource({ exception, onOpenTask }: { exception: ExceptionInfo; onOpenTask: (id: number) => void }) {
  const t = useTranslations("perfectDay.exception");
  const tone = TONES[STATE_TONE[exception.state]];
  return (
    <section aria-label={t("from")} className={cn("space-y-2 rounded-xl border border-s-2 bg-card p-2.5", TONES.due.frame, TONES.due.accent)}>
      <div className="flex flex-wrap items-center gap-2">
        <Flag className={cn("size-3.5 shrink-0", TONES.due.text)} aria-hidden="true" />
        <span className="min-w-0 flex-1 text-[11px] text-muted-foreground">
          {t("from")} <b className="font-semibold text-foreground">{exception.step_title}</b>
        </span>
        <span className={cn("rounded-md px-1.5 py-px text-[11px] font-medium", tone.tag)}>{t(`state.${exception.state}`)}</span>
      </div>
      {exception.rows.length > 0 && (
        <ul className="divide-y divide-border/60 rounded-lg bg-muted/40">
          {exception.rows.map((row) => {
            const numbers = [numberText(row.value), numberText(row.second_value)].filter(Boolean).join(" → ");
            return (
              <li key={row.id} className="flex flex-wrap items-baseline gap-x-2 px-2 py-1.5 text-xs">
                <span className="font-medium">{row.label}</span>
                {numbers && <span className="tabular-nums text-muted-foreground">{numbers}</span>}
                {row.note && <span className="min-w-0 basis-full text-[11px] text-muted-foreground">{row.note}</span>}
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <UserRound className="size-3" aria-hidden="true" />
          {exception.owner ? t("owner", { name: exception.owner.name }) : t("noOwner")}
        </span>
        <button type="button" onClick={() => onOpenTask(exception.instance_id)} className="ms-auto inline-flex items-center gap-1 hover:text-foreground">
          {t("openSource")}
          <ArrowUpRight className="size-3 rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
