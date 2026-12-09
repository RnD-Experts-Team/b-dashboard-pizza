"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { maintenanceWorkflowService } from "@/lib/api/services/maintenance-workflow.service";
import { APPROVAL_DECISIONS, vocabOptions, vocabText } from "@/lib/maintenance/vocabulary";
import type {
  Approval,
  ApprovalDecision,
  InfoRequest,
  Inspection,
  IssueSchedule,
  IssueWarranty,
  ScheduleDelay,
} from "@/types/maintenance-system";
import { DatePicker, Segmented } from "../../form-bits";
import { TechnicianPicker } from "../technician-picker";
import { ActionDialog, Field, useDialogSubmit } from "../dialog-kit";
import { amountOrNull } from "../format";
import { TimeWindowFields, timeWindowError } from "./booking-dialogs";
import { AmountInput } from "./inspection-approval-dialogs";
import type { StepDialogProps } from "./types";

/**
 * Editing an issue's records (MAINTENANCE §7): the old version is kept,
 * marked mistaken, and the new one says who edited it. The issue's step never
 * moves. One small form per record, filled with what it says now.
 */
export type EditTarget =
  | { kind: "infoRequest"; record: InfoRequest }
  | { kind: "inspection"; record: Inspection }
  | { kind: "approval"; record: Approval }
  | { kind: "schedule"; record: IssueSchedule }
  | { kind: "delay"; record: ScheduleDelay; scheduleId: number }
  | { kind: "warranty"; record: IssueWarranty };

export type EditKind = EditTarget["kind"];

type EditProps<T extends EditTarget> = StepDialogProps & { target: T };

/** The money field's text: "12.50", or "" for none. */
function moneyText(value: string | number | null | undefined): string {
  return value == null ? "" : String(value);
}

/** Length of "HH:MM". */
const CLOCK_LENGTH = 5;

/** "09:00" from "09:00" or "09:00:00". */
function clock(value: string | null | undefined): string {
  return value ? value.slice(0, CLOCK_LENGTH) : "";
}

type Editor = (props: EditProps<EditTarget>) => ReactNode;

/** One form per kind of record. */
const EDITORS: Record<EditKind, Editor> = {
  infoRequest: (p) => <EditInfoRequest {...(p as EditProps<Extract<EditTarget, { kind: "infoRequest" }>>)} />,
  inspection: (p) => <EditInspection {...(p as EditProps<Extract<EditTarget, { kind: "inspection" }>>)} />,
  approval: (p) => <EditApproval {...(p as EditProps<Extract<EditTarget, { kind: "approval" }>>)} />,
  schedule: (p) => <EditSchedule {...(p as EditProps<Extract<EditTarget, { kind: "schedule" }>>)} />,
  delay: (p) => <EditDelay {...(p as EditProps<Extract<EditTarget, { kind: "delay" }>>)} />,
  warranty: (p) => <EditWarranty {...(p as EditProps<Extract<EditTarget, { kind: "warranty" }>>)} />,
};

export function EditRecordDialog(props: StepDialogProps & { target: EditTarget }) {
  return <>{EDITORS[props.target.kind](props)}</>;
}

/* ── A question (and its answer) ─────────────────────────────────────────── */

function EditInfoRequest({ open, onOpenChange, run, target }: EditProps<{ kind: "infoRequest"; record: InfoRequest }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const r = target.record;
  const answered = Boolean(r.answeredAt);
  const [question, setQuestion] = useState(r.question);
  const [answer, setAnswer] = useState(r.answer ?? "");
  const [who, setWho] = useState(r.answeredByName ?? "");
  const dirty = question !== r.question || answer !== (r.answer ?? "") || who !== (r.answeredByName ?? "");

  async function onSubmit() {
    const missing: Record<string, string> = {};
    if (!question.trim()) missing.question = t("tickets.dialogs.askStore.questionRequired");
    if (answered && !answer.trim()) missing.answer = t("tickets.dialogs.answer.answerRequired");
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const ok = await form.submit(
      () =>
        run((key) =>
          maintenanceWorkflowService.editInfoRequest(key, r.id, {
            question: question.trim(),
            ...(answered ? { answer: answer.trim(), answeredByName: who.trim() || null } : {}),
          }),
        ),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.infoRequest")}
      description={t("tickets.edit.help")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-question" label={t("tickets.dialogs.askStore.question")} required error={form.fieldError("question")}>
        <Textarea id="edit-question" value={question} onChange={(e) => setQuestion(e.target.value)} className="min-h-20" />
      </Field>
      {answered ? (
        <>
          <Field id="edit-answer" label={t("tickets.dialogs.answer.answer")} required error={form.fieldError("answer")}>
            <Textarea id="edit-answer" value={answer} onChange={(e) => setAnswer(e.target.value)} className="min-h-20" />
          </Field>
          <Field id="edit-who" label={t("tickets.edit.answeredBy")} help={t("common.optional")} error={form.fieldError("answered_by_name")}>
            <Input id="edit-who" value={who} onChange={(e) => setWho(e.target.value)} maxLength={120} />
          </Field>
        </>
      ) : null}
    </ActionDialog>
  );
}

/* ── An inspection (fee; result once done) ───────────────────────────────── */

function EditInspection({ open, onOpenChange, run, target }: EditProps<{ kind: "inspection"; record: Inspection }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const i = target.record;
  const done = i.status === "done";
  const [fee, setFee] = useState(moneyText(i.inspectionFee));
  const [findings, setFindings] = useState(i.findings ?? "");
  const [repair, setRepair] = useState(i.recommendedRepair ?? "");
  const [parts, setParts] = useState(i.partsNeeded ?? "");
  const [estimate, setEstimate] = useState(moneyText(i.estimatedCost));
  const dirty =
    fee !== moneyText(i.inspectionFee) ||
    findings !== (i.findings ?? "") ||
    repair !== (i.recommendedRepair ?? "") ||
    parts !== (i.partsNeeded ?? "") ||
    estimate !== moneyText(i.estimatedCost);

  async function onSubmit() {
    const missing: Record<string, string> = {};
    if (fee.trim() && amountOrNull(fee) == null) missing.inspection_fee = t("tickets.dialogs.amountInvalid");
    if (done && !findings.trim()) missing.findings = t("tickets.dialogs.inspection.findingsRequired");
    if (done && estimate.trim() && amountOrNull(estimate) == null) missing.estimated_cost = t("tickets.dialogs.amountInvalid");
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const ok = await form.submit(
      () =>
        run((key) =>
          maintenanceWorkflowService.editInspection(key, i.id, {
            inspectionFee: amountOrNull(fee),
            ...(done
              ? {
                  findings: findings.trim(),
                  recommendedRepair: repair.trim() || null,
                  partsNeeded: parts.trim() || null,
                  estimatedCost: amountOrNull(estimate),
                }
              : {}),
          }),
        ),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.inspection")}
      description={done ? t("tickets.edit.help") : t("tickets.edit.inspectionNotDone")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-fee" label={t("tickets.dialogs.booking.fee")} help={t("common.optional")} error={form.fieldError("inspection_fee")}>
        <AmountInput id="edit-fee" value={fee} onChange={setFee} invalid={Boolean(form.fieldError("inspection_fee"))} />
      </Field>
      {done ? (
        <>
          <Field id="edit-findings" label={t("tickets.work.findings")} required error={form.fieldError("findings")}>
            <Textarea id="edit-findings" value={findings} onChange={(e) => setFindings(e.target.value)} className="min-h-20" />
          </Field>
          <Field id="edit-estimate" label={t("tickets.dialogs.inspection.estimate")} error={form.fieldError("estimated_cost")}>
            <AmountInput id="edit-estimate" value={estimate} onChange={setEstimate} invalid={Boolean(form.fieldError("estimated_cost"))} />
          </Field>
          <Field id="edit-repair" label={t("tickets.work.recommendedRepair")} error={form.fieldError("recommended_repair")}>
            <Textarea id="edit-repair" value={repair} onChange={(e) => setRepair(e.target.value)} className="min-h-16" />
          </Field>
          <Field id="edit-parts" label={t("tickets.work.partsNeeded")} error={form.fieldError("parts_needed")}>
            <Textarea id="edit-parts" value={parts} onChange={(e) => setParts(e.target.value)} className="min-h-16" />
          </Field>
        </>
      ) : null}
    </ActionDialog>
  );
}

/* ── A recorded decision ─────────────────────────────────────────────────── */

function EditApproval({ open, onOpenChange, run, target }: EditProps<{ kind: "approval"; record: Approval }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const a = target.record;
  const [decision, setDecision] = useState<ApprovalDecision>(a.decision);
  const [amount, setAmount] = useState(moneyText(a.amount));
  const [approver, setApprover] = useState(a.approverName);
  const [note, setNote] = useState(a.note ?? "");
  const dirty = decision !== a.decision || amount !== moneyText(a.amount) || approver !== a.approverName || note !== (a.note ?? "");

  async function onSubmit() {
    const missing: Record<string, string> = {};
    const value = amountOrNull(amount);
    if (value == null) missing.amount = t("tickets.dialogs.amountRequired");
    if (!approver.trim()) missing.approver_name = t("tickets.dialogs.approval.approverRequired");
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const ok = await form.submit(
      () =>
        run((key) =>
          maintenanceWorkflowService.editApproval(key, a.id, {
            amount: value as string,
            decision,
            approverName: approver.trim(),
            note: note.trim() || null,
            inspectionId: a.inspectionId,
          }),
        ),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.approval")}
      description={t("tickets.edit.help")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field label={t("tickets.dialogs.approval.decision")} required error={form.fieldError("decision")}>
        <Segmented
          value={decision}
          onChange={setDecision}
          options={vocabOptions(APPROVAL_DECISIONS).map((o) => ({ value: o.value as ApprovalDecision, label: vocabText(t, o) }))}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="edit-amount" label={t("common.amount")} required error={form.fieldError("amount")}>
          <AmountInput id="edit-amount" value={amount} onChange={setAmount} invalid={Boolean(form.fieldError("amount"))} />
        </Field>
        <Field id="edit-approver" label={t("tickets.dialogs.approval.approver")} required error={form.fieldError("approver_name")}>
          <Input id="edit-approver" value={approver} onChange={(e) => setApprover(e.target.value)} />
        </Field>
      </div>
      <Field id="edit-note" label={t("common.note")} error={form.fieldError("note")}>
        <Textarea id="edit-note" value={note} onChange={(e) => setNote(e.target.value)} className="min-h-16" />
      </Field>
    </ActionDialog>
  );
}

/* ── A booking ───────────────────────────────────────────────────────────── */

function EditSchedule({ open, onOpenChange, run, target, issue, storeNumber }: EditProps<{ kind: "schedule"; record: IssueSchedule }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const b = target.record;
  const [technicianId, setTechnicianId] = useState<number | null>(b.technician?.id ?? null);
  const [date, setDate] = useState(b.date);
  const [time, setTime] = useState(clock(b.time));
  const [timeTo, setTimeTo] = useState(clock(b.timeTo));
  const [expected, setExpected] = useState(b.expectedCompletionDate ?? "");
  const urgent = (issue.assignedPriority ?? issue.priority).value === "urgent";
  const dirty =
    technicianId !== (b.technician?.id ?? null) ||
    date !== b.date ||
    time !== clock(b.time) ||
    timeTo !== clock(b.timeTo) ||
    expected !== (b.expectedCompletionDate ?? "");

  async function onSubmit() {
    const missing: Record<string, string> = {};
    if (!technicianId) missing.technician_id = t("tickets.dialogs.booking.technicianRequired");
    if (!date) missing.date = t("tickets.dialogs.booking.dateRequired");
    const windowError = timeWindowError(time, timeTo);
    if (windowError) missing[windowError === "start" ? "time" : "time_to"] = t(`tickets.dialogs.booking.window.${windowError}`);
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const ok = await form.submit(
      () =>
        run((key) =>
          maintenanceWorkflowService.editSchedule(key, b.id, {
            technicianId: technicianId as number,
            date,
            time: time || null,
            timeTo: timeTo || null,
            expectedCompletionDate: b.kind === "work" ? expected || null : null,
          }),
        ),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.schedule")}
      description={t("tickets.edit.scheduleHelp")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-technician" label={t("tickets.edit.technician")} required error={form.fieldError("technician_id")}>
        <TechnicianPicker
          id="edit-technician"
          storeNumber={storeNumber}
          catalogIssueId={issue.issue?.id ?? null}
          urgent={urgent}
          value={technicianId}
          onChange={setTechnicianId}
          invalid={Boolean(form.fieldError("technician_id"))}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("tickets.edit.day")} required error={form.fieldError("date")}>
          <DatePicker value={date} onChange={setDate} placeholder={t("tickets.dialogs.booking.pickDay")} />
        </Field>
        <TimeWindowFields from={time} to={timeTo} onFrom={setTime} onTo={setTimeTo} fromError={form.fieldError("time")} toError={form.fieldError("time_to")} />
      </div>
      {b.kind === "work" ? (
        <Field label={t("tickets.work.expectedCompletion")} error={form.fieldError("expected_completion_date")}>
          <DatePicker value={expected} onChange={setExpected} placeholder={t("tickets.dialogs.booking.pickDay")} />
        </Field>
      ) : null}
    </ActionDialog>
  );
}

/* ── Why a booking was moved ─────────────────────────────────────────────── */

function EditDelay({ open, onOpenChange, run, target }: EditProps<{ kind: "delay"; record: ScheduleDelay; scheduleId: number }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const d = target.record;
  const [reason, setReason] = useState(d.reason);
  const dirty = reason !== d.reason;

  async function onSubmit() {
    if (!reason.trim()) return form.setFieldErrors({ reason: t("tickets.dialogs.reasonRequired") });
    const ok = await form.submit(
      () => run((key) => maintenanceWorkflowService.editDelay(key, target.scheduleId, d.id, { reason: reason.trim() })),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.delay")}
      description={t("tickets.edit.help")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-reason" label={t("common.reason")} required error={form.fieldError("reason")}>
        <Textarea id="edit-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" />
      </Field>
    </ActionDialog>
  );
}

/* ── A warranty ──────────────────────────────────────────────────────────── */

function EditWarranty({ open, onOpenChange, run, target }: EditProps<{ kind: "warranty"; record: IssueWarranty }>) {
  const t = useTranslations("maintenanceSystem");
  const form = useDialogSubmit();
  const w = target.record;
  const [body, setBody] = useState(w.body ?? "");
  const [until, setUntil] = useState(w.expiryDate ?? "");
  const dirty = body !== (w.body ?? "") || until !== (w.expiryDate ?? "");

  async function onSubmit() {
    const missing: Record<string, string> = {};
    if (!body.trim()) missing.body = t("tickets.dialogs.workDone.warrantyBodyRequired");
    if (!until) missing.expiry_date = t("tickets.dialogs.workDone.warrantyDateRequired");
    if (Object.keys(missing).length) return form.setFieldErrors(missing);
    const ok = await form.submit(
      () => run((key) => maintenanceWorkflowService.editWarranty(key, w.id, { body: body.trim(), expiryDate: until })),
      t("tickets.edit.saved"),
    );
    if (ok) onOpenChange(false);
  }

  return (
    <ActionDialog
      open={open}
      onOpenChange={onOpenChange}
      form={form}
      dirty={dirty}
      title={t("tickets.edit.titles.warranty")}
      description={t("tickets.edit.help")}
      submitLabel={t("tickets.edit.save")}
      canSubmit={dirty}
      onSubmit={() => void onSubmit()}
    >
      <Field id="edit-warranty" label={t("tickets.dialogs.workDone.warranty")} required error={form.fieldError("body")}>
        <Textarea id="edit-warranty" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-16" />
      </Field>
      <Field label={t("tickets.dialogs.workDone.warrantyUntil")} required error={form.fieldError("expiry_date")}>
        <DatePicker value={until} onChange={setUntil} placeholder={t("tickets.dialogs.booking.pickDay")} />
      </Field>
    </ActionDialog>
  );
}
