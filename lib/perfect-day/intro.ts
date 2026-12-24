import type { BoardGroupKey, GroupEntry, GroupView } from "./groups";
import type { GroupedTask } from "./sort";

/* ────────────────────────────────────────────────────────────────────────── */
/*  What the opening scene says needs attention, read from the list's own     */
/*  groups so its numbers always match the list it opens onto. Pure.          */
/* ────────────────────────────────────────────────────────────────────────── */

/** The groups that need somebody now, the most pressing first. */
const NEEDS: readonly BoardGroupKey[] = ["late", "due", "exceptions", "approve"];
/** Shown instead when nothing needs anybody yet. */
const AHEAD: readonly BoardGroupKey[] = ["next", "later"];
export const INTRO_ROWS = 3;

export interface IntroRow {
  group: BoardGroupKey;
  item: GroupedTask;
}

export interface IntroStory {
  /** needs: something waits now · next: nothing waits, more is coming · clear: nothing left to do. */
  kind: "needs" | "next" | "clear";
  /** Tasks in those groups, shown or not. */
  count: number;
  rows: IntroRow[];
}

/** A bundle speaks through its first task, so three rows are three different things. */
const leadOf = (entry: GroupEntry): GroupedTask[] => {
  if (entry.kind === "hour") return [];
  return entry.kind === "item" ? [entry.item] : entry.members.slice(0, 1);
};

function pick(groups: readonly GroupView[], keys: readonly BoardGroupKey[]): Omit<IntroStory, "kind"> {
  const views = keys.flatMap((key) => groups.filter((view) => view.key === key));
  return {
    count: views.reduce((sum, view) => sum + view.count, 0),
    rows: views.flatMap((view) => view.entries.flatMap(leadOf).map((item): IntroRow => ({ group: view.key, item }))).slice(0, INTRO_ROWS),
  };
}

export function introStory(groups: readonly GroupView[]): IntroStory {
  const needs = pick(groups, NEEDS);
  if (needs.count > 0) return { kind: "needs", ...needs };
  const ahead = pick(groups, AHEAD);
  return ahead.count > 0 ? { kind: "next", ...ahead } : { kind: "clear", count: 0, rows: [] };
}
