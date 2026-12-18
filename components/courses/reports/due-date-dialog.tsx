"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDueDate, isPastDateUtc, isValidDateOnly, todayUtc } from "@/lib/courses/dates";

/**
 * Moves one person's due date (`POST course-enrollments/{id}` with `due_date`;
 * it also re-arms their reminders). The earliest date is today IN UTC — the
 * server judges it that way, a local "today" can be refused near midnight.
 */
export function DueDateDialog({
  open,
  onOpenChange,
  name,
  current,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  current: string;
  /** Resolves when saved; throws to keep the dialog open (the caller toasts). */
  onSave: (dueDate: string) => Promise<void>;
}) {
  const t = useTranslations("courses.reports.dueDate");
  const locale = useLocale();
  const [value, setValue] = useState(current.slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const today = todayUtc();

  useEffect(() => {
    if (open) {
      setValue(current.slice(0, 10));
      setTouched(false);
    }
  }, [open, current]);

  const error = !value
    ? "required"
    : !isValidDateOnly(value)
      ? "invalid"
      : isPastDateUtc(value)
        ? "past"
        : null;
  const unchanged = value === current.slice(0, 10);

  const save = async () => {
    setTouched(true);
    if (error || unchanged || busy) return;
    setBusy(true);
    try {
      await onSave(value);
      onOpenChange(false);
    } catch {
      /* the caller toasted; stay open so the date can be fixed */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="text-start">
          <DialogTitle className="font-heading font-semibold">{t("title")}</DialogTitle>
          <DialogDescription>{t("description", { name })}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{t("current", { date: formatDueDate(current, locale) })}</p>
          <DatePicker
            value={value}
            onChange={(v) => {
              setValue(v);
              setTouched(true);
            }}
            placeholder={t("placeholder")}
            disabled={busy}
            fromYear={Number(today.slice(0, 4))}
            toYear={Number(today.slice(0, 4)) + 3}
          />
          <p className="text-xs text-muted-foreground">{t("hint", { today: formatDueDate(today, locale) })}</p>
          {touched && error && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {t(`errors.${error}`)}
            </p>
          )}
        </div>
        <DialogFooter className="gap-2 sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            {t("cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={busy || unchanged || Boolean(error)}>
            {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
