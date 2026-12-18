"use client";

import { useEffect, useState } from "react";
import axios from "axios";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { schedulingService } from "@/lib/api/services/scheduling.service";
import { isoToLocalInput } from "@/lib/break-logger/work-date";
import { activeReasons, findNoShowReason, type AbsenceRequest } from "@/lib/perfect-day/absence";
import { parseSchedulingError } from "@/lib/scheduling/errors";
import type { AbsenceReason } from "@/types/scheduling.types";

interface AbsenceDialogProps {
  request: AbsenceRequest;
  onClose: () => void;
}

/** The two OperationsPizza calls, as one: a call-off, or a no call no show. Throws what the server said. */
async function record(request: AbsenceRequest, reasonId: string, note: string, calledOffAt: string): Promise<void> {
  const reason = Number(reasonId);
  const trimmed = note.trim();
  if (request.action === "operations_call_off") {
    const at = calledOffAt ? new Date(calledOffAt) : null;
    await schedulingService.callOff(request.store, request.assignmentId, {
      absence_reason_id: reason,
      ...(trimmed ? { note: trimmed } : {}),
      ...(at && !Number.isNaN(at.getTime()) ? { called_off_at: at.toISOString() } : {}),
    });
    return;
  }
  await schedulingService.absentActual(request.store, request.assignmentId, trimmed || undefined, reason);
}

/**
 * Records a saved "didn't come" choice in the schedule (OperationsPizza).
 *
 * Call-off: a small dialog asks why and when they told us. No call no show: the
 * "No call no show" reason is found by name and sent straight away, with the
 * picker only as the way out when the list has no such reason. Either way a
 * failure keeps the dialog open with the server's words and a Retry button; the
 * step's answer is already saved, so closing it loses nothing. Rendered by
 * Radix on the page layer, never clipped by the card it came from.
 *
 * Mount it with a `key` per request: it loads the reasons once per mount.
 */
export function AbsenceDialog({ request, onClose }: AbsenceDialogProps) {
  const t = useTranslations("perfectDay.absence");
  const isCallOff = request.action === "operations_call_off";
  const [reasons, setReasons] = useState<AbsenceReason[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [reasonId, setReasonId] = useState("");
  const [calledOffAt, setCalledOffAt] = useState(() => isoToLocalInput(new Date().toISOString()));
  const [note, setNote] = useState(request.note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A no call no show with a known reason goes without asking; the dialog only shows if that fails.
  const [visible, setVisible] = useState(isCallOff);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        const list = await schedulingService.listAbsenceReasons(request.store, controller.signal);
        const active = activeReasons(list);
        setReasons(active);
        const noShow = isCallOff ? undefined : findNoShowReason(active);
        if (!noShow) {
          setVisible(true);
          return;
        }
        setReasonId(noShow.id);
        setBusy(true);
        try {
          await record(request, noShow.id, request.note, "");
          toast.success(t("recorded"));
          onClose();
        } catch (err) {
          setError(parseSchedulingError(err, t("failed")).message);
          setVisible(true);
          setBusy(false);
        }
      } catch (err) {
        if (axios.isCancel(err)) return;
        setLoadError(parseSchedulingError(err, t("reasonsFailed")).message);
        setVisible(true);
      }
    };
    void load();
    return () => controller.abort();
    // One load per mount (and per Retry); the request is fixed for this mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await record(request, reasonId, note, calledOffAt);
      toast.success(t("recorded"));
      onClose();
    } catch (err) {
      setError(parseSchedulingError(err, t("failed")).message);
      setBusy(false);
    }
  };

  const retryLoad = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };

  const name = request.employee ?? t("theEmployee");
  const failed = error !== null;

  return (
    <Dialog open={visible} onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{isCallOff ? t("callOffTitle") : t("noShowTitle")}</DialogTitle>
          <DialogDescription>{t(isCallOff ? "callOffDescription" : "noShowDescription", { name })}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="absence-reason" className="text-xs">
              {t("reason")}
            </Label>
            <Select value={reasonId} onValueChange={setReasonId} disabled={busy || reasons === null}>
              <SelectTrigger id="absence-reason" className="h-8 w-full text-xs">
                <SelectValue placeholder={reasons === null && !loadError ? t("loadingReasons") : t("pickReason")} />
              </SelectTrigger>
              <SelectContent>
                {(reasons ?? []).map((r) => (
                  <SelectItem key={r.id} value={r.id} className="text-xs">
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isCallOff && (
            <div className="space-y-1.5">
              <Label htmlFor="absence-when" className="text-xs">
                {t("when")}
              </Label>
              <Input
                id="absence-when"
                type="datetime-local"
                value={calledOffAt}
                max={isoToLocalInput(new Date().toISOString())}
                onChange={(e) => setCalledOffAt(e.target.value)}
                disabled={busy}
                className="h-8 text-xs"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="absence-note" className="text-xs">
              {t("note")}
            </Label>
            <Textarea id="absence-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={busy} rows={2} className="min-h-0 text-xs" />
          </div>
        </div>

        {(loadError || error) && (
          <p role="alert" className="text-xs text-destructive">
            {loadError ?? error}
          </p>
        )}
        {(loadError || error) && <p className="text-[11px] text-muted-foreground">{t("answerSaved")}</p>}

        <DialogFooter>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </Button>
          {loadError ? (
            <Button type="button" size="sm" onClick={retryLoad}>
              {t("retry")}
            </Button>
          ) : (
            <Button type="button" size="sm" disabled={busy || reasonId === "" || reasons === null} onClick={() => void submit()}>
              {busy && <Loader2 className="size-3 animate-spin" aria-hidden="true" />}
              {failed ? t("retry") : t("confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
