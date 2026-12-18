import { PROOF_JPEG_QUALITY, QUALITY_WAIT_MS } from "@/lib/perfect-day/constants";
import type { CaptureApi, CaptureResult, TileChoice } from "@/lib/perfect-day/capture";
import { stationMatches, tileOfStation } from "@/lib/perfect-day/tile-names";
import type { CameraTile } from "@/types/perfect-day.types";
import { useTileBoostStore } from "./tile-boost.store";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Camera screenshot proof.                                                  */
/*                                                                            */
/*  screen-project-view.tsx stamps every tile wrapper with                    */
/*  `data-sp-tile` (room name), `data-sp-tile-name` (station name) and        */
/*  `data-sp-main` ("true" for the big tile). This file finds the wrapper of  */
/*  the station a step asks for (making / landing / boh / register, by the    */
/*  station's name), takes the live LiveKit <video> inside it and draws one   */
/*  frame at the video's own size.                                            */
/* ────────────────────────────────────────────────────────────────────────── */

const TILE_SELECTOR = "[data-sp-tile]";
/** HAVE_CURRENT_DATA: a frame is available to draw. */
const HAVE_CURRENT_DATA = 2;
const POLL_MS = 100;
/** A frame this wide is already sharp, no need to ask for the high layer. */
const SHARP_ENOUGH_PX = 1_000;

interface DomTile extends TileChoice {
  element: HTMLElement;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function domTiles(): DomTile[] {
  if (typeof document === "undefined") return [];
  return Array.from(document.querySelectorAll<HTMLElement>(TILE_SELECTOR)).map((element) => {
    const name = element.dataset.spTileName ?? "";
    return {
      element,
      room: element.dataset.spTile ?? "",
      name,
      tile: tileOfStation(name),
      isMain: element.dataset.spMain === "true",
    };
  });
}

/** The tile's live stream: a <video> fed by a MediaStream (the media library's <video> has a src instead). */
function liveVideo(element: HTMLElement): HTMLVideoElement | null {
  const videos = Array.from(element.querySelectorAll("video")).filter((v) => v.srcObject instanceof MediaStream);
  return videos.sort((a, b) => b.videoWidth - a.videoWidth)[0] ?? null;
}

const hasFrame = (video: HTMLVideoElement | null): video is HTMLVideoElement =>
  !!video && video.readyState >= HAVE_CURRENT_DATA && video.videoWidth > 0;

/** Polls until the picture is wider than `fromWidth`, or the time is up. */
async function waitForLargerFrame(element: HTMLElement, fromWidth: number, untilMs: number): Promise<void> {
  const width = liveVideo(element)?.videoWidth ?? 0;
  if (width > fromWidth || Date.now() >= untilMs) return;
  await wait(POLL_MS);
  await waitForLargerFrame(element, fromWidth, untilMs);
}

const drawToJpeg = (video: HTMLVideoElement): Promise<Blob | null> => {
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", PROOF_JPEG_QUALITY));
};

/**
 * One frame from one tile. A side tile pulls the low simulcast layer, so it
 * is switched to high quality first (screen-project-view reads the boost into
 * the tile's `videoQuality`), we wait up to QUALITY_WAIT_MS for a larger
 * frame, capture, and give the quality back.
 */
async function captureFromTile(tile: DomTile, wanted: CameraTile): Promise<CaptureResult> {
  const first = liveVideo(tile.element);
  if (!hasFrame(first)) return { ok: false, reason: "no-frame" };

  const boosted = !tile.isMain && first.videoWidth < SHARP_ENOUGH_PX;
  if (boosted) useTileBoostStore.getState().boost(tile.room);
  try {
    if (boosted) await waitForLargerFrame(tile.element, first.videoWidth, Date.now() + QUALITY_WAIT_MS);
    // Read the element again: a new layer can bring a new <video> frame size.
    const video = liveVideo(tile.element);
    if (!hasFrame(video)) return { ok: false, reason: "no-frame" };
    const blob = await drawToJpeg(video);
    if (!blob) return { ok: false, reason: "failed" };
    return {
      ok: true,
      blob,
      room: tile.room,
      tile: wanted === "any" ? (tile.tile ?? "any") : wanted,
      capturedAt: new Date().toISOString(),
    };
  } catch {
    // A tainted or closed stream: nothing to save.
    return { ok: false, reason: "failed" };
  } finally {
    if (boosted) useTileBoostStore.getState().release(tile.room);
  }
}

/** Tries each candidate in turn (the big tile first) until one has a picture. */
async function firstCapture(candidates: DomTile[], wanted: CameraTile): Promise<CaptureResult> {
  const [head, ...rest] = candidates;
  if (!head) return { ok: false, reason: "no-frame" };
  const result = await captureFromTile(head, wanted);
  return result.ok || rest.length === 0 ? result : firstCapture(rest, wanted);
}

export const captureApi: CaptureApi = {
  listTiles: () => domTiles().map(({ room, name, tile, isMain }) => ({ room, name, tile, isMain })),

  async capture(wanted, room) {
    const all = domTiles();
    const pool = room ? all.filter((t) => t.room === room) : all.filter((t) => stationMatches(t.name, wanted));
    if (pool.length === 0) return { ok: false, reason: "no-tile" };
    const ordered = [...pool].sort((a, b) => Number(b.isMain) - Number(a.isMain));
    return firstCapture(ordered, wanted);
  },
};
