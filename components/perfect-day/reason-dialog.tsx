"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

/** The words of one use of the dialog (Skip, Reject): the caller translates them. */
export interface ReasonCopy {
  title: string;
  description: string;
  /** The field's accessible name. */
  reason: string;
  placeholder: string;
  cancel: string;
  confirm: string;
  /** Shown when the confirm call fails without a message. */
  failed: string;
  /** Shown while the reason is shorter than `minLength`. */
  tooShort?: string;
  /** Shown while the reason is longer than `maxLength`. */
  tooLong?: string;
}

interface ReasonDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  copy: ReasonCopy;
  /** Shortest reason accepted, in characters (after trimming). */
  minLength?: number;
  /** Longest reason accepted, in characters. */
  maxLength?: number;
  /** Throw to keep the dialog open with the message; resolve to close it. */
  onConfirm: (reason: string) => Promise<void>;
}

/** A required reason in a dialog: Skip with reason, Reject this report. Rendered by Radix on the page layer, never clipped. */
export function ReasonDialog({ open, onOpenChange, copy, minLength = 1, maxLength, onConfirm }: ReasonDialogProps) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const length = reason.trim().length;
  const tooShort = length > 0 && length < minLength;
  const tooLong = maxLength !== undefined && length > maxLength;
  const hint = (tooShort && copy.tooShort) || (tooLong && copy.tooLong) || null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setReason("");
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.failed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={copy.placeholder}
          aria-label={copy.reason}
          rows={3}
          autoFocus
        />
        {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
            {copy.cancel}
          </Button>
          <Button type="button" size="sm" disabled={busy || !length || tooShort || tooLong} onClick={() => void submit()}>
            {busy && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
            {copy.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
