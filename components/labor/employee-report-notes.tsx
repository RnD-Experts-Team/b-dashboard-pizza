"use client";

import { useState } from "react";
import { MessageSquareText } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { V1Empty } from "@/components/dashboard-v1/v1-ui";
import { RatingStars } from "@/components/shared/rating-stars";
import type { RatingNote } from "@/types/ratings.types";
import { LaborCard } from "./labor-chart";

/** Notes listed before "Show all". */
const PREVIEW_COUNT = 8;

function formatDay(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function NoteRow({ note }: { note: RatingNote }) {
  const t = useTranslations("shiftRatings");

  return (
    <li className="space-y-0.5 border-b border-border/40 py-1.5 last:border-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="min-w-0 truncate text-[11px] font-medium">{note.name}</span>
        {note.kind === "employee_note" ? (
          <Badge variant="outline" className="h-4 shrink-0 px-1 text-[9px]">
            {t("employeeNote")}
          </Badge>
        ) : (
          <RatingStars value={note.rating} size="sm" />
        )}
        <span className="ms-auto shrink-0 text-[10px] tabular-nums text-muted-foreground">{formatDay(note.at)}</span>
      </div>
      {note.note && <p className="whitespace-pre-wrap break-words text-[11px]">{note.note}</p>}
      {note.by && <p className="text-[10px] text-muted-foreground">{t("by", { name: note.by })}</p>}
    </li>
  );
}

/** The week's ratings and notes about employees, newest first. */
export function EmployeeReportNotes({ notes }: { notes: RatingNote[] }) {
  const t = useTranslations("shiftRatings.labor.notes");
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? notes : notes.slice(0, PREVIEW_COUNT);

  return (
    <LaborCard title={t("title")} icon={MessageSquareText}>
      {notes.length === 0 ? (
        <V1Empty icon={MessageSquareText}>{t("empty")}</V1Empty>
      ) : (
        <>
          <ul>
            {visible.map((note, index) => (
              <NoteRow key={`${note.employee_id}-${note.at}-${index}`} note={note} />
            ))}
          </ul>
          {notes.length > PREVIEW_COUNT && (
            <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowAll((open) => !open)}>
              {showAll ? t("showFewer") : t("showAll", { count: notes.length - PREVIEW_COUNT })}
            </Button>
          )}
        </>
      )}
    </LaborCard>
  );
}
