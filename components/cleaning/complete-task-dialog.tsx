"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import axios from "axios";
import { Loader2, RefreshCw, Users } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { employeeService } from "@/lib/api/services/employee.service";
import { useCleaningSettings } from "@/lib/hooks/use-cleaning-settings";
import { MultiSelect, type MultiSelectOption } from "@/components/shared/multi-select";
import { MAX_PHOTOS, PhotoPicker } from "./photo-picker";
import type { CompleteTaskPayload, DueItem } from "@/types/cleaning.types";

const ACTIVE_STATUSES = ["hired", "rehired"];

/**
 * The most useful message for a failed submit. A 422 about the files (too big,
 * wrong type, video too long) carries the server's own wording on a `photos`
 * field — written for the user, and more specific than the generic summary
 * line, which for several errors just says "(and 1 more error)".
 *
 * `known` holds translated wording for the failures the service can only
 * describe in English (too large for the proxy, timed out, connection dropped
 * mid-upload) — and says to check the list first, because a drop AFTER the last
 * byte may still have saved the completion.
 */
function submitErrorMessage(
  err: unknown,
  fallback: string,
  known: Partial<Record<CleaningError["code"], string>>
): string {
  if (!(err instanceof CleaningError)) return fallback;
  const fileError = Object.entries(err.fieldErrors ?? {}).find(
    ([field]) => field === "photos" || field.startsWith("photos.")
  );
  return fileError?.[1]?.[0] ?? known[err.code] ?? err.message ?? fallback;
}

interface CompleteTaskFormProps {
  /** Human-readable store code (e.g. "03795-00003") for the employee lookup. */
  storeCode: string | null;
  date: string;
  item: DueItem;
  onComplete: (payload: CompleteTaskPayload) => Promise<void>;
  /** Called after a successful submit, or when the user cancels. */
  onClose: () => void;
  /** Reports whether a submit is in flight, so a host dialog can refuse to
   *  close (Esc, outside click) while a long upload is still leaving. */
  onBusyChange?: (busy: boolean) => void;
}

/**
 * The Complete-task form body — no Dialog wrapper, so the same fields can be
 * hosted either in a modal (CompleteTaskDialog, below) or embedded inline
 * (the floating Debrief widget's Cleaning Chart tab), matching the
 * "shared fields, host owns the chrome" pattern already used by TaskFormFields.
 */
export function CompleteTaskForm({
  storeCode,
  date,
  item,
  onComplete,
  onClose,
  onBusyChange,
}: CompleteTaskFormProps) {
  const t = useTranslations("cleaningChart.completeDialog");
  const [employees, setEmployees] = useState<MultiSelectOption<number>[]>([]);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState(false);
  const [empRetryKey, setEmpRetryKey] = useState(0);
  // True once THIS lookup's answer is in (set together with `employees`).
  const [empLoaded, setEmpLoaded] = useState(false);
  // Seeded from the plan (`assigned_to`) — advisory: still fully editable, and the
  // form is keyed per task by its hosts, so it is read once, never overwritten.
  const [selected, setSelected] = useState<number[]>(() => item.assignedTo.map((p) => p.id));
  // Until the person touches the field the hint says where the names came from.
  const [touched, setTouched] = useState(false);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // Upload progress, 0–100 — a video can take a while to leave the browser.
  const [progress, setProgress] = useState<number | null>(null);
  // Aborts the request when the person cancels a long upload.
  const abortRef = useRef<AbortController | null>(null);
  const { maxUploadMb, videoMaxSeconds } = useCleaningSettings();

  useEffect(() => {
    onBusyChange?.(submitting);
  }, [submitting, onBusyChange]);

  const photoRequired = item.photoRequired;
  const canSubmit = useMemo(
    () => selected.length > 0 && (!photoRequired || photos.length > 0) && !submitting,
    [selected, photoRequired, photos, submitting]
  );

  /* ── Fetch the store's active employees on mount (and on retry) ──
   * A failed fetch previously fell back to an empty list indistinguishable
   * from "this store has no active employees" — now it's surfaced as an
   * error with a way to try again, since silently emptying the picker left
   * the Complete button disabled with no clue why.
   * Requires the Cleaning Specialist role to hold the Hiring service's
   * GET /v1/employees permission — granted on the backend so this works
   * for every store the specialist can reach, not just their own. */
  useEffect(() => {
    if (!storeCode) return;
    let cancelled = false;
    const controller = new AbortController();
    setEmpLoading(true);
    setEmpError(false);
    setEmpLoaded(false);
    employeeService
      .getEmployeesAll(
        [storeCode],
        { status_in: ACTIVE_STATUSES, per_page: 100 },
        controller.signal
      )
      .then((res) => {
        if (cancelled) return;
        setEmployees(
          (res.data ?? []).map((emp) => ({
            value: Number(emp.id),
            label:
              [emp.first_name, emp.middle_name, emp.last_name]
                .filter(Boolean)
                .join(" ") || t("employeeFallback", { id: emp.id }),
            hint: emp.employment_type ?? undefined,
          }))
        );
        setEmpLoaded(true);
      })
      .catch((err) => {
        if (cancelled || axios.isCancel(err)) return;
        setEmployees([]);
        setEmpError(true);
        toast.error(t("employeesLoadFailed"));
      })
      .finally(() => {
        if (!cancelled) setEmpLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [storeCode, empRetryKey]);

  // A planned person who is no longer an active employee here can't be sent:
  // once the list is in, keep only ids it contains (a failed load keeps the seed).
  // `empLoaded` is needed because on the first render the list is empty and
  // `empLoading` is still false — without it the seed would be wiped before the
  // request even starts.
  useEffect(() => {
    if (!empLoaded) return;
    const known = new Set(employees.map((e) => e.value));
    setSelected((prev) => (prev.every((id) => known.has(id)) ? prev : prev.filter((id) => known.has(id))));
  }, [employees, empLoaded]);

  /* ── Ctrl+V paste an image while the form is open ── */
  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const pasted = Array.from(e.clipboardData?.items ?? [])
        .filter((it) => it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f != null);
      if (pasted.length > 0) {
        e.preventDefault();
        setPhotos((prev) => {
          const room = Math.max(0, MAX_PHOTOS - prev.length);
          if (pasted.length > room) toast.warning(t("toasts.maxReached", { max: MAX_PHOTOS }));
          if (room === 0) return prev;
          toast.success(t("toasts.pasted"));
          return [...prev, ...pasted.slice(0, room)];
        });
      }
    },
    [t]
  );

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setProgress(photos.length > 0 ? 0 : null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await onComplete({
        date,
        employeeIds: selected,
        note: note.trim() || undefined,
        photos,
        onUploadProgress: setProgress,
        signal: controller.signal,
      });
      toast.success(t("toasts.done", { label: item.label }));
      onClose();
    } catch (err) {
      if (err instanceof CleaningError && err.code === "CANCELLED") {
        // The person's own choice: keep the form as it is, no error.
        toast.info(t("toasts.cancelled"));
      } else {
        toast.error(
          submitErrorMessage(err, t("toasts.failed"), {
            FILE_TOO_LARGE: t("errors.fileTooLarge"),
            TIMEOUT: t("errors.timeout"),
            NETWORK_ERROR: t("errors.interrupted"),
          })
        );
      }
    } finally {
      abortRef.current = null;
      setSubmitting(false);
      setProgress(null);
    }
  };

  return (
    <div onPaste={handlePaste} className="space-y-4">
      {/* Employees */}
      <div className="space-y-2">
        <Label>
          {t("who")} <span className="text-destructive">*</span>
        </Label>
        <MultiSelect<number>
          options={employees}
          selected={selected}
          onChange={(ids) => {
            setTouched(true);
            setSelected(ids);
          }}
          icon={<Users className="h-4 w-4 text-muted-foreground" />}
          placeholder={empLoading ? t("loadingEmployees") : t("selectEmployees")}
          searchPlaceholder={t("searchEmployees")}
          emptyText={empLoading ? t("loadingShort") : t("noEmployees")}
          disabled={empLoading}
        />
        {!touched && !empLoading && item.assignedTo.length > 0 && selected.length > 0 && (
          <p className="text-xs text-muted-foreground">{t("preselectedHint")}</p>
        )}
        {empError && !empLoading && (
          <p className="flex items-center gap-1.5 text-xs text-destructive">
            {t("employeesLoadFailed")}
            <button
              type="button"
              onClick={() => setEmpRetryKey((k) => k + 1)}
              className="inline-flex items-center gap-1 font-medium underline-offset-2 hover:underline"
            >
              <RefreshCw className="h-3 w-3" />
              {t("retry")}
            </button>
          </p>
        )}
      </div>

      {/* Note */}
      <div className="space-y-2">
        <Label htmlFor="cleaning-note">{t("note")}</Label>
        <Textarea
          id="cleaning-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("notePlaceholder")}
          rows={2}
        />
      </div>

      {/* Proof — photos and/or videos. Required only when this task says so
          (`photo_required` is the client's choice per task), otherwise the
          field is plainly marked optional. */}
      <div className="space-y-2">
        <Label>
          {t("photo")}{" "}
          {photoRequired ? (
            <span className="text-destructive">*</span>
          ) : (
            <span className="text-xs font-normal text-muted-foreground">{t("optionalTag")}</span>
          )}
          <span className="ms-1 text-xs font-normal text-muted-foreground">
            {t("photoHint")}
          </span>
        </Label>
        <PhotoPicker
          files={photos}
          onChange={setPhotos}
          required={photoRequired}
          disabled={submitting}
          allowVideo
          maxFileMb={maxUploadMb}
          maxVideoSeconds={videoMaxSeconds}
        />
        {submitting && progress != null && (
          <div role="status" className="space-y-1">
            <div
              role="progressbar"
              aria-label={t("uploading", { percent: progress })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="h-1.5 w-full overflow-hidden rounded-full bg-primary/20"
            >
              {/* `width` (not translateX) so the bar fills from the start edge in RTL too. */}
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs tabular-nums text-muted-foreground">
                {progress < 100 ? t("uploading", { percent: progress }) : t("saving")}
              </p>
              {/* Once the last byte is out the server is saving — stopping then
                  would leave it unclear whether the completion exists. */}
              {progress < 100 && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="rounded text-xs font-medium text-destructive underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  {t("cancelUpload")}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} disabled={submitting}>
          {t("cancel")}
        </Button>
        <Button onClick={handleSubmit} disabled={!canSubmit}>
          {submitting && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeId: number;
  /** Human-readable store code (e.g. "03795-00003") for the employee lookup. */
  storeCode: string | null;
  date: string;
  item: DueItem;
  onComplete: (payload: CompleteTaskPayload) => Promise<void>;
}

export function CompleteTaskDialog({
  open,
  onOpenChange,
  storeCode,
  date,
  item,
  onComplete,
}: Props) {
  const t = useTranslations("cleaningChart.completeDialog");
  const photoRequired = item.photoRequired;
  // While a (possibly huge) upload is leaving, the dialog must not close: the
  // progress, the result and the person's files would all vanish while the
  // request kept running — and the row would still offer "Complete" again.
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={open} onOpenChange={(o) => (o || !busy) && onOpenChange(o)}>
      <DialogContent
        className="max-h-[92vh] overflow-y-auto sm:max-w-md"
        showCloseButton={!busy}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("title", { label: item.label })}</DialogTitle>
          <DialogDescription>
            {photoRequired ? t("descriptionWithPhoto") : t("description")}
          </DialogDescription>
        </DialogHeader>

        <CompleteTaskForm
          storeCode={storeCode}
          date={date}
          item={item}
          onComplete={onComplete}
          onClose={() => onOpenChange(false)}
          onBusyChange={setBusy}
        />
      </DialogContent>
    </Dialog>
  );
}
