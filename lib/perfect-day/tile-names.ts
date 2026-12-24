import type { CameraTile } from "@/types/perfect-day.types";

type SpecificTile = Exclude<CameraTile, "any" | "all">;

/**
 * Which tile a station is, from its display name ("Making", "Landing",
 * "BOH", "Register"; the room name ends the same way). Words, not exact
 * matches, so "Making Line 2" and "Back of House" still find their tile.
 */
const TILE_WORDS: Record<SpecificTile, readonly string[]> = {
  making: ["making", "make line", "makeline"],
  landing: ["landing"],
  boh: ["boh", "back of house", "back-of-house", "backofhouse"],
  register: ["register", "front counter", "counter", "cashier", "front"],
};

const TILE_ORDER: readonly SpecificTile[] = ["making", "landing", "boh", "register"];

// Runs of whitespace: "Making   Line" becomes "Making Line".
// Tester: https://regex101.com/?flavor=javascript&regex=%5Cs%2B&testString=Making%20%20%20Line
const WHITESPACE_RUN = /\s+/g;

const normalize = (value: string): string => value.toLowerCase().replace(WHITESPACE_RUN, " ").trim();

export function tileOfStation(name: string): SpecificTile | null {
  const text = normalize(name);
  return TILE_ORDER.find((tile) => TILE_WORDS[tile].some((word) => text.includes(word))) ?? null;
}

/** Whether a station can serve a step that asks for `wanted`. "any" accepts every station. */
export function stationMatches(name: string, wanted: CameraTile): boolean {
  return wanted === "any" || tileOfStation(name) === wanted;
}
