"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CreateTicketDialog } from "@/components/maintenance-tickets/create-ticket-dialog";
import { maintenanceTicketsService } from "@/lib/api/services/maintenance-tickets.service";
import type { CatalogIssue } from "@/types/maintenance-tickets.types";
import type { Step, TaskInstance } from "@/types/perfect-day.types";

// A question mark or colon (and spaces) at the end of a step title: "Which equipment? " becomes "Which equipment".
// Tester: https://regex101.com/?flavor=javascript&regex=%5B%3F%3A%5D%2B%5Cs*%24&testString=Which%20equipment%3F%20
const TRAILING_MARK = /[?:]+\s*$/;

/** The answer of a step as words, for the ticket's description; null when it says nothing. */
function answerWords(step: Step): string | null {
  const result = step.result;
  if (!result) return null;
  const choice = step.choices.find((candidate) => candidate.id === result.choice_id);
  // The choice that opened the ticket says nothing the ticket needs.
  if (choice?.action === "maintenance_ticket") return null;
  const words = choice?.label ?? result.value_date ?? result.value_text ?? (result.value_number === null ? null : String(result.value_number));
  return words && words.trim() ? words.trim() : null;
}

/** What a report hands the ticket: the equipment (the report's subject) and its answers, one per line. */
export function ticketPrefill(task: TaskInstance): { title: string; description: string } {
  const lines = (task.steps ?? []).flatMap((step) => {
    const words = answerWords(step);
    return words ? [`${step.title.replace(TRAILING_MARK, "")}: ${words}`] : [];
  });
  const note = task.note?.trim();
  return { title: task.subject_name?.trim() ?? "", description: [...lines, ...(note ? [note] : [])].join("\n") };
}

interface TicketFromReportProps {
  task: TaskInstance;
  onClose: () => void;
}

/**
 * "Open a maintenance ticket" on an equipment report: the Maintenance new-ticket form for the
 * report's store, filled from its answers. The catalog loads first, so the reported equipment
 * can be matched to its issue.
 */
export function TicketFromReport({ task, onClose }: TicketFromReportProps) {
  const t = useTranslations("perfectDay.ticket");
  const [catalog, setCatalog] = useState<CatalogIssue[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      try {
        setCatalog(await maintenanceTicketsService.getCatalogIssues(controller.signal, task.store_id));
      } catch {
        if (controller.signal.aborted) return;
        // The form still opens: the person picks the issue by hand.
        setCatalog([]);
      }
    };
    void load();
    return () => controller.abort();
  }, [task.store_id]);

  if (catalog === null) return null;
  return (
    <CreateTicketDialog
      open
      storeId={task.store_id}
      catalogIssues={catalog}
      prefill={ticketPrefill(task)}
      onClose={onClose}
      onSuccess={() => {
        toast.success(t("created"));
        onClose();
      }}
    />
  );
}
