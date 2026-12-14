/**
 * The "Stations kit" list on the monitoring page (shared contract §8): one row per station,
 * problems first. Pure, so the order is unit tested.
 */

import type { KioskStationRow } from "@/lib/screen-usage/types";
import { parseKitFacts, type KitFacts } from "./kit-facts";

/** Worst first: the order rows are listed in. */
export const KIT_PROBLEMS = ["not_linked", "old_kit", "not_reporting", "outdated", "fine"] as const;
export type KitProblem = (typeof KIT_PROBLEMS)[number];

/**
 * not_linked     no device opened the station's secret link
 * old_kit        linked, but its kit never sent a heartbeat (installed before kits reported)
 * not_reporting  the kit reported once, but not in the last 3 minutes
 * outdated       reporting, but not the current kit version
 * fine           all of the above is fine
 */
export function kitProblemOf(row: Pick<KioskStationRow, "linked" | "kit" | "online" | "kit_current">): KitProblem {
  if (!row.linked) return "not_linked";
  if (!row.kit) return "old_kit";
  if (!row.online) return "not_reporting";
  if (!row.kit_current) return "outdated";
  return "fine";
}

export interface KitRow extends KioskStationRow {
  problem: KitProblem;
  /** The last facts, read with the station page's own parser (null: none or unreadable). */
  parsed: KitFacts | null;
}

/** Problems first (in KIT_PROBLEMS order), then store, then station name. */
export function kitRowsOf(rows: KioskStationRow[]): KitRow[] {
  return rows
    .map((row) => ({ ...row, problem: kitProblemOf(row), parsed: parseKitFacts(row.facts) }))
    .sort(
      (a, b) =>
        KIT_PROBLEMS.indexOf(a.problem) - KIT_PROBLEMS.indexOf(b.problem) ||
        a.store.localeCompare(b.store) ||
        a.name.localeCompare(b.name),
    );
}
