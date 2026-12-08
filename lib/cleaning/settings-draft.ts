import type {
  ChartCompletionRule,
  CleaningSettings,
  UpdateSettingsPayload,
} from "@/types/cleaning.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  The Cleaning settings form, as pure logic (no React).                     */
/*                                                                            */
/*  Inputs hold STRINGS while the user types (an empty or half-typed number    */
/*  must not snap back), so the form edits a `SettingsDraft`; this file turns  */
/*  it into what is wrong with it and into the request to send.               */
/*                                                                            */
/*  Validation mirrors the server's own rules so a mistake is caught before    */
/*  the round trip — but the server stays the authority and its 422 messages   */
/*  are shown too:                                                            */
/*   - `media_archive_after_days` must be at least 1                          */
/*   - `media_delete_after_days` must be 0 (never) or >= archive_after        */
/*   - `items_share + chart_share` must equal 100 (one slider derives both)   */
/* ────────────────────────────────────────────────────────────────────────── */

export type SettingsSection = "scoring" | "media" | "storage" | "deadlines";

export interface SettingsDraft {
  /* scoring */
  itemsShare: number;
  chartRequiresCompletion: boolean;
  completionRule: ChartCompletionRule;
  completionThreshold: string;
  /* proof & media */
  mediaMaxUploadMb: string;
  mediaVideoMaxSeconds: string;
  mediaVideoCrf: string;
  mediaVideoMaxHeight: string;
  mediaImageMaxEdge: string;
  /* storage & retention */
  mediaAutoArchive: boolean;
  mediaArchiveAfterDays: string;
  mediaDeleteAfterDays: string;
  mediaProtectFinalizedDays: string;
  /* deadlines */
  taskDueTimeEnabled: boolean;
  /** `"HH:MM"`, or `""` for none. */
  taskDefaultDueTime: string;
  taskLateCountsAsDone: boolean;
}

/** Message keys (under `cleaningChart.settingsDialog.errors`). */
export type DraftErrorKey =
  | "wholeNumber"
  | "atLeastOne"
  | "thresholdRange"
  | "deleteBeforeArchive"
  | "badTime";
export type DraftErrors = Partial<Record<keyof SettingsDraft, DraftErrorKey>>;

export const SECTION_OF: Record<keyof SettingsDraft, SettingsSection> = {
  itemsShare: "scoring",
  chartRequiresCompletion: "scoring",
  completionRule: "scoring",
  completionThreshold: "scoring",
  mediaMaxUploadMb: "media",
  mediaVideoMaxSeconds: "media",
  mediaVideoCrf: "media",
  mediaVideoMaxHeight: "media",
  mediaImageMaxEdge: "media",
  mediaAutoArchive: "storage",
  mediaArchiveAfterDays: "storage",
  mediaDeleteAfterDays: "storage",
  mediaProtectFinalizedDays: "storage",
  taskDueTimeEnabled: "deadlines",
  taskDefaultDueTime: "deadlines",
  taskLateCountsAsDone: "deadlines",
};

export function draftFromSettings(s: CleaningSettings): SettingsDraft {
  return {
    // Belt-and-suspenders: never let a slider render NaN.
    itemsShare: Number.isFinite(s.itemsShare) ? s.itemsShare : 50,
    chartRequiresCompletion: s.chartRequiresCompletion,
    completionRule: s.completionRule,
    completionThreshold: String(s.completionThreshold),
    mediaMaxUploadMb: String(s.mediaMaxUploadMb),
    mediaVideoMaxSeconds: String(s.mediaVideoMaxSeconds),
    mediaVideoCrf: String(s.mediaVideoCrf),
    mediaVideoMaxHeight: String(s.mediaVideoMaxHeight),
    mediaImageMaxEdge: String(s.mediaImageMaxEdge),
    mediaAutoArchive: s.mediaAutoArchive,
    mediaArchiveAfterDays: String(s.mediaArchiveAfterDays),
    mediaDeleteAfterDays: String(s.mediaDeleteAfterDays),
    mediaProtectFinalizedDays: String(s.mediaProtectFinalizedDays),
    taskDueTimeEnabled: s.taskDueTimeEnabled,
    taskDefaultDueTime: s.taskDefaultDueTime ?? "",
    taskLateCountsAsDone: s.taskLateCountsAsDone,
  };
}

/** A whole number from what was typed, or `null` ("", "1.5", "-2", "1e3", "abc"). */
export function parseWhole(value: string): number | null {
  return /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateDraft(d: SettingsDraft): DraftErrors {
  const errors: DraftErrors = {};

  const atLeast = (field: keyof SettingsDraft, min: number) => {
    const n = parseWhole(d[field] as string);
    if (n === null) errors[field] = "wholeNumber";
    else if (n < min) errors[field] = "atLeastOne";
  };

  // Scoring: the threshold only matters while that rule is selected.
  if (d.completionRule === "threshold") {
    const n = parseWhole(d.completionThreshold);
    if (n === null || n < 1 || n > 100) errors.completionThreshold = "thresholdRange";
  }

  atLeast("mediaMaxUploadMb", 1);
  atLeast("mediaVideoMaxSeconds", 1);
  atLeast("mediaVideoMaxHeight", 1);
  atLeast("mediaImageMaxEdge", 1);
  {
    const crf = parseWhole(d.mediaVideoCrf);
    if (crf === null) errors.mediaVideoCrf = "wholeNumber";
  }

  atLeast("mediaArchiveAfterDays", 1);
  {
    const n = parseWhole(d.mediaProtectFinalizedDays);
    if (n === null) errors.mediaProtectFinalizedDays = "wholeNumber";
  }
  {
    const del = parseWhole(d.mediaDeleteAfterDays);
    const archive = parseWhole(d.mediaArchiveAfterDays);
    if (del === null) errors.mediaDeleteAfterDays = "wholeNumber";
    // 0 means "never"; anything else has to outlast the archive step.
    else if (archive !== null && del !== 0 && del < archive) {
      errors.mediaDeleteAfterDays = "deleteBeforeArchive";
    }
  }

  if (d.taskDefaultDueTime !== "" && !TIME_RE.test(d.taskDefaultDueTime)) {
    errors.taskDefaultDueTime = "badTime";
  }

  return errors;
}

/** Which sections have an unsaved change / an error — for the tab markers. */
export function sectionsWith(
  fields: Iterable<keyof SettingsDraft>
): Record<SettingsSection, boolean> {
  const out: Record<SettingsSection, boolean> = {
    scoring: false,
    media: false,
    storage: false,
    deadlines: false,
  };
  for (const field of fields) out[SECTION_OF[field]] = true;
  return out;
}

/** Scoring is saved as one block (the shares must be sent together). */
function scoringDirty(s: CleaningSettings, d: SettingsDraft): boolean {
  return (
    // The dialog only offers the "average" formula; a server still on the
    // legacy "excel" one is corrected on the next save, as before.
    s.scoreFormula !== "average" ||
    d.itemsShare !== s.itemsShare ||
    d.chartRequiresCompletion !== s.chartRequiresCompletion ||
    d.completionRule !== s.completionRule ||
    (d.completionRule === "threshold" && parseWhole(d.completionThreshold) !== s.completionThreshold)
  );
}

/** The draft fields that differ from the saved settings. */
export function changedFields(s: CleaningSettings, d: SettingsDraft): (keyof SettingsDraft)[] {
  const changed: (keyof SettingsDraft)[] = [];
  const saved = draftFromSettings(s);
  for (const key of Object.keys(saved) as (keyof SettingsDraft)[]) {
    if (key === "completionThreshold" && d.completionRule !== "threshold") continue;
    if (d[key] !== saved[key]) changed.push(key);
  }
  if (s.scoreFormula !== "average" && !changed.some((k) => SECTION_OF[k] === "scoring")) {
    changed.push("completionRule");
  }
  return changed;
}

/**
 * The PUT body: the scoring block as one unit when any of it changed, plus ONLY
 * the other keys that changed. Assumes the draft passed `validateDraft`; a field
 * that can't be parsed is skipped rather than sent as garbage.
 */
export function buildSettingsPayload(s: CleaningSettings, d: SettingsDraft): UpdateSettingsPayload {
  const payload: UpdateSettingsPayload = {};

  if (scoringDirty(s, d)) {
    const threshold = d.completionRule === "threshold" ? parseWhole(d.completionThreshold) : null;
    payload.score_formula = "average";
    payload.items_share = d.itemsShare;
    payload.chart_share = 100 - d.itemsShare;
    payload.chart_requires_completion = d.chartRequiresCompletion;
    payload.completion_rule = d.completionRule;
    // Not editable unless the rule is "threshold": keep the saved value.
    payload.completion_threshold = threshold ?? s.completionThreshold;
  }

  const num = (
    value: string,
    saved: number,
    key: keyof Pick<
      UpdateSettingsPayload,
      | "media_max_upload_mb"
      | "media_video_max_seconds"
      | "media_video_crf"
      | "media_video_max_height"
      | "media_image_max_edge"
      | "media_archive_after_days"
      | "media_delete_after_days"
      | "media_protect_finalized_days"
    >
  ) => {
    const n = parseWhole(value);
    if (n !== null && n !== saved) payload[key] = n;
  };
  num(d.mediaMaxUploadMb, s.mediaMaxUploadMb, "media_max_upload_mb");
  num(d.mediaVideoMaxSeconds, s.mediaVideoMaxSeconds, "media_video_max_seconds");
  num(d.mediaVideoCrf, s.mediaVideoCrf, "media_video_crf");
  num(d.mediaVideoMaxHeight, s.mediaVideoMaxHeight, "media_video_max_height");
  num(d.mediaImageMaxEdge, s.mediaImageMaxEdge, "media_image_max_edge");
  num(d.mediaArchiveAfterDays, s.mediaArchiveAfterDays, "media_archive_after_days");
  num(d.mediaDeleteAfterDays, s.mediaDeleteAfterDays, "media_delete_after_days");
  num(d.mediaProtectFinalizedDays, s.mediaProtectFinalizedDays, "media_protect_finalized_days");

  if (d.mediaAutoArchive !== s.mediaAutoArchive) payload.media_auto_archive = d.mediaAutoArchive;
  if (d.taskDueTimeEnabled !== s.taskDueTimeEnabled) {
    payload.task_due_time_enabled = d.taskDueTimeEnabled;
  }
  if (d.taskLateCountsAsDone !== s.taskLateCountsAsDone) {
    payload.task_late_counts_as_done = d.taskLateCountsAsDone;
  }
  const defaultTime = d.taskDefaultDueTime === "" ? null : d.taskDefaultDueTime;
  if (defaultTime !== s.taskDefaultDueTime) payload.task_default_due_time = defaultTime;

  return payload;
}

/** The API's name for each draft field — to show a server 422 under the right input. */
export const API_KEY_OF: Record<keyof SettingsDraft, string> = {
  itemsShare: "items_share",
  chartRequiresCompletion: "chart_requires_completion",
  completionRule: "completion_rule",
  completionThreshold: "completion_threshold",
  mediaMaxUploadMb: "media_max_upload_mb",
  mediaVideoMaxSeconds: "media_video_max_seconds",
  mediaVideoCrf: "media_video_crf",
  mediaVideoMaxHeight: "media_video_max_height",
  mediaImageMaxEdge: "media_image_max_edge",
  mediaAutoArchive: "media_auto_archive",
  mediaArchiveAfterDays: "media_archive_after_days",
  mediaDeleteAfterDays: "media_delete_after_days",
  mediaProtectFinalizedDays: "media_protect_finalized_days",
  taskDueTimeEnabled: "task_due_time_enabled",
  taskDefaultDueTime: "task_default_due_time",
  taskLateCountsAsDone: "task_late_counts_as_done",
};
