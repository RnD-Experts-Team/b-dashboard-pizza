"use client";

import { useCallback, useRef, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";
import {
  assignKey,
  hasRecipients,
  toAssignPayload,
  validateAssign,
  type AssignDraft,
} from "@/lib/courses/assign";
import { parseCourseError, type CourseError } from "@/lib/courses/errors";
import type { AssignResult } from "@/types/courses.types";

/**
 * Preview, then assign, for one course. The server decides what happens: a dry
 * run (`dry_run: true`, 200) writes nothing and says how many people are new,
 * already have the course, or come back; the real call sends the same body
 * without it.
 *
 * A preview belongs to ONE set of inputs (`assignKey`): `isFresh(draft)` says
 * whether the one on screen still matches, and `assign` refuses to run without a
 * fresh preview that leaves somebody to give the course to. One request at a time
 * (a double click does nothing). A failed call keeps the last preview and throws
 * nothing: it lands in `error` for the screen to word.
 */
export function useCourseAssign(courseId: number | null) {
  const [preview, setPreview] = useState<{ key: string; result: AssignResult } | null>(null);
  const [status, setStatus] = useState<"idle" | "previewing" | "assigning">("idle");
  const [error, setError] = useState<CourseError | null>(null);
  const [done, setDone] = useState<AssignResult | null>(null);
  const busy = useRef(false);

  const run = useCallback(
    async (draft: AssignDraft, dryRun: boolean): Promise<AssignResult | null> => {
      if (courseId === null || busy.current) return null;
      if (!validateAssign(draft).valid) return null;
      busy.current = true;
      setStatus(dryRun ? "previewing" : "assigning");
      setError(null);
      try {
        const result = await coursesService.assign(courseId, toAssignPayload(draft, { dryRun }));
        if (dryRun) setPreview({ key: assignKey(draft), result });
        else setDone(result);
        return result;
      } catch (e) {
        setError(parseCourseError(e));
        return null;
      } finally {
        busy.current = false;
        setStatus("idle");
      }
    },
    [courseId],
  );

  const previewFor = useCallback((draft: AssignDraft) => run(draft, true), [run]);

  const assign = useCallback(
    async (draft: AssignDraft): Promise<AssignResult | null> => {
      if (!preview || preview.key !== assignKey(draft) || !hasRecipients(preview.result)) return null;
      return run(draft, false);
    },
    [preview, run],
  );

  const isFresh = useCallback(
    (draft: AssignDraft) => preview !== null && preview.key === assignKey(draft),
    [preview],
  );

  /** Back to an empty screen (after a successful assign, to give it to someone else). */
  const reset = useCallback(() => {
    setPreview(null);
    setDone(null);
    setError(null);
  }, []);

  return {
    preview: preview?.result ?? null,
    status,
    error,
    done,
    previewFor,
    assign,
    isFresh,
    reset,
    clearError: useCallback(() => setError(null), []),
  };
}
