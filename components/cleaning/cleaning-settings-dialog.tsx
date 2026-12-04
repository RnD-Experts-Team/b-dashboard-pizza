"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, Settings } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cleaningService, CleaningError } from "@/lib/api/services/cleaning.service";
import { useAuthStore } from "@/lib/auth/auth.store";
import { canViewCleaningMediaUsage } from "@/lib/auth/cleaning-access";
import {
  API_KEY_OF,
  buildSettingsPayload,
  changedFields,
  draftFromSettings,
  sectionsWith,
  validateDraft,
  type SettingsDraft,
  type SettingsSection,
} from "@/lib/cleaning/settings-draft";
import { useCleaningStore } from "@/lib/store/cleaning.store";
import type { CleaningSettings } from "@/types/cleaning.types";
import { DeadlinesSection } from "./settings/deadlines-section";
import { MediaSection } from "./settings/media-section";
import { ScoringSection } from "./settings/scoring-section";
import type { SectionProps } from "./settings/settings-types";
import { StorageSection } from "./settings/storage-section";

const SECTIONS: SettingsSection[] = ["scoring", "media", "storage", "deadlines"];

/**
 * Cleaning settings — scoring, proof media, storage retention and deadlines —
 * as four tabs over ONE draft with ONE Save (Dec 2026 guide §6).
 *
 * Gated by the "cleaning specialist" permission (visibility controlled by the
 * caller via `canManageCleaningSettings`) — confirmed against the live
 * permission registry, not Super Admin only.
 *
 *  - Save sends only what changed (the scoring block as one unit, since the two
 *    shares must go together); the pure rules live in `lib/cleaning/settings-draft`.
 *  - Mistakes the server would refuse (archive < 1 day, deleting a preview
 *    before the file is archived…) are caught here first, and any 422 it still
 *    sends is shown under the right field.
 *  - A saved change is pushed into the shared cleaning store, so the task form
 *    and the upload picker see the new limits without a refetch.
 *  - The legacy "excel" score formula is never offered; if the server still
 *    reports it, the next save corrects it to "average".
 */
export function CleaningSettingsDialog() {
  const t = useTranslations("cleaningChart.settingsDialog");
  const tErrors = useTranslations("cleaningChart.settingsDialog.errors");
  const { canAccessRoute } = useAuthStore();
  const shareSettings = useCleaningStore((s) => s.setSettings);
  const canSeeUsage = canViewCleaningMediaUsage({ canAccessRoute });

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<SettingsSection>("scoring");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<CleaningError | null>(null);
  const [settings, setSettings] = useState<CleaningSettings | null>(null);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [savedCount, setSavedCount] = useState(0);

  // Bumped by "Try again" to ask once more without closing the dialog.
  const [loadKey, setLoadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // Start from nothing every time (open or retry). A draft left from the last
    // visit would otherwise be shown — edits and all — and then silently
    // replaced when the fresh answer lands, and a failed refresh would leave
    // the old values on screen looking current.
    setSettings(null);
    setDraft(null);
    setTab("scoring");
    setLoading(true);
    setError(null);
    setServerErrors({});
    cleaningService
      .getSettings()
      .then((s) => {
        if (cancelled) return;
        setSettings(s);
        setDraft(draftFromSettings(s));
        shareSettings(s);
      })
      .catch((err) => {
        // Whatever went wrong, say so — an empty dialog explains nothing.
        if (!cancelled) setError(err instanceof CleaningError ? err : new CleaningError("", "UNKNOWN"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, loadKey, shareSettings]);

  const errors = useMemo(() => (draft ? validateDraft(draft) : {}), [draft]);
  const changed = useMemo(
    () => (settings && draft ? changedFields(settings, draft) : []),
    [settings, draft]
  );
  const dirtyBySection = sectionsWith(changed);
  const errorBySection = sectionsWith(Object.keys(errors) as (keyof SettingsDraft)[]);
  const hasErrors = Object.keys(errors).length > 0;
  const dirty = changed.length > 0;

  const set: SectionProps["set"] = useCallback((key, value) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    // Editing a field clears what the server last said about it.
    setServerErrors((prev) => {
      const apiKey = API_KEY_OF[key];
      if (!(apiKey in prev)) return prev;
      const next = { ...prev };
      delete next[apiKey];
      return next;
    });
  }, []);

  const fieldError: SectionProps["fieldError"] = (key) => {
    const own = errors[key];
    if (own) return tErrors(own);
    return serverErrors[API_KEY_OF[key]]?.[0];
  };

  const handleSave = async () => {
    if (!settings || !draft || hasErrors || !dirty) return;
    setSaving(true);
    setServerErrors({});
    try {
      const updated = await cleaningService.updateSettings(buildSettingsPayload(settings, draft));
      setSettings(updated);
      setDraft(draftFromSettings(updated));
      shareSettings(updated);
      setSavedCount((n) => n + 1);
      toast.success(t("saved"));
    } catch (err) {
      if (err instanceof CleaningError && err.fieldErrors) setServerErrors(err.fieldErrors);
      toast.error(err instanceof CleaningError ? err.message : t("failed"));
    } finally {
      setSaving(false);
    }
  };

  const sectionProps: SectionProps | null = draft
    ? { draft, set, fieldError, disabled: saving }
    : null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" title={t("trigger")} aria-label={t("trigger")}>
          <Settings className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent
        className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
        // A stray click on the backdrop must not throw away unsaved edits —
        // Esc and the Close button still close it on purpose.
        onInteractOutside={(event) => {
          if (dirty) event.preventDefault();
        }}
      >
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          {loading && !settings ? (
            <div className="flex items-center justify-center py-10" role="status">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : error && !settings ? (
            <div className="flex flex-col items-center gap-3 py-6 text-center" role="alert">
              <p className="text-sm text-destructive">{error.message || t("loadFailed")}</p>
              <Button variant="outline" size="sm" onClick={() => setLoadKey((n) => n + 1)}>
                {t("retry")}
              </Button>
            </div>
          ) : settings && sectionProps ? (
            <Tabs value={tab} onValueChange={(v) => setTab(v as SettingsSection)}>
              <TabsList className="grid h-auto w-full grid-cols-4" aria-label={t("tabsLabel")}>
                {SECTIONS.map((section) => (
                  <TabsTrigger key={section} value={section} className="gap-1.5 px-1.5 text-xs sm:text-sm">
                    {t(`tabs.${section}`)}
                    {errorBySection[section] ? (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-destructive"
                        role="img"
                        aria-label={t("errorMark")}
                      />
                    ) : dirtyBySection[section] ? (
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                        role="img"
                        aria-label={t("unsavedMark")}
                      />
                    ) : null}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="scoring" className="pt-5">
                <ScoringSection {...sectionProps} explain={settings.explain} />
              </TabsContent>
              <TabsContent value="media" className="pt-5">
                <MediaSection {...sectionProps} />
              </TabsContent>
              <TabsContent value="storage" className="pt-5">
                <StorageSection
                  {...sectionProps}
                  showUsage={canSeeUsage}
                  usageRefreshKey={savedCount}
                />
              </TabsContent>
              <TabsContent value="deadlines" className="pt-5">
                <DeadlinesSection {...sectionProps} />
              </TabsContent>
            </Tabs>
          ) : null}
        </div>

        <DialogFooter className="items-center border-t px-6 py-4 sm:justify-between">
          <p className="text-xs text-destructive" aria-live="polite">
            {hasErrors ? t("fixErrors") : ""}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              {t("close")}
            </Button>
            <Button onClick={() => void handleSave()} disabled={!settings || saving || !dirty || hasErrors}>
              {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("save")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
