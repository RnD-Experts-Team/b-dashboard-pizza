"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PerfectDayError } from "@/lib/api/services/perfect-day.service";
import {
  draftFromStep,
  groupsOf,
  hasSomethingToSave,
  isNewerResult,
  isValueValid,
  itemsValid,
  mergeServer,
  stampOf,
  toSaveInput,
  type DraftGroup,
  type ResultStamp,
  type StepDraft,
} from "@/lib/perfect-day/draft";
import { stepState } from "@/lib/perfect-day/readiness";
import type { Step, StepSaveInput, StepSaveResponse } from "@/types/perfect-day.types";

/** A typed field saves this long after the last key. */
const TYPING_MS = 1_500;
/** "Saved" stays this long before the header goes back to who saved it. */
const SAVED_MS = 2_500;

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/** `now`: a pick or a file, saved at once. `typing`: text, saved after a pause or on blur. */
export type Pace = "now" | "typing";

interface Options {
  step: Step;
  onSave: (stepId: number, input: StepSaveInput) => Promise<StepSaveResponse>;
  /** After a save went through. `completed`: this save made the step complete. */
  onSaved: (res: StepSaveResponse, completed: boolean) => void;
}

const revokeDropped = (before: StepDraft, after: StepDraft) => {
  before.newProofs.filter((p) => !after.newProofs.includes(p)).forEach((p) => URL.revokeObjectURL(p.previewUrl));
  before.newAttachments.filter((a) => !after.newAttachments.includes(a)).forEach((a) => URL.revokeObjectURL(a.previewUrl));
};

/**
 * A step that saves itself.
 *
 * - The draft is what is on screen. Every edit marks its group dirty and asks for a save:
 *   at once for a pick or a file, after TYPING_MS of quiet (or on blur) for typed text.
 * - One save per step at a time. An edit that arrives while a save is out is queued, so
 *   the last one wins: when the answer comes, one more save sends whatever the draft holds then.
 * - The answer carries the whole task. Groups edited since the save left stay as typed; the
 *   rest take the server's copy. A list refresh older than what was merged is ignored.
 * - A failed save keeps every edit (dirty again) and shows "Couldn't save · Retry".
 *   `note_required` is not an error: it opens the note and the reason, and the next note edit saves.
 */
export function useStepAutosave({ step, onSave, onSaved }: Options) {
  const [draft, setDraft] = useState<StepDraft>(() => draftFromStep(step));
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [noteReason, setNoteReason] = useState<string | null>(null);

  const draftRef = useRef(draft);
  const stepRef = useRef(step);
  const onSaveRef = useRef(onSave);
  const onSavedRef = useRef(onSaved);
  const dirty = useRef(new Set<DraftGroup>());
  const applied = useRef<ResultStamp>(stampOf(step.result));
  const inFlight = useRef(false);
  const queued = useRef(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const runRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    stepRef.current = step;
    onSaveRef.current = onSave;
    onSavedRef.current = onSaved;
  });

  const put = useCallback((next: StepDraft) => {
    revokeDropped(draftRef.current, next);
    draftRef.current = next;
    setDraft(next);
  }, []);

  /** Takes the server's copy of the step into every group the person is not changing. */
  const adopt = useCallback(
    (from: Step, force = false) => {
      if (!force && !isNewerResult(from.result, applied.current)) return;
      applied.current = stampOf(from.result);
      put(mergeServer(draftRef.current, from, dirty.current));
    },
    [put],
  );

  useEffect(() => {
    adopt(step);
  }, [step, adopt]);

  const request = useCallback(() => {
    typingTimer.current = undefined;
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    void runRef.current();
  }, []);

  useEffect(() => {
    runRef.current = async () => {
      if (dirty.current.size === 0) return;
      const current = stepRef.current;
      const snapshot = draftRef.current;
      // Nothing valid to send yet (a half-typed number, an emptied field): the edit waits.
      if (!isValueValid(current, snapshot.value) || !itemsValid(snapshot.items) || !hasSomethingToSave(current, snapshot)) return;

      const wasDone = stepState(current) === "done";
      const sent = new Set(dirty.current);
      dirty.current.clear();
      inFlight.current = true;
      queued.current = false;
      clearTimeout(savedTimer.current);
      setStatus("saving");
      setError(null);

      let res: StepSaveResponse;
      try {
        res = await onSaveRef.current(current.id, toSaveInput(current, snapshot));
      } catch (err) {
        inFlight.current = false;
        queued.current = false;
        sent.forEach((group) => dirty.current.add(group));
        if (err instanceof PerfectDayError && err.noteRequired) {
          setNoteReason(err.message);
          setStatus("idle");
        } else {
          setError(err instanceof Error ? err.message : "");
          setStatus("error");
        }
        return;
      }

      inFlight.current = false;
      const fresh = res.task.steps?.find((s) => s.id === current.id);
      if (fresh) adopt(fresh, true);
      setNoteReason(null);
      setStatus("saved");
      savedTimer.current = setTimeout(() => setStatus((s) => (s === "saved" ? "idle" : s)), SAVED_MS);
      onSavedRef.current(res, !wasDone && !!fresh && stepState(fresh) === "done");

      if (queued.current) {
        queued.current = false;
        void runRef.current();
      }
    };
  }, [adopt]);

  const patch = useCallback(
    (change: Partial<StepDraft>, pace: Pace = "typing") => {
      groupsOf(change).forEach((group) => dirty.current.add(group));
      put({ ...draftRef.current, ...change });
      setError(null);
      setStatus((s) => (inFlight.current ? s : "idle"));
      clearTimeout(typingTimer.current);
      if (pace === "now") request();
      else typingTimer.current = setTimeout(request, TYPING_MS);
    },
    [put, request],
  );

  /** Saves a typed edit now (blur, Enter, Done). Nothing happens when no typing is waiting. */
  const flush = useCallback(() => {
    if (typingTimer.current === undefined) return;
    clearTimeout(typingTimer.current);
    request();
  }, [request]);

  /** Confirms a step that has no answer to give. */
  const confirm = useCallback(() => {
    dirty.current.add("value");
    request();
  }, [request]);

  const retry = useCallback(() => {
    setError(null);
    request();
  }, [request]);

  // When the card goes away: free the previews, and send what was typed a moment ago.
  useEffect(
    () => () => {
      clearTimeout(savedTimer.current);
      if (typingTimer.current !== undefined) {
        clearTimeout(typingTimer.current);
        void runRef.current();
      }
      const last = draftRef.current;
      last.newProofs.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      last.newAttachments.forEach((a) => URL.revokeObjectURL(a.previewUrl));
    },
    [],
  );

  return { draft, status, error, noteReason, patch, flush, confirm, retry, saving: status === "saving" };
}
