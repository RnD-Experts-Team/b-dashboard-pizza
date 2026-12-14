/* eslint-disable no-magic-numbers -- test fixtures: the numbers ARE the cases */
/**
 * The Stations kit list order (shared contract §8). Run: `npm test`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { KioskStationRow } from "@/lib/screen-usage/types";
import { kitProblemOf, kitRowsOf } from "./kit-status";

function row(patch: Partial<KioskStationRow>): KioskStationRow {
  return {
    store: "03795-00001",
    station_id: 1,
    name: "Front",
    type: "standard",
    linked: true,
    kit: "2026.12.09.1",
    kit_current: true,
    last_seen: "2026-12-09T14:00:00.000Z",
    online: true,
    facts: null,
    updater: { state: "ok" },
    ...patch,
  };
}

describe("stations kit", () => {
  it("names the worst problem", () => {
    assert.equal(kitProblemOf(row({ linked: false, kit: null })), "not_linked");
    assert.equal(kitProblemOf(row({ kit: null, online: false })), "old_kit");
    assert.equal(kitProblemOf(row({ online: false, kit_current: false })), "not_reporting");
    assert.equal(kitProblemOf(row({ kit_current: false })), "outdated");
    assert.equal(kitProblemOf(row({})), "fine");
  });

  it("lists problems first, then by store and name, and reads the facts", () => {
    const rows = kitRowsOf([
      row({ station_id: 1, name: "B" }),
      row({ station_id: 2, kit_current: false }),
      row({ station_id: 3, linked: false }),
      row({ station_id: 4, name: "A", facts: { v: 1, display: { front: false } } }),
      row({ station_id: 5, online: false }),
      row({ station_id: 6, kit: null }),
    ]);
    assert.deepEqual(
      rows.map((r) => r.station_id),
      [3, 6, 5, 2, 4, 1],
    );
    assert.equal(rows.find((r) => r.station_id === 4)?.parsed?.display.front, false);
    assert.equal(rows.find((r) => r.station_id === 1)?.parsed, null);
  });
});
