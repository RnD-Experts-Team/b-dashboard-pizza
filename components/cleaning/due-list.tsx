"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  Check,
  Grid3x3,
  History,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Undo2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { CleaningError } from "@/lib/api/services/cleaning.service";
import { canUndoStatus, isNotDoneStatus, isOpenStatus } from "@/lib/cleaning/status";
import type {
  ChartLockReason,
  ChartVerdict,
  CompleteTaskPayload,
  DeclareNotDonePayload,
  DueItem,
  DueStatus,
} from "@/types/cleaning.types";
import { DeclaredReason, StatusPill } from "./cleaning-ui";
import { CompleteTaskDialog } from "./complete-task-dialog";
import { DeadlineLabel } from "./deadline-label";
import { DueTaskSheet } from "./due-task-sheet";
import { FeedbackComposeDialog } from "./feedback-compose";
import { HistoryDrawer } from "./history-drawer";
import { NotDoneDialog } from "./not-done-dialog";
import { TaskLinkButton } from "./task-link-button";

interface Props {
  storeId: number;
  storeCode: string | null;
  date: string;
  items: DueItem[];
  onComplete: (storeId: number, taskId: number, payload: CompleteTaskPayload) => Promise<void>;
  /** Removes a completion OR a Can't Do declaration — the same endpoint does both. */
  onUncomplete: (storeId: number, taskId: number, date: string) => Promise<void>;
  /** "Can't do" — the manager says an open task will not be done, and why.
   *  Omitted = the button isn't drawn. */
  onDeclareNotDone?: (
    storeId: number,
    taskId: number,
    payload: DeclareNotDonePayload
  ) => Promise<void>;
  /** Cleaning-specialist only — shows the quick Pass/Fail evaluate shortcut. */
  canEvaluate?: boolean;
  /** Sets this task's cleaning-chart verdict for the current evaluation
   *  period. `"empty"` clears it — sent when re-clicking the already-active
   *  verdict, per the backend's "empty deletes" rule. */
  onEvaluate?: (storeId: number, taskId: number, verdict: ChartVerdict | "empty") => Promise<void>;
  /** This task's existing chart verdict for the current period, if already graded. */
  evaluatedVerdicts?: Record<number, ChartVerdict>;
  /** Opens the Evaluation tab on the period + store this task's verdict lives
   *  in. Omitted when the user has no Evaluation tab — the link then isn't drawn. */
  onOpenEvaluation?: (taskId: number) => void;
  /** Cross-referenced from the Evaluation grid's own data for this store +
   *  period (guide §1-2) — proactive knowledge of which tasks are currently
   *  completion-locked, so the row can disable/explain BEFORE a doomed
   *  click, not only after one. A task absent from this map is either
   *  editable, or the grid hasn't loaded yet — `lockInfo` below covers that
   *  gap reactively. */
  lockedTaskReasons?: Record<number, ChartLockReason>;
  /** Deep-linked task — its row scrolls into view and flashes once. */
  highlightTaskId?: number | null;
  /** Auditors: show "Send feedback" on each row (a message to the store manager). */
  canSendFeedback?: boolean;
  /** For the dialog description ("Sent to the manager of ..."). */
  storeName?: string | null;
  /** The task NAME opens the whole task (`GET /cleaning/stores/{store}/tasks/{task}`).
   *  Omitted/false = the name stays plain text. The server stays the authority. */
  canOpenTask?: boolean;
}

/** How long a deep-linked row stays highlighted. */
const HIGHLIGHT_MS = 2400;

/*
 * Column visibility, by the TABLE's width (container queries), with what each
 * one needs: Task 280 + Status 110 + Actions 195 always; then Frequency 86,
 * Weight 64, Done by 160, Period 185. Written out in full so Tailwind sees them.
 */
const COL_FREQUENCY = "hidden @[700px]:table-cell";
const COL_WEIGHT = "hidden @3xl:table-cell";
const COL_DONE_BY = "hidden @[930px]:table-cell";
const COL_PERIOD = "hidden @[1100px]:table-cell";
/** Under 640px a row becomes a card: task + status on top, actions below. */
const CARD_TABLE = "@max-[639px]:block";
const CARD_HIDE = "@max-[639px]:hidden";
const CARD_ROW = "@max-[639px]:grid @max-[639px]:grid-cols-[minmax(0,1fr)_auto] @max-[639px]:items-start";

/**
 * "Completed by" is a lie on a row that was never completed. A declared
 * "can't do" still has someone who put it on record — they REPORTED it.
 */
function recordedByKey(status: DueStatus): "due.recordedBy" | "due.recordedByNotDone" {
  return isNotDoneStatus(status) ? "due.recordedByNotDone" : "due.recordedBy";
}

export function DueList({
  storeId,
  storeCode,
  date,
  items,
  onComplete,
  onUncomplete,
  onDeclareNotDone,
  canEvaluate,
  onEvaluate,
  evaluatedVerdicts,
  onOpenEvaluation,
  lockedTaskReasons,
  highlightTaskId = null,
  canSendFeedback = false,
  storeName = null,
  canOpenTask = false,
}: Props) {
  const t = useTranslations("cleaningChart");
  const [flashTaskId, setFlashTaskId] = useState<number | null>(null);
  const flashedOnce = useRef(false);
  const hasHighlightRow = highlightTaskId != null && items.some((i) => i.taskId === highlightTaskId);
  useEffect(() => {
    if (flashedOnce.current || !hasHighlightRow || highlightTaskId == null) return;
    flashedOnce.current = true;
    setFlashTaskId(highlightTaskId);
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-task-id="${highlightTaskId}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    const timer = setTimeout(() => setFlashTaskId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [hasHighlightRow, highlightTaskId]);
  const [completeItem, setCompleteItem] = useState<DueItem | null>(null);
  const [notDoneItem, setNotDoneItem] = useState<DueItem | null>(null);
  const [historyItem, setHistoryItem] = useState<DueItem | null>(null);
  const [feedbackItem, setFeedbackItem] = useState<DueItem | null>(null);
  // The task opened from its name. Kept while the sheet animates closed.
  const [detailItem, setDetailItem] = useState<DueItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const openFromRow = (e: React.MouseEvent<HTMLElement>, item: DueItem) => {
    // Portals (dialogs, popovers) bubble React events through the row — only a
    // click that really landed inside it counts.
    if (!e.currentTarget.contains(e.target as Node)) return;
    if ((e.target as HTMLElement).closest("a, button, input, select, textarea, label, [role='button'], [role='checkbox'], [role='menuitem'], [role='switch']")) return;
    // Selecting text to copy it must not open the panel.
    if (window.getSelection()?.toString()) return;
    setDetailItem(item);
    setDetailOpen(true);
  };
  const [undoTarget, setUndoTarget] = useState<DueItem | null>(null);
  const [undoing, setUndoing] = useState<number | null>(null);
  const [evaluating, setEvaluating] = useState<number | null>(null);
  // Merged into `evaluatedVerdicts` so a just-clicked verdict shows instantly,
  // without waiting on the evaluation grid to refetch. Stores "empty" as its
  // own entry (rather than deleting the key) so a just-cleared verdict
  // overrides the still-stale `evaluatedVerdicts` value instead of falling
  // back to it.
  const [localVerdicts, setLocalVerdicts] = useState<Record<number, ChartVerdict | "empty">>({});
  const verdictFor = (taskId: number): ChartVerdict | undefined => {
    const local = localVerdicts[taskId];
    if (local !== undefined) return local === "empty" ? undefined : local;
    return evaluatedVerdicts?.[taskId];
  };
  /**
   * This list has no completion-lock data up front (`GET /cleaning/due`
   * doesn't carry `evaluable`/`completion_*` — that's Evaluation-grid-only,
   * guide §1-2). So a lock can only be learned reactively, from the 422 any
   * verdict attempt gets back — pass, fail, and clear are ALL refused on a
   * locked cell (guide §2, no restricted cycle anymore). Once learned, keep
   * it around so the row shows *why* instead of just letting every click
   * fail silently-but-toasted, and so both buttons stay disabled instead of
   * an infinite retry loop.
   */
  const [lockInfo, setLockInfo] = useState<
    Record<number, { reason: "period_not_finished" | "not_completed" | "partially_completed" }>
  >({});
  // `items` is a fresh array every time the parent refetches the due list —
  // including right after `onComplete` resolves. A `lockInfo` entry learned
  // BEFORE that refetch might now be stale (the completion that would
  // unlock it may be exactly what just landed), and since the buttons stay
  // disabled while an entry exists, a stale one is a permanent dead end —
  // nothing else ever gives the row a chance to find out it unlocked. Clear
  // the cache on every refetch so the next click re-checks with the server
  // instead of trusting a possibly-outdated "it was locked" memory.
  useEffect(() => {
    setLockInfo({});
    // Optimistic verdicts are period-scoped, and changing the date can move
    // the row into a different week — keeping them would show one week's
    // verdict against another week's cell.
    setLocalVerdicts({});
  }, [items]);
  // Safety net: `canEvaluate` is a client-side guess based on cached auth-rule
  // data (see canEvaluateCleaning) and can be stale or wrong relative to the
  // backend's actual authorization. If the server ever comes back 403 on this
  // action, that's the authoritative answer — hide the control immediately
  // instead of leaving a forbidden button clickable for the rest of the visit.
  const [evaluateForbidden, setEvaluateForbidden] = useState(false);

  /** Quick chart toggle — no dialog, matching the grid's chart chips.
   *  Re-clicking the already-active verdict passes "empty" to clear it. */
  const evaluate = async (item: DueItem, verdict: ChartVerdict | "empty") => {
    if (!onEvaluate) return;
    setEvaluating(item.taskId);
    try {
      await onEvaluate(storeId, item.taskId, verdict);
      setLocalVerdicts((prev) => ({ ...prev, [item.taskId]: verdict }));
      // A successful write means the server accepted it — whatever lock we'd
      // learned about no longer applies (either it wasn't locked, or this
      // was the Fail/N-A path locked cells still allow).
      setLockInfo((prev) => {
        if (!(item.taskId in prev)) return prev;
        const next = { ...prev };
        delete next[item.taskId];
        return next;
      });
      toast.success(
        verdict === "empty"
          ? t("due.toasts.evaluateCleared", { label: item.label })
          : t("due.toasts.evaluated", { label: item.label })
      );
    } catch (err) {
      if (err instanceof CleaningError && err.code === "FORBIDDEN") {
        setEvaluateForbidden(true);
        toast.error(t("due.toasts.evaluateForbidden"));
      } else if (
        err instanceof CleaningError &&
        (err.reason === "not_completed" ||
          err.reason === "partially_completed" ||
          err.reason === "period_not_finished")
      ) {
        // Guide §2.1: the message already names the task and says what to do
        // instead — surface it, and remember which of the two lock families
        // this is so the row keeps showing it after the toast fades, instead
        // of leaving a mystery (and instead of retrying a click that's
        // refused for EVERY verdict now, not just Pass).
        setLockInfo((prev) => ({
          ...prev,
          [item.taskId]: {
            reason: err.reason as "period_not_finished" | "not_completed" | "partially_completed",
          },
        }));
        toast.error(err.message);
      } else {
        toast.error(err instanceof CleaningError ? err.message : t("due.toasts.evaluateFailed"));
      }
    } finally {
      setEvaluating(null);
    }
  };

  /**
   * History is offered whenever the task was ever completed. `has_history`
   * comes straight off the due item now — no per-task /history probe needed
   * (that endpoint is the heaviest call in the module; it walks the
   * recurrence rule to derive misses, so it's only called on demand when the
   * user actually opens the History drawer, not to test whether it exists).
   */
  const showHistory = (item: DueItem) => item.hasHistory;

  const confirmUndo = async () => {
    const item = undoTarget;
    if (!item) return;
    setUndoing(item.taskId);
    try {
      await onUncomplete(storeId, item.taskId, date);
      // onUncomplete refetches the due list, so hasHistory reflects the
      // server's view again (unset once no completion remains at all).
      toast.success(
        t(isNotDoneStatus(item.status) ? "due.toasts.declaredReverted" : "due.toasts.reverted", {
          label: item.label,
        })
      );
      setUndoTarget(null);
    } catch (err) {
      toast.error(err instanceof CleaningError ? err.message : t("due.toasts.undoFailed"));
    } finally {
      setUndoing(null);
    }
  };

  return (
    <>
      {/* The columns that show are decided by THIS table's width, not the
          screen's (the sidebar takes a third of it), so the row's actions
          never scroll out of sight. Under 640px the rows stack into cards. */}
      <div className="@container overflow-x-auto rounded-lg border">
        <Table className={CARD_TABLE}>
          <TableHeader className={CARD_HIDE}>
            <TableRow>
              <TableHead>{t("due.table.task")}</TableHead>
              <TableHead>{t("due.table.status")}</TableHead>
              <TableHead className={COL_FREQUENCY}>{t("due.table.frequency")}</TableHead>
              <TableHead className={COL_PERIOD}>{t("due.table.period")}</TableHead>
              <TableHead className={COL_WEIGHT}>{t("due.table.weight")}</TableHead>
              <TableHead className={COL_DONE_BY}>{t("due.table.doneBy")}</TableHead>
              <TableHead className="text-end">{t("due.table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className={CARD_TABLE}>
            {items.length === 0 ? (
              <TableRow className={CARD_ROW}>
                <TableCell
                  colSpan={7}
                  className="h-28 text-center text-muted-foreground @max-[639px]:col-span-2"
                >
                  {t("due.table.empty", { date })}
                </TableCell>
              </TableRow>
            ) : (
              items.map((item) => {
                const verdict = verdictFor(item.taskId);
                // Proactive (from the Evaluation grid's own data for this
                // period) wins whenever it's available; the reactive 422-
                // learned entry is only a fallback for when the grid hasn't
                // loaded yet.
                const lockReason = lockedTaskReasons?.[item.taskId] ?? lockInfo[item.taskId]?.reason;
                const lock = lockReason ? { reason: lockReason } : undefined;
                return (
                <TableRow
                  key={item.taskId}
                  data-task-id={item.taskId}
                  // The whole row opens the task, not just its name (user-requested
                  // 2026-12-17). A click on anything interactive inside the row —
                  // buttons, the link, inputs — keeps doing its own job; the name
                  // stays a real button, so the keyboard and screen readers have one.
                  onClick={canOpenTask ? (e) => openFromRow(e, item) : undefined}
                  className={cn(
                    "transition-colors duration-700",
                    CARD_ROW,
                    canOpenTask && "cursor-pointer",
                    flashTaskId === item.taskId && "bg-primary/10 hover:bg-primary/10"
                  )}
                >
                  <TableCell className="max-w-[280px] @max-[639px]:max-w-none">
                    <div className="flex items-center gap-2 font-medium">
                      {canOpenTask ? (
                        // The name opens the whole task (rule, dates, proof, link).
                        <button
                          type="button"
                          onClick={() => {
                            setDetailItem(item);
                            setDetailOpen(true);
                          }}
                          title={t("due.openDetails", { label: item.label })}
                          aria-label={t("due.openDetails", { label: item.label })}
                          className="min-w-0 truncate rounded-sm text-start underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                        >
                          {item.label}
                        </button>
                      ) : (
                        <span className="truncate">{item.label}</span>
                      )}
                      {/* The task's reference link (SOP, how-to video) rides on the
                          due item itself — no extra request. Nothing is drawn
                          when there is none. */}
                      <TaskLinkButton link={item.link} labeled />
                    </div>
                    {item.description && (
                      // Wraps to two lines (the full text on hover) — one truncated
                      // line cut most descriptions to nothing readable.
                      <p
                        title={item.description}
                        className="mt-0.5 line-clamp-2 whitespace-normal break-words text-xs text-muted-foreground"
                      >
                        {item.description}
                      </p>
                    )}
                    <DeadlineLabel item={item} className="mt-0.5" />
                    {/* Proof is only MARKED here — the previews (and the wait
                        while the server compresses them) live in the History
                        drawer, so a row stays one calm line however many
                        files were attached. */}
                    {item.media.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setHistoryItem(item)}
                        title={t("due.attachmentsOpen")}
                        className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                      >
                        <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {t("due.attachments", { count: item.media.length })}
                        </span>
                      </button>
                    )}
                    {/* What a hidden column would have said, kept under the task
                        so narrow tables lose no information. */}
                    <p className="mt-1 text-xs text-muted-foreground @[700px]:hidden">
                      {t("due.table.meta", {
                        freq: t(`frequency.${item.frequency}`),
                        from: item.period[0],
                        to: item.period[1],
                      })}
                    </p>
                    {/* The plan, shown while the task is still to do — once it is
                        done, "Done by" says who actually did it. Advisory: it
                        never changes what the buttons allow. */}
                    {isOpenStatus(item.status) && (
                      <p
                        className="mt-0.5 truncate text-xs text-muted-foreground"
                        title={item.assignedTo.map((p) => p.name).join(", ") || undefined}
                      >
                        {item.assignedTo.length > 0
                          ? t("due.assignedTo", { names: item.assignedTo.map((p) => p.name).join(", ") })
                          : t("due.unassigned")}
                      </p>
                    )}
                    {item.doneBy.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-muted-foreground @[930px]:hidden">
                        {t("due.table.doneBy")}: {item.doneBy.join(", ")}
                      </p>
                    )}
                    {/* Who PRESSED the button. Distinct from doneBy (the
                        employees credited), and shown even when doneBy is
                        empty — a "can't do" row has a logger but no worker. */}
                    {item.recordedBy && (
                      <p
                        className="mt-0.5 truncate text-xs font-medium text-foreground @[930px]:hidden"
                        title={t("due.recordedByHint")}
                      >
                        {t(recordedByKey(item.status), { name: item.recordedBy.name })}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="@max-[639px]:justify-self-end">
                    <StatusPill status={item.status} />
                    {/* Can't do: say WHY right under the pill, so nobody has to
                        open anything to learn what the store answered. */}
                    {isNotDoneStatus(item.status) && (
                      <DeclaredReason
                        code={item.reasonCode}
                        note={item.reasonNote}
                        className="mt-1 max-w-[14rem] whitespace-normal break-words @max-[639px]:max-w-[9.5rem] @max-[639px]:text-end"
                      />
                    )}
                  </TableCell>
                  <TableCell className={COL_FREQUENCY}>
                    <Badge variant="secondary" className="font-normal">
                      {t(`frequency.${item.frequency}`)}
                    </Badge>
                    {/* A one-day period just repeats the date picked above. */}
                    {item.period[0] !== item.period[1] && (
                      <p className="mt-1 max-w-[7.5rem] text-[11px] tabular-nums leading-tight text-muted-foreground @[1100px]:hidden">
                        {item.period[0]} → {item.period[1]}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className={cn(COL_PERIOD, "whitespace-nowrap text-sm text-muted-foreground")}>
                    {item.period[0]} → {item.period[1]}
                  </TableCell>
                  <TableCell className={cn(COL_WEIGHT, "text-sm")}>{item.weight}</TableCell>
                  <TableCell
                    className={cn(COL_DONE_BY, "max-w-[160px] truncate text-sm text-muted-foreground")}
                  >
                    {item.doneBy.length > 0 ? item.doneBy.join(", ") : t("due.table.noDoneBy")}
                    {item.recordedBy && (
                      <span
                        className="block truncate text-xs font-medium text-foreground"
                        title={t("due.recordedByHint")}
                      >
                        {t(recordedByKey(item.status), { name: item.recordedBy.name })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="@max-[639px]:col-span-2">
                    {/* Two deliberate rows, right-aligned: what you can DO with
                        the task, then (specialists) how it is GRADED. Wrapping
                        by luck left the main button off-screen on narrow rows. */}
                    <div className="flex flex-col items-end gap-1.5">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Fixed slots so the icons sit in the SAME place on every
                            row: a row without history, or with Undo instead of
                            Can't do + Complete, used to shift them sideways. */}
                        {canSendFeedback && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setFeedbackItem(item)}
                            title={t("feedback.sendFromRow")}
                            aria-label={t("feedback.sendFromRow")}
                          >
                            <MessageSquarePlus className="h-4 w-4" />
                          </Button>
                        )}
                        {showHistory(item) ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setHistoryItem(item)}
                            title={t("due.viewHistory")}
                          >
                            <History className="h-4 w-4" />
                          </Button>
                        ) : (
                          <span className="h-8 w-8 shrink-0" aria-hidden="true" />
                        )}
                        {/* The main buttons share one fixed-width, right-aligned
                            slot (room for "Can't do" + "Complete"), so the icons
                            to its left never move. */}
                        <div className="flex min-w-[11.5rem] items-center justify-end gap-1.5">
                        {canUndoStatus(item.status) ? (
                          // Done, done late, or declared "Can't do" — all are taken
                          // back the same way. Can't Do is never offered here: a
                          // completed task must be undone first (the server says so too).
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setUndoTarget(item)}
                            disabled={undoing === item.taskId}
                          >
                            <Undo2 className="me-1.5 h-4 w-4" />
                            {t("due.undo")}
                          </Button>
                        ) : (
                          <>
                            {onDeclareNotDone && isOpenStatus(item.status) && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setNotDoneItem(item)}
                                title={t("due.cantDoHint")}
                              >
                                {t("due.cantDo")}
                              </Button>
                            )}
                            <Button size="sm" onClick={() => setCompleteItem(item)}>
                              {t("due.complete")}
                            </Button>
                          </>
                        )}
                        </div>
                      </div>

                      {/* Evaluate — cleaning-specialist only, always last so the
                          row reads top-to-bottom as "handle it, then grade it". */}
                      {canEvaluate && !evaluateForbidden && onEvaluate && (
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Graded → one click to where that grade is kept
                              (the Evaluation tab, on this task's period). Kept
                              neutral: the green/red buttons already carry the
                              verdict. */}
                          {verdict && onOpenEvaluation && (
                            <button
                              type="button"
                              onClick={() => onOpenEvaluation(item.taskId)}
                              title={t("due.viewInEvaluationHint")}
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-medium text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
                            >
                              <Grid3x3 className="h-3 w-3 shrink-0" aria-hidden="true" />
                              {t("due.viewInEvaluation")}
                            </button>
                          )}
                          {/* Learned reactively from a 422 (this endpoint has
                              no completion data up front) — once known, stop
                              offering verdict clicks that will just 422
                              again (guide §2: locked means no verdict at
                              all, not just Pass), and show why instead of
                              only a toast that's already faded. Plain muted
                              text either way — the status pill already says
                              overdue, so this line needs no colour (it
                              repeated down every row as amber/red). */}
                          {lock && (
                            <span
                              className="text-[10px] font-medium text-muted-foreground"
                              title={t(
                                lock.reason === "period_not_finished"
                                  ? "due.lockedExplainPending"
                                  : "due.lockedExplainBlocked"
                              )}
                            >
                              {t(
                                lock.reason === "period_not_finished"
                                  ? "due.lockedShortPending"
                                  : "due.lockedShortBlocked"
                              )}
                            </span>
                          )}
                          <Button
                            variant="outline"
                            size="icon"
                            disabled={evaluating === item.taskId || lock != null}
                            title={
                              lock
                                ? t(
                                    lock.reason === "period_not_finished"
                                      ? "due.lockedExplainPending"
                                      : "due.lockedExplainBlocked"
                                  )
                                : t("due.evaluatePass")
                            }
                            onClick={() => void evaluate(item, verdict === "pass" ? "empty" : "pass")}
                            className={cn(
                              "h-8 w-8",
                              verdict === "pass"
                                ? "border-green-500/40 bg-green-500/15 text-green-600 hover:bg-green-500/20 hover:text-green-600 dark:text-green-400 dark:hover:text-green-400"
                                : "border-muted-foreground/20 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            )}
                          >
                            <Check className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            disabled={evaluating === item.taskId || lock != null}
                            title={
                              lock
                                ? t(
                                    lock.reason === "period_not_finished"
                                      ? "due.lockedExplainPending"
                                      : "due.lockedExplainBlocked"
                                  )
                                : t("due.evaluateFail")
                            }
                            onClick={() => void evaluate(item, verdict === "fail" ? "empty" : "fail")}
                            className={cn(
                              "h-8 w-8",
                              verdict === "fail"
                                ? "border-red-500/40 bg-red-500/15 text-red-600 hover:bg-red-500/20 hover:text-red-600 dark:text-red-400 dark:hover:text-red-400"
                                : "border-muted-foreground/20 text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                            )}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {completeItem && (
        <CompleteTaskDialog
          open={!!completeItem}
          onOpenChange={(o) => !o && setCompleteItem(null)}
          storeId={storeId}
          storeCode={storeCode}
          date={date}
          item={completeItem}
          onComplete={(payload) => onComplete(storeId, completeItem.taskId, payload)}
        />
      )}

      {notDoneItem && onDeclareNotDone && (
        <NotDoneDialog
          open={!!notDoneItem}
          onOpenChange={(o) => !o && setNotDoneItem(null)}
          date={date}
          item={notDoneItem}
          onDeclare={(payload) => onDeclareNotDone(storeId, notDoneItem.taskId, payload)}
        />
      )}

      {canOpenTask && (
        <DueTaskSheet
          storeId={storeId}
          taskId={detailItem?.taskId ?? null}
          fallbackName={detailItem?.label}
          open={detailOpen}
          onOpenChange={setDetailOpen}
        />
      )}

      {historyItem && (
        <HistoryDrawer
          open={!!historyItem}
          onOpenChange={(o) => !o && setHistoryItem(null)}
          storeId={storeId}
          taskId={historyItem.taskId}
          taskLabel={historyItem.label}
        />
      )}

      {canSendFeedback && (
        <FeedbackComposeDialog
          open={feedbackItem != null}
          onOpenChange={(o) => !o && setFeedbackItem(null)}
          storeId={storeId}
          storeName={storeName}
          task={feedbackItem ? { id: feedbackItem.taskId, name: feedbackItem.label } : null}
        />
      )}

      {/* Confirm undo */}
      <AlertDialog open={undoTarget != null} onOpenChange={(o) => !o && setUndoTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {undoTarget && isNotDoneStatus(undoTarget.status)
                ? t("due.undoDeclaredDialog.title")
                : t("due.undoDialog.title")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {undoTarget && isNotDoneStatus(undoTarget.status)
                ? t("due.undoDeclaredDialog.description", { label: undoTarget.label, date })
                : t("due.undoDialog.description", { label: undoTarget?.label ?? "", date })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={undoing != null}>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={undoing != null}
              onClick={(e) => {
                e.preventDefault();
                void confirmUndo();
              }}
            >
              {undoing != null && <Loader2 className="me-1.5 h-4 w-4 animate-spin" />}
              {undoTarget && isNotDoneStatus(undoTarget.status)
                ? t("due.undoDeclaredDialog.confirm")
                : t("due.undo")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
