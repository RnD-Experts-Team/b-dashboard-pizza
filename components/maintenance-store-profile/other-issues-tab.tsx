"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { LocalTimestamp } from "@/components/maintenance-tickets/local-timestamp";
import type { OtherIssue } from "@/types/maintenance-system";
import { EmptyState } from "./states";

const SHOWN_AT_FIRST = 15;
const DAY = "MMM d, yyyy";

/** Reported issues that no equipment here covers, so what is missing can be seen. */
export function OtherIssuesTab({ issues }: { issues: OtherIssue[] }) {
  const t = useTranslations("maintenanceSystem");
  const [all, setAll] = useState(false);

  if (issues.length === 0) {
    return <EmptyState icon={CheckCircle2}>{t("storeProfile.noOtherIssues")}</EmptyState>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("storeProfile.otherIssuesHelp")}</p>
      <ul className="divide-y rounded-xl border bg-card shadow-sm">
        {(all ? issues : issues.slice(0, SHOWN_AT_FIRST)).map((issue) => (
          <li key={issue.issueId} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="font-medium">{issue.title}</span>
            <span className="text-muted-foreground tabular-nums">
              {t("storeProfile.reportedTimes", { count: issue.count })}
              {issue.lastReportedAt && (
                <>
                  {" · "}
                  {t("storeProfile.lastOn")}{" "}
                  <LocalTimestamp iso={issue.lastReportedAt} pattern={DAY} showZone={false} />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {!all && issues.length > SHOWN_AT_FIRST && (
        <Button variant="outline" size="sm" onClick={() => setAll(true)}>
          {t("common.showAll")}
        </Button>
      )}
    </div>
  );
}
