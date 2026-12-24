import assert from "node:assert/strict";
import { test } from "node:test";
import type { Step, StepResult } from "@/types/perfect-day.types";
import { draftFromStep, employeeItem, hasSomethingToSave, toSaveInput } from "./draft";

const step = (items: Array<{ ref_key: string | null; label: string }> | null): Step =>
  ({
    id: 1,
    answer_type: "item_list",
    item_source: "employees",
    items: [],
    result: items && ({ id: 1, items: items.map((item, id) => ({ id, step_item_id: null, value: null, second_value: null, ...item })), proofs: [], attachments: [] } as unknown as StepResult),
  }) as unknown as Step;

test("employees start empty and are sent by id, a typed one by name", () => {
  const empty = step(null);
  assert.deepEqual(draftFromStep(empty).items, []);
  assert.equal(hasSomethingToSave(empty, draftFromStep(empty)), false);
  const draft = { ...draftFromStep(empty), items: [employeeItem(7, "Ana Lee"), employeeItem(null, "New Guy")] };
  assert.deepEqual(toSaveInput(empty, draft).items?.map((item) => [item.ref_key, item.label]), [["7", "Ana Lee"], [undefined, "New Guy"]]);
});

test("taking the last employee off is saved", () => {
  const saved = step([{ ref_key: "7", label: "Ana Lee" }]);
  assert.equal(draftFromStep(saved).items[0]?.refKey, "7");
  const draft = { ...draftFromStep(saved), items: [] };
  assert.equal(hasSomethingToSave(saved, draft), true);
  assert.deepEqual(toSaveInput(saved, draft).items, []);
});
