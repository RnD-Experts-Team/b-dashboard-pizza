/**
 * Turning a manager's camera on in a tile's room, and trying again when it did not take.
 *
 * Store 17, 2026-12-30 and 31: a tile that had re-joined its room turned the camera on once, the
 * attempt failed (the camera was still being let go by the connection it replaced), the failure
 * was ignored, and nothing tried again. The manager's page went on seeing her face from its own
 * capture, the station received no video, and 29 and 35 minutes in a row did not count, until
 * the page was reloaded. camera-heal.ts catches this too, but only after 30 s without packets.
 *
 * The first try is made at once; each later one only when the camera is still not published,
 * after the next wait. Pure (the room is behind `deps`), so it is unit tested. Run: `npm test`.
 */

/** The wait before each try: at once, then three more spread over 15 s. */
export const CAMERA_ENABLE_WAITS_MS: readonly number[] = [0, 1_500, 4_000, 10_000];

export interface CameraEnableDeps {
  /** Asks the room to turn the camera on; may reject. */
  enable: () => Promise<void>;
  /** The camera is published in the room and not muted. */
  published: () => boolean;
  sleep: (ms: number) => Promise<unknown>;
  /** The tile no longer wants it (camera switched off, room gone). */
  cancelled: () => boolean;
}

/** @returns the number of tries it took; null when it never took or was cancelled */
export async function enableCameraWithRetry(deps: CameraEnableDeps, waits: readonly number[] = CAMERA_ENABLE_WAITS_MS): Promise<number | null> {
  const attempt = async (index: number): Promise<number | null> => {
    if (index >= waits.length) return null;
    await deps.sleep(waits[index]);
    if (deps.cancelled()) return null;
    try {
      await deps.enable();
    } catch {
      /* the next try, if any */
    }
    if (deps.cancelled()) return null;
    return deps.published() ? index + 1 : attempt(index + 1);
  };
  return attempt(0);
}
