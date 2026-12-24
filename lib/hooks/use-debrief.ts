"use client";

import { useState } from "react";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { debriefStep, debriefTemplate, debriefText, debriefToFill } from "@/lib/perfect-day/debrief";
import { useDebriefDraftStore } from "@/lib/store/debrief-draft.store";
import { usePerfectDayPanelStore } from "@/lib/store/perfect-day-panel.store";
import { usePerfectDayStore } from "@/lib/store/perfect-day.store";
import type { StoreTasks } from "./use-store-tasks";

/** Writes the debrief into the store's open one, or files a new one. A retry finds the one the failed try left open. */
async function sendDebrief(store: string, userId: string | number | undefined, text: string): Promise<void> {
  const day = await perfectDayService.getTasks(store);
  const template = debriefTemplate(day.report_it ?? []);
  let task = debriefToFill(day.tasks, userId, Date.parse(day.now));
  if (!task) {
    if (!template) throw new Error("The debrief is not set up for this store.");
    task = await perfectDayService.report(store, template.id);
  }
  const step = debriefStep(task) ?? debriefStep(await perfectDayService.getTask(store, task.id));
  if (!step) throw new Error("The debrief is not set up for this store.");
  await perfectDayService.saveStep(store, task.id, step.id, { value: text });
  await perfectDayService.complete(store, task.id);
}

/** One store's debrief being written: the text (kept while the panel or dialog is closed) and sending it. */
export function useDebrief(store: string, tasks: Pick<StoreTasks, "tasks" | "nowMs">) {
  const userId = useAuthStore((s) => s.user?.id);
  const key = `${userId ?? ""}|${store}`;
  const draft = useDebriefDraftStore((s) => s.drafts[key]);
  const setDraft = useDebriefDraftStore((s) => s.setDraft);
  const clearDraft = useDebriefDraftStore((s) => s.clearDraft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // What someone already typed on the task itself (it saves as they type) is the starting text.
  const open = debriefToFill(tasks.tasks, userId, tasks.nowMs);
  const text = draft ?? (open ? debriefText(open) : "");

  const send = async (): Promise<boolean> => {
    setSending(true);
    setError(null);
    try {
      await sendDebrief(store, userId, text.trim());
      clearDraft(key);
      usePerfectDayPanelStore.getState().bumpRevision();
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save the debrief.");
      return false;
    } finally {
      setSending(false);
      void usePerfectDayStore.getState().fetchTasks(store);
    }
  };

  return { text, setText: (value: string) => setDraft(key, value), send, sending, error };
}
