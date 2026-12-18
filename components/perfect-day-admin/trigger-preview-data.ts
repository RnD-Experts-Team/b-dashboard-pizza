"use client";

import { useEffect, useState } from "react";
import { perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import type { TriggerPreview } from "@/types/perfect-day-admin.types";
import { triggerPreviewInput, validateTriggers, type TriggerForm } from "./model";
import { useErrorText } from "./use-error-text";

/** How long an edit rests before the preview is asked again (typing a number does not fire a request per key). */
export const PREVIEW_DEBOUNCE_MS = 500;
/** The next occurrences the preview lists. */
export const PREVIEW_COUNT = 5;

/** Why the preview is not asked: nothing to ask about yet. */
export type PreviewBlock = "save" | "store" | "fields";

interface Settled {
  key: string;
  data: TriggerPreview | null;
  error: string | null;
}

export interface TriggerPreviewState {
  blocked: PreviewBlock | null;
  /** The last answer, kept (dimmed) while a newer one is on its way. */
  data: TriggerPreview | null;
  error: string | null;
  loading: boolean;
}

function blockOf(templateId: number | null, storeId: string | null, row: TriggerForm): PreviewBlock | null {
  if (templateId === null) return "save";
  if (storeId === null) return "store";
  // The store is checked by the picker itself; every other missing field makes the server refuse the draft.
  return validateTriggers([row]).some((p) => p.key !== "triggerStores") ? "fields" : null;
}

/**
 * The server's preview of one trigger at one store: debounced, one request at a time (a newer edit
 * aborts the older request), nothing asked while the template is unsaved, no store is picked, or the
 * trigger's own fields are not yet complete.
 */
export function useTriggerPreview(templateId: number | null, row: TriggerForm, storeId: string | null): TriggerPreviewState {
  const errorText = useErrorText();
  const [settled, setSettled] = useState<Settled | null>(null);

  const blocked = blockOf(templateId, storeId, row);
  const key = JSON.stringify([templateId, storeId, triggerPreviewInput(row)]);

  useEffect(() => {
    if (blocked !== null || templateId === null || storeId === null) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await perfectDayAdminService.previewTrigger(
          templateId,
          { store_id: storeId, count: PREVIEW_COUNT, trigger: triggerPreviewInput(row) },
          controller.signal,
        );
        if (!controller.signal.aborted) setSettled({ key, data, error: null });
      } catch (err) {
        if (!controller.signal.aborted) setSettled({ key, data: null, error: errorText(err) });
      }
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [blocked, templateId, storeId, row, key, errorText]);

  const current = settled?.key === key ? settled : null;
  return {
    blocked,
    data: blocked === null ? (current?.data ?? settled?.data ?? null) : null,
    error: current?.error ?? null,
    loading: blocked === null && current === null,
  };
}
