"use client";

import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StopStatusBadge, TaskStatusBadge, TripStatusBadge } from "@/components/maintenance-trips/trip-badges";
import { sessionDurationParts } from "@/lib/maintenance-trips";
import { formatMinutes } from "@/lib/maintenance/money";
import { formatTimestamp } from "@/lib/utils/date-display";
import type { IssueVisit } from "@/types/maintenance-system";
import { AttachmentGallery } from "../attachment-gallery";
import { LocalTimestamp } from "../local-timestamp";
import { NotesList } from "../notes-list";
import { ReadMoreText } from "../read-more-text";
import { formatDay } from "./format";

const MS_PER_MINUTE = 60_000;
const TIME_PATTERN = "MMM d, h:mm a";

/** Minutes between arrival and leaving, when both are known. */
function minutesOnSite(v: IssueVisit): number | null {
  if (!v.arrivedAt || !v.leftAt) return null;
  const ms = new Date(v.leftAt).getTime() - new Date(v.arrivedAt).getTime();
  return Number.isFinite(ms) && ms >= 0 ? Math.round(ms / MS_PER_MINUTE) : null;
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-[11px] text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

/** One trip to the store: the headline, and everything recorded about it underneath. */
export function VisitCard({ visit: v, defaultOpen, canOpenTrip }: { visit: IssueVisit; defaultOpen: boolean; canOpenTrip: boolean }) {
  const t = useTranslations("maintenanceSystem");
  const locale = useLocale();
  const onSite = minutesOnSite(v);
  const day = v.plannedDate ? formatDay(v.plannedDate) : v.arrivedAt ? formatTimestamp(v.arrivedAt, "MMM d, yyyy") : null;
  const place = v.storeNumber ?? v.storageLocation ?? v.otherStore;

  return (
    <details open={defaultOpen} className="group rounded-md border text-sm">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 p-3 [&::-webkit-details-marker]:hidden">
        {v.technician ? <span className="font-medium">{v.technician.name}</span> : null}
        {day ? <span className="text-xs tabular-nums text-muted-foreground">{day}</span> : null}
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium">{t(`tickets.work.kind.${v.purpose}`)}</span>
        {v.taskStatus === "pending" && v.stopStatus ? <StopStatusBadge status={v.stopStatus} /> : <TaskStatusBadge status={v.taskStatus} />}
        {v.tripStatus === "open" ? <TripStatusBadge status={v.tripStatus} /> : null}
        <ChevronDown className="ms-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>

      <div className="space-y-2 px-3 pb-3 text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          {place ? <span className="text-foreground">{place}</span> : null}
          {v.arrivedAt ? (
            <span>
              {t("tickets.work.arrived")} <LocalTimestamp iso={v.arrivedAt} pattern={TIME_PATTERN} showZone={false} />
            </span>
          ) : null}
          {v.leftAt ? (
            <span>
              {t("tickets.work.left")} <LocalTimestamp iso={v.leftAt} pattern={TIME_PATTERN} showZone={false} />
            </span>
          ) : null}
          {onSite != null ? <span className="tabular-nums">{t("tickets.work.onSite", { time: formatMinutes(onSite) })}</span> : null}
          {v.doneAt ? (
            <span>
              {t("tickets.work.doneAt")} <LocalTimestamp iso={v.doneAt} pattern={TIME_PATTERN} showZone={false} />
            </span>
          ) : null}
          {canOpenTrip ? (
            <Button asChild variant="ghost" size="sm" className="ms-auto h-7 text-foreground">
              <Link href={`/${locale}/dashboard/maintenance-trips?trip=${v.tripId}`}>{t("tickets.work.openTrip")}</Link>
            </Button>
          ) : null}
        </div>

        {v.notDoneReason ? <p>{t("tickets.work.notDoneReason", { reason: v.notDoneReason })}</p> : null}
        {v.stopNotDoneReason && v.stopNotDoneReason !== v.notDoneReason ? (
          <p>{t("tickets.work.stopNotDoneReason", { reason: v.stopNotDoneReason })}</p>
        ) : null}

        {v.sessions.length ? (
          <Part title={t("tickets.work.clockedTime")}>
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {v.sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <span className="tabular-nums">
                    <LocalTimestamp iso={s.clockIn} pattern={TIME_PATTERN} showZone={false} />
                    {" → "}
                    {s.clockOut ? <LocalTimestamp iso={s.clockOut} pattern={TIME_PATTERN} showZone={false} /> : t("trips.drawer.stillOn")}
                  </span>
                  {sessionDurationParts(s.durations)
                    .filter((p) => p.key === "paid" || p.minutes)
                    .map((p) => (
                      <span key={p.key} className="text-muted-foreground">
                        {t(`trips.durations.${p.key}`)}{" "}
                        <span className={cn("tabular-nums text-foreground", p.key === "paid" && "font-semibold")}>{p.text}</span>
                      </span>
                    ))}
                </li>
              ))}
            </ul>
          </Part>
        ) : null}

        {v.instructions ? (
          <Part title={t("tickets.work.instructions")}>
            <ReadMoreText text={v.instructions} title={t("tickets.work.instructions")} size="short" />
          </Part>
        ) : null}

        {v.tripNotes?.length ? (
          <Part title={t("tickets.work.tripNotes")}>
            <NotesList notes={v.tripNotes} className="max-h-60 overflow-y-auto" />
          </Part>
        ) : null}
        {v.notes?.length ? (
          <Part title={t("tickets.work.stopNotes")}>
            <NotesList notes={v.notes} className="max-h-60 overflow-y-auto" />
          </Part>
        ) : null}

        {v.attachments?.length ? <AttachmentGallery attachments={v.attachments} /> : null}
      </div>
    </details>
  );
}
