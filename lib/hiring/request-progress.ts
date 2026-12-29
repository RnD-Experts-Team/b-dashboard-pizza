/**
 * Reading a hiring request: how many people were hired, whether it is still
 * open, how it ended and who decided what. Pure logic, no React.
 *
 * `latest_decision.decision` and `hiring_request.decisions[].decision` use
 * different words for the same thing (closing early is `completed` in the first
 * and `closed` in the second), so everything here reads `decisions` first.
 */
import axios from "axios";
import { parseApiError } from "@/lib/api/utils/error";
import type {
  DecisionEmployeeRecord,
  HiringRequestDecisionRecord,
  StoreRequest,
} from "@/types/hiring.types";

export interface HiringProgress {
  needed: number;
  hired: number;
  /** How many more people can be hired. Can be above 0 on a finished request. */
  remaining: number;
}

/** `completed` only shows on an old row that carries nothing but its latest decision. */
export type HiringDecisionKind = "hired" | "rejected" | "closed" | "completed" | "other";

export interface HiringDecisionEntry {
  id: number;
  kind: HiringDecisionKind;
  /** The server's own word, shown when `kind` is "other". */
  decision: string;
  decidedAt: string | null;
  decidedBy: string | null;
  numberHired: number;
  employees: { id: number; name: string }[];
  notes: string | null;
}

/** Pending covers "nobody hired yet" and "only some hired". */
export function isHiringRequestOpen(request: StoreRequest): boolean {
  return request.workflow_status.toLowerCase() === "pending";
}

function decisionsOf(request: StoreRequest): HiringRequestDecisionRecord[] {
  return request.hiring_request?.decisions ?? [];
}

function hiredIn(decision: Pick<HiringRequestDecisionRecord, "number_hired" | "employees">): number {
  return decision.number_hired ?? decision.employees?.length ?? 0;
}

/** Uses the server's totals; a row without them is counted from its decisions. */
export function hiringProgress(request: StoreRequest): HiringProgress {
  const needed = request.employees_needed ?? request.hiring_request?.employees_needed ?? 0;
  const decisions = decisionsOf(request);
  const hired =
    request.total_hired ??
    (decisions.length > 0
      ? decisions.reduce((sum, decision) => sum + hiredIn(decision), 0)
      : (request.latest_decision?.number_hired ?? 0));
  return { needed, hired, remaining: request.remaining ?? Math.max(0, needed - hired) };
}

export function wasClosedEarly(request: StoreRequest): boolean {
  return decisionsOf(request).some((decision) => decision.decision === "closed");
}

/** Everyone already hired for this request; the server refuses them a second time. */
export function hiredEmployeeIds(request: StoreRequest): Set<number> {
  const ids = new Set<number>(request.latest_decision?.employee_ids ?? []);
  for (const decision of decisionsOf(request)) {
    for (const record of decision.employees ?? []) ids.add(record.employee_id);
  }
  return ids;
}

function kindOf(decision: string): HiringDecisionKind {
  switch (decision) {
    case "hired":
    case "rejected":
    case "closed":
    case "completed":
      return decision;
    default:
      return "other";
  }
}

function employeesOf(records: DecisionEmployeeRecord[] | undefined) {
  return (records ?? []).map((record) => ({
    id: record.employee_id,
    name:
      [record.employee?.first_name, record.employee?.middle_name, record.employee?.last_name]
        .filter(Boolean)
        .join(" ") || `#${record.employee_id}`,
  }));
}

/** Every decision, newest first. An old row may only carry its latest one. */
export function decisionHistory(request: StoreRequest): HiringDecisionEntry[] {
  const entries = decisionsOf(request).map((decision) => ({
    id: decision.id,
    kind: kindOf(decision.decision),
    decision: decision.decision,
    decidedAt: decision.created_at ?? null,
    decidedBy: decision.user?.name ?? null,
    numberHired: hiredIn(decision),
    employees: employeesOf(decision.employees),
    notes: decision.notes?.trim() || null,
  }));

  const latest = request.latest_decision;
  if (entries.length === 0 && latest) {
    return [
      {
        id: latest.id,
        kind: kindOf(latest.decision),
        decision: latest.decision,
        decidedAt: latest.decided_at ?? null,
        decidedBy: null,
        numberHired: latest.number_hired ?? 0,
        employees: employeesOf(latest.employees),
        notes: latest.notes?.trim() || null,
      },
    ];
  }

  return entries.sort(
    (a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? "") || b.id - a.id,
  );
}

/** The decision that rejected the request, for the reason shown at the top. */
export function rejectionOf(request: StoreRequest): HiringDecisionEntry | null {
  if (request.workflow_status.toLowerCase() !== "rejected") return null;
  return decisionHistory(request).find((entry) => entry.kind === "rejected") ?? null;
}

/**
 * What to tell the user when a decision fails. The hiring service explains its
 * refusals in `message` / `errors`; a timeout or a network failure carries
 * neither, and axios' own "Request failed with status code 504" helps nobody.
 */
export function decisionErrorText(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const { message, details } = parseApiError(err, fallback);
    if (details.length > 0) return details.join(" ");
    const data = err.response?.data as { message?: unknown } | undefined;
    return typeof data?.message === "string" && data.message ? message : fallback;
  }
  return fallback;
}
