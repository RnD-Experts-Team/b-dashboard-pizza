"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Loader2, Lock, LockOpen, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatTimestamp } from "@/lib/utils/date-display";
import {
  maintenanceTicketsService,
  MaintenanceTicketsError,
} from "@/lib/api/services/maintenance-tickets.service";
import type { TicketNote } from "@/types/maintenance-tickets.types";
import { AttachmentGallery } from "./attachment-gallery";
import { ReadMoreText } from "./read-more-text";
import { NoteEditButton, NoteRevisionInfo } from "./revisions";

/**
 * Who may lock notes, and where. Only ticket-side notes can be private, so this
 * is only ever passed on the ticket page.
 */
export interface NotePrivacy {
  /** Holds the private-notes permission at this ticket's store. */
  canLock: boolean;
  /** Null for a ticket at no store (storage, a place written in words). */
  storeNumber: string | null;
  ticketId: number;
  /** Reload after a lock or unlock, so every list shows the change. */
  onChanged: () => void;
}

/** Renders a stack of note cards (type badge, author, timestamp, body, files). */
export function NotesList({
  notes,
  privacy,
  className,
}: {
  notes: TicketNote[];
  privacy?: NotePrivacy;
  className?: string;
}) {
  const t = useTranslations("maintenanceSystem.tickets.notes");
  const tCommon = useTranslations("maintenanceSystem.common");
  if (!notes || notes.length === 0) return null;
  return (
    <div className={cn("space-y-1.5", className)}>
      {notes.map((note) => (
        <div
          key={note.id}
          className={cn(
            "rounded border px-2 py-1.5 space-y-1",
            note.isPrivate ? "border-dashed border-amber-500/50 bg-amber-500/5 dark:border-amber-400/40" : "bg-background",
          )}
        >
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            {note.isPrivate && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                title={note.locker ? t("lockedBy", { name: note.locker.name }) : undefined}
              >
                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                {t("privateBadge")}
              </span>
            )}
            {note.typeLabel && (
              <span className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-medium text-primary">
                {note.typeLabel}
              </span>
            )}
            {note.creator?.name && (
              <span className="flex items-center gap-1">
                <User className="h-2.5 w-2.5" />
                {note.creator.name}
              </span>
            )}
            <span>{formatTimestamp(note.createdAt)}</span>
            <span className="ms-auto inline-flex items-center gap-1.5">
              <NoteEditButton note={note} />
              {privacy?.canLock && <LockToggle note={note} privacy={privacy} />}
            </span>
          </div>
          {note.body && (
            <ReadMoreText
              text={note.body}
              title={note.typeLabel ?? tCommon("note")}
              meta={[note.creator?.name, formatTimestamp(note.createdAt)].filter(Boolean).join(" · ")}
              attachments={note.attachments}
              className="text-xs text-foreground"
            />
          )}
          <NoteRevisionInfo note={note} />
          <AttachmentGallery attachments={note.attachments} />
        </div>
      ))}
    </div>
  );
}

/**
 * Lock a note so only the MOS sees it, or unlock it for everyone. Changing a
 * note's audience is logged on the ticket.
 */
function LockToggle({ note, privacy }: { note: TicketNote; privacy: NotePrivacy }) {
  const t = useTranslations("maintenanceSystem.tickets.notes");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = note.isPrivate ? LockOpen : Lock;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await maintenanceTicketsService.setNotePrivacy(privacy.storeNumber, privacy.ticketId, note.id, !note.isPrivate);
      privacy.onChanged();
    } catch (err) {
      setError(err instanceof MaintenanceTicketsError ? err.message : t("privacyFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      {error && <span className="text-destructive">{error}</span>}
      <button
        type="button"
        onClick={() => void toggle()}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        title={note.isPrivate ? t("unlockHint") : t("lockHint")}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Icon className="h-3 w-3" aria-hidden="true" />}
        {note.isPrivate ? t("unlock") : t("lock")}
      </button>
    </span>
  );
}
