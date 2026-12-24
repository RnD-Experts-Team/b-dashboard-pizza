"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { debriefText, neededDebriefs, writtenDebriefs } from "@/lib/perfect-day/debrief";
import { TONES } from "@/lib/perfect-day/palette";
import { clockTime } from "@/lib/perfect-day/when";
import { cn } from "@/lib/utils";
import { DebriefForm } from "./debrief-form";

/** The floating panel's Debrief tab: write one, and who wrote today's. */
export function DebriefTab({ store, tasks }: { store: string; tasks: StoreTasks }) {
  const t = useTranslations("perfectDay.debrief");
  const [openId, setOpenId] = useState<number | null>(null);
  const needed = neededDebriefs(tasks.tasks, tasks.date);
  const written = writtenDebriefs(tasks.tasks);
  const enough = needed.total > 0 && needed.done >= needed.total;

  return (
    <div className="space-y-4">
      <DebriefForm key={store} store={store} tasks={tasks} submitLabel={t("save")} onSaved={() => toast.success(t("saved"))} />
      <section className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-foreground">{t("today")}</h4>
          {needed.total > 0 && (
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums", enough ? TONES.done.tag : TONES.due.tag)}>{t("count", needed)}</span>
          )}
        </div>
        {written.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">{t("none")}</p>
        ) : (
          <ul className="divide-y divide-border/60 rounded-lg border border-border/60">
            {written.map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  aria-expanded={openId === task.id}
                  onClick={() => setOpenId(openId === task.id ? null : task.id)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-start text-xs hover:bg-muted/50"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{task.completed_by?.name}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{clockTime(task.completed_at)}</span>
                  <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", openId === task.id && "rotate-180")} aria-hidden="true" />
                </button>
                {openId === task.id && <p className="whitespace-pre-wrap break-words px-3 pb-3 text-xs leading-relaxed text-muted-foreground">{debriefText(task)}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
