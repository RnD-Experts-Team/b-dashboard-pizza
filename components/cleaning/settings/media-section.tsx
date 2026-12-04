"use client";

import { useTranslations } from "next-intl";
import { NumberField, SectionIntro } from "./settings-fields";
import type { SectionProps } from "./settings-types";

/**
 * How proof photos and videos are accepted and shrunk (Dec 2026 guide §6).
 * Employees see the limits next to the file picker; the server enforces them.
 * Runtime-editable, so the client never needs a deploy to change one.
 */
export function MediaSection({ draft, set, fieldError, disabled }: SectionProps) {
  const t = useTranslations("cleaningChart.settingsDialog.media");
  return (
    <div className="space-y-5">
      <SectionIntro>{t("intro")}</SectionIntro>

      <NumberField
        id="cs-max-upload"
        label={t("maxUploadMb.label")}
        hint={t("maxUploadMb.hint")}
        suffix={t("maxUploadMb.suffix")}
        value={draft.mediaMaxUploadMb}
        onChange={(v) => set("mediaMaxUploadMb", v)}
        error={fieldError("mediaMaxUploadMb")}
        disabled={disabled}
      />
      <NumberField
        id="cs-video-seconds"
        label={t("videoMaxSeconds.label")}
        hint={t("videoMaxSeconds.hint")}
        suffix={t("videoMaxSeconds.suffix")}
        value={draft.mediaVideoMaxSeconds}
        onChange={(v) => set("mediaVideoMaxSeconds", v)}
        error={fieldError("mediaVideoMaxSeconds")}
        disabled={disabled}
      />
      <NumberField
        id="cs-video-crf"
        label={t("videoCrf.label")}
        hint={t("videoCrf.hint")}
        suffix={t("videoCrf.suffix")}
        value={draft.mediaVideoCrf}
        onChange={(v) => set("mediaVideoCrf", v)}
        error={fieldError("mediaVideoCrf")}
        disabled={disabled}
      />
      <NumberField
        id="cs-video-height"
        label={t("videoMaxHeight.label")}
        hint={t("videoMaxHeight.hint")}
        suffix={t("videoMaxHeight.suffix")}
        value={draft.mediaVideoMaxHeight}
        onChange={(v) => set("mediaVideoMaxHeight", v)}
        error={fieldError("mediaVideoMaxHeight")}
        disabled={disabled}
      />
      <NumberField
        id="cs-image-edge"
        label={t("imageMaxEdge.label")}
        hint={t("imageMaxEdge.hint")}
        suffix={t("imageMaxEdge.suffix")}
        value={draft.mediaImageMaxEdge}
        onChange={(v) => set("mediaImageMaxEdge", v)}
        error={fieldError("mediaImageMaxEdge")}
        disabled={disabled}
      />

      <p className="text-xs text-muted-foreground">{t("appliesToNew")}</p>
    </div>
  );
}
