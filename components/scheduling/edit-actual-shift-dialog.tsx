"use client";

import { useState, useEffect, useMemo } from "react";
import axios from "axios";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { UserX, Clock, User } from "lucide-react";
import type { ScheduleEmployee, Shift, ActualShift, AbsenceReason } from "@/types/scheduling.types";
import { schedulingService } from "@/lib/api/services/scheduling.service";
import { activeReasons } from "@/lib/scheduling/absence-reasons";
import { parseSchedulingError } from "@/lib/scheduling/errors";
import { SHIFT_PRESETS, calcHours, formatTime } from "@/lib/scheduling/constants";
import { useShiftPresets } from "@/lib/hooks/use-shift-presets";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";

interface EditActualShiftDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee: ScheduleEmployee | null;
  dayLabel: string;
  /** The planned shift being reviewed, if any (undefined = ad-hoc add-coverage) */
  plannedShift?: Shift | null;
  /** The existing actual entry being edited, if any */
  editingActual?: ActualShift | null;
  onSave: (startTime: string, endTime: string, label: string, type: Shift["type"], note: string) => void;
  /**
   * Records the absence with the reason the server requires. Resolves to
   * whether it worked; the parent closes the dialog itself on success.
   */
  onMarkAbsent: (absenceReasonId: number) => Promise<boolean>;
  /** The store number, which the reasons list needs for its auth check. */
  storeNumber: string | null;
  /** The server's message when the last absence write failed. */
  absentError?: string | null;
  onClearAbsentError?: () => void;
}

/**
 * A label for a record that has none.
 *
 * Preferring the preset that matches the record's own shift type keeps a
 * label-less evening punch from being announced as "Morning" purely because
 * that preset happens to be first. Types with no preset (e.g. `afternoon`)
 * still land on the first one, which is a guess either way.
 */
const presetLabelFor = (t: Shift["type"] | undefined) =>
  SHIFT_PRESETS.find((p) => p.type === t)?.label ?? SHIFT_PRESETS[0].label;

export function EditActualShiftDialog({
  open,
  onOpenChange,
  employee,
  dayLabel,
  plannedShift,
  editingActual,
  onSave,
  onMarkAbsent,
  storeNumber,
  absentError = null,
  onClearAbsentError,
}: EditActualShiftDialogProps) {
  const t = useTranslations("scheduling.absence");
  const [startTime, setStartTime] = useState("08:00");
  const [endTime, setEndTime] = useState("16:00");
  const [label, setLabel] = useState("Morning");
  const [type, setType] = useState<Shift["type"]>("morning");
  const [note, setNote] = useState("");
  // "Mark No Attendance" opens a second step that asks why; nothing is sent before it.
  const [absentStep, setAbsentStep] = useState(false);
  const [reasons, setReasons] = useState<AbsenceReason[] | null>(null);
  const [reasonsError, setReasonsError] = useState<string | null>(null);
  const [reasonsAttempt, setReasonsAttempt] = useState(0);
  const [reasonId, setReasonId] = useState("");
  const [absentBusy, setAbsentBusy] = useState(false);

  // The store's own saved labels, listed ahead of the built-in ones.
  const { selectedStore } = useSelectedStoreStore();
  const { presets: storePresets } = useShiftPresets(
    selectedStore?.storeId ?? selectedStore?.id ?? null,
  );
  const labelChoices = useMemo(
    () => [
      ...new Set([
        ...storePresets.map((p) => p.label),
        ...SHIFT_PRESETS.map((p) => p.label),
      ]),
    ],
    [storePresets],
  );

  const isAddCoverage = !plannedShift;
  const isNewCoverage = isAddCoverage && !editingActual;
  /**
   * They are on the clock right now, so there is no end time to correct.
   *
   * Only a real punch (or a correction in TCP) can close a segment, so letting
   * a manager type an end here would either be overwritten by the next sync or
   * would invent a clock-out that never happened.
   */
  const isRunning = !!editingActual?.isOpen;

  useEffect(() => {
    if (editingActual && editingActual.reviewState !== "absent") {
      setStartTime(editingActual.startTime);
      // Null while they are still on the clock. Seeding "" would put an empty
      // <input type="time"> on screen and POST `end_time: ""` if saved; the
      // form is blocked in that case anyway (see `isRunning` below), so the
      // plan's end is only here to keep the field showing something sane.
      setEndTime(editingActual.endTime ?? plannedShift?.endTime ?? "");
      /**
       * A timeclock punch has `"label": null`, which the adapter turns into "".
       * That matched no option, so the Select rendered an empty box. Fall back
       * to the plan's label, then to the first preset.
       */
      setLabel(
        editingActual.label ||
          plannedShift?.label ||
          presetLabelFor(editingActual.type),
      );
      setType(editingActual.type);
      setNote(editingActual.note ?? "");
    } else if (plannedShift) {
      setStartTime(plannedShift.startTime);
      setEndTime(plannedShift.endTime);
      setLabel(plannedShift.label || presetLabelFor(plannedShift.type));
      setType(plannedShift.type);
      setNote("");
    } else {
      setStartTime("08:00");
      setEndTime("16:00");
      setLabel(SHIFT_PRESETS[0].label);
      setType("morning");
      setNote("");
    }
    setAbsentStep(false);
    setReasonId("");
    setAbsentBusy(false);
  }, [editingActual, plannedShift, open]);

  // The reasons are loaded when the step opens (and on Try again), never up front.
  useEffect(() => {
    if (!absentStep || !storeNumber) return;
    const controller = new AbortController();
    const load = async () => {
      setReasons(null);
      setReasonsError(null);
      try {
        const list = await schedulingService.listAbsenceReasons(storeNumber, controller.signal);
        setReasons(activeReasons(list));
      } catch (err) {
        if (axios.isCancel(err)) return;
        setReasonsError(parseSchedulingError(err, t("reasonsFailed")).message);
      }
    };
    void load();
    return () => controller.abort();
  }, [absentStep, storeNumber, reasonsAttempt, t]);

  const hours = useMemo(() => calcHours(startTime, endTime), [startTime, endTime]);

  const handleSubmit = () => {
    onSave(startTime, endTime, label, type, note.trim());
    onOpenChange(false);
  };

  const openAbsentStep = () => {
    onClearAbsentError?.();
    setAbsentStep(true);
  };

  const closeAbsentStep = () => {
    onClearAbsentError?.();
    setAbsentStep(false);
  };

  const confirmAbsent = async () => {
    setAbsentBusy(true);
    try {
      // On success the parent closes the dialog; on a refusal it stays, with the server's words.
      await onMarkAbsent(Number(reasonId));
    } finally {
      setAbsentBusy(false);
    }
  };

  if (!employee) return null;

  if (absentStep) {
    const loading = reasons === null && !reasonsError && !!storeNumber;
    return (
      <Dialog open={open} onOpenChange={(next) => !absentBusy && onOpenChange(next)}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>
              {t("description", { name: employee.name, day: dayLabel })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <div>
              <Label htmlFor="absent-reason" className="text-xs">
                {t("reason")}
              </Label>
              <Select
                value={reasonId}
                onValueChange={(value) => {
                  setReasonId(value);
                  onClearAbsentError?.();
                }}
                disabled={absentBusy || reasons === null}
              >
                <SelectTrigger id="absent-reason" className="mt-1 w-full">
                  <SelectValue placeholder={loading ? t("loadingReasons") : t("pickReason")} />
                </SelectTrigger>
                <SelectContent>
                  {(reasons ?? []).map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {reasons !== null && reasons.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("noReasons")}</p>
            )}
            {(reasonsError || absentError) && (
              <p role="alert" className="text-xs text-destructive">
                {reasonsError ?? absentError}
              </p>
            )}
          </div>

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button variant="outline" disabled={absentBusy} onClick={closeAbsentStep}>
              {t("back")}
            </Button>
            {reasonsError ? (
              <Button onClick={() => setReasonsAttempt((n) => n + 1)}>{t("retry")}</Button>
            ) : (
              <Button
                variant="destructive"
                className="gap-1.5"
                disabled={absentBusy || reasonId === ""}
                onClick={() => void confirmAbsent()}
              >
                {absentBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <UserX className="h-4 w-4" />
                )}
                {absentError ? t("retry") : t("confirm")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNewCoverage ? "Add Coverage" : isAddCoverage ? "Edit Coverage" : "Edit Actual Time"}</DialogTitle>
          <DialogDescription>
            {isNewCoverage ? "Log" : "Update"} the actual time worked by{" "}
            <strong>{employee.name}</strong> on <strong>{dayLabel}</strong>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Employee preview */}
          <div
            className={cn(
              "flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-2",
            )}
          >
            <div
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full bg-muted text-muted-foreground",
              )}
            >
              <User className="h-3.5 w-3.5" />
            </div>
            <div>
              <p className="text-sm font-semibold">{employee.name}</p>
              <p className="text-xs text-muted-foreground">{employee.role}</p>
            </div>
          </div>

          {/* Planned reference banner */}
          {plannedShift && (
            <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <p className="text-xs text-muted-foreground">
                Planned: <span className="font-medium text-foreground">
                  {formatTime(plannedShift.startTime)} – {formatTime(plannedShift.endTime)}
                </span>{" "}
                ({plannedShift.label})
              </p>
            </div>
          )}

          {/* Time selectors */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="actual-start-time" className="text-xs">
                Start Time
              </Label>
              <Input
                id="actual-start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={isRunning}
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="actual-end-time" className="text-xs">
                End Time
              </Label>
              <Input
                id="actual-end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={isRunning}
                className="mt-1"
              />
            </div>
          </div>

          {isRunning && (
            <p className="rounded-md border border-dashed px-2.5 py-2 text-xs text-muted-foreground">
              {employee.name} is still on the clock, so these times cannot be
              edited yet. They will finish when the clock-out comes through.
            </p>
          )}

          {/* Shift label */}
          <div>
            <Label htmlFor="actual-shift-label" className="text-xs">
              Shift Label
            </Label>
            <Select value={label} onValueChange={setLabel}>
              <SelectTrigger id="actual-shift-label" className="mt-1">
                {/* Placeholder so an unrecognised value can never render blank. */}
                <SelectValue placeholder="Choose a label" />
              </SelectTrigger>
              <SelectContent>
                {/* The store's saved presets, then the shared built-in ones —
                    the same list the add dialog offers. */}
                {labelChoices.map((name) => (
                  <SelectItem key={name} value={name}>
                    {name}
                  </SelectItem>
                ))}
                <SelectItem value="Custom">Custom</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Note */}
          <div>
            <Label htmlFor="actual-note" className="text-xs">
              Note (optional)
            </Label>
            <Textarea
              id="actual-note"
              placeholder="e.g. Clocked in late, covered for another employee..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="mt-1 resize-none text-sm"
              maxLength={200}
            />
          </div>

          {/* Duration preview */}
          <div className="rounded-md bg-muted/50 px-3 py-2 text-center">
            <p className="text-sm">
              <span className="font-medium">{formatTime(startTime)}</span>
              <span className="mx-2 text-muted-foreground">→</span>
              <span className="font-medium">{formatTime(endTime)}</span>
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">{hours.toFixed(1)} hours</p>
          </div>
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {!isAddCoverage ? (
            <Button
              variant="outline"
              className="text-destructive hover:text-destructive gap-1.5"
              onClick={openAbsentStep}
            >
              <UserX className="h-4 w-4" />
              Mark No Attendance
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={isRunning}>
              Save
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
