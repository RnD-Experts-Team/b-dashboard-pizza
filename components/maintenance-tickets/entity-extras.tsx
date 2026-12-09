"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, Loader2, Lock, MessageSquarePlus, Paperclip, Plus, ClipboardPaste } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  maintenanceTicketsService,
  MaintenanceTicketsError,
} from "@/lib/api/services/maintenance-tickets.service";
import type { TicketNote, TicketAttachment } from "@/types/maintenance-tickets.types";
import { NotesList, type NotePrivacy } from "./notes-list";
import { AttachmentGallery } from "./attachment-gallery";
import { RevisionScopeProvider, useGlobalRevisionScope, useRevisionScope } from "./revisions";

interface EntityNotesAttachmentsProps {
  /** Relative entity path from `entityPaths.*` (no /notes or /attachments suffix). */
  entityPath: string;
  notes?: TicketNote[];
  attachments?: TicketAttachment[];
  /** Called after a successful note/attachment create so the parent can reload. */
  onSuccess: () => void;
  /** Optional: receive the created note (e.g. to update local state without a refetch). */
  onNoteAdded?: (note: TicketNote) => void;
  /** Optional: receive created attachments (e.g. to update local state without a refetch). */
  onAttachmentsAdded?: (attachments: TicketAttachment[]) => void;
  /** Allow typing a free-form note `type` tag (hidden by default). */
  allowNoteType?: boolean;
  /** When false, hides the "Add Note" and "Add File" buttons. Defaults to true. */
  canAdd?: boolean;
  /** When true, content is always shown and the collapse toggle header is hidden. */
  alwaysOpen?: boolean;
  /**
   * Ticket-side notes only: who may lock, and where. With `canLock`, notes get
   * a Lock/Unlock control and the add form a "Private (MOS only)" box.
   */
  privacy?: NotePrivacy;
  className?: string;
}

/**
 * A compact expandable "Notes (n) · Files (n)" block usable on any entity.
 * Lists existing notes + attachments and provides inline add forms backed by
 * the generic `addNote` / `addAttachments` service methods.
 *
 * Supports Ctrl+V paste-to-attach: when the component is focused/hovered and
 * the user pastes a file (e.g. a screenshot), it is pre-filled into the
 * attachment form and the form opens automatically.
 */
export function EntityNotesAttachments({
  entityPath,
  notes = [],
  attachments = [],
  onSuccess,
  onNoteAdded,
  onAttachmentsAdded,
  allowNoteType = false,
  canAdd = true,
  alwaysOpen = false,
  privacy,
  className,
}: EntityNotesAttachmentsProps) {
  const t = useTranslations("maintenanceSystem.tickets.notes");
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<null | "note" | "attachment">(null);
  /** Files staged for upload — accumulates across multiple pastes and file-input picks */
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const total = notes.length + attachments.length;
  const isOpen = alwaysOpen || open;
  // Editing notes / replacing files: the screen's scope (a ticket page), else
  // the global MOS routes where adding is allowed (suppliers, technicians, catalog).
  const outerScope = useRevisionScope();
  const globalScope = useGlobalRevisionScope(onSuccess);
  const revisionScope = outerScope ?? (canAdd ? globalScope : { ...globalScope, canEditAny: false, canReplaceAny: false });

  function handlePaste(e: React.ClipboardEvent) {
    if (!canAdd) return;
    const items = Array.from(e.clipboardData.items);
    const newFiles = items
      .filter((item) => item.kind === "file")
      .map((item, i) => {
        const blob = item.getAsFile();
        if (!blob) return null;
        const ext = blob.type ? blob.type.split("/")[1] ?? "bin" : "bin";
        // Use index suffix so simultaneous pastes don't collide on name
        return new File([blob], `paste-${Date.now()}-${i}.${ext}`, { type: blob.type });
      })
      .filter((f): f is File => f !== null);

    if (newFiles.length === 0) return;
    e.preventDefault();
    // ACCUMULATE — don't replace existing staged files
    setStagedFiles((prev) => [...prev, ...newFiles]);
    setOpen(true);
    setMode("attachment");
  }

  function handleMouseEnter() {
    if (!canAdd) return;
    const active = document.activeElement as HTMLElement | null;
    // Only steal focus if no interactive element is already focused
    const isInteractive = active && (
      active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT" ||
      active.tagName === "BUTTON" ||
      active.isContentEditable
    );
    if (!isInteractive) {
      containerRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <div
      ref={containerRef}
      tabIndex={-1}
      onPaste={handlePaste}
      onMouseEnter={handleMouseEnter}
      className={cn(
        "rounded-md border border-dashed bg-muted/10 outline-none",
        "focus-within:ring-1 focus-within:ring-primary/30 focus-within:ring-dashed transition-shadow",
        className
      )}
    >
      {alwaysOpen ? (
        // Slim, non-clickable header — content always visible below.
        <div className="flex w-full items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground">
          <MessageSquarePlus className="h-3 w-3" />
          <span>{t("notesAndFiles")}</span>
          {total > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-px text-[9px] font-medium">{total}</span>
          )}
          {canAdd && (
            <span className="ms-auto text-[9px] text-muted-foreground/50 flex items-center gap-0.5">
              <ClipboardPaste className="h-2.5 w-2.5" />
              {t("paste")}
            </span>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          title={canAdd ? t("pasteHint") : undefined}
        >
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          <MessageSquarePlus className="h-3 w-3" />
          <span>{t("notesAndFiles")}</span>
          {total > 0 && (
            <span className="rounded-full bg-muted px-1.5 py-px text-[9px] font-medium">{total}</span>
          )}
          {canAdd && (
            <span className="ms-auto text-[9px] text-muted-foreground/50 flex items-center gap-0.5">
              <ClipboardPaste className="h-2.5 w-2.5" />
              {t("paste")}
            </span>
          )}
        </button>
      )}

      {isOpen && (
        <div className="px-2 pb-2 space-y-2">
          <RevisionScopeProvider value={revisionScope}>
            <NotesList notes={notes} privacy={privacy} />
            {attachments.length > 0 && (
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{t("files")}</p>
                <AttachmentGallery attachments={attachments} className="mt-0" />
              </div>
            )}
          </RevisionScopeProvider>

          {mode === null && canAdd && (
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => setMode("note")}>
                <MessageSquarePlus className="me-1 h-3 w-3" /> {t("addNote")}
              </Button>
              <Button variant="outline" size="sm" className="h-6 px-2 text-[11px]" onClick={() => setMode("attachment")}>
                <Paperclip className="me-1 h-3 w-3" /> {t("addFile")}
              </Button>
            </div>
          )}

          {mode === "note" && (
            <AddNoteForm
              entityPath={entityPath}
              allowNoteType={allowNoteType}
              canWritePrivate={privacy?.canLock ?? false}
              onClose={() => setMode(null)}
              onCreated={(note) => { onNoteAdded?.(note); setMode(null); onSuccess(); }}
            />
          )}
          {mode === "attachment" && (
            <AddAttachmentForm
              entityPath={entityPath}
              files={stagedFiles}
              onFilesChange={setStagedFiles}
              onClose={() => { setMode(null); setStagedFiles([]); }}
              onCreated={(atts) => { onAttachmentsAdded?.(atts); setMode(null); setStagedFiles([]); onSuccess(); }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function AddNoteForm({
  entityPath,
  allowNoteType,
  canWritePrivate,
  onClose,
  onCreated,
}: {
  entityPath: string;
  allowNoteType: boolean;
  /** Offer the "Private (MOS only)" box. */
  canWritePrivate: boolean;
  onClose: () => void;
  onCreated: (note: TicketNote) => void;
}) {
  const t = useTranslations("maintenanceSystem.tickets.notes");
  const [body, setBody] = useState("");
  const [type, setType] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!body.trim()) { setError(t("noteRequired")); return; }
    setIsSubmitting(true);
    setError(null);
    try {
      const note = await maintenanceTicketsService.addNote(
        entityPath,
        {
          body: body.trim(),
          ...(allowNoteType && type.trim() ? { type: type.trim() } : {}),
          ...(canWritePrivate && isPrivate ? { is_private: 1 as const } : {}),
        },
        files,
      );
      onCreated(note);
    } catch (err) {
      setError(err instanceof MaintenanceTicketsError ? err.message : t("addNoteFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="rounded-md border bg-background p-2 space-y-2">
      <Textarea
        className="text-sm resize-none min-h-16"
        placeholder={t("notePlaceholder")}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      {allowNoteType && (
        <div className="space-y-1">
          <Label className="text-[10px] text-muted-foreground">{t("tagLabel")}</Label>
          <Input className="h-7 text-xs" placeholder={t("tagPlaceholder")} value={type} onChange={(e) => setType(e.target.value)} />
        </div>
      )}
      <Input type="file" multiple className="h-7 text-xs" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      {canWritePrivate && (
        <label className="flex cursor-pointer items-start gap-2 text-[11px] text-muted-foreground">
          <Checkbox checked={isPrivate} onCheckedChange={(v) => setIsPrivate(v === true)} className="mt-px" />
          <span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <Lock className="h-3 w-3" aria-hidden="true" /> {t("privateLabel")}
            </span>
            <span className="block">{t("privateHelp")}</span>
          </span>
        </label>
      )}
      {error && <p className="text-[11px] text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={onClose} disabled={isSubmitting}>{t("cancel")}</Button>
        <Button size="sm" className="h-6 px-2 text-[11px]" onClick={handleSubmit} disabled={isSubmitting || !body.trim()}>
          {isSubmitting && <Loader2 className="me-1 h-3 w-3 animate-spin" />}{t("save")}
        </Button>
      </div>
    </div>
  );
}

function AddAttachmentForm({
  entityPath,
  files,
  onFilesChange,
  onClose,
  onCreated,
}: {
  entityPath: string;
  /** Controlled list of files staged for upload — lives in parent so pastes accumulate */
  files: File[];
  onFilesChange: (files: File[]) => void;
  onClose: () => void;
  onCreated: (attachments: TicketAttachment[]) => void;
}) {
  const t = useTranslations("maintenanceSystem.tickets.notes");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit() {
    if (files.length === 0) { setError(t("selectFile")); return; }
    setIsSubmitting(true);
    setError(null);
    try {
      const created = await maintenanceTicketsService.addAttachments(entityPath, files);
      onCreated(created);
    } catch (err) {
      setError(err instanceof MaintenanceTicketsError ? err.message : t("uploadFailed"));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    if (picked.length === 0) return;
    // APPEND — don't overwrite pasted files already staged
    onFilesChange([...files, ...picked]);
    // Reset the input so the same file can be picked again if needed
    e.target.value = "";
  }

  function removeFile(index: number) {
    onFilesChange(files.filter((_, i) => i !== index));
  }

  return (
    <div className="rounded-md border bg-background p-2 space-y-2">
      {/* Staged files list */}
      {files.length > 0 && (
        <div className="space-y-1">
          <p className="text-[10px] text-muted-foreground uppercase tracking-wide">
            {t("filesQueued", { count: files.length })}
          </p>
          <ul className="space-y-0.5">
            {files.map((f, i) => (
              <li key={i} className="flex items-center justify-between gap-2 rounded bg-muted/40 px-2 py-0.5 text-[11px]">
                <span className="truncate max-w-[200px]">{f.name}</span>
                <button
                  type="button"
                  onClick={() => removeFile(i)}
                  className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
                  title={t("remove")}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* File picker — APPENDS to queue.
          The input is `hidden` and opened through a ref rather than by wrapping it
          in a <label>. A merely *visually* hidden input is still focusable, and
          clicking a label focuses it: the browser then scrolls it into view, which
          shoves the `overflow-hidden` html/body of the app shell to a position the
          user cannot scroll back from. */}
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="flex items-center gap-1.5 cursor-pointer text-[11px] text-muted-foreground hover:text-foreground transition-colors"
      >
        <Paperclip className="h-3 w-3 shrink-0" />
        <span>{t("addMoreFiles")}</span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={handleFileInputChange}
      />
      {error && <p className="text-[11px] text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" className="h-6 px-2 text-[11px]" onClick={onClose} disabled={isSubmitting}>{t("cancel")}</Button>
        <Button size="sm" className="h-6 px-2 text-[11px]" onClick={handleSubmit} disabled={isSubmitting || files.length === 0}>
          {isSubmitting && <Loader2 className="me-1 h-3 w-3 animate-spin" />}
          <Plus className="me-1 h-3 w-3" />
          {files.length > 0 ? t("uploadCount", { count: files.length }) : t("upload")}
        </Button>
      </div>
    </div>
  );
}
