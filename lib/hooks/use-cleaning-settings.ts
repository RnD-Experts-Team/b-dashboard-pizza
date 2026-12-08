"use client";

import { useEffect } from "react";
import { useCleaningStore } from "@/lib/store/cleaning.store";

/**
 * The runtime cleaning settings the UI itself reads (deadline control, upload
 * hints). Loaded once into the cleaning store and shared.
 *
 * Soft by design: `GET /cleaning/settings` can be refused for roles that may
 * still complete tasks, and none of what reads these values is essential — a
 * missing value means "behave as before" (deadline control on, no client-side
 * size/length hint), never an error state.
 */
export function useCleaningSettings() {
  const settings = useCleaningStore((s) => s.settings);
  const tried = useCleaningStore((s) => s.settingsTried);
  const fetchSettings = useCleaningStore((s) => s.fetchSettings);

  useEffect(() => {
    if (!settings && !tried) void fetchSettings();
  }, [settings, tried, fetchSettings]);

  return {
    settings,
    /** `false` hides the deadline control everywhere (the whole feature is off). */
    dueTimeEnabled: settings?.taskDueTimeEnabled ?? true,
    /** Pre-filled when creating a task; `null` = no default deadline. */
    defaultDueTime: settings?.taskDefaultDueTime ?? null,
    /** `null` = unknown (settings not readable) → no client-side pre-check. */
    maxUploadMb: settings?.mediaMaxUploadMb ?? null,
    videoMaxSeconds: settings?.mediaVideoMaxSeconds ?? null,
  };
}
