/**
 * Reading a hiring request: progress, how it ended, its decisions and the
 * errors shown to the user. Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AxiosError, type AxiosResponse } from "axios";
import type { StoreRequest } from "@/types/hiring.types";
import {
  decisionErrorText,
  decisionHistory,
  hiredEmployeeIds,
  hiringProgress,
  isHiringRequestOpen,
  rejectionOf,
  wasClosedEarly,
} from "./request-progress";

function hiredDecision(id: number, employeeIds: number[], createdAt: string) {
  return {
    id,
    decision: "hired",
    number_hired: employeeIds.length,
    notes: null,
    completed_at: null,
    created_at: createdAt,
    user: { id: 16, name: "Hiring Manager" },
    employees: employeeIds.map((employeeId) => ({
      employee_id: employeeId,
      employee: { first_name: "Emp", last_name: String(employeeId) },
    })),
  };
}

function finalDecision(id: number, decision: string, notes: string | null, createdAt: string) {
  return {
    id,
    decision,
    number_hired: null,
    notes,
    completed_at: null,
    created_at: createdAt,
    user: { id: 16, name: "Hiring Manager" },
    employees: [],
  };
}

function request(row: Record<string, unknown>, decisions: unknown[] = []): StoreRequest {
  return {
    id: 12,
    workflow_status: "pending",
    latest_decision: null,
    ...row,
    hiring_request: { employees_needed: 3, desired_start_date: null, decisions },
  } as unknown as StoreRequest;
}

const DAY_1 = "2026-12-24T14:41:33.000000Z";
const DAY_2 = "2026-12-25T09:00:00.000000Z";

describe("hiringProgress", () => {
  it("uses the server's totals", () => {
    const row = request({ employees_needed: 3, total_hired: 1, remaining: 2 });
    assert.deepEqual(hiringProgress(row), { needed: 3, hired: 1, remaining: 2 });
  });

  it("adds up every decision when a row has no totals, not only the last one", () => {
    const row = request({ latest_decision: { number_hired: 2 } }, [
      hiredDecision(40, [7], DAY_1),
      hiredDecision(41, [8, 9], DAY_2),
    ]);
    assert.deepEqual(hiringProgress(row), { needed: 3, hired: 3, remaining: 0 });
  });

  it("reads an old row that only carries its latest decision", () => {
    const row = request({ workflow_status: "completed", latest_decision: { number_hired: 1 } });
    assert.deepEqual(hiringProgress(row), { needed: 3, hired: 1, remaining: 2 });
  });
});

describe("how a request stands", () => {
  it("stays open after a partial hire", () => {
    const row = request({ total_hired: 1, remaining: 2, latest_decision: { decision: "hired" } });
    assert.equal(isHiringRequestOpen(row), true);
  });

  it("is finished when completed, even with people still remaining", () => {
    const row = request({ workflow_status: "completed", total_hired: 1, remaining: 2 });
    assert.equal(isHiringRequestOpen(row), false);
    assert.equal(wasClosedEarly(row), false);
  });

  it("finds an early close in the decisions, where the latest one says completed", () => {
    const row = request(
      { workflow_status: "completed", latest_decision: { decision: "completed" } },
      [hiredDecision(40, [7], DAY_1), finalDecision(41, "closed", null, DAY_2)],
    );
    assert.equal(wasClosedEarly(row), true);
  });

  it("gives the reason of a rejected request only", () => {
    const decisions = [finalDecision(40, "rejected", " No budget this month ", DAY_1)];
    const rejected = rejectionOf(request({ workflow_status: "rejected" }, decisions));
    assert.equal(rejected?.notes, "No budget this month");
    assert.equal(rejected?.decidedBy, "Hiring Manager");
    assert.equal(rejectionOf(request({})), null);
  });
});

describe("decisions", () => {
  it("collects everyone already hired, across every decision", () => {
    const row = request({ latest_decision: { employee_ids: [9] } }, [
      hiredDecision(40, [7, 8], DAY_1),
      hiredDecision(41, [9], DAY_2),
    ]);
    assert.deepEqual([...hiredEmployeeIds(row)].sort(), [7, 8, 9]);
  });

  it("lists every decision, newest first", () => {
    const row = request({}, [
      hiredDecision(40, [7], DAY_1),
      hiredDecision(42, [9], DAY_2),
      hiredDecision(41, [8], DAY_2),
    ]);
    const history = decisionHistory(row);
    assert.deepEqual(history.map((entry) => entry.id), [42, 41, 40]);
    assert.deepEqual(history[2].employees, [{ id: 7, name: "Emp 7" }]);
  });

  it("falls back to the latest decision of an old row", () => {
    const row = request({
      latest_decision: { id: 5, decision: "completed", decided_at: DAY_1, number_hired: 2 },
    });
    const [entry] = decisionHistory(row);
    assert.equal(entry.kind, "completed");
    assert.equal(entry.numberHired, 2);
  });
});

describe("decisionErrorText", () => {
  function failure(status: number, data: unknown) {
    const response = { status, data } as AxiosResponse;
    return new AxiosError(
      `Request failed with status code ${status}`,
      "ERR",
      undefined,
      undefined,
      response,
    );
  }

  it("shows the server's own words once", () => {
    const text = "Only 2 more employee(s) needed for this request.";
    const err = failure(422, { message: text, errors: { employee_ids: [text] } });
    assert.equal(decisionErrorText(err, "fallback"), text);
    assert.equal(decisionErrorText(failure(422, { message: text }), "fallback"), text);
  });

  it("never shows a bare status code", () => {
    const proxyTimeout = failure(504, { success: false, error: { code: "TIMEOUT" } });
    assert.equal(decisionErrorText(proxyTimeout, "fallback"), "fallback");
    assert.equal(decisionErrorText(new AxiosError("Network Error"), "fallback"), "fallback");
  });
});
