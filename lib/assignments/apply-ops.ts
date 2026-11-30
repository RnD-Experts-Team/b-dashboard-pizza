/**
 * Pure logic for the User Store Assignment pages (assign / remove), no React.
 *
 * Both pages change many stores for ONE user and role. They send every change
 * in a single `POST /user-role-store/apply` batch (see
 * `assignmentService.applyOps`). The backend is strict per op:
 *   - assign  fails if the row already exists, even an inactive one
 *   - toggle  fails if the row is missing (or already in the wanted state)
 *   - remove  fails if the row does not exist
 * and any failing op rolls the whole batch back. So the ops must be chosen from
 * what the user really holds, inactive rows included (`HeldAssignment`).
 */

import axios from "axios";
import {
  BUSY_MESSAGE,
  isBusyStatus,
  parseApiError,
} from "@/lib/api/utils/error";
import type { ApplyOp, HeldAssignment } from "@/types/assignment.types";

/** The user's rows for ONE role, keyed by store id (always a string). */
export type HeldByStore = Map<string, HeldAssignment>;

/**
 * Keep only the rows of one role. Ids are compared as strings on purpose: they
 * are typed `string` in the app but the API sends numbers.
 */
export function holdsByStore(
  holds: HeldAssignment[],
  roleId: string | undefined
): HeldByStore {
  const byStore: HeldByStore = new Map();
  if (!roleId) return byStore;
  for (const hold of holds) {
    if (String(hold.roleId) === String(roleId)) {
      byStore.set(String(hold.storeId), hold);
    }
  }
  return byStore;
}

/**
 * Assign page. For each picked store:
 *  - no row        -> `assign` (active)
 *  - inactive row  -> `toggle` to active (re-activate; `assign` would fail)
 *  - active row    -> nothing to do
 */
export function buildAssignOps(
  roleId: string,
  selectedStoreIds: Iterable<string | number>,
  held: HeldByStore
): ApplyOp[] {
  const ops: ApplyOp[] = [];
  for (const raw of selectedStoreIds) {
    const storeId = String(raw);
    const row = held.get(storeId);
    if (!row) {
      ops.push({ op: "assign", roleId, storeId, isActive: true });
    } else if (!row.isActive) {
      ops.push({ op: "toggle", roleId, storeId, isActive: true });
    }
  }
  return ops;
}

/**
 * Remove page. A row is deleted whether it is active or inactive; a store
 * the user does not hold is skipped (`remove` would fail the whole batch).
 */
export function buildRemoveOps(
  roleId: string,
  selectedStoreIds: Iterable<string | number>,
  held: HeldByStore
): ApplyOp[] {
  const ops: ApplyOp[] = [];
  for (const raw of selectedStoreIds) {
    const storeId = String(raw);
    if (held.has(storeId)) {
      ops.push({ op: "remove", roleId, storeId });
    }
  }
  return ops;
}

export interface ApplyFailure {
  /** Position of the failing op in the batch we sent. */
  index: number;
  storeId: string;
  message: string;
}

export interface ParsedApplyError {
  /** HTTP status, or undefined when there was no response (network/timeout). */
  status: number | undefined;
  /** Plain message when no specific op is named (network, validation, ...). */
  message: string;
  /** Ops the backend refused (error key `ops.N`), in batch order. */
  failures: ApplyFailure[];
  /** 403: the user may not change assignments. */
  forbidden: boolean;
  /** 429 / 503: try again in a moment. */
  busy: boolean;
  /**
   * True when specific ops were refused: nothing was changed, and what was on
   * screen no longer matches the server (someone else changed it), so the
   * page should reload the user's rows.
   */
  stateChanged: boolean;
}

const OP_ERROR_KEY = /^ops\.(\d+)(?:\.|$)/;

/**
 * Turn a failed `/apply` call into something the page can show.
 * A 422 names the op that failed (`ops.2` -> "Assignment not found."); we map
 * that index back to the op we sent, and so to its store.
 */
export function parseApplyError(
  err: unknown,
  ops: ApplyOp[]
): ParsedApplyError {
  const status = axios.isAxiosError(err) ? err.response?.status : undefined;

  if (isBusyStatus(status)) {
    return {
      status,
      message: BUSY_MESSAGE,
      failures: [],
      forbidden: false,
      busy: true,
      stateChanged: false,
    };
  }

  const failures: ApplyFailure[] = [];
  if (status === 422 && axios.isAxiosError(err)) {
    const errors = (err.response?.data as { errors?: unknown } | undefined)
      ?.errors;
    if (errors && typeof errors === "object" && !Array.isArray(errors)) {
      const byIndex = new Map<number, string[]>();
      for (const [key, value] of Object.entries(
        errors as Record<string, unknown>
      )) {
        const match = OP_ERROR_KEY.exec(key);
        if (!match) continue;
        const index = Number(match[1]);
        if (!ops[index]) continue;
        const messages = (Array.isArray(value) ? value : [value])
          .map((m) => String(m ?? "").trim())
          .filter(Boolean);
        byIndex.set(index, [...(byIndex.get(index) ?? []), ...messages]);
      }
      for (const [index, messages] of [...byIndex].sort(
        (a, b) => a[0] - b[0]
      )) {
        failures.push({
          index,
          storeId: ops[index].storeId,
          message: messages.join(" "),
        });
      }
    }
  }

  const parsed = parseApiError(err);
  return {
    status,
    message: parsed.details.length > 0 ? parsed.details.join(" ") : parsed.message,
    failures,
    forbidden: status === 403,
    busy: false,
    stateChanged: failures.length > 0,
  };
}

/** The translated pieces `describeApplyError` needs (each page owns its own). */
export interface ApplyErrorTexts {
  /** 403. */
  forbidden: string;
  /** Anything we cannot say more about (network, 5xx). */
  generic: string;
  /** The server refused the batch (422), so nothing was changed. */
  refused: (details: string) => string;
  /** "+N more" when more stores failed than are listed. */
  more: (count: number) => string;
}

/**
 * One toast message for a failed batch. A 422 says nothing was changed and
 * names the stores that blocked it; other failures stay generic because we do
 * not know what the server did.
 */
export function describeApplyError(
  parsed: ParsedApplyError,
  labelOfStore: (storeId: string) => string,
  texts: ApplyErrorTexts,
  maxShown = 3
): string {
  if (parsed.forbidden) return texts.forbidden;
  if (parsed.busy) return parsed.message;
  if (parsed.status !== 422) return texts.generic;

  if (parsed.failures.length === 0) return texts.refused(parsed.message);

  const lines = parsed.failures
    .slice(0, maxShown)
    .map((failure) => `${labelOfStore(failure.storeId)}: ${failure.message}`);
  const extra = parsed.failures.length - maxShown;
  if (extra > 0) lines.push(texts.more(extra));
  return texts.refused(lines.join("; "));
}
