"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { matchesPerson } from "@/lib/courses/report-groups";
import type { ReportPersonRow } from "@/types/courses.types";
import { PersonReport } from "./person-report";
import { DueDateText, EnrollmentStatusCell, ProgressCell, SkipsCell } from "./report-cells";

export interface PeopleSelection {
  /** What was clicked, in words: "Not started · Chatterton". */
  title: string;
  people: ReportPersonRow[];
}

const PAGE = 50;

/**
 * The people behind a bar or a slice. Simple on purpose: who, how far, when due.
 * Clicking someone opens THEIR report right here in the same popup (their charts,
 * lessons and the manager's buttons) with a Back button to the list — no new page.
 * The list stays mounted underneath so its scroll position and search are kept.
 * A search box shows from 8 people.
 */
export function ReportPeopleDialog({
  courseId,
  selection,
  onClose,
  onChanged,
}: {
  courseId: number;
  selection: PeopleSelection | null;
  onClose: () => void;
  /** A due date / assignment changed inside the popup: re-read the report behind it. */
  onChanged?: () => void;
}) {
  const t = useTranslations("courses.reports.charts.dialog");
  const [personId, setPersonId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  // Keep the last selection while the dialog fades out, so the title doesn't blank.
  const [kept, setKept] = useState<PeopleSelection | null>(selection);
  useEffect(() => {
    if (selection) {
      setKept(selection);
      setQuery("");
      setLimit(PAGE);
      setPersonId(null);
    }
  }, [selection]);

  const current = selection ?? kept;
  const rows = useMemo(
    () => (current ? [...current.people].filter((r) => matchesPerson(r, query)).sort((a, b) => a.user.name.localeCompare(b.user.name)) : []),
    [current, query],
  );

  return (
    <Dialog open={selection !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className={cn(
          "flex max-h-[85vh] w-[95vw] flex-col gap-0 overflow-hidden p-0",
          // The list is only as tall as its rows (one person = a short popup); a person's
          // own report is long, so it gets the room.
          personId !== null ? "h-[85vh] sm:max-w-4xl" : "sm:max-w-2xl",
        )}
      >
        <DialogHeader className="shrink-0 border-b px-5 py-3 pe-10 text-start">
          <div className="flex items-center gap-2">
            {personId !== null && (
              <Button type="button" variant="ghost" size="sm" className="-ms-2 h-8 gap-1.5 px-2" onClick={() => setPersonId(null)}>
                <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />
                {t("back")}
              </Button>
            )}
            <DialogTitle className="min-w-0 truncate font-heading font-semibold" dir="auto">
              {current?.title}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs">{t("count", { count: current?.people.length ?? 0 })}</DialogDescription>
        </DialogHeader>

        {personId !== null && (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <PersonReport key={personId} courseId={courseId} userId={personId} embedded onChanged={onChanged} onClose={() => setPersonId(null)} />
          </div>
        )}

        <div className={cn("flex min-h-0 flex-1 flex-col", personId !== null && "hidden")}>
        {(current?.people.length ?? 0) > 7 && (
          <div className="relative shrink-0 border-b px-5 py-2">
            <Search className="pointer-events-none absolute start-8 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setLimit(PAGE);
              }}
              placeholder={t("search")}
              aria-label={t("search")}
              className="h-8 ps-8"
            />
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto">
          {rows.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <ul className="divide-y">
              {rows.slice(0, limit).map((row) => (
                <li key={row.enrollment_id}>
                  <button
                    type="button"
                    onClick={() => setPersonId(row.user.id)}
                    className="group flex w-full items-center gap-3 px-5 py-2.5 text-start outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span dir="auto" className="truncate text-sm font-medium">
                          {row.user.name}
                        </span>
                        {(row.skip_attempts > 0 || row.ignored_seconds > 0) && (
                          <SkipsCell skipAttempts={row.skip_attempts} ignoredSeconds={row.ignored_seconds} />
                        )}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground" dir="ltr">
                        {row.user.email}
                        {row.store_code ? ` · ${row.store_code}` : ""}
                      </span>
                    </span>
                    <span className="hidden w-28 shrink-0 sm:block">
                      <ProgressCell percent={row.progress_percent} label={t("progress")} />
                    </span>
                    <span className="flex w-32 shrink-0 flex-col items-end gap-0.5">
                      <EnrollmentStatusCell status={row.status} isOverdue={row.is_overdue} />
                      {row.due_date && (
                        <span className="text-[11px] text-muted-foreground">
                          {t("due")} <DueDateText value={row.due_date} />
                        </span>
                      )}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground group-hover:text-foreground rtl:rotate-180" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {rows.length > limit && (
            <div className="border-t p-3 text-center">
              <Button type="button" variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                {t("showMore", { count: Math.min(PAGE, rows.length - limit) })}
              </Button>
            </div>
          )}
        </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
