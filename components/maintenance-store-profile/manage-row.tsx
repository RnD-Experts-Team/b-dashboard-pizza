"use client";

import { useState, type ReactNode } from "react";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getTicketsFieldErrors } from "@/lib/api/maintenance-tickets-errors";
import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { tidyName } from "@/lib/maintenance/names";
import { ConfirmDialog } from "./states";

export interface DeleteAction {
  /** What deleting it does. */
  body: string;
  /** Why it cannot be deleted now: said instead of asking. */
  blocked?: string | null;
  run: () => Promise<unknown>;
}

function useErrorText() {
  const t = useTranslations("maintenanceSystem.common");
  return (err: unknown) =>
    Object.values(getTicketsFieldErrors(err))[0] ?? (err instanceof MaintenanceTicketsError ? err.message : t("saveError"));
}

/** Edit and delete of one row, with the question before a delete. */
export function RowActions({ name, onEdit, remove }: { name: string; onEdit?: () => void; remove?: DeleteAction }) {
  const t = useTranslations("maintenanceSystem");
  const errorText = useErrorText();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (!remove) return;
    setBusy(true);
    try {
      await remove.run();
      toast.success(t("storeProfile.deleted", { name }));
      setAsking(false);
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 gap-1">
      {onEdit && (
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} aria-label={t("storeProfile.editTitle", { name })}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      )}
      {remove && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-destructive"
          onClick={() => (remove.blocked ? toast.error(remove.blocked) : setAsking(true))}
          aria-label={t("storeProfile.deleteNamed", { name })}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      )}
      {remove && (
        <ConfirmDialog
          open={asking}
          title={t("storeProfile.deleteTitle", { name })}
          body={remove.body}
          confirmLabel={t("common.delete")}
          destructive
          busy={busy}
          onConfirm={() => void confirm()}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  );
}

/** One name typed in place, to add or to rename. */
export function NameForm({
  label,
  initial = "",
  takenBy,
  onSave,
  onClose,
}: {
  label: string;
  initial?: string;
  /** The message when another row has this name. */
  takenBy: (name: string) => string | null;
  onSave: (name: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const t = useTranslations("maintenanceSystem");
  const errorText = useErrorText();
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = tidyName(name);
    const problem = clean ? takenBy(clean) : t("storeProfile.nameRequired");
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      await onSave(clean);
      toast.success(t("common.saved"));
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="w-full space-y-1" noValidate>
      <div className="flex flex-wrap gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={label}
          placeholder={label}
          aria-invalid={Boolean(error)}
          autoComplete="off"
          autoFocus
          className="h-8 min-w-40 flex-1"
        />
        <Button type="submit" size="sm" disabled={busy}>
          {busy && <Loader2 className="me-1.5 h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {t("common.save")}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose} disabled={busy}>{t("common.cancel")}</Button>
      </div>
      {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
    </form>
  );
}

/** A name with its actions; renaming happens in its place. */
export function NameRow({
  name,
  label,
  children,
  takenBy,
  onRename,
  remove,
}: {
  name: string;
  label: string;
  /** How the name is shown. */
  children: ReactNode;
  takenBy: (name: string) => string | null;
  onRename?: (name: string) => Promise<unknown>;
  remove?: DeleteAction;
}) {
  const [editing, setEditing] = useState(false);
  if (editing && onRename) {
    return <NameForm label={label} initial={name} takenBy={takenBy} onSave={onRename} onClose={() => setEditing(false)} />;
  }
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">{children}</div>
      <RowActions name={name} onEdit={onRename && (() => setEditing(true))} remove={remove} />
    </div>
  );
}
