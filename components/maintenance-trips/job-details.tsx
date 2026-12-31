"use client";

import type { ReactNode } from "react";
import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { AttachmentGallery } from "@/components/maintenance-tickets/attachment-gallery";
import { cn } from "@/lib/utils";
import { formatTimestamp } from "@/lib/utils/date-display";
import type { TripStopIssue } from "@/types/maintenance-system";

/**
 * What the ticket says about one job on a trip: the problem, who to ask for,
 * when he is expected, what was found and answered before, notes and photos.
 * Small in the office's trip drawer, `big` on the technician's page. Only what
 * is there is shown.
 */
export function JobDetails({ issue, big = false }: { issue: TripStopIssue; big?: boolean }) {
  const t = useTranslations("maintenanceSystem");
  const d = issue.details;
  if (!d) return null;

  const clock = (time: string | null) => (time ? formatTimestamp(`2000-01-01T${time}`, "h:mm a") : null);
  const time = [clock(d.bookedTime), clock(d.bookedTimeTo)].filter(Boolean).join(" – ");
  const facts = [
    time && { label: t("jobDetails.time"), value: time },
    d.impact && { label: t("jobDetails.impact"), value: d.impact.label },
    d.targetCompletionAt && { label: t("jobDetails.finishBy"), value: formatTimestamp(d.targetCompletionAt, "MMM d") },
    { label: t("jobDetails.reported"), value: formatTimestamp(d.reportedAt, "MMM d") },
  ].filter((f): f is { label: string; value: string } => Boolean(f));

  return (
    <div className={cn(big ? "space-y-3 text-base" : "mt-1.5 space-y-2 text-xs")}>
      {issue.description && <p className="whitespace-pre-line">{issue.description}</p>}

      <dl className={cn("flex flex-wrap gap-y-1", big ? "gap-x-5" : "gap-x-3")}>
        {facts.map((f) => (
          <div key={f.label} className="flex items-baseline gap-1.5">
            <dt className="text-muted-foreground">{f.label}</dt>
            <dd className="font-medium tabular-nums">{f.value}</dd>
          </div>
        ))}
      </dl>

      {(d.contactName || d.contactPhone) && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-muted-foreground">{t("jobDetails.askFor")}</span>
          {d.contactName && <span className="font-medium">{d.contactName}</span>}
          {d.contactPhone && (
            <a
              href={`tel:${d.contactPhone}`}
              className={cn("inline-flex items-center gap-1.5 font-medium text-primary underline-offset-2 hover:underline", big && "min-h-12")}
            >
              <Phone className={big ? "size-5" : "size-3"} aria-hidden="true" />
              <span dir="ltr">{d.contactPhone}</span>
            </a>
          )}
        </p>
      )}

      {d.nextAction && <Block title={t("jobDetails.nextAction")}>{d.nextAction}</Block>}

      {d.inspections.map((i) => (
        <Block key={i.id} title={i.technician ? t("jobDetails.foundBy", { name: i.technician }) : t("jobDetails.found")}>
          {i.findings}
          {i.recommendedRepair && <Line label={t("jobDetails.repair")} text={i.recommendedRepair} />}
          {i.partsNeeded && <Line label={t("jobDetails.partsNeeded")} text={i.partsNeeded} />}
          <AttachmentGallery attachments={i.attachments ?? []} />
        </Block>
      ))}

      {d.answers.map((a) => (
        <Block key={a.id} title={a.question}>
          {a.answer}
          {a.answeredByName && <span className="text-muted-foreground"> · {a.answeredByName}</span>}
          <AttachmentGallery attachments={a.attachments ?? []} />
        </Block>
      ))}

      {d.workPerformed && <Block title={t("jobDetails.workPerformed")}>{d.workPerformed}</Block>}

      {!!d.notes?.length && (
        <Block title={t("common.notes")}>
          {d.notes.map((n) => (
            <span key={n.id} className="block">
              {n.body}
              <AttachmentGallery attachments={n.attachments ?? []} />
            </span>
          ))}
        </Block>
      )}

      <AttachmentGallery attachments={d.attachments ?? []} />
    </div>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-s-2 ps-2.5">
      <p className="font-medium text-muted-foreground">{title}</p>
      <div className="whitespace-pre-line">{children}</div>
    </div>
  );
}

function Line({ label, text }: { label: string; text: string }) {
  return (
    <span className="block">
      <span className="text-muted-foreground">{label}</span> {text}
    </span>
  );
}
