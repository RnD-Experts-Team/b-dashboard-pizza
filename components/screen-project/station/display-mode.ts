/**
 * Which monitor(s) a station shows on, chosen by a manager.
 *
 * The page cannot move its own window between monitors or switch Windows to
 * "duplicate", so it hands the choice to the kiosk watchdog through the window
 * title (`[display=1]`, `[display=2]`, `[display=both]`): the watchdog reads it
 * every few seconds and does the Windows side. No server is involved.
 *
 * - "1" / "2": the station page fills that monitor (1 = the Windows main
 *   display); every other monitor shows a second, muted window with only the
 *   station's media or background (`?display=media`).
 * - "both": Windows duplicates the station page onto every monitor.
 *
 * Kept in localStorage, so a reload keeps it. Never set: the watchdog leaves
 * the monitors as they are.
 */
import type { StationMedia } from "@/types/screen-project-media.types";

export type DisplayMode = "1" | "2" | "both";

export const DISPLAY_MODES: readonly DisplayMode[] = ["1", "2", "both"];
export const DISPLAY_MODE_LABELS: Record<DisplayMode, string> = {
  "1": "Monitor 1",
  "2": "Monitor 2",
  both: "Both (same picture)",
};

const STORAGE_KEY = "station-display-mode";
/** In the window title of the media-only window, so the watchdog can tell the two windows apart. */
export const MEDIA_WINDOW_MARKER = "[station-media]";
/** The page that only shows the station's media, on the monitor(s) the station page is not on. */
export const MEDIA_WINDOW_PARAM = "media";

export function isDisplayMode(value: unknown): value is DisplayMode {
  return typeof value === "string" && (DISPLAY_MODES as readonly string[]).includes(value);
}

export function readDisplayMode(): DisplayMode | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isDisplayMode(saved) ? saved : null;
  } catch {
    return null;
  }
}

export function saveDisplayMode(mode: DisplayMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* storage blocked: the choice still holds until the next reload */
  }
}

const TITLE_MARKER_START = " [display=";

/** The title with this station's marker at the end (replacing an older one). */
export function titleWithDisplayMode(title: string, mode: DisplayMode | null): string {
  const at = title.lastIndexOf(TITLE_MARKER_START);
  const base = at >= 0 && title.endsWith("]") ? title.slice(0, at) : title;
  return mode ? `${base}${TITLE_MARKER_START}${mode}]` : base;
}

/* ── Station page → media window, inside the same browser (no network) ─────── */

export const DISPLAY_CHANNEL = "station-display";

/** The media the station page shows when idle; the media window shows the same. */
export interface DisplayPrimaryMsg {
  type: "primary";
  media: StationMedia | null;
}

/** The media window asking the station page for the current media (it opened later). */
export interface DisplayHelloMsg {
  type: "hello";
}

export type DisplayChannelMsg = DisplayPrimaryMsg | DisplayHelloMsg;
