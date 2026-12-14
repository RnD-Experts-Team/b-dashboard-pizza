/**
 * Screen and audio captures for sharing, made once on this device and sent to as many stations
 * as the manager picks (lib/screen-share/shares.ts). Each station's tile publishes its own clone
 * of the capture's tracks (screen-tile.tsx), so stopping one station's share never ends the
 * capture; the capture ends when no share sends it any more, or when the browser's own
 * "Stop sharing" bar ends it (onEnded).
 */

export type CaptureMode = "screen" | "audio";

export interface Capture {
  id: string;
  mode: CaptureMode;
  /** mode "screen": the picked screen, window or tab. */
  video: MediaStreamTrack | null;
  /** The shared tab's (or system) audio, when the browser gave one. Always there for mode "audio". */
  audio: MediaStreamTrack | null;
  stream: MediaStream;
}

/** An audio-only share was picked, but the browser returned no audio track. */
export class NoAudioShareError extends Error {}

let nextId = 0;

/** The browser's own "don't play the shared tab here" constraint (Chrome / Edge tab shares). */
const audioConstraint = (muteLocally: boolean): boolean | MediaTrackConstraints =>
  muteLocally ? ({ suppressLocalAudioPlayback: true } as MediaTrackConstraints) : true;

/**
 * Opens the browser's share picker. "audio": browsers won't hand out display audio without also
 * capturing video, so the video track is captured but never sent, and kept alive (stopping it
 * can end the whole capture in some browsers).
 */
export async function capture(mode: CaptureMode, muteLocally: boolean): Promise<Capture> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: audioConstraint(muteLocally) });
  const [video] = stream.getVideoTracks();
  const [audio] = stream.getAudioTracks();
  if (mode === "audio" && !audio) {
    // Picked a window, didn't tick "Share audio", or the browser can't share audio.
    stream.getTracks().forEach((t) => t.stop());
    throw new NoAudioShareError();
  }
  nextId += 1;
  return { id: `capture-${nextId}`, mode, video: mode === "screen" ? (video ?? null) : null, audio: audio ?? null, stream };
}

/** Calls `ended` once when the browser ends the capture (its "Stop sharing" bar). Returns the unsubscribe. */
export function onEnded(c: Capture, ended: () => void): () => void {
  const tracks = c.stream.getTracks();
  let done = false;
  const handler = () => {
    if (done) return;
    done = true;
    ended();
  };
  tracks.forEach((t) => t.addEventListener("ended", handler));
  return () => tracks.forEach((t) => t.removeEventListener("ended", handler));
}

export function release(c: Capture) {
  c.stream.getTracks().forEach((t) => t.stop());
}
