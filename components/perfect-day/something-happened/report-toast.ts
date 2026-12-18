import { toast } from "sonner";
import type { TaskInstance } from "@/types/perfect-day.types";
import { UNDO_TOAST_MS } from "./constants";
import { errorText } from "./logic";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

interface ReportedToastInput {
  task: TaskInstance;
  /** "Cash pull · Pull". */
  label: string;
  /** Who may OK it, as words ("Upper MGMT or Schedule Specialist"); "" = no OK needed. */
  approvers: string;
  cancel: (task: TaskInstance) => Promise<unknown>;
  t: Translate;
}

/** Undo = the same call as "Cancel report"; the server refuses once something is answered or decided. */
async function undoReport({ task, label, cancel, t }: Omit<ReportedToastInput, "approvers">): Promise<void> {
  try {
    await cancel(task);
    toast.success(t("undone", { name: label }));
  } catch (err) {
    toast.error(errorText(err, t("undoFailed")));
  }
}

/** "Cash pull · Pull reported" with an Undo, shown once the report exists. */
export function showReportedToast(input: ReportedToastInput): void {
  const { label, approvers: role, t } = input;
  toast(t("reported", { name: label }), {
    description: role ? t("reportedHintOk", { role }) : t("reportedHint"),
    duration: UNDO_TOAST_MS,
    // A modal that is still open turns pointer events off for toasts.
    className: "pointer-events-auto",
    action: { label: t("undo"), onClick: () => void undoReport(input) },
  });
}
