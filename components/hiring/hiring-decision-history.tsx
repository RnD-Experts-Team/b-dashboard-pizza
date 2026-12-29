"use client";

import { useLocale, useTranslations } from "next-intl";
import type { HiringDecisionEntry } from "@/lib/hiring/request-progress";

/** Day and time in the user's own time zone; Latin digits in both languages. */
function formatDecisionTime(value: string | null, locale: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Who decided and when. Each part is isolated, or Arabic mixes the name into the date. */
export function DecisionMeta({
  entry,
}: {
  entry: Pick<HiringDecisionEntry, "decidedBy" | "decidedAt">;
}) {
  const locale = useLocale();
  const time = formatDecisionTime(entry.decidedAt, locale);
  if (!entry.decidedBy && !time) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {entry.decidedBy && <bdi>{entry.decidedBy}</bdi>}
      {entry.decidedBy && time && " · "}
      {time && <bdi>{time}</bdi>}
    </p>
  );
}

/** Every decision made on a hiring request, newest first. */
export function HiringDecisionHistory({ entries }: { entries: HiringDecisionEntry[] }) {
  const t = useTranslations("hiringRequests");

  return (
    <ul className="space-y-2">
      {entries.map((entry) => {
        const label =
          entry.kind === "other" ? entry.decision : t(`decisions.${entry.kind}`);

        return (
          <li key={entry.id} className="space-y-2 rounded-lg border p-3">
            <div>
              <p className="font-medium">
                <span className={entry.kind === "other" ? "capitalize" : undefined}>{label}</span>
                {entry.numberHired > 0 && (
                  <span className="ms-1.5 font-normal text-muted-foreground">
                    {t("peopleHired", { count: entry.numberHired })}
                  </span>
                )}
              </p>
              <DecisionMeta entry={entry} />
            </div>

            {entry.employees.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {entry.employees.map((employee) => (
                  <li key={employee.id} className="rounded-md bg-muted px-2 py-1 text-xs">
                    {employee.name}
                  </li>
                ))}
              </ul>
            )}

            {entry.notes && (
              <p dir="auto" className="whitespace-pre-wrap break-words text-sm">
                {entry.notes}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
