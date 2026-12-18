"use client";

import { useTranslations } from "next-intl";
import { STATUS_ICON } from "@/lib/perfect-day/icons";
import { TONES } from "@/lib/perfect-day/palette";
import { tallySlots } from "@/lib/perfect-day/slots";
import { displayStatus } from "@/lib/perfect-day/status";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import type { DisplayStatus, TaskInstance } from "@/types/perfect-day.types";

/** One look per slot: done soft emerald, overdue rose (it stays so), the one due now outlined amber, to come grey. */
const BLOCK: Record<DisplayStatus, string> = {
  done: "bg-emerald-500/55 dark:bg-emerald-400/50",
  late: TONES.late.fill,
  missed: TONES.late.fill,
  due: cn(TONES.due.tint, "ring-[1.5px] ring-inset ring-amber-500 dark:ring-amber-400"),
  soon: cn(TONES.next.tint, "ring-1 ring-inset ring-sky-500/60 dark:ring-sky-400/60"),
  open: "bg-muted-foreground/25",
  upcoming: "bg-muted",
  skipped: "bg-muted-foreground/40",
  cancelled: "bg-muted",
  waiting_approval: TONES.approve.fill,
  rejected: "bg-muted-foreground/40",
};
/** How many time labels sit under the full strip (first, last and evenly between). */
const TICKS = 5;

interface SlotStripProps {
  slots: TaskInstance[];
  nowMs: number;
  /** The slot open now (outlined); null in the list row. */
  currentId?: number | null;
  /** Opens a slot; left out in the list row (the row itself opens). */
  onOpen?: (id: number) => void;
  /** The list row's thin strip, without labels. */
  compact?: boolean;
}

/** The day of a 30-minute check: one block per slot. A missed slot stays red whatever a later one does. */
export function SlotStrip({ slots, nowMs, currentId = null, onOpen, compact = false }: SlotStripProps) {
  const t = useTranslations("perfectDay.slots");
  const tStatus = useTranslations("perfectDay.status");
  if (slots.length === 0) return null;
  const tally = tallySlots(slots, nowMs, clockTime);

  const blocks = slots.map((slot) => {
    const status = displayStatus(slot, nowMs);
    const label = `${clockTime(slot.due_at)} · ${tStatus(status)}`;
    const look = cn("block min-w-0 flex-1 rounded-[3px]", compact ? "h-1.5" : "h-4", BLOCK[status], slot.id === currentId && "outline-2 outline-offset-1 outline-foreground/70");
    return onOpen ? (
      <button key={slot.id} type="button" title={label} aria-label={label} aria-current={slot.id === currentId ? "true" : undefined} onClick={() => onOpen(slot.id)} className={cn(look, "transition-opacity hover:opacity-80")} />
    ) : (
      <span key={slot.id} title={label} className={look} />
    );
  });

  if (compact) return <span aria-hidden="true" className="mt-1 flex max-w-56 gap-px">{blocks}</span>;

  const step = Math.max(1, Math.floor((slots.length - 1) / (TICKS - 1)));
  const ticks = slots.filter((_, index) => index % step === 0).slice(0, TICKS);
  const LateIcon = STATUS_ICON.late;
  return (
    <section aria-label={t("title")} className="space-y-1.5 rounded-xl border border-border bg-card p-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{t("title")}</h4>
        <span className="text-[11px] tabular-nums text-muted-foreground">{t("doneOf", { done: tally.done, total: tally.total })}</span>
      </div>
      <div role="group" aria-label={t("title")} className="flex gap-0.5">
        {blocks}
      </div>
      <div className="flex justify-between text-[9.5px] tabular-nums text-muted-foreground">
        {ticks.map((slot) => (
          <span key={slot.id}>{clockTime(slot.due_at)}</span>
        ))}
      </div>
      {tally.overdue > 0 && (
        <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {tally.overdueAt.map((time) => (
            <span key={time} className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-px font-medium", TONES.late.tag)}>
              <LateIcon className="size-3" aria-hidden="true" />
              {time}
            </span>
          ))}
          <span>{t("staysOverdue")}</span>
        </p>
      )}
    </section>
  );
}
