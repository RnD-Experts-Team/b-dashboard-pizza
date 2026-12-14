/**
 * Station page auto-reload on a new deploy (shared contract §8). The page asks `/api/build`
 * for the server's build id every 10 minutes. The first answer is the build the page runs;
 * once a different id shows up, the page reloads at the first moment no manager is connected,
 * or 60 minutes after it first saw the new build, whatever happens in the room.
 */

export const BUILD_URL = "/api/build";
export const BUILD_POLL_MS = 600_000;
/** A new build is applied at the latest this long after it was first seen. */
export const BUILD_RELOAD_MAX_WAIT_MS = 3_600_000;

/** Ids that say nothing about a deploy (dev server, unreadable build). */
const NO_BUILD_IDS = new Set(["", "unknown", "development"]);

export function isRealBuildId(id: unknown): id is string {
  return typeof id === "string" && !NO_BUILD_IDS.has(id);
}

export interface BuildReloadState {
  /** The build this page was loaded from (the first answer); null until known. */
  running: string | null;
  /** The newest build the server reported. */
  latest: string | null;
  /** When `latest` was first seen to differ from `running` (0: it does not). */
  newSince: number;
}

/** Folds one `/api/build` answer into the state. */
export function observeBuild(state: BuildReloadState, id: unknown, now: number): BuildReloadState {
  if (!isRealBuildId(id)) return state;
  if (state.running === null) return { running: id, latest: id, newSince: 0 };
  if (id === state.running) return { ...state, latest: id, newSince: 0 };
  return { ...state, latest: id, newSince: state.latest === id && state.newSince > 0 ? state.newSince : now };
}

/** Reload now? Only for a new build: when no manager is connected, or once it has waited long enough. */
export function buildReloadDue(state: BuildReloadState, managers: number, now: number): boolean {
  if (state.running === null || state.latest === null || state.latest === state.running || state.newSince === 0) return false;
  return managers === 0 || now - state.newSince >= BUILD_RELOAD_MAX_WAIT_MS;
}
