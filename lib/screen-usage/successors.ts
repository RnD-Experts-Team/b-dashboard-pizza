/**
 * Successor chains of split segments (rollover, page gap): a caller keeps the id it was given,
 * the recorder maps every closed piece to its continuation. Long-lived ids collect one hop per
 * split (every page gap adds one), so the chain is not bounded by a small number: it is followed
 * to its end, and every id visited is pointed straight at that end (path compression), so the
 * next lookup is one hop. The only limit is a guard against a cycle (which the recorders never
 * build): a chain cannot have more distinct hops than the map has entries.
 * Used by lib/screen-usage/recorder.ts and lib/station-witness/recorder.ts. Pure (successors.test.ts).
 */

/** The id `id` stands for now: the end of its successor chain. Compresses the path it walked. */
export function latestSuccessor(successors: Map<string, string>, id: string): string {
  const visited: string[] = [];
  let current = id;
  for (let next = successors.get(current); next !== undefined && visited.length <= successors.size; next = successors.get(current)) {
    visited.push(current);
    current = next;
  }
  // Every id on the way (but the last, which IS the end) now leads straight to the end.
  visited.slice(0, -1).forEach((v) => successors.set(v, current));
  return current;
}
