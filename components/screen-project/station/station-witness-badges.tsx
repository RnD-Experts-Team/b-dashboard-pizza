"use client";

/**
 * Manager side of the station witness: listens to the station's
 * `station-witness` data messages and shows a compact warning on the tile when
 * the station PROVES its page is not on screen, its speaker is not audible or
 * its camera is covered (the station's decisions, lib/station-witness/decisions.ts:
 * nothing is shown for "unknown").
 *
 * A station on the old (password) page sends nothing: after 20 s without a
 * message nothing is shown.
 */

import { useEffect, useRef, useState } from "react";
import { RoomEvent, type Room } from "livekit-client";
import { CameraOff, MicOff, MonitorOff, VolumeX, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  STATION_WITNESS_STALE_MS,
  parseStationWitnessMsg,
  type StationWitnessMsg,
  type WitnessAudioReason,
  type WitnessDisplayReason,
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
    a.mic === b.mic
  );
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

const DISPLAY_DETAIL: Record<WitnessDisplayReason, string> = {
  tab_hidden: "The station page is hidden behind another tab or window",
  unfocused: "Another window is in front of the station page",
  windowed: "The station page does not fill the station's screen",
  no_monitor: "The station PC has no monitor connected",
  display_off: "The station's screen is switched off or asleep",
};

/** The badge's short label for a hidden page; any other reason reads "Screen covered". */
const DISPLAY_LABEL: Partial<Record<WitnessDisplayReason, string>> = {
  no_monitor: "No monitor",
  display_off: "Screen off",
};

const AUDIO_DETAIL: Record<WitnessAudioReason, string> = {
  page_muted: "The station page has the sound switched off",
  page_low: "The station's voice volume is set below 30%",
  no_speaker: "The station's speaker is unplugged or missing",
  speaker_muted: "The station's speaker is muted in Windows",
  speaker_low: "The station's speaker volume in Windows is below 30%",
  too_quiet: "The voice volume and the Windows volume together are below 30%",
  no_output: "Your voice reaches the station but nothing comes out of its speaker",
};

const MIC_TROUBLE = {
  missing: { label: "Mic unplugged", detail: "The station's microphone is unplugged or cannot be opened" },
  dead: { label: "Mic dead", detail: "The station's microphone gives no signal at all" },
};

interface Flag {
  key: string;
  label: string;
  detail: string;
  Icon: LucideIcon;
}

function flagsOf(report: StationWitnessMsg): Flag[] {
  const all: (Flag | false)[] = [
    report.display === "hidden" && {
      key: "display",
      label: (report.displayReason && DISPLAY_LABEL[report.displayReason]) || "Screen covered",
      detail: report.displayReason ? DISPLAY_DETAIL[report.displayReason] : "The station page is not on screen",
      Icon: MonitorOff,
    },
    report.audio === "silent" && {
      key: "audio",
      label: "Speaker muted",
      detail: report.audioReason ? AUDIO_DETAIL[report.audioReason] : "Sound played by the station is not coming out of its speaker",
      Icon: VolumeX,
    },
    report.camera === "covered" && {
      key: "camera",
      label: "Camera covered",
      detail: "The station's camera is covered or pointed at something dark",
      Icon: CameraOff,
    },
    report.camera === "missing" && {
      key: "camera",
      label: "Camera unplugged",
      detail: "The station's camera is unplugged or cannot be opened",
      Icon: CameraOff,
    },
    report.mic !== "ok" && { key: "mic", ...MIC_TROUBLE[report.mic], Icon: MicOff },
  ];
  return all.filter((flag): flag is Flag => flag !== false);
}

export interface StationWitnessBadgesProps {
  report: StationWitnessMsg | null;
  /** Side tiles: icon only. */
  iconOnly?: boolean;
}

/** One badge per problem the station reports; nothing when all is well or nothing is known. */
export function StationWitnessBadges({ report, iconOnly = false }: StationWitnessBadgesProps) {
  if (!report) return null;
  return (
    <>
      {flagsOf(report).map(({ key, label, detail, Icon }) => (
        <div
          key={key}
          data-slot="station-witness-badge"
          role="status"
          title={detail}
          aria-label={`${label}: ${detail}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-red-500/40 bg-black/60 font-medium text-red-400 backdrop-blur-sm",
            iconOnly ? "px-1.5 py-1" : "px-2 py-1 text-xs",
          )}
        >
          <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
          {!iconOnly && <span className="leading-none">{label}</span>}
        </div>
      ))}
    </>
  );
}
