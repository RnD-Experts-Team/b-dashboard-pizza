"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PerfectDayError } from "@/lib/api/services/perfect-day.service";
import { useInventoryEmployees } from "@/lib/hooks/use-inventory-employees";
import { absenceRequest, type AbsenceRequest } from "@/lib/perfect-day/absence";
import { MS_PER_MINUTE, REASON_MAX_LENGTH, REASON_MIN_LENGTH, SNOOZE_MINUTES } from "@/lib/perfect-day/constants";
import { ACTION_ICON, STATUS_ICON } from "@/lib/perfect-day/icons";
import { timeMs } from "@/lib/perfect-day/status";
import { playSfx } from "@/lib/uisfx/play";
import { askedSteps, completionReadiness, nextUnfinished, stepState } from "@/lib/perfect-day/readiness";
import { anyOfRoles } from "@/lib/perfect-day/roles";
import { clockTime } from "@/lib/perfect-day/when";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { cn } from "@/lib/utils";
import type { DisplayStatus, MissingItem, Step, TaskInstance } from "@/types/perfect-day.types";
import { AbsenceDialog } from "./absence-dialog";
import { TicketFromReport } from "./ticket-from-report";
import { CashContextCard } from "./cash-context";
import { HelpItems } from "./help-items";
import { ReasonDialog } from "./reason-dialog";
import { ExceptionSource } from "./detail/exception-source";
import { TaskHeader } from "./detail/task-header";
import { SlotStrip } from "./slot-strip";
import { StepCard } from "./step-card";
import { StepNav } from "./step-nav";
import { StepHistoryDialog } from "./step-history-dialog";
import { useDurationText } from "./use-when-text";
import { OverflowText } from "./overflow-text";
import { TONES } from "@/lib/perfect-day/palette";
import { taskName } from "@/lib/perfect-day/task-name";

const HTTP_UNPROCESSABLE = 422;
const HTTP_CONFLICT = 409;
const MarkDoneIcon = ACTION_ICON.markDone;
const SendIcon = ACTION_ICON.sendForApproval;
const ApproveIcon = ACTION_ICON.approve;
const RejectIcon = ACTION_ICON.reject;
const ReopenIcon = ACTION_ICON.reopen;
const ReportAgainIcon = ACTION_ICON.report;
const SnoozeIcon = ACTION_ICON.snooze;
const StampIcon = STATUS_ICON.waiting_approval;
const RejectedIcon = STATUS_ICON.rejected;
const CAN_REOPEN: readonly DisplayStatus[] = ["done", "skipped"];
/** Snooze quiets the alert of a task that is about to be, or already is, due. */
const SNOOZABLE: readonly DisplayStatus[] = ["soon", "due", "late"];
const EDITABLE: readonly DisplayStatus[] = ["open", "soon", "due", "late"];
/** The step list changes shape first (the finished one folds), then the next one is brought into view. */
const REVEAL_DELAY_MS = 60;

const byPosition = (a: Step, b: Step): number => a.position - b.position;

/** Progress bar scale. */
const PERCENT = 100;

// Runs of anything that is not a letter or a digit, in any script, become one space:
// matches ", " in "Count, then" and "!!" in "Done!!"; leaves "Count" and "٣" alone.
// https://regex101.com/?regex=%5B%5E%5Cp%7BL%7D%5Cp%7BN%7D%5D%2B&flags=gu&testString=Count%2C%20then%20Done!!
const words = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/** A tip that only says again what the description says is not shown. */
const repeats = (tip: string, description: string | null): boolean => !!description && words(description).includes(words(tip));

/** The template's tip, folded away behind "How to". */
function HowTo({ tip }: { tip: string }) {
  const t = useTranslations("perfectDay.detail");
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
      >
        {t("howTo")}
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && <p className="mt-1 whitespace-pre-line text-[11px] leading-snug text-muted-foreground">{tip}</p>}
    </div>
  );
}

/** "3 of 12 steps" over a thin bar. */
function StepsProgress({ done, total }: { done: number; total: number }) {
  const t = useTranslations("perfectDay.detail");
  const label = t("progress", { done, total });
  return (
    <div className="space-y-1">
      <p className="text-[11px] tabular-nums text-muted-foreground">{label}</p>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className="h-1 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none" style={{ width: `${(done / total) * PERCENT}%` }} />
      </div>
    </div>
  );
}

interface TaskDetailProps {
  task: TaskInstance;
  status: DisplayStatus;
  nowMs: number;
  /** Left out in history, which only reads. */
  tasks?: Pick<StoreTasks, "saveStep" | "complete" | "skip" | "snooze" | "reopen" | "report" | "reportIt">;
  /** History: nothing can be changed, no Done / Skip / Reopen. */
  readOnly?: boolean;
  onOpenTask: (id: number) => void;
  /** No header: the view around it already names the task (Task review, an employee's tasks). */
  compact?: boolean;
  /** A narrow panel (the Screens view): the header leaves out the last seven days. */
  narrow?: boolean;
  /**
   * The viewer decides this report: the steps are read-only and the pinned footer reads
   * Reject / Approve in place of Skip / Mark done. Reject throws to keep its dialog open.
   */
  decide?: { approve(): Promise<void>; reject(reason: string): Promise<void> };
  /** A task of this view was marked done (not sent for approval): the board says "… done · 6 of 12". Without it a plain toast is shown. */
  onDone?: (task: TaskInstance) => void;
  /** A 30-minute check: the day's slots of its template, for the strip (empty for any other task). */
  slots?: TaskInstance[];
}

/** Everything a task holds: how to, help, the checklist of steps, and the one main action: Done. */
export function TaskDetail(props: TaskDetailProps) {
  // Another task starts from its own first open step.
  return <TaskDetailBody key={props.task.id} {...props} />;
}

/**
 * The pinned footer. In a panel (padded by the panel) it reaches edge to edge over the padding; on the page the
 * detail has no card or padding around it any more, so it is its own bordered bar (a negative margin there made
 * the pane scroll sideways).
 */
function footerClass(compact: boolean | undefined, narrow: boolean | undefined): string {
  if (compact) return "pt-1";
  if (narrow) return "-mx-3 -mb-3 rounded-b-xl border-t border-border bg-card px-3 pt-3 pb-3 lg:sticky lg:bottom-0 lg:z-10";
  return "rounded-xl border border-border bg-card px-3 py-3 lg:sticky lg:bottom-0 lg:z-10";
}

/** The roles that may OK a task before it is sent: read from the template's types, since the approval itself starts when the task is sent. */
function approvalRolesOf(task: TaskInstance, reportIt: StoreTasks["reportIt"] | undefined): string[] {
  const template = reportIt?.find((item) => item.id === task.template.id);
  return template?.types.find((type) => type.id === task.report_type?.id)?.approval_roles ?? [];
}

function TaskDetailBody({ task, status, nowMs, tasks, readOnly = false, onOpenTask, compact, narrow, decide, onDone, slots = [] }: TaskDetailProps) {
  const t = useTranslations("perfectDay.detail");
  const tApproval = useTranslations("perfectDay.approval");
  const tSkip = useTranslations("perfectDay.skip");
  const tAlert = useTranslations("perfectDay.alert");
  const tReject = useTranslations("perfectDay.reject");
  const durationText = useDurationText();
  const [busy, setBusy] = useState<"complete" | "reopen" | "approve" | "again" | "snooze" | null>(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [historyStep, setHistoryStep] = useState<Step | null>(null);
  const [refused, setRefused] = useState<MissingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipOpen, setSkipOpen] = useState(false);
  const [absence, setAbsence] = useState<AbsenceRequest | null>(null);
  /** An equipment report asked for a maintenance ticket: the form opens filled from its answers. */
  const [ticketFor, setTicketFor] = useState<TaskInstance | null>(null);
  /** The step open on screen; undefined until the first open step is picked. */
  const [openId, setOpenId] = useState<number | null | undefined>(undefined);

  const steps = useMemo(() => askedSteps(task.steps ?? []).sort(byPosition), [task.steps]);
  const readiness = useMemo(() => completionReadiness({ steps }), [steps]);
  const editable = !readOnly && !decide && !!tasks && EDITABLE.includes(status);
  const locale = useLocale();
  // Any one of the roles decides: "Upper MGMT or Schedule Specialist".
  const approvalRole = anyOfRoles(task.approval?.role_names ?? approvalRolesOf(task, tasks?.reportIt), locale);
  const sendsForApproval = editable && !!approvalRole;
  const MainIcon = sendsForApproval ? SendIcon : MarkDoneIcon;
  const canReportAgain = !readOnly && !decide && !!tasks && status === "rejected";
  const doneCount = useMemo(() => steps.filter((s) => stepState(s) === "done").length, [steps]);
  // What the server refused per step; a card shows only what its step still lacks, so a fixed step is not marked.
  const refusedByStep = useMemo(() => new Map((refused ?? []).map((item) => [item.step_id, item.needs])), [refused]);
  // One list of the store's employees for every employee step of the task (and its collapsed lines).
  const employees = useInventoryEmployees(steps.some((s) => s.answer_type === "employee" || s.item_source === "employees") ? task.store_id : null);

  // The first step still to do is the one open; when the task stops being editable everything folds.
  const [wasEditable, setWasEditable] = useState(editable);
  if (wasEditable !== editable) {
    setWasEditable(editable);
    setOpenId(editable ? undefined : null);
  }
  if (openId === undefined && editable && steps.length > 0) setOpenId(nextUnfinished(steps)?.id ?? null);
  const open = openId ?? null;
  /** With room beside it, the open step stands alone next to the list of steps (only while there is work to do). */
  const guided = editable && steps.length > 1 && open !== null;

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  const listRef = useRef<HTMLOListElement>(null);
  /** Each step's "send what was typed" and the saves still on their way: "Done" waits for both. */
  const flushers = useRef(new Map<number, () => void>());
  const saving = useRef(new Set<Promise<unknown>>());

  const registerFlush = useCallback((stepId: number, flush: (() => void) | null) => {
    if (flush) flushers.current.set(stepId, flush);
    else flushers.current.delete(stepId);
  }, []);

  /** Smoothly, unless the person asked for less motion. */
  const reveal = useCallback((stepId: number) => {
    window.setTimeout(() => {
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      listRef.current?.querySelector(`[data-step-id="${stepId}"]`)?.scrollIntoView({ block: "nearest", behavior });
    }, REVEAL_DELAY_MS);
  }, []);

  /** A step just became complete: the next one to do opens, unless the person already went elsewhere. */
  const advance = useCallback(
    (stepId: number, latest: Step[]) => {
      if (openRef.current !== stepId) return;
      const next = nextUnfinished(askedSteps(latest).sort(byPosition), stepId);
      setOpenId(next?.id ?? null);
      if (next) reveal(next.id);
    },
    [reveal],
  );

  /**
   * Saves a step, then, when the choice was "didn't come", opens the absence dialog here:
   * the dialog must outlive the step card. The server sends `action` only when the choice
   * changed, so this does not repeat for the same answer.
   */
  type SaveStep = ComponentProps<typeof StepCard>["onSave"];
  const saveAndOfferAbsence = async (...[stepId, input]: Parameters<SaveStep>): Promise<Awaited<ReturnType<SaveStep>>> => {
    if (!tasks) throw new Error(t("failed"));
    const res = await tasks.saveStep(task, stepId, input);
    const request = absenceRequest(res, stepId);
    if (request) setAbsence(request);
    if (res.action === "maintenance_ticket") setTicketFor(res.task);
    return res;
  };
  /** Drops a save from the "still on its way" set once it has settled, however it ended. */
  const forgetWhenSettled = async (job: Promise<unknown>): Promise<void> => {
    await Promise.allSettled([job]);
    saving.current.delete(job);
  };
  const saveStep: SaveStep = (stepId, input) => {
    const job = saveAndOfferAbsence(stepId, input);
    saving.current.add(job);
    void forgetWhenSettled(job);
    return job;
  };
  /** Waits until no save is on its way, including saves started while waiting. */
  const settleSaves = async (): Promise<void> => {
    if (saving.current.size === 0) return;
    await Promise.allSettled([...saving.current]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await settleSaves();
  };

  const markDone = async () => {
    if (!tasks) return;
    setBusy("complete");
    setError(null);
    setRefused(null);
    try {
      // A number typed a moment ago, or an upload still going, must reach the server before "Done" does.
      flushers.current.forEach((flush) => flush());
      await settleSaves();
      await tasks.complete(task);
      playSfx("success");
      if (sendsForApproval) toast.success(tApproval("toast.sent", { name: taskName(task) }));
      else if (onDone) onDone(task);
      else toast.success(t("done", { name: taskName(task) }));
    } catch (err) {
      if (err instanceof PerfectDayError && err.status === HTTP_UNPROCESSABLE && err.missing.length > 0) {
        setRefused(err.missing);
        const first = err.missing[0]?.step_id;
        if (first !== undefined) {
          setOpenId(first);
          reveal(first);
        }
      } else setError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(null);
    }
  };

  const reopen = async () => {
    if (!tasks) return;
    setBusy("reopen");
    setError(null);
    try {
      await tasks.reopen(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(null);
    }
  };

  const snooze = async () => {
    if (!tasks) return;
    setBusy("snooze");
    setError(null);
    try {
      await tasks.snooze(task, SNOOZE_MINUTES);
      toast.success(t("snoozed", { minutes: SNOOZE_MINUTES }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tAlert("snoozeFailed"));
    } finally {
      setBusy(null);
    }
  };

  const approve = async () => {
    if (!decide) return;
    setBusy("approve");
    setError(null);
    try {
      await decide.approve();
      toast.success(tApproval("toast.approved", { name: taskName(task) }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tApproval("failed"));
    } finally {
      setBusy(null);
    }
  };

  /** Somebody else decided first (409): say so and let the list refetch; any other failure keeps the dialog open. */
  const reject = async (reason: string): Promise<void> => {
    try {
      await decide?.reject(reason);
    } catch (err) {
      if (err instanceof PerfectDayError && err.status === HTTP_CONFLICT) {
        toast.error(err.message);
        return;
      }
      throw err;
    }
  };

  /** A new report of the same template and type, with the old note, opened at once. */
  const reportAgain = async () => {
    if (!tasks) return;
    setBusy("again");
    setError(null);
    try {
      const created = await tasks.report(task.template.id, { reportTypeId: task.report_type?.id, note: task.note ?? undefined });
      onOpenTask(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusy(null);
    }
  };

  const approval = task.approval;
  const decidedTime = clockTime(approval?.decided_at);
  const sentAgo = approval ? durationText(Math.max(0, Math.floor((nowMs - (timeMs(approval.requested_at) ?? nowMs)) / MS_PER_MINUTE))) : "";
  const clock = useMemo(() => new Date(nowMs), [nowMs]);
  const description = task.template.description?.trim() || null;
  const tip = task.template.tip?.trim() || null;

  /** Goes to a step the person picked. */
  const goTo = (stepId: number) => {
    setOpenId(stepId);
    reveal(stepId);
  };

  return (
    <div className="@container/task space-y-4">
      {!compact && <TaskHeader task={task} status={status} now={clock} steps={{ done: doneCount, total: steps.length }} narrow={narrow} />}
      {task.exception && <ExceptionSource exception={task.exception} onOpenTask={onOpenTask} />}
      {slots.length > 1 && <SlotStrip slots={slots} nowMs={nowMs} currentId={task.id} onOpen={onOpenTask} />}

      {/* "0 of 1 steps" says nothing a one-step task does not already show. The header says it when there is one. */}
      {compact && steps.length > 1 && <StepsProgress done={doneCount} total={steps.length} />}

      {task.note && <p className="whitespace-pre-line break-words text-xs leading-snug">{task.note}</p>}
      {description && <p className="text-xs leading-snug text-muted-foreground">{description}</p>}
      {tip && !repeats(tip, description) && <HowTo tip={tip} />}
      <HelpItems items={task.template.help} />

      {status === "upcoming" && <p className="text-[11px] text-muted-foreground">{t("notYet")}</p>}
      {/* The header says who finished it, or why it was skipped; without a header it is said here. */}
      {compact && status === "skipped" && task.skip_reason && (
        <p className="text-[11px] text-muted-foreground">{t("skippedBecause", { reason: task.skip_reason })}</p>
      )}
      {compact && task.completed_by && status === "done" && (
        <p className="text-[11px] text-muted-foreground">{t("doneBy", { name: task.completed_by.name })}</p>
      )}
      {sendsForApproval && task.report_type && approvalRole && (
        <p className="text-[11px] text-muted-foreground">{tApproval("typeNeedsOk", { type: task.report_type.label, role: approvalRole })}</p>
      )}
      {decide && approval && (
        <p className="text-[11px] text-muted-foreground">{tApproval("from", { name: task.completed_by?.name ?? "", ago: sentAgo })}</p>
      )}
      {!decide && status === "waiting_approval" && approval && (
        <p className="text-[11px] text-muted-foreground">{tApproval("sentLine", { time: clockTime(approval.requested_at), role: anyOfRoles(approval.role_names, locale) })}</p>
      )}
      {approval?.status === "approved" && approval.decided_by && (
        <p className="text-[11px] text-muted-foreground">{tApproval("approvedBy", { name: approval.decided_by.name, time: decidedTime })}</p>
      )}
      {status === "rejected" && approval && (
        <div className="space-y-1 rounded-lg border border-input p-2.5 text-xs">
          <p className="flex items-center gap-1.5 font-medium">
            <RejectedIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            {approval.decided_by ? tApproval("rejectedBy", { name: approval.decided_by.name, time: decidedTime }) : tApproval("rejectedLabel")}
          </p>
          {approval.reason && <p className="whitespace-pre-line break-words text-muted-foreground">{approval.reason}</p>}
        </div>
      )}

      <div className={cn("space-y-4", guided && "@2xl/task:grid @2xl/task:grid-cols-[15rem_minmax(0,1fr)] @2xl/task:items-start @2xl/task:gap-5 @2xl/task:space-y-0")}>
        {(guided || task.context) && (
          <div className="flex flex-col gap-4">
            {task.context && <CashContextCard context={task.context} />}
            {guided && (
              <div className="hidden @2xl/task:order-first @2xl/task:block">
                <StepNav steps={steps} openId={open} refused={refusedByStep} employees={employees} onPick={goTo} />
              </div>
            )}
          </div>
        )}
        {steps.length > 0 && (
          <ol ref={listRef} className="space-y-2.5">
            {steps.map((step, index) => (
              <StepCard
                key={step.id}
                step={step}
                index={index}
                readOnly={!editable}
                open={open === step.id}
                aside={guided && open !== step.id}
                onToggle={() => setOpenId(open === step.id ? null : step.id)}
                onBack={steps[index - 1] && (() => goTo(steps[index - 1].id))}
                onNext={steps[index + 1] && (() => goTo(steps[index + 1].id))}
                refused={refusedByStep.get(step.id) ?? null}
                employees={employees}
                subjectName={task.subject_name}
                onSave={saveStep}
                onStepComplete={advance}
                registerFlush={registerFlush}
                onOpenTask={onOpenTask}
                onShowHistory={() => setHistoryStep(step)}
              />
            ))}
          </ol>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      {(editable || decide || canReportAgain) && (
        // The card's own footer: edge to edge, solid, pinned to the bottom of the open task
        // only in the side-by-side layout (stacked, it ends the task so app bars never cover it).
        <div
          className={cn(
            "flex flex-col gap-1.5",
            footerClass(compact, narrow),
          )}
        >
          {sendsForApproval && approvalRole && (
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <StampIcon className="size-3 shrink-0" aria-hidden="true" />
              {tApproval("needsOk", { role: approvalRole })}
            </p>
          )}
          <div className="flex items-center gap-3">
            {editable && (
              <>
                <Button type="button" variant="ghost" size="sm" className="h-8 px-3 text-xs text-muted-foreground" disabled={busy !== null} onClick={() => setSkipOpen(true)}>
                  {t("skip")}
                </Button>
                {tasks && SNOOZABLE.includes(status) && (
                  <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-3 text-xs text-muted-foreground" disabled={busy !== null} onClick={() => void snooze()}>
                    {busy === "snooze" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <SnoozeIcon className="size-3.5" aria-hidden="true" />}
                    {t("snooze")}
                  </Button>
                )}
                <OverflowText
                  as="p"
                  className="min-w-0 flex-1 truncate text-end text-xs tabular-nums"
                  fullText={readiness.ready ? t("allSet") : t("stepsLeft", { n: readiness.missing.length })}
                >
                  {readiness.ready ? (
                    <span className={`inline-flex items-center gap-1.5 ${TONES.done.text}`}>
                      <MarkDoneIcon className="size-3.5" aria-hidden="true" />
                      {t("allSet")}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{t("stepsLeft", { n: readiness.missing.length })}</span>
                  )}
                </OverflowText>
                <Button
                  type="button"
                  variant={readiness.ready ? "default" : "outline"}
                  size="sm"
                  className="h-8 gap-1.5 px-4 text-xs"
                  disabled={busy !== null}
                  onClick={() => void markDone()}
                >
                  {busy === "complete" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <MainIcon className="size-3.5" aria-hidden="true" />}
                  {sendsForApproval ? tApproval("send") : t("doneButton")}
                </Button>
              </>
            )}
            {decide && (
              <>
                <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 px-3 text-xs" disabled={busy !== null} onClick={() => setRejectOpen(true)}>
                  <RejectIcon className="size-3.5" aria-hidden="true" />
                  {tApproval("reject")}
                </Button>
                <span className="flex-1" />
                <Button type="button" size="sm" className="h-8 gap-1.5 px-4 text-xs" disabled={busy !== null} onClick={() => void approve()}>
                  {busy === "approve" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <ApproveIcon className="size-3.5" aria-hidden="true" />}
                  {tApproval("approve")}
                </Button>
              </>
            )}
            {canReportAgain && (
              <>
                <span className="flex-1" />
                <Button type="button" size="sm" className="h-8 gap-1.5 px-4 text-xs" disabled={busy !== null} onClick={() => void reportAgain()}>
                  {busy === "again" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <ReportAgainIcon className="size-3.5" aria-hidden="true" />}
                  {tApproval("reportAgain")}
                </Button>
              </>
            )}
          </div>
        </div>
      )}

      {!readOnly && !decide && tasks && !approval && CAN_REOPEN.includes(status) && (
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 px-2 text-xs" disabled={busy !== null} onClick={() => void reopen()}>
          {busy === "reopen" ? <Loader2 className="size-3 animate-spin" aria-hidden="true" /> : <ReopenIcon className="size-3" aria-hidden="true" />}
          {t("reopen")}
        </Button>
      )}

      {ticketFor && <TicketFromReport task={ticketFor} onClose={() => setTicketFor(null)} />}
      {absence && <AbsenceDialog key={`${absence.action}:${absence.assignmentId}`} request={absence} onClose={() => setAbsence(null)} />}

      <ReasonDialog
        open={skipOpen}
        onOpenChange={setSkipOpen}
        copy={{
          title: tSkip("title"),
          description: tSkip("description", { name: taskName(task) }),
          reason: tSkip("reason"),
          placeholder: tSkip("placeholder"),
          cancel: tSkip("cancel"),
          confirm: tSkip("confirm"),
          failed: tSkip("failed"),
        }}
        onConfirm={async (reason) => {
          if (tasks) await tasks.skip(task, reason);
        }}
      />

      {decide && (
        <ReasonDialog
          open={rejectOpen}
          onOpenChange={setRejectOpen}
          minLength={REASON_MIN_LENGTH}
          maxLength={REASON_MAX_LENGTH}
          copy={{
            title: tReject("title"),
            description: tReject("description"),
            reason: tReject("reason"),
            placeholder: tReject("placeholder"),
            cancel: tReject("cancel"),
            confirm: tReject("confirm"),
            failed: tReject("failed"),
            tooShort: tReject("tooShort", { min: REASON_MIN_LENGTH }),
            tooLong: tReject("tooLong", { max: REASON_MAX_LENGTH }),
          }}
          onConfirm={reject}
        />
      )}

      {historyStep && (
        <StepHistoryDialog
          open
          onOpenChange={(next) => !next && setHistoryStep(null)}
          store={task.store_id}
          taskId={task.id}
          step={historyStep}
          employees={employees}
        />
      )}
    </div>
  );
}
