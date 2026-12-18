"use client";

import { useEffect, useState } from "react";
import { perfectDayService } from "@/lib/api/services/perfect-day.service";
import { rangeStart } from "@/lib/perfect-day/dates";
import type { TaskInstance } from "@/types/perfect-day.types";
import { RECENT_DAYS } from "./constants";

/**
 * The store's tasks of the last RECENT_DAYS days (one `tasks/range` call, no steps), for the
 * "Used recently" chips. Empty until it arrives and when it fails: the chips then come from today's tasks.
 */
export function useRecentReports(enabled: boolean, store: string | null, today: string): TaskInstance[] {
  const [tasks, setTasks] = useState<TaskInstance[]>([]);

  useEffect(() => {
    if (!enabled || !store) return undefined;
    const controller = new AbortController();
    const load = async () => {
      try {
        const res = await perfectDayService.getRange(store, { from: rangeStart(today, RECENT_DAYS), to: today }, controller.signal);
        setTasks(res.tasks);
      } catch {
        // Today's tasks are enough for the chips.
      }
    };
    void load();
    return () => controller.abort();
  }, [enabled, store, today]);

  return tasks;
}
