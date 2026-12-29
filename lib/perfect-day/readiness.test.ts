import assert from "node:assert/strict";
import { test } from "node:test";
import type { Step, StepResult } from "@/types/perfect-day.types";
import { askedSteps, taskMissing } from "./readiness";

const step = (id: number, over: Partial<Step>): Step =>
  ({ id, position: id, answer_type: "boolean", answer_required: true, proof_type: "none", proof_required: false, result: null, ...over }) as Step;
const answered = (yes: boolean): StepResult => ({ value_boolean: yes, proofs: [], note: null, check_passed: null }) as unknown as StepResult;
const steps = (tips: StepResult | null): Step[] => [step(1, { result: tips }), step(2, { answer_type: "money", only_if_yes_step_id: 1 })];
const ids = (list: Step[]): number[] => list.map((s) => s.id);

test("a step that depends on a Yes is asked only once it is given", () => {
  assert.deepEqual(ids(askedSteps(steps(null))), [1]);
  assert.deepEqual(ids(askedSteps(steps(answered(false)))), [1]);
  assert.deepEqual(ids(askedSteps(steps(answered(true)))), [1, 2]);
});

test("it blocks Mark done only after Yes", () => {
  assert.deepEqual(taskMissing({ steps: steps(answered(false)) }), []);
  assert.deepEqual(taskMissing({ steps: steps(answered(true)) }), [{ step_id: 2, needs: ["answer"] }]);
});

test("every screen needs a screenshot, or a note for the ones without", () => {
  const screens = [
    { room: "a", name: "Making" },
    { room: "b", name: "Register" },
  ];
  const needs = (rooms: string[] | null, note: string | null = null) =>
    taskMissing({
      steps: [
        step(1, {
          answer_type: "none",
          answer_required: false,
          proof_type: "camera",
          proof_required: true,
          camera_tile: "all",
          screens,
          result: rooms && ({ proofs: rooms.map((room) => ({ camera_tile: room })), note, check_passed: null } as unknown as StepResult),
        }),
      ],
    }).flatMap((item) => item.needs);
  assert.deepEqual(needs(null), ["proof"]);
  assert.deepEqual(needs(["a"]), ["note"]);
  assert.deepEqual(needs(["a"], "Register is broken"), []);
  assert.deepEqual(needs(["a", "b"]), []);
  assert.deepEqual(needs([], "All off, no power"), []);
});

test("the 18 oz dough needs how many are pressed now; the other rows do not", () => {
  const needs = (pressed: number | null) =>
    taskMissing({
      steps: [
        step(1, {
          answer_type: "item_list",
          item_source: "dough_sauce",
          item_second_label: "Pressed now",
          items: [
            { step_item_id: null, ref_key: "dough_18oz", label: "18 oz", unit: null, expected: 100, asks_second: true, second_expected: 80 },
            { step_item_id: null, ref_key: "sauce", label: "Sauce", unit: null, expected: 4, asks_second: false, second_expected: null },
          ],
          result: {
            items: [
              { ref_key: "dough_18oz", value: 90, second_value: pressed },
              { ref_key: "sauce", value: 4, second_value: null },
            ],
            proofs: [],
            note: null,
            check_passed: null,
          } as unknown as StepResult,
        }),
      ],
    });
  assert.deepEqual(needs(null), [{ step_id: 1, needs: ["answer"] }]);
  assert.deepEqual(needs(80), []);
});
