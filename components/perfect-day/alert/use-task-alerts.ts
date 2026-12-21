"use client";

import { useEffect, useMemo, useRef } from "react";
import { useTranslations } from "next-intl";
import { playSfx } from "@/lib/uisfx/play";
import { ALERT_BEEPS, ALERT_BEEP_GAP_MS, ALERT_REPEAT_MS, TITLE_FLASH_MS } from "@/lib/perfect-day/constants";
import { displayStatus, timeMs } from "@/lib/perfect-day/status";
import { ringingTasks } from "@/lib/perfect-day/summary";
import type { TaskInstance } from "@/types/perfect-day.types";
import { taskName } from "@/lib/perfect-day/task-name";

/** Three beeps through the app's sound system (gated by its feature flag, mute and unlock). */
function beep(): void {
  Array.from({ length: ALERT_BEEPS }).forEach((_, i) => {
    setTimeout(() => playSfx("warning", { volume: 1 }), i * ALERT_BEEP_GAP_MS);
  });
}

/** The due / late tasks that are not snoozed, the one due first leading. */
export function useRingingTasks(tasks: TaskInstance[], nowMs: number): TaskInstance[] {
  return useMemo(
    () => ringingTasks(tasks, nowMs).sort((a, b) => (timeMs(a.due_at) ?? 0) - (timeMs(b.due_at) ?? 0) || a.id - b.id),
    [tasks, nowMs],
  );
}

/**
 * Flashes the document title while `name` rings. The page's own title is
 * re-read on every flip, so moving to another page while it rings (the
 * dashboard-wide alert outlives a route change) restores that page's title,
 * not the one the flash started on.
 */
function useTitleFlash(name: string | null, late: boolean): void {
  const t = useTranslations("perfectDay.alert");
  useEffect(() => {
    if (name === null) return undefined;
    const flashed = t(late ? "lateTitle" : "title", { name });
    let original = document.title;
    let alt = false;
    const id = setInterval(() => {
      if (document.title !== flashed) original = document.title;
      alt = !alt;
      document.title = alt ? flashed : original;
    }, TITLE_FLASH_MS);
    document.title = flashed;
    return () => {
      clearInterval(id);
      if (document.title === flashed) document.title = original;
    };
  }, [name, late, t]);
}

/**
 * The attention signals of a due or late task:
 * - due: one beep burst, once per task;
 * - late: a beep burst every ALERT_REPEAT_MS;
 * - the document title flashing while either rings.
 * `ringing` is the due / late tasks that are not snoozed; nothing happens while
 * `active` is false (the person is already on the list, or another alert owns it).
 * `nowMs` re-runs the check as time passes. Approvals never come through here.
 * Shared by the Screens view and the dashboard-wide alert; only one of them is active at a time.
 */
export function useTaskAlerts(ringing: TaskInstance[], active: boolean, nowMs: number): void {
  const lastBeep = useRef(new Map<number, number>());
  const lead = active ? (ringing[0] ?? null) : null;

  useEffect(() => {
    if (!active || ringing.length === 0) return;
    const now = Date.now();
    const ring = ringing.filter((task) => {
      const last = lastBeep.current.get(task.id);
      if (last === undefined) return true;
      return displayStatus(task, nowMs) === "late" && now - last >= ALERT_REPEAT_MS;
    });
    if (ring.length === 0) return;
    ring.forEach((task) => lastBeep.current.set(task.id, now));
    beep();
  }, [active, ringing, nowMs]);

  // A task that stopped ringing may beep again at once if it rings again later.
  useEffect(() => {
    const ids = new Set(ringing.map((task) => task.id));
    lastBeep.current.forEach((_, id) => {
      if (!ids.has(id)) lastBeep.current.delete(id);
    });
  }, [ringing]);

  useTitleFlash(lead ? taskName(lead) : null, lead !== null && displayStatus(lead, nowMs) === "late");
}
