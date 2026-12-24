import type { CameraTile } from "@/types/perfect-day.types";

/**
 * How a camera screenshot is taken. The Screens view provides an
 * implementation (components/screen-project/tasks/capture-frame.ts); on any
 * other page there is none and the camera button says so.
 */
export interface TileChoice {
  /** LiveKit room name, the tile's identity. */
  room: string;
  /** The station's display name. */
  name: string;
  /** Which of making / landing / boh / register it is, when its name says so. */
  tile: Exclude<CameraTile, "any" | "all"> | null;
  isMain: boolean;
}

export type CaptureFailure = "no-tile" | "no-frame" | "failed";

export type CaptureResult =
  | { ok: true; blob: Blob; tile: string; room: string; capturedAt: string }
  | { ok: false; reason: CaptureFailure };

export interface CaptureApi {
  /** Tiles currently on screen. */
  listTiles: () => TileChoice[];
  /** Takes a frame from the tile matching `tile`; `room` forces one (for "any"). */
  capture: (tile: CameraTile, room?: string) => Promise<CaptureResult>;
}
