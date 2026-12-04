"use client";

import { useTranslations } from "next-intl";
import { parseWhole } from "@/lib/cleaning/settings-draft";
import { ConsequenceNote, NumberField, SectionIntro, SwitchRow } from "./settings-fields";
import type { SectionProps } from "./settings-types";
import { StorageUsagePanel } from "./storage-usage-panel";

/**
 * Retention: when the heavy file is swept, when its preview goes too, and what
 * is protected (Dec 2026 guide §6) — followed by what is stored right now.
 *
 * Deletion itself is a scheduled server command; this only sets its rules.
 */
export function StorageSection({
  draft,
  set,
  fieldError,
  disabled,
  showUsage,
  usageRefreshKey,
}: SectionProps & {
  /** The viewer may read `GET /cleaning/media/usage`. */
  showUsage: boolean;
  /** Bumped after a save so the "next sweep" numbers reload. */
  usageRefreshKey: number;
}) {
  const t = useTranslations("cleaningChart.settingsDialog.storage");
  const deleteDays = parseWhole(draft.mediaDeleteAfterDays);

  return (
    <div className="space-y-5">
      <SectionIntro>{t("intro")}</SectionIntro>

      <SwitchRow
        id="cs-auto-archive"
        label={t("autoArchive.label")}
        hint={t("autoArchive.hint")}
        checked={draft.mediaAutoArchive}
        onChange={(v) => set("mediaAutoArchive", v)}
        disabled={disabled}
      />

      <NumberField
        id="cs-archive-after"
        label={t("archiveAfterDays.label")}
        hint={t("archiveAfterDays.hint")}
        suffix={t("archiveAfterDays.suffix")}
        value={draft.mediaArchiveAfterDays}
        onChange={(v) => set("mediaArchiveAfterDays", v)}
        error={fieldError("mediaArchiveAfterDays")}
        disabled={disabled}
      />

      <div className="space-y-3">
        <NumberField
          id="cs-delete-after"
          label={t("deleteAfterDays.label")}
          hint={t("deleteAfterDays.hint")}
          suffix={t("deleteAfterDays.suffix")}
          value={draft.mediaDeleteAfterDays}
          onChange={(v) => set("mediaDeleteAfterDays", v)}
          error={fieldError("mediaDeleteAfterDays")}
          disabled={disabled}
        />
        {/* Permanent, and visible to stores and auditors — say so up front. */}
        {deleteDays != null && deleteDays > 0 && (
          <ConsequenceNote title={t("deleteWarningTitle")}>
            {t("deleteWarning", { days: deleteDays })}
          </ConsequenceNote>
        )}
      </div>

      <NumberField
        id="cs-protect-finalized"
        label={t("protectFinalizedDays.label")}
        hint={t("protectFinalizedDays.hint")}
        suffix={t("protectFinalizedDays.suffix")}
        value={draft.mediaProtectFinalizedDays}
        onChange={(v) => set("mediaProtectFinalizedDays", v)}
        error={fieldError("mediaProtectFinalizedDays")}
        disabled={disabled}
      />

      {showUsage && <StorageUsagePanel refreshKey={usageRefreshKey} />}
    </div>
  );
}
