import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildStockMovementPayload, emptyStockForm, movementPeople, validateStockForm } from "./stock-forms";
import type { StockMovement } from "@/types/storage.types";

const form = { ...emptyStockForm({ partId: 5, locationId: 2 }), quantity: "3" };

describe("parts a technician takes and brings back", () => {
  it("names only the shelf: the server writes the technician's side", () => {
    for (const type of ["taken", "brought_back"] as const) {
      const { lines, technician_id } = buildStockMovementPayload(type, { ...form, technicianId: 7 }, false);
      assert.deepEqual(lines.map((l) => [l.part_id, l.storage_location_id, l.quantity]), [[5, 2, 3]]);
      assert.equal(technician_id, 7);
    }
  });

  it("asks who has it, except from the technician himself", () => {
    const ctx = { trackSerials: false, available: 3 };
    assert.deepEqual(validateStockForm("taken", form, ctx), { technician_id: "required" });
    assert.deepEqual(validateStockForm("taken", form, { ...ctx, asSelf: true }), {});
  });

  it("does not bring back more than was taken", () => {
    assert.deepEqual(validateStockForm("brought_back", form, { trackSerials: false, available: 2, asSelf: true }), { quantity: "notEnough" });
  });

  it("still lets stock arrive without a limit", () => {
    assert.deepEqual(validateStockForm("opening_stock", form, { trackSerials: false, available: null }), {});
  });
});

describe("who a movement is by", () => {
  const people = (type: string, creatorId: number) =>
    movementPeople({ type: { value: type, label: type }, technician: { id: 1, name: "Sam", userId: 4 }, creator: { id: creatorId, name: "Dana" } } as unknown as StockMovement);

  it("says who recorded it only when it was somebody else", () => {
    assert.deepEqual(people("taken", 4), { by: "Sam", recordedBy: null });
    assert.deepEqual(people("taken", 9), { by: "Sam", recordedBy: "Dana" });
    assert.deepEqual(people("undone", 9), { by: "Dana", recordedBy: null });
  });
});
