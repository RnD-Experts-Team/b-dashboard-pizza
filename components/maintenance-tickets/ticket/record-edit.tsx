"use client";

import { createContext, useContext, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RevisionInfo } from "@/types/maintenance-system";
import type { EditKind, EditTarget } from "./dialogs/edit-record-dialog";

/**
 * Who may edit which of the issue's records, and how to open the form. The
 * ticket page provides it (from the pizzasys rules); the tabs only place an
 * Edit button next to each record. Without a provider nothing is editable.
 */
export interface RecordEditScope {
  can: (kind: EditKind) => boolean;
  open: (target: EditTarget) => void;
  /** Reload the issue after an edit that is not a workflow step (a purchase). */
  refresh: () => void;
}

const RecordEditContext = createContext<RecordEditScope | null>(null);

export function RecordEditProvider({ value, children }: { value: RecordEditScope; children: ReactNode }) {
  return <RecordEditContext.Provider value={value}>{children}</RecordEditContext.Provider>;
}

/** The scope the ticket page set, or null outside it. */
export function useRecordEditScope(): RecordEditScope | null {
  return useContext(RecordEditContext);
}

/** A record that can still be edited: not replaced, and (a booking) not ended. */
function editable(target: EditTarget): boolean {
  if (target.record.mistaken) return false;
  return !(target.kind === "schedule" && target.record.endedAt);
}

/** A small "Edit" button for one record, when this person may edit it. */
export function EditRecordButton({ target, className }: { target: EditTarget; className?: string }) {
  const t = useTranslations("maintenanceSystem.tickets.edit");
  const scope = useContext(RecordEditContext);
  if (!scope || !scope.can(target.kind) || !editable(target)) return null;
  return (
    <button
      type="button"
      onClick={() => scope.open(target)}
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        className,
      )}
      aria-label={t(`titles.${target.kind}`)}
    >
      <Pencil className="h-3 w-3" aria-hidden="true" />
      {t("button")}
    </button>
  );
}

/** "Edited by Dana" on a version that replaced another. */
export function EditedByNote({ record, className }: { record: RevisionInfo; className?: string }) {
  const t = useTranslations("maintenanceSystem.tickets.edit");
  if (record.revisionOfId == null) return null;
  return (
    <span className={cn("text-[11px] text-muted-foreground", className)}>
      {record.editedBy ? t("editedBy", { name: record.editedBy.name }) : t("edited")}
    </span>
  );
}
