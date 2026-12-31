"use client";

import { useEffect, useState, useRef, useMemo, useCallback } from "react";
import {
  LiveKitRoom,
  useTracks,
  VideoTrack,
  AudioTrack,
  useRoomContext,
  useConnectionState,
  useSpeakingParticipants,
} from "@livekit/components-react";
import { useCameraSendHeal, type CameraHealRejoin } from "./camera-send-heal";
import { NO_CAMERA_HEAL, type CameraHealState } from "@/lib/screen-project/camera-heal";
import { enableCameraWithRetry } from "@/lib/screen-project/camera-enable";
import { Track, ConnectionState, VideoQuality, RemoteTrackPublication, type RemoteParticipant, RoomEvent, ParticipantEvent, DisconnectReason } from "livekit-client";
import { UsageProbe, probeKeyOf, type UsageProbeProps } from "./usage/usage-probe";
import { StationLiveRowsReceiver } from "./station/use-station-live-rows";
import { UsageDebugReceiver, UsageDebugSender } from "./usage/usage-debug-relay";
import { StationWitnessProbe } from "./station/station-witness-probe";
import { managerUserIdOf } from "./station/manager-media";
import { StationLinkPlayer } from "./link-share/station-link-player";
import {
  type DisplayChannelMsg, type DisplayMode, DISPLAY_CHANNEL, DISPLAY_MODES, DISPLAY_MODE_LABELS,
  isDisplayMode, readDisplayMode, saveDisplayMode, titleWithDisplayMode,
} from "./station/display-mode";
import { followCurrentMonitor, readMonitor } from "./station/monitor";
import {
  type LinkShareMsg, type LinkShareStatusMsg, type SharedLink,
  LINK_EXPIRY_MS, LINK_HEARTBEAT_MS, LINK_START_TIMEOUT_MS, parseSharedLink, sharedLinkKey,
} from "./link-share/shared-link";
import { StationWitnessBadges, useOwnCamera, useStationWitness } from "./station/station-witness-badges";
import {
  MEDIA_STALL_MS,
  createMediaStallTracker,
  retryDelayMs,
  selfHealAllowed,
  type StalledMedia,
} from "@/lib/screen-project/tile-recovery";
import { Video, VideoOff, Volume2, VolumeX, Camera, CameraOff, AlertTriangle, RefreshCw, SlidersHorizontal, UserCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useNetworkStatus } from "@/lib/hooks/use-network-status";
import type { NetworkStatus } from "@/lib/hooks/use-network-status";
import { NetworkBadge } from "./network-badge";
import { loadStoredMicSettings, useStationMic } from "./drive-thru/mic/use-station-mic";
import { useManagerMic, type ManagerMicApi, type StationMicReport } from "./drive-thru/mic/use-manager-mic";
import { useScreenProjectMedia } from "@/lib/hooks/use-screen-project-media";
import { useStationMediaAsset } from "@/lib/hooks/use-station-media-asset";
import { MediaLibraryTrigger } from "./media-library/media-library-trigger";
import { MediaLibrarySheet } from "./media-library/media-library-sheet";
import type { StationMedia } from "@/types/screen-project-media.types";

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Station control message types                                            */
/* ─────────────────────────────────────────────────────────────────────────── */

export interface StationStateMsg {
  type: "station-state";
  cameras:  { deviceId: string; label: string }[];
  mics:     { deviceId: string; label: string }[];
  speakers: { deviceId: string; label: string }[];
  activeCameraId:  string;
  activeMicId:     string;
  activeSpeakerId: string;
  micEnabled: boolean;
  camEnabled: boolean;
  /** Which monitor(s) the station shows on; null = never chosen (older pages send nothing). */
  displayMode?: DisplayMode | null;
  /** How many monitors the station's browser sees (null when it cannot tell). */
  screens?: number | null;
}

type StationControlMsg =
  | { type: "mic-control";   enabled: boolean }
  | { type: "cam-control";   enabled: boolean }
  | { type: "device-switch"; kind: "audioinput" | "videoinput" | "audiooutput"; deviceId: string }
  | { type: "fullscreen";    enabled: boolean }
  /** Station playback level, 0..1. "speaker" = supervisor's voice, "media" = media-library video. */
  | { type: "volume-control"; target: "speaker" | "media"; level: number }
  /** "Send me your device list" — a manager who joined after the station did. */
  | { type: "station-state-request" }
  /** Which monitor(s) the station shows on (carried out by the kiosk watchdog). */
  | { type: "display-control"; mode: DisplayMode };

const CONTROL_TYPES = new Set<string>([
  "mic-control", "cam-control", "device-switch", "fullscreen", "volume-control", "station-state-request", "display-control",
]);

/**
 * Data messages are not stored: whoever is not in the room when one is sent
 * never gets it. So the station re-sends its device list whenever someone
 * joins, when asked, and every STATE_REFRESH_MS; a manager still without one
 * asks, from every STATE_RETRY_MS backing off to STATE_RETRY_MAX_MS.
 */
const STATE_REFRESH_MS = 30_000;
const STATE_RETRY_MS = 4_000;
/** A manager's asks back off up to this, so a station that never answers (old page) costs almost nothing. */
const STATE_RETRY_MAX_MS = 60_000;
/**
 * The station sends at most one list per STATE_SETTLE_MS, however many
 * requests, joins and changes land at once. The delay also lets a participant
 * who just joined finish subscribing before the list goes out.
 */
const STATE_SETTLE_MS = 1_000;
/** How often the station re-asserts its monitor choice in the window title. */
const TITLE_REASSERT_MS = 10_000;

/**
 * Never resolves to exactly 0: LiveKit's RemoteAudioTrack.attach() re-applies a
 * stored volume only `if (this.elementVolume)`, so a level of 0 is falsy and a
 * re-attached element silently returns to full volume. 0.0001 is inaudible.
 * Also guards against a malformed payload, which would throw on `el.volume`.
 */
const clampSpeakerLevel = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0.0001, n)) : 1;

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Sound bars — animated indicator shown when remote audio is active       */
/* ─────────────────────────────────────────────────────────────────────────── */

function SoundBars({ isMain }: { isMain: boolean }) {
  const w = isMain ? 3 : 2;
  const h = isMain ? 14 : 10;
  const bar = (delay: string) => (
    <span
      style={{
        display: "block",
        width: w,
        height: h,
        borderRadius: 2,
        backgroundColor: "rgb(74 222 128)",
        transformOrigin: "bottom",
        animation: `soundbar 0.75s ease-in-out infinite ${delay}`,
      }}
    />
  );
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "flex-end",
        gap: 2,
        height: h,
      }}
    >
      {bar("0s")}
      {bar("0.2s")}
      {bar("0.4s")}
    </span>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Public types                                                             */
/* ─────────────────────────────────────────────────────────────────────────── */

/** "link" = the station plays a YouTube or video link itself; nothing is captured here. */
export type ScreenShareMode = "screen" | "audio" | "link";

/**
 * LiveKit identities in a station room: the station is `station:{id}`; a manager is
 * `supervisor:{store}` (the store's managers share it) or `supervisor:{store}:visit:{id}`
 * (a timed visit, docs/SCREEN-PROJECT.md §18). Since visits, one room can hold several
 * managers at once, so a tile must pick tracks by WHO sent them, never "the first remote one".
 */
const STATION_IDENTITY_PREFIX = "station:";
const MANAGER_IDENTITY_PREFIX = "supervisor:";
/** The station screen shows up to this many managers side by side in two columns, more in three. */
const TWO_COLUMN_MAX = 4;

/** The identities a tile shows video from: a station shows its managers, a manager's tile the station. Observers see everyone. */
function shownIdentityPrefix(isStationScreen: boolean, observerMode: boolean | undefined): string {
  if (observerMode) return "";
  return isStationScreen ? MANAGER_IDENTITY_PREFIX : STATION_IDENTITY_PREFIX;
}
/**
 * Why a share ended without the manager stopping it. "no-audio": an audio-only
 * share returned no audio. "link-failed": the station could not play the link.
 * "link-no-answer": the station never confirmed the link (offline or old page).
 */
export type ShareStopReason = "no-audio" | "link-failed" | "link-no-answer";

/** What a tile shares into its room (ScreenTileProps.myShare). */
export interface TileShare {
  /** Changes when the share changes: the capture, the link, or the share itself. */
  key: string;
  mode: ScreenShareMode;
  /** mode "link". */
  link: SharedLink | null;
  /** mode "screen": the captured screen. */
  video: MediaStreamTrack | null;
  /** The captured audio (mode "audio", and "screen" when the tab's audio was shared). */
  audio: MediaStreamTrack | null;
}

export interface ScreenTileProps {
  /** Station display name */
  name: string;
  /** LiveKit room name (e.g. "03795-00001-Making") */
  roomName: string;
  /** LiveKit JWT token for this room */
  token: string;
  /** LiveKit server WebSocket URL */
  serverUrl: string;
  isMain: boolean;
  /** Only used on side tiles — clicking swaps it to main */
  onClick?: () => void;
  isVideoEnabled: boolean;
  isAudioEnabled: boolean;
  /** Whether the supervisor's own microphone should be published into this room */
  myMicEnabled: boolean;
  /** Whether the supervisor's own camera should be published into this room */
  myCamEnabled: boolean;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  /** Toggle the supervisor's camera for this specific room */
  onToggleMyCam?: () => void;
  /**
   * What the supervisor shares into this room, or null: a capture's tracks (screen / audio,
   * captured once by the page and published here as this room's own copies) or a link the
   * station plays. A new `key` replaces what was shared.
   */
  myShare?: TileShare | null;
  /** Fired once the share is actually publishing in this room */
  onScreenShareStarted?: () => void;
  /**
   * Fired when the share failed to start, was cancelled, or ended on its own.
   * "no-audio" = an audio-only share was picked but the browser returned no audio.
   */
  onScreenShareStopped?: (reason?: ShareStopReason, detail?: string) => void;
  /** 0-1 local volume gain */
  volume?: number;
  onVolumeChange?: (v: number) => void;
  /** LiveKit subscription quality for this tile */
  videoQuality?: VideoQuality;
  /** When true, hides all A/V control buttons (view-only mode) */
  viewerOnly?: boolean;
  /**
   * When true, renders ALL non-local video tracks in a multi-participant grid.
   * Used for the observer mode so the observer sees every camera in the room.
   */
  observerMode?: boolean;
  /**
   * When true, this tile publishes the local browser's network status to remote
   * participants via the LiveKit data channel. Intended for the public viewer so
   * the supervisor can see the viewer's signal quality on their side.
   */
  publishNetworkStatus?: boolean;
  /**
   * Called whenever the tile's "live" status changes (connected + video track
   * present). Used by the parent to know which stations are safe to put in PiP.
   */
  onLiveChange?: (isLive: boolean) => void;
  /**
   * Called whenever the raw LiveKit connection state changes to/from Connected,
   * independent of whether a video track is present. Use this instead of
   * onLiveChange when a caller only cares about audio (e.g. an audio-only or
   * camera-not-yet-publishing room), where onLiveChange would wrongly stay false.
   */
  onConnectionStateChange?: (connected: boolean) => void;
  /**
   * Supervisor side only: hands the caller a function that broadcasts a media
   * list to the station over the same "station-media" data-channel topic the
   * built-in MediaLibrarySheet trigger uses — for callers (like the Drive Thru
   * overlay) that render their own separate MediaLibrarySheet outside this
   * tile and need to publish its changes to this room themselves.
   */
  onMediaPublisherReady?: (publish: (media: StationMedia[]) => void) => void;
  /**
   * Station side only: shows a small fixed self-view of the local camera in
   * the bottom-left corner. Not draggable — purely a passive visual reference.
   */
  showSelfView?: boolean;
  /**
   * Station side, drive-thru only: RNNoise noise processing on the published
   * mic, tuned by the manager over the "drive-thru-mic" data topic.
   */
  driveThruMic?: boolean;
  /** Manager side (Drive Thru sheet): the API to tune the station's mic; null while disconnected. */
  onDriveThruMicApi?: (api: ManagerMicApi | null) => void;
  /** Manager side: the station's reports — settings, status, levels and confirmations. */
  onDriveThruMicReport?: (report: StationMicReport) => void;
  /** Flip the station's camera feed horizontally (the Drive Thru sheet shows it as the customer sees it). */
  mirrorVideo?: boolean;
  /**
   * Fired when the room disconnects for a reason that isn't an intentional/
   * final end (station removed, room deleted, etc.) — see the reason enum.
   * Intended for a caller to silently re-authenticate and rejoin, since
   * ScreenTile's own click-to-retry error card is unreachable on an
   * unattended device. Fires regardless of whether the drop happened after
   * a long successful session or shortly after connecting.
   */
  onUnrecoverableDisconnect?: (reason?: DisconnectReason) => void;
  /** MediaDeviceInfo.deviceId for the microphone to use (audioinput) */
  selectedAudioDeviceId?: string;
  /** MediaDeviceInfo.deviceId for the camera to use (videoinput) */
  selectedVideoDeviceId?: string;
  className?: string;
  /** Numeric station ID used to fetch/manage the media library */
  stationNumber?: number;
  /** Store ID used to scope media library requests */
  storeId?: string;
  /** Pre-loaded media items (e.g. from the station token response). When
   * provided, skips the initial API fetch and shows the primary item immediately. */
  initialMedia?: StationMedia[];
  /**
   * Called when the user retries after a stuck "waiting for token" state or a
   * failed LiveKit connection. Typically wired to the parent's `refetch()` so a
   * fresh token is requested. If omitted, retry falls back to reloading the page.
   */
  onRetry?: () => void;

  /* ── Remote station control (supervisor → station via data channel) ── */
  stationMicEnabled?:       boolean;
  stationCamEnabled?:       boolean;
  stationAudioInput?:       string;
  stationVideoInput?:       string;
  stationAudioOutput?:      string;
  stationFullscreen?:       boolean;
  /** Level (0..1) of the supervisor's voice out of the station's speakers. */
  stationSpeakerVolume?:    number;
  /** Level (0..1) of media-library video playing on the station screen. */
  stationMediaVolume?:      number;
  onToggleStationMic?:      () => void;
  onToggleStationCam?:      () => void;
  onToggleStationFullscreen?: () => void;
  /** Which monitor(s) the manager chose for the station; "" = not chosen here. */
  stationDisplayMode?:      DisplayMode | "";
  onStationDisplayModeChange?: (mode: DisplayMode) => void;
  onStationDeviceChange?:   (kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string) => void;
  onStationVolumeChange?:   (target: "speaker" | "media", level: number) => void;
  onStationStateReceived?:  (state: StationStateMsg) => void;
  /**
   * Station side only: fired after a remote device-switch command is applied AND
   * verified against the real track's device settings (not just a resolved promise).
   * Lets the station's own local device-picker UI (e.g. the Settings gear in
   * public-screen-view.tsx) stay in sync with whatever the supervisor switched to.
   */
  onActiveDeviceChange?:    (kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string, label?: string) => void;
  /**
   * Manager side only: records how the manager uses this tile (mic, camera,
   * main screen, session) for the Screen Project monitoring report. Omit on
   * station, observer and drive-thru tiles.
   */
  usage?: Omit<UsageProbeProps, "room">;
  /**
   * Station side only, secret-link page, standard stations: turns the station
   * into a witness (components/screen-project/station/station-witness-probe.tsx).
   * It reports to ScreensPizza whether the page is really on screen, the speaker
   * really audible and the camera uncovered, and tells the managers in the room.
   * `key` is the link's secret, `device` this PC's secret; `debug` shows the
   * live readings as an overlay.
   */
  stationWitness?: { key: string; device: string; debug?: boolean };
  /**
   * Unattended devices: fired when the LiveKit connection fails (bad or expired
   * token, unreachable server). When provided, the error card shows no Retry
   * button: nobody is there to press it, the caller recovers by itself.
   */
  onConnectError?: (message: string) => void;
  /**
   * How many other participants are in the room, and how many of them are managers
   * (`supervisor:` with a user id), 0 while not connected. Lets an unattended station
   * pick a quiet moment to reload itself and tell its kit when it is idle.
   */
  onRemoteParticipantsChange?: (count: number, managers: number) => void;
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Inner tile — rendered inside <LiveKitRoom> so it can use hooks           */
/* ─────────────────────────────────────────────────────────────────────────── */

interface InnerProps {
  name: string;
  isMain: boolean;
  /** This tile's usage probe (its measurements in usageDebug); null when this page does not record the tile. */
  usageProbeKey?: string | null;
  onClick?: () => void;
  isVideoEnabled: boolean;
  isAudioEnabled: boolean;
  myMicEnabled: boolean;
  myCamEnabled: boolean;
  onToggleVideo: () => void;
  onToggleAudio: () => void;
  onToggleMyCam?: () => void;
  myShare?: TileShare | null;
  onScreenShareStarted?: () => void;
  onScreenShareStopped?: (reason?: ShareStopReason, detail?: string) => void;
  volume: number;
  onVolumeChange?: (v: number) => void;
  videoQuality: VideoQuality;
  viewerOnly?: boolean;
  observerMode?: boolean;
  publishNetworkStatus?: boolean;
  onLiveChange?: (isLive: boolean) => void;
  onConnectionStateChange?: (connected: boolean) => void;
  onMediaPublisherReady?: (publish: (media: StationMedia[]) => void) => void;
  showSelfView?: boolean;
  driveThruMic?: boolean;
  onDriveThruMicApi?: (api: ManagerMicApi | null) => void;
  onDriveThruMicReport?: (report: StationMicReport) => void;
  /** Flip the station's camera feed horizontally (the Drive Thru sheet shows it as the customer sees it). */
  mirrorVideo?: boolean;
  onUnrecoverableDisconnect?: (reason?: DisconnectReason) => void;
  selectedAudioDeviceId?: string;
  selectedVideoDeviceId?: string;
  className?: string;
  stationNumber?: number;
  storeId?: string;
  initialMedia?: StationMedia[];
  stationMicEnabled?:       boolean;
  stationCamEnabled?:       boolean;
  stationAudioInput?:       string;
  stationVideoInput?:       string;
  stationAudioOutput?:      string;
  stationFullscreen?:       boolean;
  stationSpeakerVolume?:    number;
  stationMediaVolume?:      number;
  onToggleStationMic?:      () => void;
  onToggleStationCam?:      () => void;
  onToggleStationFullscreen?: () => void;
  /** Which monitor(s) the manager chose for the station; "" = not chosen here. */
  stationDisplayMode?:      DisplayMode | "";
  onStationDisplayModeChange?: (mode: DisplayMode) => void;
  onStationDeviceChange?:   (kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string) => void;
  onStationVolumeChange?:   (target: "speaker" | "media", level: number) => void;
  onStationStateReceived?:  (state: StationStateMsg) => void;
  onActiveDeviceChange?:    (kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string, label?: string) => void;
  stationWitness?: { key: string; device: string; debug?: boolean };
  onRemoteParticipantsChange?: (count: number, managers: number) => void;
  /**
   * Manager side: the station has reported this manager's camera video (or microphone audio)
   * as not arriving for MEDIA_STALL_MS while this room publishes it. The wrapper reconnects.
   */
  onMediaStall?: (media: StalledMedia) => void;
  /** Given when the tile re-joins its room by itself: a camera that a republish did not get out re-joins (camera-send-heal.ts). */
  cameraHealRejoin?: CameraHealRejoin;
}

/** How often a manager's tile compares what it sends with what the station says arrives. */
const MEDIA_STALL_CHECK_MS = 1_000;

/* ─────────────────────────────────────────────────────────────────────────── */
/*  NetworkStatusPublisher — runs inside a LiveKitRoom context               */
/*  Periodically broadcasts the local browser network quality to remote      */
/*  participants via the LiveKit data channel (reliable, topic "net-status"). */
/* ─────────────────────────────────────────────────────────────────────────── */

function NetworkStatusPublisher() {
  const room = useRoomContext();
  const connectionState = useConnectionState();
  const networkStatus = useNetworkStatus();

  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;

    const send = () => {
      const q = room.localParticipant.connectionQuality as string;
      const payload = JSON.stringify({
        type: "net-status",
        online: networkStatus.online,
        effectiveType: networkStatus.effectiveType ?? null,
        downlink: networkStatus.downlink ?? null,
        rtt: networkStatus.rtt ?? null,
        connectionQuality: (q === "excellent" || q === "good" || q === "poor" || q === "lost") ? q : null,
      });
      // publishData is async in livekit-client v2 — must use .catch() not try/catch
      room.localParticipant
        .publishData(new TextEncoder().encode(payload), {
          reliable: true,
          topic: "net-status",
        })
        .catch(() => {});
    };

    send();
    const id = setInterval(send, 5000);
    // Also send immediately whenever LiveKit detects a quality change
    room.localParticipant.on(ParticipantEvent.ConnectionQualityChanged, send);
    return () => {
      clearInterval(id);
      room.localParticipant.off(ParticipantEvent.ConnectionQualityChanged, send);
    };
  }, [networkStatus, connectionState, room]);

  return null;
}

function ScreenTileInner({
  name,
  isMain,
  usageProbeKey = null,
  onClick,
  isVideoEnabled,
  isAudioEnabled,
  myMicEnabled,
  myCamEnabled,
  onToggleVideo,
  onToggleAudio,
  onToggleMyCam,
  myShare = null,
  onScreenShareStarted,
  onScreenShareStopped,
  volume,
  onVolumeChange,
  videoQuality,
  viewerOnly = false,
  observerMode = false,
  publishNetworkStatus = false,
  onLiveChange,
  onConnectionStateChange,
  onMediaPublisherReady,
  showSelfView = false,
  driveThruMic = false,
  onDriveThruMicApi,
  onDriveThruMicReport,
  mirrorVideo = false,
  onUnrecoverableDisconnect,
  selectedAudioDeviceId,
  selectedVideoDeviceId,
  className,
  stationNumber,
  storeId,
  initialMedia,
  stationMicEnabled,
  stationCamEnabled,
  stationAudioInput,
  stationVideoInput,
  stationAudioOutput,
  stationFullscreen,
  stationSpeakerVolume,
  stationMediaVolume,
  onToggleStationMic,
  onToggleStationCam,
  onToggleStationFullscreen,
  onStationDeviceChange,
  onStationVolumeChange,
  onStationStateReceived,
  stationDisplayMode,
  onStationDisplayModeChange,
  onActiveDeviceChange,
  stationWitness,
  onRemoteParticipantsChange,
  onMediaStall,
  cameraHealRejoin,
}: InnerProps) {
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);

  // Media library — seeded from the token response (initialMedia) on the station
  // screen so no extra fetch is needed; falls back to lazy fetch for supervisors.
  const { primaryMedia } = useScreenProjectMedia(
    storeId ?? null,
    stationNumber ?? null,
    { isPublic: viewerOnly, initialMedia },
  );

  const room = useRoomContext();
  const connectionState = useConnectionState();

  // Drive-thru mic processing: station side runs it, manager side tunes it.
  // Both hooks are always called and stay inert unless enabled.
  useStationMic({ enabled: driveThruMic, room, connectionState, selectedDeviceId: selectedAudioDeviceId });
  useManagerMic({
    enabled: !!onDriveThruMicApi,
    room,
    connectionState,
    onApi: onDriveThruMicApi,
    onReport: onDriveThruMicReport,
  });

  // Live media pushed from the supervisor over the data channel (see below). Once
  // an update arrives it is authoritative, so the station reflects primary
  // changes / uploads / deletes without a reload. `null` until the first push.
  const [liveMedia, setLiveMedia] = useState<StationMedia[] | null>(null);

  // The primary the station should display: live push wins over the token seed.
  const effectivePrimary = liveMedia
    ? (liveMedia.find((m) => m.is_primary) ?? null)
    : primaryMedia;

  // ── Station side: which monitor(s) it shows on (see station/display-mode.ts) ──
  const isStationScreen = publishNetworkStatus && !driveThruMic;
  const [displayMode, setDisplayMode] = useState<DisplayMode | null>(null);
  const displayModeRef = useRef<DisplayMode | null>(null);
  useEffect(() => {
    if (!isStationScreen) return;
    const saved = readDisplayMode();
    displayModeRef.current = saved;
    setDisplayMode(saved);
  }, [isStationScreen]);
  // The kiosk watchdog reads the choice from the window title; re-asserted in case something resets the title.
  useEffect(() => {
    if (!isStationScreen) return;
    followCurrentMonitor(displayMode !== null);
    const apply = () => {
      const title = titleWithDisplayMode(document.title, displayMode);
      if (title !== document.title) document.title = title;
    };
    apply();
    const keep = setInterval(apply, TITLE_REASSERT_MS);
    return () => clearInterval(keep);
  }, [isStationScreen, displayMode]);
  // Hands the idle media to the media-only window on the other monitor: same browser, no network.
  useEffect(() => {
    if (!isStationScreen || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(DISPLAY_CHANNEL);
    const send = () => {
      const msg: DisplayChannelMsg = { type: "primary", media: effectivePrimary };
      channel.postMessage(msg);
    };
    channel.onmessage = (e: MessageEvent<DisplayChannelMsg>) => {
      if (e.data?.type === "hello") send();
    };
    send();
    return () => channel.close();
  }, [isStationScreen, effectivePrimary]);

  // Downloads + caches the asset and reports progress; keeps the current asset
  // on screen until a *different* primary is fully ready, then swaps.
  const {
    media: displayedMedia,
    src: displayedSrc,
    progress: mediaProgress,
    isDownloading: mediaDownloading,
  } = useStationMediaAsset(effectivePrimary, {
    // Don't start the (potentially large) media download until the room is
    // connected, so it doesn't compete with the LiveKit connection handshake.
    enabled: connectionState === ConnectionState.Connected,
  });

  // Falls back to the always-present logo if the media asset fails to load.
  // The failure is remembered per media id, so a new asset gets a fresh try
  // (derived during render instead of being reset from an effect).
  const [mediaErrorId, setMediaErrorId] = useState<StationMedia["id"] | null>(null);
  const displayedMediaId = displayedMedia?.id ?? null;
  const mediaError = displayedMediaId !== null && mediaErrorId === displayedMediaId;
  const markMediaError = () => setMediaErrorId(displayedMediaId);

  const allTracks = useTracks([
    Track.Source.ScreenShare,
    Track.Source.Camera,
    Track.Source.Microphone,
    Track.Source.ScreenShareAudio,
  ]);

  // Whose video this tile shows: on the station screen, the managers in the room; on a
  // manager's tile, the station only — never another manager who joined the same room.
  const shownPrefix = shownIdentityPrefix(!!publishNetworkStatus, observerMode);
  const isShownVideo = (t: (typeof allTracks)[number]) =>
    !t.participant.isLocal && !t.publication.isMuted && t.participant.identity.startsWith(shownPrefix);

  // Prefer ScreenShare over Camera — when a supervisor shares their screen it
  // takes priority over their camera feed.
  const screenShareTrack = allTracks.find(
    (t) => isShownVideo(t) && t.publication.source === Track.Source.ScreenShare,
  );
  const cameraTracks = allTracks.filter(
    (t) => isShownVideo(t) && t.publication.source === Track.Source.Camera,
  );
  const cameraTrack = cameraTracks[0];
  const videoTrack = screenShareTrack ?? cameraTrack;

  // Station screen: with several managers' cameras on (the store manager and a visitor),
  // they all show, side by side. A screen share or shared link still fills the screen.
  const stationCameraGrid =
    !!publishNetworkStatus && !observerMode && isVideoEnabled && !screenShareTrack && cameraTracks.length > 1;
  const stationGridColumns = cameraTracks.length <= TWO_COLUMN_MAX ? "grid-cols-2" : "grid-cols-3";

  // Station side (standard stations): while a manager's screen share fills the
  // screen, that same manager's camera stays visible as a fixed inset, so the
  // store still sees who is talking to them. An audio-only share publishes no
  // ScreenShare video track, so it never gets here.
  const stationShowsShare =
    viewerOnly && publishNetworkStatus && !driveThruMic && !observerMode && isVideoEnabled && !!screenShareTrack;
  // Station side: a link a manager shared, played here. Same rules as a screen
  // share (standard stations only, while shown); a real screen share wins.
  const [linkShare, setLinkShare] = useState<{ link: SharedLink; key: string; from: string } | null>(null);
  const stationShowsLink =
    viewerOnly && publishNetworkStatus && !driveThruMic && !observerMode && isVideoEnabled && !!linkShare && !screenShareTrack;
  let sharerIdentity: string | undefined;
  if (stationShowsShare) sharerIdentity = screenShareTrack?.participant.identity;
  else if (stationShowsLink) sharerIdentity = linkShare?.from;
  const sharerCameraTrack = sharerIdentity
    ? allTracks.find(
        (t) =>
          !t.participant.isLocal &&
          !t.publication.isMuted &&
          t.publication.source === Track.Source.Camera &&
          t.participant.identity === sharerIdentity,
      )
    : undefined;

  // Station side: the local participant's own camera track, for the fixed
  // self-view overlay — reuses the same LiveKit track already being
  // published, rather than opening a second independent camera capture.
  const localCameraTrack = allTracks.find(
    (t) => t.participant.isLocal && t.publication.source === Track.Source.Camera,
  );

  // Observer mode: all non-local, non-muted video tracks in a multi-camera grid
  const allVideoTracks = observerMode
    ? allTracks.filter(
        (t) =>
          !t.participant.isLocal &&
          !t.publication.isMuted &&
          (t.publication.source === Track.Source.Camera ||
            t.publication.source === Track.Source.ScreenShare),
      )
    : [];

  const isConnecting =
    connectionState === ConnectionState.Connecting ||
    connectionState === ConnectionState.Reconnecting;

  // Live = connected AND the station is actively streaming video
  const isLive = connectionState === ConnectionState.Connected && !!videoTrack;

  // Notify parent whenever live status changes
  useEffect(() => {
    onLiveChange?.(isLive);
  }, [isLive, onLiveChange]);

  // Notify parent of raw connection state alone (no video-track requirement) —
  // for audio-only callers where onLiveChange would wrongly stay false.
  useEffect(() => {
    onConnectionStateChange?.(connectionState === ConnectionState.Connected);
  }, [connectionState, onConnectionStateChange]);

  // Fires only after LiveKit's own internal reconnect loop gives up (never on
  // a transient blip it recovers from itself) — the caller decides whether to
  // silently re-authenticate and rejoin based on the DisconnectReason.
  useEffect(() => {
    if (!onUnrecoverableDisconnect) return;
    const handler = (reason?: DisconnectReason) => {
      onUnrecoverableDisconnect(reason);
    };
    room.on(RoomEvent.Disconnected, handler);
    return () => { room.off(RoomEvent.Disconnected, handler); };
  }, [room, onUnrecoverableDisconnect]);

  // Media comes entirely from the station token response (initialMedia), which
  // already embeds the media list with the correct `is_primary`. We deliberately
  // do NOT fetch /media from the station screen — the token seed is the single
  // source, so there's no extra request here and no risk of overwriting the
  // seed. The newest primary is picked up when a fresh token is issued (i.e. on
  // (re)auth / reload). Supervisor tiles never render the fallback and never
  // fetch media either; the media library sheet fetches on its own when opened.

  // Unattended station: how many others are in the room (to reload at a quiet moment).
  useEffect(() => {
    if (!onRemoteParticipantsChange) return;
    const report = () => {
      const connected = connectionState === ConnectionState.Connected;
      const managers = Array.from(room.remoteParticipants.values()).filter((p) => managerUserIdOf(p) !== null).length;
      onRemoteParticipantsChange(connected ? room.remoteParticipants.size : 0, connected ? managers : 0);
    };
    report();
    room.on(RoomEvent.ParticipantConnected, report);
    room.on(RoomEvent.ParticipantDisconnected, report);
    // The user id arrives as a participant attribute, possibly after the join.
    room.on(RoomEvent.ParticipantAttributesChanged, report);
    return () => {
      room.off(RoomEvent.ParticipantConnected, report);
      room.off(RoomEvent.ParticipantDisconnected, report);
      room.off(RoomEvent.ParticipantAttributesChanged, report);
    };
  }, [room, connectionState, onRemoteParticipantsChange]);

  // Manager side: what the station says about itself (page covered, speaker
  // muted, camera covered). Not on the station itself, not for observers.
  const witnessReport = useStationWitness(room, !publishNetworkStatus && !observerMode);
  // The manager's own camera as the usage probe counts it, for the "won't count" notices.
  const ownCamera = useOwnCamera(publishNetworkStatus || observerMode ? null : usageProbeKey, myCamEnabled);

  // Manager side: the room says Connected and this page sends its camera (or mic), yet the station
  // says this manager's video (audio) does not arrive. After MEDIA_STALL_MS of that without a break
  // the wrapper reconnects the room (lib/screen-project/tile-recovery.ts).
  const witnessReportRef = useRef(witnessReport);
  useEffect(() => {
    witnessReportRef.current = witnessReport;
  }, [witnessReport]);
  useEffect(() => {
    if (!onMediaStall || connectionState !== ConnectionState.Connected) return;
    const tracker = createMediaStallTracker();
    const timer = setInterval(() => {
      const me = room.localParticipant;
      const userId = managerUserIdOf(me);
      const report = witnessReportRef.current;
      const stalled = tracker.sample({
        now: Date.now(),
        connected: room.state === ConnectionState.Connected,
        cameraOn: me.isCameraEnabled,
        micOn: me.isMicrophoneEnabled,
        videoArrives: userId ? report?.video?.[userId] : undefined,
        audioArrives: userId ? report?.hear?.[userId] : undefined,
      });
      if (stalled) onMediaStall(stalled);
    }, MEDIA_STALL_CHECK_MS);
    return () => clearInterval(timer);
  }, [room, connectionState, onMediaStall]);

  // Detect if any remote participant is speaking (audio activity)
  const speakingParticipants = useSpeakingParticipants();
  const isRemoteSpeaking = speakingParticipants.some((p) => !p.isLocal);

  // Supervisor side: device list received from the station via "station-state" data channel
  const [stationInfo, setStationInfo] = useState<StationStateMsg | null>(null);

  // Station side: playback levels commanded by the supervisor. null = never
  // commanded, so the tile keeps its own defaults (voice at the `volume` prop,
  // media silent) and "commanded to zero" stays distinguishable.
  const [stationSpeakerLevel, setStationSpeakerLevel] = useState<number | null>(null);
  // Station side: the supervisor switched the station's mic / camera off on
  // purpose — so the witness doesn't report them as unplugged.
  const [stationMicWanted, setStationMicWanted] = useState(true);
  const [stationCamWanted, setStationCamWanted] = useState(true);
  const [stationMediaLevel, setStationMediaLevel] = useState<number | null>(null);

  // Station side: on-screen confirmation that a remote command arrived and was applied —
  // this is a kiosk device with no DevTools access, so console logs alone aren't enough.
  const [controlToast, setControlToast] = useState<{ text: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (!controlToast) return;
    const t = setTimeout(() => setControlToast(null), 3500);
    return () => clearTimeout(t);
  }, [controlToast]);

  /**
   * Applies the commanded media level to the station's media <video>.
   * A callback ref rather than an effect: this element is unmounted and
   * remounted whenever the supervisor's camera turns on and off, and an effect
   * keyed on the level alone would not re-run then, silently losing the level.
   * Changing this callback's identity re-invokes it, so it covers level changes too.
   *
   * Unmuting an autoplaying video without user activation makes Chrome pause it
   * silently, so every recovery path ends muted-and-playing rather than
   * unmuted-and-frozen.
   */
  const applyMediaLevel = useCallback((el: HTMLVideoElement | null) => {
    if (!el) return;
    const level = stationMediaLevel ?? 0;
    el.volume = level;
    el.muted = level === 0;
    if (el.paused) el.play().catch(() => { el.muted = true; el.play().catch(() => {}); });
  }, [stationMediaLevel]);

  // Publish / unpublish supervisor's mic in this room when myMicEnabled changes
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [volOpen, setVolOpen] = useState(false);

  const openVol = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    setVolOpen(true);
  };

  const scheduleClose = () => {
    closeTimerRef.current = setTimeout(() => setVolOpen(false), 150);
  };

  // Publish / unpublish supervisor's mic in this room when myMicEnabled changes
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    room.localParticipant.setMicrophoneEnabled(myMicEnabled).catch(() => {});
  }, [myMicEnabled, connectionState, room]);

  // Publish / unpublish supervisor's camera in this room when myCamEnabled changes. Turning it on
  // is tried again when it did not take (lib/screen-project/camera-enable.ts).
  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) return;
    if (!myCamEnabled) {
      room.localParticipant.setCameraEnabled(false).catch(() => {});
      return;
    }
    let cancelled = false;
    void enableCameraWithRetry({
      enable: async () => {
        await room.localParticipant.setCameraEnabled(true);
      },
      published: () => {
        const pub = room.localParticipant.getTrackPublication(Track.Source.Camera);
        return Boolean(pub?.track) && !pub?.isMuted;
      },
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      cancelled: () => cancelled,
    });
    return () => {
      cancelled = true;
    };
  }, [myCamEnabled, connectionState, room]);
  // A manager's camera that is on but not leaving the browser is republished, and the room
  // re-joined when that did not help (camera-send-heal.ts).
  useCameraSendHeal(room, !publishNetworkStatus && !observerMode && myCamEnabled && connectionState === ConnectionState.Connected, cameraHealRejoin);

  /**
   * Publish / unpublish the supervisor's screen share for the station this
   * share is pinned to.
   *
   * Tracks what has actually been applied so the effect only reacts to a
   * change of intent. Without that, every reconnect would re-run the enable
   * path and pop a fresh browser picker with no user gesture behind it.
   * Failures (most often the user cancelling the picker, which rejects with
   * NotAllowedError) are reported upward so the UI can follow reality instead
   * of an optimistic guess.
   */
  /** What is applied: "cap:<share key>" for a capture's tracks, or "link:<key>" for a link the station plays. */
  const appliedShareRef = useRef<string | null>(null);
  // The parent passes fresh closures every render; hold them in refs so the
  // effects below don't re-run (and the event listener doesn't re-subscribe)
  // on every parent render.
  const onShareStartedRef = useRef(onScreenShareStarted);
  const onShareStoppedRef = useRef(onScreenShareStopped);
  const myShareRef = useRef(myShare);
  // Synced after every render, in an effect declared BEFORE the ones that read
  // them (effects run in order), never during render.
  useEffect(() => {
    onShareStartedRef.current = onScreenShareStarted;
    onShareStoppedRef.current = onScreenShareStopped;
    myShareRef.current = myShare;
  });

  /**
   * This room's own copies of the capture's tracks. Unpublishing stops a copy, never the
   * capture: the page sends the same capture to other stations, and ends it itself.
   */
  const sharedTracksRef = useRef<MediaStreamTrack[]>([]);
  const unpublishTracks = useCallback((tracks: MediaStreamTrack[]) => {
    tracks.forEach((t) => {
      room.localParticipant.unpublishTrack(t, true).catch(() => {});
      t.stop();
    });
  }, [room]);

  // ── Link share (manager side): the station plays it; we only send the link,
  // re-send it as a heartbeat, and stop it. The station drops it on its own if
  // the heartbeat stops (we left or lost the connection).
  const linkSentRef = useRef<SharedLink | null>(null);
  /** A link may still be playing on the station although we no longer share it (connection dropped). */
  const linkOrphanRef = useRef(false);
  const linkConfirmedRef = useRef(false);
  const linkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sendLinkShare = useCallback((link: SharedLink | null) => {
    const msg: LinkShareMsg = { type: "link-share", link };
    room.localParticipant
      .publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable: true, topic: "station-link-share" })
      .catch(() => {});
  }, [room]);
  const clearLinkTimer = useCallback(() => {
    if (linkTimerRef.current) clearTimeout(linkTimerRef.current);
    linkTimerRef.current = null;
  }, []);
  const wantLinkKey = myShare?.mode === "link" && myShare.link ? sharedLinkKey(myShare.link) : null;
  const wantKey = !myShare ? null : myShare.mode === "link" ? (wantLinkKey ? `link:${wantLinkKey}` : null) : `cap:${myShare.key}`;

  useEffect(() => {
    if (connectionState !== ConnectionState.Connected) {
      // The room dropped: what was published went with it. The share is not over: it is
      // published again when the room is back (a link the station may still play is stopped
      // then if the share ended meanwhile).
      if (appliedShareRef.current) {
        if (appliedShareRef.current.startsWith("link:")) {
          clearLinkTimer();
          linkSentRef.current = null;
          linkOrphanRef.current = true;
        }
        sharedTracksRef.current.forEach((t) => t.stop());
        sharedTracksRef.current = [];
        appliedShareRef.current = null;
      }
      return;
    }
    const want = wantKey;
    // Back after a dropped connection: stop a link the station may still be playing.
    if (linkOrphanRef.current && !want?.startsWith("link:")) {
      linkOrphanRef.current = false;
      sendLinkShare(null);
    }
    const applied = appliedShareRef.current;
    if (want === applied) return;
    appliedShareRef.current = want;
    if (applied?.startsWith("cap:")) {
      unpublishTracks(sharedTracksRef.current);
      sharedTracksRef.current = [];
    }
    if (applied?.startsWith("link:")) {
      clearLinkTimer();
      linkSentRef.current = null;
      // A new link replaces the old one on the station; only send a stop when none follows.
      if (!want?.startsWith("link:")) sendLinkShare(null);
    }
    const share = myShareRef.current;
    if (!want || !share) return;

    if (want.startsWith("link:")) {
      if (!share.link) return;
      linkOrphanRef.current = false;
      linkSentRef.current = share.link;
      linkConfirmedRef.current = false;
      sendLinkShare(share.link);
      linkTimerRef.current = setTimeout(() => {
        linkTimerRef.current = null;
        if (appliedShareRef.current !== want || linkConfirmedRef.current) return;
        appliedShareRef.current = null;
        linkSentRef.current = null;
        sendLinkShare(null);
        onShareStoppedRef.current?.("link-no-answer");
      }, LINK_START_TIMEOUT_MS);
      return;
    }

    // Screen / audio: this room's own copies of the capture's live tracks.
    const live = [share.video, share.audio].filter((t): t is MediaStreamTrack => t !== null && t.readyState === "live");
    if (live.length === 0) {
      appliedShareRef.current = null;
      onShareStoppedRef.current?.();
      return;
    }
    const copies = live.map((t) => t.clone());
    sharedTracksRef.current = copies;
    void publishShare(copies, want);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the share is read through myShareRef; wantKey says when it changed
  }, [wantKey, connectionState, room, sendLinkShare, clearLinkTimer, unpublishTracks]);

  /** Publishes a share's copies; reports the start, or the failure, if it is still the share wanted. */
  async function publishShare(copies: MediaStreamTrack[], want: string) {
    try {
      await Promise.all(
        copies.map((t) =>
          room.localParticipant.publishTrack(t, { source: t.kind === "video" ? Track.Source.ScreenShare : Track.Source.ScreenShareAudio }),
        ),
      );
      if (appliedShareRef.current === want) onShareStartedRef.current?.();
      // Replaced while publishing: the teardown may have run before these landed.
      else unpublishTracks(copies);
    } catch {
      unpublishTracks(copies);
      if (appliedShareRef.current !== want) return; // superseded by a newer intent
      appliedShareRef.current = null;
      sharedTracksRef.current = [];
      onShareStoppedRef.current?.();
    }
  }

  // While a link is shared: heartbeat, re-send when the station (re)joins, and
  // follow the station's report of whether it plays.
  useEffect(() => {
    if (publishNetworkStatus || !wantLinkKey || connectionState !== ConnectionState.Connected) return;
    const resend = () => { if (linkSentRef.current) sendLinkShare(linkSentRef.current); };
    const beat = setInterval(resend, LINK_HEARTBEAT_MS);
    const onData = (payload: Uint8Array) => {
      let msg: LinkShareStatusMsg;
      try { msg = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
      if (msg?.type !== "link-share-status" || msg.key !== wantLinkKey) return;
      if (appliedShareRef.current !== `link:${wantLinkKey}`) return;
      if (msg.state === "playing") {
        if (linkConfirmedRef.current) return;
        linkConfirmedRef.current = true;
        clearLinkTimer();
        onShareStartedRef.current?.();
        return;
      }
      clearLinkTimer();
      appliedShareRef.current = null;
      linkSentRef.current = null;
      sendLinkShare(null);
      onShareStoppedRef.current?.("link-failed", typeof msg.reason === "string" ? msg.reason : undefined);
    };
    room.on(RoomEvent.ParticipantConnected, resend);
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      clearInterval(beat);
      room.off(RoomEvent.ParticipantConnected, resend);
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [room, publishNetworkStatus, wantLinkKey, connectionState, sendLinkShare, clearLinkTimer]);

  useEffect(() => () => { clearLinkTimer(); }, [clearLinkTimer]);

  // Unmounting (e.g. navigating away) disconnects the room; this room's copies are stopped with it.
  useEffect(() => () => {
    sharedTracksRef.current.forEach((t) => t.stop());
    sharedTracksRef.current = [];
  }, []);

  // Request the appropriate simulcast layer from the server
  useEffect(() => {
    if (!videoTrack) return;
    const pub = videoTrack.publication;
    if (pub instanceof RemoteTrackPublication) {
      pub.setVideoQuality(videoQuality);
    }
  }, [videoTrack, videoQuality]);

  // Remote viewer's network quality — received via LiveKit data channel
  const [remoteNetworkStatus, setRemoteNetworkStatus] = useState<NetworkStatus | null>(null);

  useEffect(() => {
    if (publishNetworkStatus) return; // publisher side — no need to listen
    const handler = (payload: Uint8Array) => {
      const raw = new TextDecoder().decode(payload);
      try {
        const msg = JSON.parse(raw) as {
          type: string;
          online: boolean;
          effectiveType?: NetworkStatus["effectiveType"];
          downlink?: number | null;
          rtt?: number | null;
          connectionQuality?: NetworkStatus["connectionQuality"] | null;
        };
        if (msg.type === "net-status") {
          setRemoteNetworkStatus({
            online: msg.online,
            effectiveType: msg.effectiveType ?? undefined,
            downlink: msg.downlink ?? undefined,
            rtt: msg.rtt ?? undefined,
            connectionQuality: msg.connectionQuality ?? undefined,
          });
        }
      } catch { /* ignore malformed */ }
    };
    room.on(RoomEvent.DataReceived, handler);
    return () => { room.off(RoomEvent.DataReceived, handler); };
  }, [room, publishNetworkStatus]);

  // ── Station-side: publish available devices + current state to supervisor ──
  const publishStationState = useCallback(async () => {
    // No early return on `permissions?.canPublishData`: it can still be unset
    // right at connect, which used to drop the only list a station ever sent.
    if (room.state !== ConnectionState.Connected) return;
    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
    const cameras  = devices.filter(d => d.kind === "videoinput"  && d.deviceId).map(d => ({ deviceId: d.deviceId, label: d.label || d.deviceId }));
    const mics     = devices.filter(d => d.kind === "audioinput"  && d.deviceId).map(d => ({ deviceId: d.deviceId, label: d.label || d.deviceId }));
    const speakers = devices.filter(d => d.kind === "audiooutput" && d.deviceId).map(d => ({ deviceId: d.deviceId, label: d.label || d.deviceId }));
    // Report the device that is ACTUALLY active on each track, not just the first enumerated one
    const camTrack = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
    const micTrack = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
    const activeCameraId  = camTrack?.mediaStreamTrack.getSettings().deviceId  || cameras[0]?.deviceId  || "";
    const activeMicId     = micTrack?.mediaStreamTrack.getSettings().deviceId || mics[0]?.deviceId     || "";
    // Report the real hardware label too, so the station's own UI can show a
    // ground-truth "Active mic: X" readout instead of relying on browser/OS chrome
    // that doesn't reflect a page's internal WebRTC device selection.
    if (camTrack) onActiveDeviceChange?.("videoinput", activeCameraId, camTrack.mediaStreamTrack.label);
    if (micTrack) onActiveDeviceChange?.("audioinput", activeMicId, micTrack.mediaStreamTrack.label);
    const msg: StationStateMsg = {
      type: "station-state",
      cameras, mics, speakers,
      activeCameraId,
      activeMicId,
      activeSpeakerId: room.getActiveDevice("audiooutput") || speakers[0]?.deviceId || "",
      micEnabled: room.localParticipant.isMicrophoneEnabled,
      camEnabled: room.localParticipant.isCameraEnabled,
      displayMode: displayModeRef.current,
      screens: readMonitor().screens,
    };
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true, topic: "station-state" },
    ).catch(() => {});
  }, [room, onActiveDeviceChange]);

  // Every trigger goes through this: at most one list per STATE_SETTLE_MS.
  const stateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueStationState = useCallback(() => {
    if (stateTimerRef.current) return;
    stateTimerRef.current = setTimeout(() => {
      stateTimerRef.current = null;
      publishStationState();
    }, STATE_SETTLE_MS);
  }, [publishStationState]);
  useEffect(() => () => {
    if (stateTimerRef.current) clearTimeout(stateTimerRef.current);
    stateTimerRef.current = null;
  }, []);

  // Sent on connect, again whenever someone joins (a manager opening the page
  // after the station was already up), when its own tracks or devices change,
  // and every STATE_REFRESH_MS as a safety net.
  useEffect(() => {
    if (!publishNetworkStatus || connectionState !== ConnectionState.Connected) return;
    queueStationState();
    room.on(RoomEvent.ParticipantConnected, queueStationState);
    room.on(RoomEvent.LocalTrackPublished, queueStationState);
    room.on(RoomEvent.LocalTrackUnpublished, queueStationState);
    room.on(RoomEvent.ActiveDeviceChanged, queueStationState);
    const refresh = setInterval(queueStationState, STATE_REFRESH_MS);
    return () => {
      room.off(RoomEvent.ParticipantConnected, queueStationState);
      room.off(RoomEvent.LocalTrackPublished, queueStationState);
      room.off(RoomEvent.LocalTrackUnpublished, queueStationState);
      room.off(RoomEvent.ActiveDeviceChanged, queueStationState);
      clearInterval(refresh);
    };
  }, [room, connectionState, publishNetworkStatus, queueStationState]);

  useEffect(() => {
    if (!publishNetworkStatus) return;
    navigator.mediaDevices.addEventListener("devicechange", queueStationState);
    return () => navigator.mediaDevices.removeEventListener("devicechange", queueStationState);
  }, [publishNetworkStatus, queueStationState]);

  // ── Station-side: local Settings-gear device change (not a remote command) —
  // verify against the real track, then sync the confirmed device back to the
  // supervisor's view exactly like a remote-triggered switch does.
  useEffect(() => {
    if (!publishNetworkStatus || connectionState !== ConnectionState.Connected || !selectedAudioDeviceId) return;
    room.switchActiveDevice("audioinput", selectedAudioDeviceId)
      .then(() => {
        const track = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track;
        if (track && track.mediaStreamTrack.getSettings().deviceId === selectedAudioDeviceId) {
          onActiveDeviceChange?.("audioinput", selectedAudioDeviceId, track.mediaStreamTrack.label);
          publishStationState();
        }
      })
      .catch(() => {});
  }, [selectedAudioDeviceId, connectionState, room, publishNetworkStatus, onActiveDeviceChange, publishStationState]);

  useEffect(() => {
    if (!publishNetworkStatus || connectionState !== ConnectionState.Connected || !selectedVideoDeviceId) return;
    room.switchActiveDevice("videoinput", selectedVideoDeviceId)
      .then(() => {
        const track = room.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
        if (track && track.mediaStreamTrack.getSettings().deviceId === selectedVideoDeviceId) {
          onActiveDeviceChange?.("videoinput", selectedVideoDeviceId, track.mediaStreamTrack.label);
          publishStationState();
        }
      })
      .catch(() => {});
  }, [selectedVideoDeviceId, connectionState, room, publishNetworkStatus, onActiveDeviceChange, publishStationState]);

  // ── Station-side: receive supervisor commands and execute them directly ────
  // Checks msg.type instead of topic — topic can be undefined with some LiveKit server versions.
  useEffect(() => {
    if (!publishNetworkStatus) return;
    const handler = (payload: Uint8Array) => {
      const raw = new TextDecoder().decode(payload);
      let msg: StationControlMsg;
      try {
        msg = JSON.parse(raw) as StationControlMsg;
      } catch {
        return; // not JSON — ignore
      }
      // Only react to our control message shapes
      if (!msg || typeof msg !== "object" || !CONTROL_TYPES.has(msg.type)) return;

      switch (msg.type) {
        case "station-state-request":
          queueStationState();
          break;
        case "display-control":
          if (driveThruMic || !isDisplayMode(msg.mode) || displayModeRef.current === msg.mode) break;
          saveDisplayMode(msg.mode);
          displayModeRef.current = msg.mode;
          setDisplayMode(msg.mode);
          setControlToast({ text: `Shown on: ${DISPLAY_MODE_LABELS[msg.mode]}`, ok: true });
          queueStationState();
          break;
        case "mic-control":
          setStationMicWanted(msg.enabled);
          room.localParticipant.setMicrophoneEnabled(msg.enabled)
            .then(() => setControlToast({ text: msg.enabled ? "Mic turned on" : "Mic turned off", ok: true }))
            .catch(() => setControlToast({ text: "Mic switch failed", ok: false }));
          break;
        case "cam-control":
          setStationCamWanted(msg.enabled);
          room.localParticipant.setCameraEnabled(msg.enabled)
            .then(() => setControlToast({ text: msg.enabled ? "Camera turned on" : "Camera turned off", ok: true }))
            .catch(() => setControlToast({ text: "Camera switch failed", ok: false }));
          break;
        case "device-switch": {
          const label = msg.kind === "videoinput" ? "Camera" : msg.kind === "audioinput" ? "Microphone" : "Speaker";
          room.switchActiveDevice(msg.kind, msg.deviceId)
            .then((switched) => {
              // switchActiveDevice resolves `false` (does NOT throw) when the browser
              // silently declines the switch — checking only .catch() would report a
              // false "success". Verify against the real track's device settings instead
              // of trusting the resolved boolean for anything we can directly inspect.
              const track =
                msg.kind === "videoinput"
                  ? room.localParticipant.getTrackPublication(Track.Source.Camera)?.track
                  : msg.kind === "audioinput"
                    ? room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track
                    : undefined;
              const actualDeviceId = track?.mediaStreamTrack.getSettings().deviceId;
              const actualDeviceLabel = track?.mediaStreamTrack.label;
              const confirmed = track ? actualDeviceId === msg.deviceId : switched;

              setControlToast({
                text: confirmed ? `${label} switched` : `${label} switch did not apply`,
                ok: confirmed,
              });
              if (confirmed) {
                onActiveDeviceChange?.(msg.kind, msg.deviceId, actualDeviceLabel);
                publishStationState(); // re-sync confirmed active device back to supervisor
              }
            })
            .catch(() => setControlToast({ text: `${label} switch failed`, ok: false }));
          break;
        }
        case "fullscreen":
          if (msg.enabled) document.documentElement.requestFullscreen().catch(() => {});
          else document.exitFullscreen().catch(() => {});
          break;
        case "volume-control": {
          const pct = Math.round(Math.min(1, Math.max(0, msg.level)) * 100);
          if (msg.target === "speaker") setStationSpeakerLevel(msg.level);
          else setStationMediaLevel(msg.level);
          setControlToast({
            text: `${msg.target === "speaker" ? "Voice" : "Media"} volume ${pct}%`,
            ok: true,
          });
          break;
        }
      }
    };
    room.on(RoomEvent.DataReceived, handler);
    return () => { room.off(RoomEvent.DataReceived, handler); };
  }, [room, publishNetworkStatus, driveThruMic, publishStationState, queueStationState, onActiveDeviceChange]);

  // ── Station-side: links shared by a manager ─────────────────────────────────
  // The link is re-parsed here, so only a YouTube or http(s) video address is
  // ever loaded. Dropped when its manager stops it, leaves, or goes quiet.
  const linkHeardAtRef = useRef(0);
  const linkPlayingKeyRef = useRef<string | null>(null);
  const sendLinkStatus = useCallback((to: string, key: string, state: LinkShareStatusMsg["state"], reason?: string) => {
    const msg: LinkShareStatusMsg = { type: "link-share-status", key, state, reason };
    room.localParticipant
      .publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable: true, topic: "station-link-share", destinationIdentities: [to] })
      .catch(() => {});
  }, [room]);

  useEffect(() => {
    if (!publishNetworkStatus || driveThruMic) return;
    const onData = (payload: Uint8Array, participant?: RemoteParticipant) => {
      if (!participant) return;
      let msg: LinkShareMsg;
      try { msg = JSON.parse(new TextDecoder().decode(payload)); } catch { return; }
      if (msg?.type !== "link-share") return;
      const from = participant.identity;
      const raw = msg.link && typeof msg.link === "object" && typeof msg.link.url === "string" ? msg.link.url : null;
      if (!raw) {
        setLinkShare((prev) => (prev && prev.from === from ? null : prev));
        return;
      }
      const link = parseSharedLink(raw);
      if (!link) {
        sendLinkStatus(from, "", "failed", "The station could not read this link.");
        return;
      }
      const key = sharedLinkKey(link);
      linkHeardAtRef.current = Date.now();
      // Already playing it (a heartbeat, or the manager's page came back): confirm again.
      if (linkPlayingKeyRef.current === key) sendLinkStatus(from, key, "playing");
      setLinkShare((prev) => (prev && prev.key === key && prev.from === from ? prev : { link, key, from }));
    };
    const onLeave = (p: RemoteParticipant) => setLinkShare((prev) => (prev && prev.from === p.identity ? null : prev));
    const expire = setInterval(() => {
      if (Date.now() - linkHeardAtRef.current > LINK_EXPIRY_MS) setLinkShare((prev) => (prev ? null : prev));
    }, LINK_HEARTBEAT_MS / 4);
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantDisconnected, onLeave);
    return () => {
      clearInterval(expire);
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantDisconnected, onLeave);
    };
  }, [room, publishNetworkStatus, driveThruMic, sendLinkStatus]);

  useEffect(() => {
    if (linkPlayingKeyRef.current !== linkShare?.key) linkPlayingKeyRef.current = null;
  }, [linkShare]);

  const handleLinkStatus = useCallback((state: LinkShareStatusMsg["state"], reason?: string) => {
    if (!linkShare) return;
    sendLinkStatus(linkShare.from, linkShare.key, state, reason);
    if (state === "playing") {
      linkPlayingKeyRef.current = linkShare.key;
      return;
    }
    linkPlayingKeyRef.current = null;
    setLinkShare(null);
  }, [linkShare, sendLinkStatus]);

  // ── Station-side: receive media-library updates pushed by the supervisor ───
  // Lets a primary change / upload / delete reach the station screen live, with
  // no reload. The pushed list becomes authoritative (see effectivePrimary).
  useEffect(() => {
    if (!publishNetworkStatus) return;
    const handler = (payload: Uint8Array) => {
      let msg: { type?: string; media?: StationMedia[] };
      try {
        msg = JSON.parse(new TextDecoder().decode(payload));
      } catch {
        return; // not JSON — ignore
      }
      if (msg?.type === "media-update" && Array.isArray(msg.media)) {
        setLiveMedia(msg.media);
      }
    };
    room.on(RoomEvent.DataReceived, handler);
    return () => { room.off(RoomEvent.DataReceived, handler); };
  }, [room, publishNetworkStatus]);

  // ── Supervisor-side: push the current media list to the station ────────────
  // Wired to the media library sheet, which calls this whenever its media
  // changes (primary set, upload, delete).
  const publishMediaUpdate = useCallback(
    (media: StationMedia[]) => {
      if (connectionState !== ConnectionState.Connected) return;
      room.localParticipant
        .publishData(
          new TextEncoder().encode(JSON.stringify({ type: "media-update", media })),
          { reliable: true, topic: "station-media" },
        )
        .catch(() => {});
    },
    [room, connectionState],
  );

  // Hand publishMediaUpdate up to a caller that renders its own separate
  // MediaLibrarySheet outside this tile (e.g. the Drive Thru overlay) instead
  // of using this tile's built-in one, so it can still push updates to this room.
  useEffect(() => {
    onMediaPublisherReady?.(publishMediaUpdate);
  }, [publishMediaUpdate, onMediaPublisherReady]);

  // ── Supervisor-side: send commands to station when props change ───────────
  // Refs keep latest prop values so the ParticipantConnected handler (below)
  // can re-send all commands after a station reconnect without stale closures.
  const stationMicEnabledRef  = useRef(stationMicEnabled);
  const stationCamEnabledRef  = useRef(stationCamEnabled);
  const stationAudioInputRef  = useRef(stationAudioInput);
  const stationVideoInputRef  = useRef(stationVideoInput);
  const stationAudioOutputRef = useRef(stationAudioOutput);
  const stationFullscreenRef  = useRef(stationFullscreen);
  const stationSpeakerVolumeRef = useRef(stationSpeakerVolume);
  const stationMediaVolumeRef   = useRef(stationMediaVolume);
  const stationDisplayModeRef   = useRef(stationDisplayMode);
  // Synced after every render (never during it); only read later, from the
  // ParticipantConnected handler.
  useEffect(() => {
    stationMicEnabledRef.current = stationMicEnabled;
    stationCamEnabledRef.current = stationCamEnabled;
    stationAudioInputRef.current = stationAudioInput;
    stationVideoInputRef.current = stationVideoInput;
    stationAudioOutputRef.current = stationAudioOutput;
    stationFullscreenRef.current = stationFullscreen;
    stationSpeakerVolumeRef.current = stationSpeakerVolume;
    stationMediaVolumeRef.current = stationMediaVolume;
    stationDisplayModeRef.current = stationDisplayMode;
  });

  const publishControl = useCallback((msg: StationControlMsg) => {
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true, topic: "station-control" },
    ).catch(() => {});
  }, [room]);

  // Joining a room another manager is already in (the store manager and a timed visitor),
  // this tile does not push its own defaults (station mic on, volumes, full screen…) over
  // what the other one set: only the settings changed here afterwards are sent. Effects run
  // in order, so the connect pass is flagged before the effects below and cleared after them.
  const joinedSharedRoomRef = useRef(false);
  const connectPassRef = useRef(false);
  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected) return;
    connectPassRef.current = true;
    joinedSharedRoomRef.current = [...room.remoteParticipants.values()].some((p) =>
      p.identity.startsWith(MANAGER_IDENTITY_PREFIX),
    );
  }, [connectionState, room, publishNetworkStatus]);
  const publishSetting = useCallback((msg: StationControlMsg) => {
    if (connectPassRef.current && joinedSharedRoomRef.current) return;
    publishControl(msg);
  }, [publishControl]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || stationMicEnabled === undefined) return;
    publishSetting({ type: "mic-control", enabled: stationMicEnabled });
  }, [stationMicEnabled, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || stationCamEnabled === undefined) return;
    publishSetting({ type: "cam-control", enabled: stationCamEnabled });
  }, [stationCamEnabled, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || !stationAudioInput) return;
    publishSetting({ type: "device-switch", kind: "audioinput", deviceId: stationAudioInput });
  }, [stationAudioInput, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || !stationVideoInput) return;
    publishSetting({ type: "device-switch", kind: "videoinput", deviceId: stationVideoInput });
  }, [stationVideoInput, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || !stationAudioOutput) return;
    publishSetting({ type: "device-switch", kind: "audiooutput", deviceId: stationAudioOutput });
  }, [stationAudioOutput, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || stationFullscreen === undefined) return;
    publishSetting({ type: "fullscreen", enabled: stationFullscreen });
  }, [stationFullscreen, connectionState, publishNetworkStatus, publishSetting]);

  // Guard on `=== undefined`, not truthiness — a level of 0 must still be sent.
  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || stationSpeakerVolume === undefined) return;
    publishSetting({ type: "volume-control", target: "speaker", level: stationSpeakerVolume });
  }, [stationSpeakerVolume, connectionState, publishNetworkStatus, publishSetting]);

  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || stationMediaVolume === undefined) return;
    publishSetting({ type: "volume-control", target: "media", level: stationMediaVolume });
  }, [stationMediaVolume, connectionState, publishNetworkStatus, publishSetting]);

  // Only a choice made here is sent: "" leaves the station's own (saved) choice alone.
  useEffect(() => {
    if (publishNetworkStatus || connectionState !== ConnectionState.Connected || !stationDisplayMode) return;
    publishSetting({ type: "display-control", mode: stationDisplayMode });
  }, [stationDisplayMode, connectionState, publishNetworkStatus, publishSetting]);

  // The connect pass is over once the effects above have run.
  useEffect(() => {
    connectPassRef.current = false;
  });

  // Re-send all commands when the station participant reconnects (e.g. page refresh).
  // Only the station: another manager joining the room must not re-send them.
  useEffect(() => {
    if (publishNetworkStatus) return;
    const handler = (participant: RemoteParticipant) => {
      if (!participant.identity.startsWith(STATION_IDENTITY_PREFIX)) return;
      if (stationMicEnabledRef.current !== undefined)  publishControl({ type: "mic-control",   enabled: stationMicEnabledRef.current! });
      if (stationCamEnabledRef.current !== undefined)  publishControl({ type: "cam-control",   enabled: stationCamEnabledRef.current! });
      if (stationAudioInputRef.current)  publishControl({ type: "device-switch", kind: "audioinput",  deviceId: stationAudioInputRef.current });
      if (stationVideoInputRef.current)  publishControl({ type: "device-switch", kind: "videoinput",  deviceId: stationVideoInputRef.current });
      if (stationAudioOutputRef.current) publishControl({ type: "device-switch", kind: "audiooutput", deviceId: stationAudioOutputRef.current });
      if (stationFullscreenRef.current !== undefined)  publishControl({ type: "fullscreen",    enabled: stationFullscreenRef.current! });
      if (stationSpeakerVolumeRef.current !== undefined) publishControl({ type: "volume-control", target: "speaker", level: stationSpeakerVolumeRef.current! });
      if (stationMediaVolumeRef.current !== undefined)   publishControl({ type: "volume-control", target: "media",   level: stationMediaVolumeRef.current! });
      if (stationDisplayModeRef.current) publishControl({ type: "display-control", mode: stationDisplayModeRef.current });
    };
    room.on(RoomEvent.ParticipantConnected, handler);
    return () => { room.off(RoomEvent.ParticipantConnected, handler); };
  }, [room, publishNetworkStatus, publishControl]);

  // Receive station-state messages — checks msg.type (not topic) for LiveKit compatibility
  // The list is dropped when the station leaves, so the panel says "waiting"
  // instead of offering devices of a station that is gone.
  const stationIdentityRef = useRef<string | null>(null);
  useEffect(() => {
    if (publishNetworkStatus) return;
    const handler = (payload: Uint8Array, participant?: RemoteParticipant) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type !== "station-state") return;
        const state = msg as StationStateMsg;
        stationIdentityRef.current = participant?.identity ?? null;
        setStationInfo(state);
        onStationStateReceived?.(state);
      } catch { /* ignore malformed */ }
    };
    const onLeave = (participant: RemoteParticipant) => {
      if (participant.identity !== stationIdentityRef.current) return;
      stationIdentityRef.current = null;
      setStationInfo(null);
    };
    room.on(RoomEvent.DataReceived, handler);
    room.on(RoomEvent.ParticipantDisconnected, onLeave);
    return () => {
      room.off(RoomEvent.DataReceived, handler);
      room.off(RoomEvent.ParticipantDisconnected, onLeave);
    };
  }, [room, publishNetworkStatus, onStationStateReceived]);

  // Until the list arrives, keep asking: covers a manager who joined after the
  // station, and a station whose own announcement was lost.
  const hasStationInfo = stationInfo !== null;
  useEffect(() => {
    if (publishNetworkStatus || observerMode || hasStationInfo || connectionState !== ConnectionState.Connected) return;
    let delay = STATE_RETRY_MS;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const ask = () => {
      if (room.remoteParticipants.size > 0) publishControl({ type: "station-state-request" });
    };
    const next = () => {
      timer = setTimeout(() => { ask(); next(); }, delay);
      delay = Math.min(delay * 2, STATE_RETRY_MAX_MS);
    };
    // Someone new joined (maybe the station): ask now and restart the backoff.
    const onJoin = () => {
      if (timer) clearTimeout(timer);
      delay = STATE_RETRY_MS;
      ask();
      next();
    };
    ask();
    next();
    room.on(RoomEvent.ParticipantConnected, onJoin);
    return () => {
      if (timer) clearTimeout(timer);
      room.off(RoomEvent.ParticipantConnected, onJoin);
    };
  }, [room, publishNetworkStatus, observerMode, hasStationInfo, connectionState, publishControl]);

  return (
    <div
      onClick={!isMain ? onClick : undefined}
      className={cn(
        "relative overflow-hidden rounded-xl bg-neutral-900 transition-shadow duration-200",
        !isMain && "cursor-pointer",
        // Speaking ring — green glow when station audio is active
        isRemoteSpeaking
          ? "ring-2 ring-green-400/70"
          : !isMain
            ? "ring-2 ring-transparent hover:ring-white/40"
            : undefined,
        className,
      )}
    >
      {/* ── Remote-control confirmation toast (station side only) — visible proof a
           supervisor command arrived and was applied, since this device has no DevTools ── */}
      {publishNetworkStatus && controlToast && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none">
          <div
            className={cn(
              "rounded-full px-3 py-1 text-xs font-medium backdrop-blur-sm shadow-lg",
              controlToast.ok
                ? "bg-green-500/90 text-white"
                : "bg-red-500/90 text-white",
            )}
          >
            {controlToast.text}
          </div>
        </div>
      )}

      {/* ── Status badges — top-right stack (Live/Offline + remote viewer signal) ── */}
      <div className="absolute top-2 right-2 z-10 pointer-events-none select-none flex flex-col items-end gap-1">
        {isLive ? (
          <div className={cn(
            "flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-sm",
            isMain ? "px-2 py-1" : "px-1.5 py-0.5",
          )}>
            {/* Pulsing green dot */}
            <span className="relative flex">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-60" />
              <span className={cn("relative inline-flex rounded-full bg-green-400", isMain ? "h-2 w-2" : "h-1.5 w-1.5")} />
            </span>
            {isMain && (
              <span className="text-[0.6rem] font-bold uppercase tracking-wide text-green-400">
                Live
              </span>
            )}
          </div>
        ) : !isConnecting && connectionState === ConnectionState.Disconnected ? (
          <div className={cn(
            "flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-sm",
            isMain ? "px-2 py-1" : "px-1.5 py-0.5",
          )}>
            <span className={cn("inline-flex rounded-full bg-neutral-500", isMain ? "h-2 w-2" : "h-1.5 w-1.5")} />
            {isMain && (
              <span className="text-[0.6rem] font-bold uppercase tracking-wide text-neutral-400">
                Offline
              </span>
            )}
          </div>
        ) : null}
        {/* Remote viewer's network quality — supervisor side only */}
        {remoteNetworkStatus && !publishNetworkStatus && (
          <NetworkBadge status={remoteNetworkStatus} iconOnly={!isMain} />
        )}
        {/* What the station reports about itself — supervisor side only */}
        {connectionState === ConnectionState.Connected && (
          <StationWitnessBadges
            report={witnessReport}
            iconOnly={!isMain}
            isMain={isMain}
            userId={managerUserIdOf(room.localParticipant)}
            camera={ownCamera}
          />
        )}
      </div>

      {observerMode ? (
        /* Observer mode — fixed 2-panel layout: station (left) + supervisor (right) */
        <div className="absolute inset-0 grid grid-cols-2 gap-1 p-1">
          {([allVideoTracks[0], allVideoTracks[1]] as const).map((t, i) => (
            <div
              key={t?.publication.trackSid ?? `placeholder-${i}`}
              className="relative overflow-hidden rounded-lg bg-neutral-900"
            >
              {t ? (
                <>
                  <VideoTrack
                    trackRef={t}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <span className="absolute bottom-1 left-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[0.6rem] font-medium text-white/80 backdrop-blur-sm">
                    {t.participant.identity}
                  </span>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 select-none pointer-events-none">
                  <VideoOff className="h-7 w-7 text-white/25" />
                  <span className="text-[0.65rem] text-white/40">Not streaming</span>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : stationCameraGrid ? (
        /* Station screen with several managers on camera: everyone, side by side. */
        <div className={cn("absolute inset-0 grid auto-rows-fr gap-1 bg-black p-1", stationGridColumns)}>
          {cameraTracks.map((t) => (
            <div key={t.publication.trackSid} className="relative overflow-hidden rounded-lg bg-neutral-900">
              <VideoTrack
                trackRef={t}
                className={cn("absolute inset-0 h-full w-full object-cover", mirrorVideo && "scale-x-[-1]")}
              />
            </div>
          ))}
        </div>
      ) : videoTrack && isVideoEnabled ? (
        <VideoTrack
          trackRef={videoTrack}
          className={cn("absolute inset-0 h-full w-full object-cover", mirrorVideo && "scale-x-[-1]")}
        />
      ) : viewerOnly ? (
        /* Station screen. When media is ready it is shown on its own (no logo).
           The white + logo base only appears while loading or when there is no
           media to show / it failed to load. */
        <div className="absolute inset-0">
          {displayedSrc && displayedMedia && !mediaError ? (
            /* Media ready — shown alone. Images use object-contain so the whole
               image is visible (no zoom/crop); the letterbox is black. */
            <div className="absolute inset-0 bg-black">
              {displayedMedia.type === "image" ? (
                <img
                  src={displayedSrc}
                  alt={displayedMedia.file_name}
                  onError={markMediaError}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              ) : (
                <video
                  ref={applyMediaLevel}
                  src={displayedSrc}
                  autoPlay
                  loop
                  muted={(stationMediaLevel ?? 0) === 0}
                  playsInline
                  preload="auto"
                  onError={markMediaError}
                  onPause={(e) => {
                    // Autoplay policy bounced us after unmuting — survive muted
                    // rather than leaving a frozen frame on the store screen.
                    const el = e.currentTarget;
                    el.muted = true;
                    el.play().catch(() => {});
                  }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )}
            </div>
          ) : (
            /* Loading / no media / failed — white + logo base. */
            <div className="absolute inset-0 bg-white">
              <img
                src="/report-logo.png"
                alt=""
                aria-hidden
                className="absolute inset-0 m-auto max-h-[55%] max-w-[70%] object-contain p-6"
              />
            </div>
          )}

          {/* Soft download indicator — only while a new asset is being fetched.
              Small, low-contrast pill so it never dominates the screen. */}
          {mediaDownloading && (
            <div className="absolute inset-x-0 bottom-3 flex justify-center">
              <div className="flex items-center gap-2 rounded-full bg-white/70 px-3 py-1.5 shadow-sm backdrop-blur">
                <div className="h-1 w-28 overflow-hidden rounded-full bg-black/10">
                  {mediaProgress === null ? (
                    <div className="h-full w-full animate-pulse rounded-full bg-black/25" />
                  ) : (
                    <div
                      className="h-full rounded-full bg-black/50 transition-[width] duration-200"
                      style={{ width: `${Math.round(mediaProgress * 100)}%` }}
                    />
                  )}
                </div>
                <span className="text-[0.65rem] font-medium tabular-nums text-black/50">
                  {mediaProgress === null
                    ? "Loading…"
                    : `${Math.round(mediaProgress * 100)}%`}
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 select-none pointer-events-none bg-neutral-900">
          <div
            className={cn(
              "rounded-full bg-black/30 flex items-center justify-center",
              isMain ? "h-20 w-20" : "h-10 w-10",
            )}
          >
            {isConnecting ? (
              <div
                className={cn(
                  "animate-spin rounded-full border-2 border-white/20 border-t-white/70",
                  isMain ? "h-9 w-9" : "h-5 w-5",
                )}
              />
            ) : (
              <VideoOff
                className={cn(
                  "text-white/40",
                  isMain ? "h-9 w-9" : "h-5 w-5",
                )}
              />
            )}
          </div>
          <span
            className={cn(
              "font-medium truncate max-w-[88%] text-center text-white/60",
              isMain ? "text-base" : "text-[0.65rem] leading-tight",
            )}
          >
            {isConnecting ? (isMain ? "Connecting..." : "...") : name}
          </span>
        </div>
      )}

      {/* Station name + audio activity — shown when video is on */}
      {videoTrack && isVideoEnabled && (
        <div className="absolute top-2 left-2 pointer-events-none select-none flex items-center gap-1.5">
          <span
            className={cn(
              "rounded bg-black/50 px-1.5 py-0.5 font-medium text-white/90",
              isMain ? "text-xs" : "text-[0.6rem]",
            )}
          >
            {name}
          </span>
          {/* Animated sound bars when remote audio is active */}
          {isRemoteSpeaking && <SoundBars isMain={isMain} />}
        </div>
      )}

      {/* Shared link — fills the station screen like a screen share, at the voice level. */}
      {stationShowsLink && linkShare && (
        <div className="absolute inset-0 z-10 bg-black">
          <StationLinkPlayer
            key={linkShare.key}
            link={linkShare.link}
            level={stationSpeakerLevel === null ? volume : clampSpeakerLevel(stationSpeakerLevel)}
            muted={!isAudioEnabled}
            onStatus={handleLinkStatus}
          />
        </div>
      )}

      {/* Station self-view — fixed (not draggable), bottom-left. Station side only. */}
      {showSelfView && (
        <div className="absolute bottom-2 left-2 z-20 h-48 w-72 rounded-lg overflow-hidden ring-2 ring-white/30 shadow-xl bg-neutral-800 pointer-events-none">
          {localCameraTrack && myCamEnabled ? (
            <VideoTrack
              trackRef={localCameraTrack}
              className="absolute inset-0 h-full w-full object-cover scale-x-[-1]"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-neutral-800">
              <UserCircle2 className="h-12 w-12 text-white/40" />
              <span className="text-xs text-white/40">Camera off</span>
            </div>
          )}
        </div>
      )}

      {/* Sharing manager's camera — fixed, bottom-right, while their screen share
          fills the station screen. Same box as the self-view; not mirrored. */}
      {(stationShowsShare || stationShowsLink) && (
        <div className="absolute bottom-2 right-2 z-20 h-48 w-72 rounded-lg overflow-hidden ring-2 ring-white/30 shadow-xl bg-neutral-800 pointer-events-none">
          {sharerCameraTrack ? (
            <VideoTrack
              trackRef={sharerCameraTrack}
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-neutral-800">
              <UserCircle2 className="h-12 w-12 text-white/40" />
              <span className="text-xs text-white/40">Camera off</span>
            </div>
          )}
        </div>
      )}

      {/* Audio tracks — hidden, only for playback */}
      {allTracks
        .filter(
          (t) =>
            !t.participant.isLocal &&
            (t.publication.source === Track.Source.Microphone ||
              t.publication.source === Track.Source.ScreenShareAudio),
        )
        .map((t) => (
          <AudioTrack
            key={t.publication.trackSid}
            trackRef={t}
            muted={!isAudioEnabled}
            volume={stationSpeakerLevel === null ? volume : clampSpeakerLevel(stationSpeakerLevel)}
          />
        ))}

      {/* Bottom gradient + controls */}
      {!viewerOnly && (
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 bg-linear-to-t from-black/65 to-transparent",
          isMain ? "px-2 pb-2 pt-12" : "px-1.5 pb-1.5 pt-10",
        )}
      >
        <div className="flex items-center gap-1 overflow-x-auto flex-nowrap">
          {/* Sound button + volume popup — the level popup is main-tile only.
              Side tiles are small (as little as ~112px tall), too cramped
              for a usable level control, so they stay a plain mute/unmute
              button — the same reduced control they had originally.
              Uses Popover (not a manually-positioned absolute div) because
              the tile's own overflow-hidden clips anything that doesn't fit
              above the button — Popover's content renders through a portal,
              escaping that clipping. Visibility stays fully hover-driven via
              volOpen; PopoverAnchor (not PopoverTrigger) is used specifically
              so Radix's own click-to-toggle behavior never interferes with
              the button's click = mute/unmute action. */}
          <div
            className="relative flex items-center shrink-0"
            onMouseEnter={isMain && onVolumeChange ? openVol : undefined}
            onMouseLeave={isMain && onVolumeChange ? scheduleClose : undefined}
          >
            <Popover open={isMain && onVolumeChange ? volOpen : false} onOpenChange={setVolOpen}>
              <PopoverAnchor asChild>
                <Button
                  variant="ghost"
                  size={isMain ? "sm" : "icon"}
                  aria-label={isAudioEnabled ? "Mute audio" : "Unmute audio"}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleAudio();
                  }}
                  className={cn(
                    "relative z-10 shrink-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/40",
                    isMain ? "h-8 gap-1.5 px-2.5 text-xs" : "h-6 w-6",
                    !isAudioEnabled && "text-red-400 hover:text-red-300",
                  )}
                >
                  {isAudioEnabled ? (
                    <Volume2 className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
                  ) : (
                    <VolumeX className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
                  )}
                  {isMain && <span>{isAudioEnabled ? "Sound" : "Sound Off"}</span>}
                </Button>
              </PopoverAnchor>

              {isMain && onVolumeChange && (
                <PopoverContent
                  side="top"
                  align="center"
                  sideOffset={8}
                  onMouseEnter={openVol}
                  onMouseLeave={scheduleClose}
                  onClick={(e) => e.stopPropagation()}
                  className="w-auto border-white/10 bg-black/70 p-0 backdrop-blur-sm"
                >
                  <div
                    className="flex items-center justify-center rounded-lg"
                    style={{ width: 32, height: 80, padding: "10px 0" }}
                  >
                    <Slider
                      orientation="vertical"
                      value={[isAudioEnabled ? Math.round(volume * 100) : 0]}
                      min={0}
                      max={100}
                      step={25}
                      onValueChange={([v]) => {
                        onVolumeChange(v / 100);
                        // Reaching 0 mutes; moving off 0 unmutes — keeps the
                        // button's red/active state in sync with the level
                        // instead of leaving it silently at volume 0 while
                        // still showing as "on".
                        if (v === 0 && isAudioEnabled) onToggleAudio();
                        else if (v > 0 && !isAudioEnabled) onToggleAudio();
                      }}
                      style={{ height: 60, minHeight: 0 }}
                      className="**:data-[slot=slider-track]:w-0.75 **:data-[slot=slider-track]:bg-white/30 **:data-[slot=slider-range]:bg-white **:data-[slot=slider-thumb]:h-3 **:data-[slot=slider-thumb]:w-3 **:data-[slot=slider-thumb]:border-white data-[orientation=vertical]:min-h-0"
                      aria-label="Volume"
                    />
                  </div>
                </PopoverContent>
              )}
            </Popover>
          </div>

          {/* Video toggle */}
          <Button
            variant="ghost"
            size={isMain ? "sm" : "icon"}
            aria-label={isVideoEnabled ? "Stop video" : "Start video"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleVideo();
            }}
            className={cn(
              "shrink-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/40",
              isMain ? "h-8 gap-1.5 px-2.5 text-xs" : "h-6 w-6",
              !isVideoEnabled && "text-red-400 hover:text-red-300",
            )}
          >
            {isVideoEnabled ? (
              <Video className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
            ) : (
              <VideoOff className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
            )}
            {isMain && (
              <span>{isVideoEnabled ? "Video" : "Video Off"}</span>
            )}
          </Button>

          {/* My camera toggle — bottom-right: controls whether supervisor's cam is sent to THIS room (side tiles only) */}
          {!isMain && onToggleMyCam && (
            <Button
              variant="ghost"
              size={isMain ? "sm" : "icon"}
              aria-label={myCamEnabled ? "Stop sending my camera here" : "Send my camera here"}
              onClick={(e) => {
                e.stopPropagation();
                onToggleMyCam();
              }}
              className={cn(
                "ml-auto shrink-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/40",
                isMain ? "h-8 gap-1.5 px-2.5 text-xs" : "h-6 w-6",
                !myCamEnabled && "text-red-400 hover:text-red-300",
              )}
            >
              {myCamEnabled ? (
                <Camera className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
              ) : (
                <CameraOff className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
              )}
              {isMain && (
                <span>{myCamEnabled ? "My Cam" : "My Cam Off"}</span>
              )}
            </Button>
          )}

          {/* ── Station device picker (supervisor side only) — sliders button opens camera/mic/speaker selects ── */}
          {/* Always shown: volume works without the device list, which fills in when it arrives. */}
          {!publishNetworkStatus && !observerMode && (
            <>
              {(isMain || !onToggleMyCam) && <div className="ml-auto" />}
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Station devices"
                    onClick={(e) => e.stopPropagation()}
                    className={cn(
                      "shrink-0 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/40",
                      isMain ? "h-8 w-8" : "h-6 w-6",
                    )}
                  >
                    <SlidersHorizontal className={cn(isMain ? "h-3.5 w-3.5" : "h-3 w-3")} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="end"
                  className="w-64 p-3 space-y-3 bg-neutral-900 border-white/10 text-white"
                  onClick={(e) => e.stopPropagation()}
                >
                  {stationInfo ? (
                    ([
                      { kind: "videoinput" as const,  title: "Camera",     list: stationInfo.cameras,  chosen: stationVideoInput,  active: stationInfo.activeCameraId },
                      { kind: "audioinput" as const,  title: "Microphone", list: stationInfo.mics,     chosen: stationAudioInput,  active: stationInfo.activeMicId },
                      { kind: "audiooutput" as const, title: "Speaker",    list: stationInfo.speakers, chosen: stationAudioOutput, active: stationInfo.activeSpeakerId },
                    ]).map(({ kind, title, list, chosen, active }) => (
                      <div key={kind} className="space-y-1">
                        <p className="text-[0.65rem] font-medium text-white/50 uppercase tracking-wide">{title}</p>
                        {list.length === 0 ? (
                          <p className="text-xs text-amber-300">None plugged in</p>
                        ) : (
                          // A chosen device that was since unplugged falls back to the one in use.
                          <Select value={list.some((d) => d.deviceId === chosen) ? chosen : active} onValueChange={(v) => onStationDeviceChange?.(kind, v)}>
                            <SelectTrigger className="h-7 w-full max-w-full text-xs bg-white/5 border-white/15 text-white">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent className="bg-neutral-900 border-white/10 max-w-[240px]">
                              {list.map((d) => (
                                <SelectItem key={d.deviceId} value={d.deviceId} title={d.label} className="text-xs text-white focus:bg-white/10 focus:text-white">
                                  <span className="block truncate">{d.label}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-white/60">
                      {connectionState === ConnectionState.Connected && room.remoteParticipants.size > 0
                        ? "Getting the station's devices..."
                        : "The station is not connected. Its devices show here once it is."}
                    </p>
                  )}
                  {stationInfo && onStationDisplayModeChange && (
                    <div className="space-y-1 border-t border-white/10 pt-3">
                      <p className="text-[0.65rem] font-medium text-white/50 uppercase tracking-wide">Monitor</p>
                      <Select
                        value={stationDisplayMode || stationInfo.displayMode || ""}
                        onValueChange={(v) => { if (isDisplayMode(v)) onStationDisplayModeChange(v); }}
                      >
                        <SelectTrigger className="h-7 w-full max-w-full text-xs bg-white/5 border-white/15 text-white">
                          <SelectValue placeholder="As it is now" />
                        </SelectTrigger>
                        <SelectContent className="bg-neutral-900 border-white/10 max-w-[240px]">
                          {DISPLAY_MODES.map((m) => (
                            <SelectItem key={m} value={m} className="text-xs text-white focus:bg-white/10 focus:text-white">
                              {DISPLAY_MODE_LABELS[m]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[0.65rem] leading-snug text-white/45">
                        With one monitor chosen, the other shows the media library or the background.
                      </p>
                    </div>
                  )}
                  {onStationVolumeChange && (
                    <div className="space-y-2 border-t border-white/10 pt-3">
                      <p className="text-[0.65rem] font-medium text-white/50 uppercase tracking-wide">Station volume</p>
                      {([
                        { target: "speaker" as const, label: "Voice", level: stationSpeakerVolume ?? 1 },
                        { target: "media" as const,   label: "Media", level: stationMediaVolume ?? 0 },
                      ]).map(({ target, label, level }) => (
                        <div key={target} className="flex items-center gap-2">
                          {level === 0
                            ? <VolumeX className="h-3.5 w-3.5 shrink-0 text-white/40" />
                            : <Volume2 className="h-3.5 w-3.5 shrink-0 text-white/70" />}
                          <span className="w-10 shrink-0 text-[0.65rem] text-white/50">{label}</span>
                          <Slider
                            value={[Math.round(level * 100)]}
                            min={0}
                            max={100}
                            step={5}
                            onValueChange={([v]) => onStationVolumeChange(target, v / 100)}
                            className="flex-1"
                            aria-label={`Station ${label.toLowerCase()} volume`}
                          />
                          <span className="w-8 shrink-0 text-right text-[0.65rem] text-white/50 tabular-nums">
                            {Math.round(level * 100)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </>
          )}
        </div>
      </div>
      )}
      {/* Network status publisher — renders null, sends data-channel heartbeats */}
      {publishNetworkStatus && <NetworkStatusPublisher />}

      {/* Station witness — records and reports page / speaker / camera state.
          Standard stations on the secret-link page only; renders nothing
          (or the ?debug=1 overlay). */}
      {stationWitness && publishNetworkStatus && !driveThruMic && (
        <StationWitnessProbe
          linkKey={stationWitness.key}
          device={stationWitness.device}
          debug={stationWitness.debug}
          pageMuted={!isAudioEnabled}
          pageLevel={stationSpeakerLevel === null ? volume : clampSpeakerLevel(stationSpeakerLevel)}
          micWanted={myMicEnabled && stationMicWanted}
          cameraWanted={myCamEnabled && stationCamWanted}
        />
      )}

      {/* Media library trigger — bottom-right, sitting just above the station
          device-picker (sliders) button, supervisor-only. */}
      {!viewerOnly && storeId && stationNumber !== undefined && (
        <div
          // Guide only targets the main tile's button — side tiles render the
          // same trigger, but only one instance should ever match the selector.
          data-guide-id={isMain ? "sp-media-library" : undefined}
          className={cn(
            "absolute right-2 z-30",
            isMain ? "bottom-12" : "bottom-10",
          )}
        >
          <MediaLibraryTrigger onClick={() => setIsLibraryOpen(true)} />
        </div>
      )}

      {/* Media library sheet */}
      {storeId && stationNumber !== undefined && (
        <MediaLibrarySheet
          open={isLibraryOpen}
          onOpenChange={setIsLibraryOpen}
          storeId={storeId}
          stationNumber={stationNumber}
          stationName={name}
          onMediaChange={!viewerOnly ? publishMediaUpdate : undefined}
        />
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  StatusCard — shared "waiting" / "error" placeholder shown in place of    */
/*  the tile's video (no token yet, connection timed out, or LiveKit error). */
/* ─────────────────────────────────────────────────────────────────────────── */

interface StatusCardProps {
  isMain: boolean;
  variant: "loading" | "error";
  title: string;
  subtitle?: string;
  onRetry?: () => void;
  onClick?: () => void;
  className?: string;
}

function StatusCard({ isMain, variant, title, subtitle, onRetry, onClick, className }: StatusCardProps) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-neutral-900 flex flex-col items-center justify-center gap-2 p-3 text-center",
        !isMain &&
          "cursor-pointer ring-2 ring-transparent hover:ring-white/40 transition-shadow duration-200",
        className,
      )}
      onClick={!isMain ? onClick : undefined}
    >
      <div
        className={cn(
          "rounded-full flex items-center justify-center",
          variant === "error" ? "bg-red-500/10" : "bg-black/30",
          isMain ? "h-20 w-20" : "h-10 w-10",
        )}
      >
        {variant === "error" ? (
          <AlertTriangle className={cn("text-red-400", isMain ? "h-9 w-9" : "h-5 w-5")} />
        ) : (
          <div
            className={cn(
              "animate-spin rounded-full border-2 border-white/20 border-t-white/70",
              isMain ? "h-9 w-9" : "h-5 w-5",
            )}
          />
        )}
      </div>
      <span
        className={cn(
          "font-medium truncate max-w-[92%]",
          variant === "error" ? "text-red-400" : "text-white/50",
          isMain ? "text-base" : "text-[0.65rem] leading-tight",
        )}
      >
        {title}
      </span>
      {subtitle && isMain && (
        <span className="text-xs text-white/40 max-w-[85%]">{subtitle}</span>
      )}
      {onRetry && isMain && (
        <Button
          variant="outline"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
          className="mt-1 gap-1.5 h-7 text-xs bg-white/5 border-white/15 text-white hover:bg-white/10 hover:text-white"
        >
          <RefreshCw className="h-3 w-3" />
          Retry
        </Button>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Public component — wraps inner tile in a LiveKitRoom                    */
/* ─────────────────────────────────────────────────────────────────────────── */

export function ScreenTile({
  name,
  roomName: _roomName,
  token,
  serverUrl,
  isMain,
  onClick,
  isVideoEnabled,
  isAudioEnabled,
  myMicEnabled,
  myCamEnabled,
  onToggleVideo,
  onToggleAudio,
  onToggleMyCam,
  myShare,
  onScreenShareStarted,
  onScreenShareStopped,
  volume = 1,
  onVolumeChange,
  videoQuality = VideoQuality.HIGH,
  viewerOnly = false,
  observerMode = false,
  publishNetworkStatus = false,
  onLiveChange,
  onConnectionStateChange,
  onMediaPublisherReady,
  showSelfView,
  driveThruMic,
  onDriveThruMicApi,
  onDriveThruMicReport,
  mirrorVideo,
  onUnrecoverableDisconnect,
  selectedAudioDeviceId,
  selectedVideoDeviceId,
  className,
  stationNumber,
  storeId,
  initialMedia,
  onRetry,
  stationMicEnabled,
  stationCamEnabled,
  stationAudioInput,
  stationVideoInput,
  stationAudioOutput,
  stationFullscreen,
  stationSpeakerVolume,
  stationMediaVolume,
  onToggleStationMic,
  onToggleStationCam,
  onToggleStationFullscreen,
  onStationDeviceChange,
  onStationVolumeChange,
  onStationStateReceived,
  stationDisplayMode,
  onStationDisplayModeChange,
  onActiveDeviceChange,
  usage,
  stationWitness,
  onConnectError,
  onRemoteParticipantsChange,
}: ScreenTileProps) {
  // Hooks must run unconditionally on every render (rules of hooks) — the
  // token/serverUrl guard below only affects what gets returned, not which
  // hooks are called, so it can safely flip between renders without a
  // "rendered fewer/more hooks than expected" crash.

  // Memoize options so the object reference stays stable between renders.
  // A new object on every render would cause LiveKitRoom to tear down and
  // recreate the room (closing the RTCEngine) on each re-render.
  const roomOptions = useMemo(
    () => {
      // Only set what's needed, so other stations keep LiveKit's defaults untouched.
      // Drive-thru: start the mic with the browser-processing switches the manager last chose.
      const saved = driveThruMic ? loadStoredMicSettings() : null;
      const audioCapture = {
        ...(selectedAudioDeviceId ? { deviceId: selectedAudioDeviceId } : {}),
        ...(saved
          ? {
              autoGainControl: saved.autoGain,
              noiseSuppression: saved.noiseSuppression,
              echoCancellation: saved.echoCancellation,
              voiceIsolation: saved.noiseSuppression,
            }
          : {}),
      };
      return {
        // Dynacast: a publisher sends only the video layers someone is watching, and
        // no video while nobody is. Without it every station sent all three layers
        // around the clock, watched or not, and kept the LiveKit server busy all day.
        dynacast: true,
        audioCaptureDefaults: Object.keys(audioCapture).length > 0 ? audioCapture : undefined,
        videoCaptureDefaults: selectedVideoDeviceId ? { deviceId: selectedVideoDeviceId } : undefined,
      };
    },
    // Only re-create when the initial device IDs change (not on every render).
    // Device switching after connect is handled via room.switchActiveDevice inside ScreenTileInner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Waiting for a token/serverUrl to arrive from the parent — after a grace
  // period, swap the spinner for an explicit "taking too long" error card
  // instead of spinning forever.
  const hasConnectionInfo = !!token && !!serverUrl;
  const [waitTimedOut, setWaitTimedOut] = useState(false);
  useEffect(() => {
    if (hasConnectionInfo) {
      setWaitTimedOut(false);
      return;
    }
    const timer = setTimeout(() => setWaitTimedOut(true), 12000);
    return () => clearTimeout(timer);
  }, [hasConnectionInfo]);

  // LiveKit connection failure (bad/expired token, unreachable server, etc.).
  // `attempt` is bumped on retry and used as the LiveKitRoom `key` to force a
  // full remount + fresh connection attempt.
  const [connectError, setConnectError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Failed connects in a row (reset once connected), for the retry delay.
  const connectFailuresRef = useRef(0);
  // The last self-heal reconnect (null: none yet), for its cooldown.
  const lastSelfHealRef = useRef<number | null>(null);

  // A failed connect is tried again by itself: 2 s, 5 s, 10 s, then every 30 s (tile-recovery.ts),
  // with the same token, until it connects or the tile unmounts (the session ends). Unattended
  // callers (onConnectError) recover by themselves. The manual Retry stays.
  useEffect(() => {
    if (!connectError || onConnectError) return;
    const delay = retryDelayMs(connectFailuresRef.current);
    const timer = setTimeout(() => {
      console.info(`[screen-tile] ${name}: connect retry ${connectFailuresRef.current} after ${delay} ms (${connectError})`);
      setConnectError(null);
      setAttempt((a) => a + 1);
    }, delay);
    return () => clearTimeout(timer);
  }, [connectError, onConnectError, name]);

  // The station says this manager's media does not arrive though the room is connected: reconnect
  // the room, at most once per SELF_HEAL_COOLDOWN_MS.
  const handleMediaStall = useCallback(
    (media: StalledMedia) => {
      const now = Date.now();
      if (!selfHealAllowed(lastSelfHealRef.current, now)) return;
      lastSelfHealRef.current = now;
      const what = media === "video" ? "camera video" : "microphone audio";
      console.info(`[screen-tile] ${name}: reconnecting the room: the station reports this manager's ${what} not arriving for ${MEDIA_STALL_MS} ms`);
      setConnectError(null);
      setAttempt((a) => a + 1);
    },
    [name],
  );
  const selfHeals = !publishNetworkStatus && !observerMode && !onConnectError;
  // The camera is not leaving this browser and a republish did not help: reconnect the room. The
  // tries are counted across the re-joins (lib/screen-project/camera-heal.ts rations them).
  const cameraHealMemoryRef = useRef<CameraHealState>(NO_CAMERA_HEAL);
  const cameraHealRejoin = useMemo<CameraHealRejoin>(
    () => ({
      memory: cameraHealMemoryRef,
      rejoin: () => {
        lastSelfHealRef.current = Date.now();
        console.info(`[screen-tile] ${name}: reconnecting the room: this manager's camera is not leaving the browser after a republish`);
        setConnectError(null);
        setAttempt((a) => a + 1);
      },
    }),
    [name],
  );

  const handleRetry = () => {
    setWaitTimedOut(false);
    setConnectError(null);
    setAttempt((a) => a + 1);
    if (onRetry) {
      onRetry();
    } else if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  if (!hasConnectionInfo) {
    return (
      <StatusCard
        isMain={isMain}
        variant={waitTimedOut ? "error" : "loading"}
        title={waitTimedOut ? "Couldn't connect" : name}
        subtitle={waitTimedOut ? "This station is taking too long to respond." : undefined}
        onRetry={waitTimedOut ? handleRetry : undefined}
        onClick={onClick}
        className={className}
      />
    );
  }

  if (connectError) {
    return (
      <StatusCard
        isMain={isMain}
        variant="error"
        title="Connection failed"
        subtitle={connectError}
        // Unattended (onConnectError): no button, the caller recovers by itself.
        onRetry={onConnectError ? undefined : handleRetry}
        onClick={onClick}
        className={className}
      />
    );
  }

  return (
    <LiveKitRoom
      key={attempt}
      serverUrl={serverUrl}
      token={token}
      connect
      audio={false}
      video={false}
      options={roomOptions}
      style={{ display: "contents" }}
      onConnected={() => {
        connectFailuresRef.current = 0;
      }}
      onError={(err) => {
        const message = err.message || "Unable to connect to the station stream.";
        connectFailuresRef.current += 1;
        setConnectError(message);
        onConnectError?.(message);
      }}
    >
      {usage && <UsageProbe {...usage} room={_roomName} />}
      {usage && <UsageDebugSender />}
      {/* The station's witness rows, live, for this person's counter (use-my-screen-usage.ts). */}
      {usage && <StationLiveRowsReceiver roomName={_roomName} />}
      {observerMode && <UsageDebugReceiver roomName={_roomName} />}
      <ScreenTileInner
        name={name}
        isMain={isMain}
        usageProbeKey={usage ? probeKeyOf(usage.surface, _roomName) : null}
        onClick={onClick}
        isVideoEnabled={isVideoEnabled}
        isAudioEnabled={isAudioEnabled}
        myMicEnabled={myMicEnabled}
        myCamEnabled={myCamEnabled}
        onToggleVideo={onToggleVideo}
        onToggleAudio={onToggleAudio}
        onToggleMyCam={onToggleMyCam}
        myShare={myShare}
        onScreenShareStarted={onScreenShareStarted}
        onScreenShareStopped={onScreenShareStopped}
        volume={volume}
        onVolumeChange={onVolumeChange}
        videoQuality={videoQuality}
        viewerOnly={viewerOnly}
        observerMode={observerMode}
        publishNetworkStatus={publishNetworkStatus}
        onLiveChange={onLiveChange}
        onConnectionStateChange={onConnectionStateChange}
        onMediaPublisherReady={onMediaPublisherReady}
        showSelfView={showSelfView}
        driveThruMic={driveThruMic}
        onDriveThruMicApi={onDriveThruMicApi}
        onDriveThruMicReport={onDriveThruMicReport}
        mirrorVideo={mirrorVideo}
        onUnrecoverableDisconnect={onUnrecoverableDisconnect}
        selectedAudioDeviceId={selectedAudioDeviceId}
        selectedVideoDeviceId={selectedVideoDeviceId}
        className={className}
        stationNumber={stationNumber}
        storeId={storeId}
        initialMedia={initialMedia}
        stationMicEnabled={stationMicEnabled}
        stationCamEnabled={stationCamEnabled}
        stationAudioInput={stationAudioInput}
        stationVideoInput={stationVideoInput}
        stationAudioOutput={stationAudioOutput}
        stationFullscreen={stationFullscreen}
        stationSpeakerVolume={stationSpeakerVolume}
        stationMediaVolume={stationMediaVolume}
        onToggleStationMic={onToggleStationMic}
        onToggleStationCam={onToggleStationCam}
        onToggleStationFullscreen={onToggleStationFullscreen}
        onStationDeviceChange={onStationDeviceChange}
        onStationVolumeChange={onStationVolumeChange}
        onStationStateReceived={onStationStateReceived}
        stationDisplayMode={stationDisplayMode}
        onStationDisplayModeChange={onStationDisplayModeChange}
        onActiveDeviceChange={onActiveDeviceChange}
        stationWitness={stationWitness}
        onRemoteParticipantsChange={onRemoteParticipantsChange}
        onMediaStall={selfHeals ? handleMediaStall : undefined}
        cameraHealRejoin={selfHeals ? cameraHealRejoin : undefined}
      />
    </LiveKitRoom>
  );
}