"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileUp, History, Loader2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { formatTimestamp } from "@/lib/utils/date-display";
import { useAuthStore } from "@/lib/auth/auth.store";
import { MaintenanceTicketsError, maintenanceTicketsService } from "@/lib/api/services/maintenance-tickets.service";
import type { TicketAttachment, TicketNote } from "@/types/maintenance-tickets.types";

/**
 * Editing notes and replacing files (docs/MAINTENANCE.md §7). The server never
 * changes a note or file in place: the old version is kept as history and a
 * new one takes its place, naming who edited it.
 *
 * A screen that allows it wraps its content in <RevisionScopeProvider>; the
 * shared NotesList, AttachmentGallery and Activity timeline then offer Edit /
 * Replace and show earlier versions. Without a provider they stay read-only.
 */
export interface RevisionScope {
  /** `/[stores/{store}/]tickets/{id}` on a ticket page (whoever may add notes there), else null. */
  ticketPath: string | null;
  /** POST [stores/{store}/]tickets/{ticket}/notes/{note}/edit at this ticket. */
  canEditOnTicket: boolean;
  /** POST notes/{note}/edit (the MOS, any note, private ones too). */
  canEditAny: boolean;
  /** POST [stores/{store}/]tickets/{ticket}/attachments/{attachment}/edit at this ticket. */
  canReplaceOnTicket: boolean;
  /** POST attachments/{attachment}/edit (the MOS, any file). */
  canReplaceAny: boolean;
  /** Reload after an edit, so every list shows the new version. */
  onChanged: () => void;
}

const RevisionScopeContext = createContext<RevisionScope | null>(null);

export function RevisionScopeProvider({ value, children }: { value: RevisionScope; children: ReactNode }) {
  return <RevisionScopeContext.Provider value={value}>{children}</RevisionScopeContext.Provider>;
}

/** The scope a surrounding screen set, or null. */
export function useRevisionScope(): RevisionScope | null {
  return useContext(RevisionScopeContext);
}

/** A screen outside tickets (a trip, a payment): only the global MOS routes apply. */
export function useGlobalRevisionScope(onChanged: () => void): RevisionScope {
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  return {
    ticketPath: null,
    canEditOnTicket: false,
    canEditAny: canAccessRoute({ service: "Maintenance", method: "POST", path: "/notes/*/edit" }),
    canReplaceOnTicket: false,
    canReplaceAny: canAccessRoute({ service: "Maintenance", method: "POST", path: "/attachments/*/edit" }),
    onChanged,
  };
}

/**
 * Where a note's edit goes: null = the global MOS route, a ticket path, or
 * undefined when this person may not edit it. A private note is the MOS's.
 */
function noteRoute(scope: RevisionScope | null, note: TicketNote): string | null | undefined {
  if (!scope) return undefined;
  if (scope.canEditAny) return null;
  if (scope.ticketPath && scope.canEditOnTicket && !note.isPrivate) return scope.ticketPath;
  return undefined;
}

function fileRoute(scope: RevisionScope | null): string | null | undefined {
  if (!scope) return undefined;
  if (scope.canReplaceAny) return null;
  if (scope.ticketPath && scope.canReplaceOnTicket) return scope.ticketPath;
  return undefined;
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof MaintenanceTicketsError ? err.message : fallback;
}

/* ── Notes ───────────────────────────────────────────────────────────────── */

/** A small pencil that opens the edit dialog, when this note may be edited here. */
export function NoteEditButton({ note, className }: { note: TicketNote; className?: string }) {
  const t = useTranslations("maintenanceSystem.revisions");
  const scope = useContext(RevisionScopeContext);
  const [open, setOpen] = useState(false);
  const route = noteRoute(scope, note);
  if (route === undefined || !scope) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          className,
        )}
        aria-label={t("editNote")}
      >
        <Pencil className="h-3 w-3" aria-hidden="true" />
        {t("edit")}
      </button>
      {open && <NoteEditDialog note={note} route={route} onChanged={scope.onChanged} onClose={() => setOpen(false)} />}
    </>
  );
}

function NoteEditDialog({
  note,
  route,
  onChanged,
  onClose,
}: {
  note: TicketNote;
  route: string | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("maintenanceSystem.revisions");
  const tCommon = useTranslations("maintenanceSystem.common");
  const [body, setBody] = useState(note.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const unchanged = body.trim() === note.body.trim();

  async function save() {
    if (!body.trim() || unchanged) return;
    setBusy(true);
    setError(null);
    try {
      await maintenanceTicketsService.editNote(route, note.id, body);
      toast.success(t("noteSaved"));
      onChanged();
      onClose();
    } catch (err) {
      setError(errorText(err, t("failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading font-semibold">{t("editNote")}</DialogTitle>
          <DialogDescription>{t("editNoteHelp")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} autoFocus aria-label={t("editNote")} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
              {tCommon("cancel")}
            </Button>
            <Button type="submit" disabled={busy || unchanged || !body.trim()}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "Edited by Dana · Dec 8" and, on demand, what the note said before. */
export function NoteRevisionInfo({ note }: { note: TicketNote }) {
  const t = useTranslations("maintenanceSystem.revisions");
  const [open, setOpen] = useState(false);
  const history = note.history ?? [];
  if (!note.editedBy && !history.length) return null;
  return (
    <div className="space-y-1 text-[10px] text-muted-foreground">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span>
          {note.editedBy
            ? t("editedBy", { name: note.editedBy.name, when: note.editedAt ? formatTimestamp(note.editedAt) : "" })
            : t("edited")}
        </span>
        {history.length > 0 && (
          <button type="button" className="inline-flex items-center gap-1 underline-offset-2 hover:underline" onClick={() => setOpen((v) => !v)}>
            <History className="h-2.5 w-2.5" aria-hidden="true" />
            {open ? t("hideEarlier") : t("earlier", { count: history.length })}
          </button>
        )}
      </div>
      {open && (
        <ol className="space-y-1 border-s ps-2">
          {history.map((v) => (
            <li key={v.id}>
              <p className="whitespace-pre-wrap text-[11px] text-muted-foreground line-through decoration-muted-foreground/40">{v.body}</p>
              <p>{t("versionMeta", { name: v.writtenBy?.name ?? "—", when: formatTimestamp(v.replacedAt) })}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/* ── Files ───────────────────────────────────────────────────────────────── */

/** A tiny "replace" button beside a file, when files may be replaced here. */
export function AttachmentReplaceButton({ attachment }: { attachment: TicketAttachment }) {
  const t = useTranslations("maintenanceSystem.revisions");
  const scope = useContext(RevisionScopeContext);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const route = fileRoute(scope);
  if (route === undefined || !scope) return null;

  async function replace(file: File) {
    setBusy(true);
    try {
      await maintenanceTicketsService.replaceAttachment(route ?? null, attachment.id, file);
      toast.success(t("fileReplaced"));
      scope?.onChanged();
    } catch (err) {
      toast.error(errorText(err, t("failed")));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        title={t("replaceFile", { name: attachment.fileName })}
        aria-label={t("replaceFile", { name: attachment.fileName })}
      >
        {busy ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <FileUp className="h-3 w-3" aria-hidden="true" />}
      </button>
      <input
        ref={input}
        type="file"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void replace(file);
        }}
      />
    </>
  );
}

/** "Replaced by Dana" and the files this one replaced, each still openable. */
export function AttachmentRevisionInfo({ attachment }: { attachment: TicketAttachment }) {
  const t = useTranslations("maintenanceSystem.revisions");
  const history = attachment.history ?? [];
  if (!history.length) return null;
  return (
    <details className="text-[10px] text-muted-foreground">
      <summary className="cursor-pointer list-none underline-offset-2 hover:underline">
        {attachment.editedBy ? t("replacedBy", { name: attachment.editedBy.name }) : t("replaced")}
      </summary>
      <ol className="mt-0.5 space-y-0.5 border-s ps-2">
        {history.map((v) => (
          <li key={v.id}>
            <a href={v.url} target="_blank" rel="noopener noreferrer" className="line-through decoration-muted-foreground/40 hover:text-foreground">
              {v.fileName}
            </a>{" "}
            · {t("versionMeta", { name: v.uploadedBy?.name ?? "—", when: formatTimestamp(v.replacedAt) })}
          </li>
        ))}
      </ol>
    </details>
  );
}
