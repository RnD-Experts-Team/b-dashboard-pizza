"use client";

/**
 * Manager side of the station witness: listens to the station's
 * `station-witness` data messages and shows, on the tile, what will NOT be
 * counted for this manager right now and why (contract 2 §E: "Talking isn't
 * counted: …", "You're not counted as present: …"), from the station's proven
 * decisions (lib/station-witness/decisions.ts) and this page's own camera state
 * after the face hold (lib/station-witness/wont-count.ts). The station's own
 * camera and microphone faults keep their short badges. Nothing is shown for
 * "unknown". Main tile: the sentence; side tiles: an icon, the sentence as its
 * tooltip.
 *
 * A station on the old (password) page sends nothing: after 20 s without a
 * message nothing about the station is shown.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { RoomEvent, type Room } from "livekit-client";
import { CameraOff, MicOff, MonitorOff, UserX, VideoOff, VolumeX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { usageDebug } from "@/lib/screen-usage/recorder";
import { wontCountNotices, type OwnCamera, type WontCount } from "@/lib/station-witness/wont-count";
import {
  STATION_WITNESS_STALE_MS,
  parseStationWitnessMsg,
  type StationWitnessMsg,
} from "./witness-message";

/** How often the last message's age is checked. */
const STALE_CHECK_MS = 2_000;

function sameReport(a: StationWitnessMsg, b: StationWitnessMsg): boolean {
  return (
    a.display === b.display &&
    a.displayReason === b.displayReason &&
    a.audio === b.audio &&
    a.audioReason === b.audioReason &&
    a.camera === b.camera &&
    a.mic === b.mic &&
    sameVideo(a.video, b.video) &&
    sameVideo(a.hear, b.hear)
  );
}

function sameVideo(a: Record<string, boolean> | undefined, b: Record<string, boolean> | undefined): boolean {
  if (!a || !b) return a === b;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

/**
 * The station's latest witness report, or null when there is none (old station
 * page, station gone, or `enabled` is false). Re-renders only when the report
 * changes, not on every 5 s repeat.
 */
export function useStationWitness(room: Room, enabled: boolean): StationWitnessMsg | null {
  const [report, setReport] = useState<StationWitnessMsg | null>(null);
  const receivedAt = useRef(0);

  useEffect(() => {
    if (!enabled) return;
    const onData = (payload: Uint8Array, participant?: { identity: string }) => {
      // Only the station itself speaks for the station: anyone else in the room is ignored.
      if (!participant?.identity.startsWith("station:")) return;
      const msg = parseStationWitnessMsg(payload);
      if (!msg) return;
      receivedAt.current = Date.now();
      setReport((prev) => (prev && sameReport(prev, msg) ? prev : msg));
    };
    const timer = setInterval(() => {
      if (receivedAt.current > 0 && Date.now() - receivedAt.current > STATION_WITNESS_STALE_MS) {
        receivedAt.current = 0;
        setReport(null);
      }
    }, STALE_CHECK_MS);
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      clearInterval(timer);
      room.off(RoomEvent.DataReceived, onData);
      receivedAt.current = 0;
      setReport(null);
    };
  }, [room, enabled]);

  return report;
}

const noProbe = () => () => {};

/**
 * This tile's camera as the usage probe counts it: "off" when the manager's camera is off,
 * otherwise the probe's recorded state (`no_face` only after the 60 s face hold); null while
 * unknown (the page does not record this tile, or no sample yet).
 */
export function useOwnCamera(probeKey: string | null, cameraEnabled: boolean): OwnCamera {
  const subscribe = useCallback((listener: () => void) => (probeKey ? usageDebug.subscribe(listener) : noProbe()), [probeKey]);
  const read = useCallback((): OwnCamera => {
    if (!probeKey) return null;
    if (!cameraEnabled) return "off";
    const camera = usageDebug.probe(probeKey)?.camera;
    return camera?.on && camera.state ? camera.state : null;
  }, [probeKey, cameraEnabled]);
  return useSyncExternalStore(subscribe, read, () => null);
}

const NOTICE_ICON: Record<WontCount["reason"], LucideIcon> = {
  screen_covered: MonitorOff,
  screen_off: MonitorOff,
  screen_windowed: MonitorOff,
  no_face: UserX,
  camera_covered: CameraOff,
  camera_off: CameraOff,
  video_not_reaching: VideoOff,
  speaker_muted: VolumeX,
  speaker_low: VolumeX,
  no_speaker: VolumeX,
  no_output: VolumeX,
};

interface Flag {
  key: string;
  label: string;
  detail: string;
  Icon: LucideIcon;
}

type Translate = ReturnType<typeof useTranslations>;

/** The station's own camera and microphone: not about what is counted, so they keep their short badges. */
function deviceFlagsOf(report: StationWitnessMsg, t: Translate): Flag[] {
  const all: (Flag | false)[] = [
    report.camera === "covered" && { key: "camera", label: t("stationDevice.cameraCovered"), detail: t("stationDevice.cameraCoveredDetail"), Icon: CameraOff },
    report.camera === "missing" && { key: "camera", label: t("stationDevice.cameraMissing"), detail: t("stationDevice.cameraMissingDetail"), Icon: CameraOff },
    report.mic === "missing" && { key: "mic", label: t("stationDevice.micMissing"), detail: t("stationDevice.micMissingDetail"), Icon: MicOff },
    report.mic === "dead" && { key: "mic", label: t("stationDevice.micDead"), detail: t("stationDevice.micDeadDetail"), Icon: MicOff },
  ];
  return all.filter((flag): flag is Flag => flag !== false);
}

/** The tooltip: which exact setting the station reported, where it says. */
function noticeDetail(notice: WontCount, report: StationWitnessMsg | null, t: Translate): string | null {
  if (notice.kind === "talk" && report?.audioReason) return t(`wontCount.audioDetail.${report.audioReason}`);
  if (notice.kind === "present" && notice.reason.startsWith("screen_") && report?.displayReason) {
    return t(`wontCount.displayDetail.${report.displayReason}`);
  }
  return null;
}

export interface StationWitnessBadgesProps {
  report: StationWitnessMsg | null;
  /** Side tiles: icon only. */
  iconOnly?: boolean;
  /** The main tile: present is counted here, so the manager's own camera and video notices show here. */
  isMain?: boolean;
  /** This manager's user id (digits), for the station's per-manager `video` map. */
  userId?: string | null;
  /** This tile's camera as the usage probe counts it (useOwnCamera). */
  camera?: OwnCamera;
}

/**
 * The "won't count" notices, then the station's device faults; nothing when all is well or
 * nothing is known.
 */
export function StationWitnessBadges({ report, iconOnly = false, isMain = false, userId = null, camera = null }: StationWitnessBadgesProps) {
  const t = useTranslations("screenProject");
  const notices = wontCountNotices({ report, userId, camera, isMain });
  const flags: Flag[] = [
    ...notices.map((notice) => {
      const label = t(`wontCount.${notice.kind}.${notice.reason}`);
      return { key: `${notice.kind}:${notice.reason}`, label, detail: noticeDetail(notice, report, t) ?? label, Icon: NOTICE_ICON[notice.reason] };
    }),
    ...(report ? deviceFlagsOf(report, t) : []),
  ];
  if (flags.length === 0) return null;
  return (
    <>
      {flags.map(({ key, label, detail, Icon }) => (
        <div
          key={key}
          data-slot="station-witness-badge"
          role="status"
          title={detail}
          aria-label={label === detail ? label : `${label}. ${detail}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-black/60 font-medium text-red-400 backdrop-blur-sm",
            iconOnly ? "px-1.5 py-1" : "max-w-72 px-2 py-1 text-xs",
          )}
        >
          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
          {!iconOnly && <span className="leading-snug">{label}</span>}
        </div>
      ))}
    </>
  );
}
