/**
 * A short memory for everything the KPI pages read. The two KPI reads allow about
 * 20 loads a minute per user, and moving between tabs and periods would use that
 * up quickly, so an answer is asked for once and used again.
 *
 * Memory only (a page reload always asks again), two minutes unless said otherwise
 * (the server itself keeps scores for five). A write drops what it can have moved.
 * Keys carry the reader's token, so signing in as somebody else never shows the
 * previous person's numbers.
 */
const MAX_AGE_MS = 2 * 60_000;

/** An answer and when it was loaded, so nobody takes an old one for a new one. */
export interface Remembered<T> {
  value: T;
  at: number;
}

const entries = new Map<string, Remembered<unknown>>();
let writes = 0;

/**
 * Goes up with every write. An answer asked for before a write and arriving after it
 * shows the numbers from before: compare this at both ends and don't keep such an answer.
 */
export const writesSoFar = (): number => writes;

export function readCache<T>(key: string, now: number = Date.now(), maxAge: number = MAX_AGE_MS): Remembered<T> | null {
  const entry = entries.get(key);
  if (!entry) return null;
  if (now - entry.at > maxAge) {
    entries.delete(key);
    return null;
  }
  return entry as Remembered<T>;
}

export function writeCache(key: string, value: unknown, now: number = Date.now()): void {
  entries.set(key, { at: now, value });
}

/** Without a test everything goes. */
export function clearKpiCache(moved: (key: string) => boolean = () => true): void {
  writes += 1;
  for (const key of [...entries.keys()]) if (moved(key)) entries.delete(key);
}
