"use client";

import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import { Mic, MicOff, UserCircle2, AlertCircle, RefreshCw, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Radio, Camera, CameraOff, Eye, Monitor, MonitorOff, HelpCircle, LogOut, Check, Maximize, Minimize, AudioLines, Link2 } from "lucide-react";
import { VideoQuality } from "livekit-client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Activity } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ScreenTile } from "./screen-tile";
import { UsageDebugPanel, UsageDebugToggle } from "./usage/usage-debug-panel";
import { MyUsageTodayChip } from "./usage/my-usage-today";
import { VisitTimer } from "./visit/visit-timer";
import { useScreenVisitStore } from "@/lib/store/screen-visit.store";
import { TasksChip } from "./tasks/tasks-chip";
import { ScreenTasksLayer } from "./tasks/screen-tasks-layer";
import { useTileBoostStore } from "./tasks/tile-boost.store";
import type { StationStateMsg, ShareStopReason, TileShare } from "./screen-tile";
import { parseSharedLink, sharedLinkKey, sharedLinkLabel } from "./link-share/shared-link";
import { capture as captureShare, NoAudioShareError, onEnded as onCaptureEnded, release as releaseCapture, type Capture, type CaptureMode } from "./share-captures";
import {
  addShare,
  capturesInUse,
  followTo,
  keepRooms,
  markStarted,
  removeCapture,
  removeShare,
  setFollow,
  type ShareItem,
} from "@/lib/screen-share/shares";

/** A volume slider is logged once it has rested this long, not at every step of a drag. */
const VOLUME_LOG_SETTLE_MS = 1_500;
const PERCENT = 100;

/** Remembers "don't play the shared audio on my device" between visits. */
const MUTE_SHARE_LOCALLY_KEY = "screen-project.share-mute-locally";
import { StationsDialog } from "./stations-dialog";
import type { DisplayMode } from "./station/display-mode";
import { usageRecorder } from "@/lib/screen-usage/recorder";
import type { ControlAction } from "@/lib/screen-usage/types";
import { ObserverDialog } from "./observer-dialog";
import { useScreenProject } from "@/lib/hooks/use-screen-project";
import { useNetworkStatus } from "@/lib/hooks/use-network-status";
import { useSelectedStoreStore } from "@/lib/store";
import { NetworkBadge } from "./network-badge";
import { useScreenProjectPiPStore } from "@/lib/store/screen-project-pip.store";
import { useScreenProjectSelectionStore } from "@/lib/store/screen-project-selection.store";
import { useCanAccessRoute } from "@/lib/auth/use-auth";
import { useAuthStore } from "@/lib/auth/auth.store";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { PageGuide } from "@/components/shared/page-guide";
import { createScreenProjectGuideSteps } from "./screen-project-guide-config";

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Per-screen A/V state                                                     */
/* ─────────────────────────────────────────────────────────────────────────── */

interface ScreenState {
  audioEnabled: boolean;
  videoEnabled: boolean;
  volume: number;
  /** Whether the supervisor's own camera is published into this room */
  myCamEnabled: boolean;
  /** Station remote control */
  stationMicEnabled:  boolean;
  stationCamEnabled:  boolean;
  stationAudioInput:  string;
  stationVideoInput:  string;
  stationAudioOutput: string;
  stationFullscreen:  boolean;
  /** Level (0..1) of the supervisor's voice out of the station's own speakers */
  stationSpeakerVolume: number;
  /** Level (0..1) of media-library video playing on the station screen */
  stationMediaVolume:   number;
  stationDevices:     StationStateMsg | null;
  /** Which monitor(s) the station shows on, as chosen here; "" = not chosen in this session. */
  stationDisplayMode: DisplayMode | "";
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  Layout constants & position helpers                                      */
/* ─────────────────────────────────────────────────────────────────────────── */

/** Desktop side-panel tile dimensions (px) */
const DESK_SIDE_W = 176; // w-44
const DESK_SIDE_H = 112; // h-28
/** Mobile side-strip tile dimensions (px) */
const MOB_SIDE_H = 144; // h-36
const MOB_SIDE_W = 144; // w-36
/** Gap between main area and the side strip (px) */
const PANEL_GAP = 12;
/** Container width at which the desktop (side-column) layout activates */
const LG_BREAKPOINT = 1024;
/** Tablet width — below this the drag-to-resize affordances are hidden (too fiddly on a phone) */
const TABLET_BREAKPOINT = 768;
/** PiP self-view base size (px) — the size it sits at before any resize */
const SELF_VIEW_W = 144; // w-36
const SELF_VIEW_H = 96;  // h-24
/** How far the self-view can be dragged open, as a multiple of its base size */
const SELF_VIEW_MAX_SCALE = 2;
/**
 * How narrow the main tile can be dragged, as a fraction of its full width.
 * Full width is the maximum; narrowing it hands the reclaimed space to the
 * side column so the mini screens grow. 0.85 = it can give up at most 15%.
 */
const MIN_MAIN_WIDTH_SCALE = 0.85;

interface TileRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Compute the absolute pixel rect for a tile inside the single tile-area
 * container. Tiles are always mounted; only their CSS position changes.
 *
 * @param isMain      true for the featured tile
 * @param sideIndex   0-based index among non-main tiles  (-1 when isMain)
 * @param deskSideW   desktop side-column width — grows as the user narrows the main tile
 * @param deskSideH   desktop side-tile height, kept in proportion to deskSideW
 */
function computeTileRect(
  isMain: boolean,
  sideIndex: number,
  containerW: number,
  containerH: number,
  hasSidePanel: boolean,
  sideScroll: number,
  deskSideW: number,
  deskSideH: number,
): TileRect {
  const isLg = containerW >= LG_BREAKPOINT;
  if (isMain) {
    if (isLg) {
      const reservedW = hasSidePanel ? deskSideW + PANEL_GAP : 0;
      return { top: 0, left: 0, width: containerW - reservedW, height: containerH };
    } else {
      const reservedH = hasSidePanel ? MOB_SIDE_H + PANEL_GAP : 0;
      return { top: 0, left: 0, width: containerW, height: containerH - reservedH };
    }
  } else {
    if (isLg) {
      return {
        top: sideIndex * (deskSideH + PANEL_GAP) - sideScroll,
        left: containerW - deskSideW,
        width: deskSideW,
        height: deskSideH,
      };
    } else {
      return {
        top: containerH - MOB_SIDE_H,
        left: sideIndex * (MOB_SIDE_W + PANEL_GAP) - sideScroll,
        width: MOB_SIDE_W,
        height: MOB_SIDE_H,
      };
    }
  }
}

/* ─────────────────────────────────────────────────────────────────────────── */
/*  ScreenProjectView                                                         */
/* ─────────────────────────────────────────────────────────────────────────── */

export function ScreenProjectView() {
  /**
   * tileAreaRef is the single container that holds ALL ScreenTile instances.
   * Tiles are never unmounted; only their absolute position/size changes when
   * the user clicks a side tile, so LiveKit connections stay alive.
   */
  /**
   * Callback ref for the tile container — sets up ResizeObserver the moment
   * the div mounts (even after an early loading/error return). Also stored in
   * `tileAreaDomRef` so framer-motion dragConstraints can read `.current`.
   */
  const tileAreaDomRef = useRef<HTMLDivElement | null>(null);
  const roRef = useRef<ResizeObserver | null>(null);
  const tileAreaRef = useCallback((el: HTMLDivElement | null) => {
    // Tear down previous observer when element unmounts or changes
    roRef.current?.disconnect();
    tileAreaDomRef.current = el;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setContainerSize({ width: r.width, height: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    roRef.current = ro;
  }, []);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const micButtonRef = useRef<HTMLButtonElement>(null);
  const camButtonRef = useRef<HTMLButtonElement>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);

  /** Measured dimensions of the tile container — drives responsive layout math. */
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });

  const selectedStore = useSelectedStoreStore((s) => s.selectedStore);
  const storeId = selectedStore?.storeId ?? "";
  const guideSteps = useMemo(() => createScreenProjectGuideSteps(storeId), [storeId]);

  // Store-scoped rules need the store: the permission map is keyed by the store's
  // numeric id, not the storeId code used in the path.
  const canSupervisor = useCanAccessRoute({
    service: "Screens",
    method: "POST",
    path: `/${storeId || "store"}/tokens/supervisor`,
    storeId: selectedStore?.id,
  });
  const canObserver = useCanAccessRoute({
    service: "Screens",
    method: "POST",
    path: `/${storeId || "store"}/tokens/observer`,
    storeId: selectedStore?.id,
  });
  const canMonitor = useCanAccessRoute({
    service: "Screens",
    method: "GET",
    path: "/usage/report",
    storeId: selectedStore?.id,
  });
  const locale = useLocale();
  const tMonitoring = useTranslations("screenMonitoring");
  const { isSuperAdmin } = useAuthStore();
  // Holders of the drive-thru permission join the stations as TIMED VISITS (their own
  // identity, cut off at the deadline, extended near the end) — super admins never.
  // The permission comes through a role held at the store (scoped rule). docs/SCREEN-PROJECT.md §18.
  const canVisit = useCanAccessRoute({
    service: "Screens",
    method: "POST",
    path: `/${storeId || "store"}/tokens/visit`,
    storeId: selectedStore?.id,
  });
  const visitMode = canVisit && !isSuperAdmin();
  /** May join the stations with controls: untimed (supervisor) or as a timed visit. */
  const canManage = canSupervisor || visitMode;
  const managerTokenType: "supervisor" | "visit" = visitMode ? "visit" : "supervisor";
  // A visitor's usage is recorded only where the usage rule lets them send it.
  const canRecordUsage = useCanAccessRoute({
    service: "Screens",
    method: "POST",
    path: `/${storeId || "store"}/usage/segments`,
    storeId: selectedStore?.id,
  });
  const recordUsage = !visitMode || canRecordUsage;
  const tVisit = useTranslations("screenVisit");
  const expiredVisitId = useScreenVisitStore((s) => s.expiredVisitId);

  const networkStatus = useNetworkStatus();
  /** Side tiles a camera screenshot is pulling at high quality for a moment (tasks/capture-frame.ts). */
  const boostedRooms = useTileBoostStore((s) => s.rooms);

  const activatePiP = useScreenProjectPiPStore((s) => s.activatePiP);
  const closePiP = useScreenProjectPiPStore((s) => s.closePiP);

  /**
   * One-time snapshot of a persisted station selection, read synchronously
   * during the first render, so the state initializers just below can resume
   * exactly where the user left off — regardless of whether they got back
   * here via PiP, plain navigation, or a full page refresh — instead of
   * resetting to the station-select stage. Ignored if it belongs to a
   * different store or the user can't supervisor.
   */
  const [savedSelection] = useState(() => {
    const saved = useScreenProjectSelectionStore.getState();
    if (saved.storeId !== storeId || saved.selectedStationIds.length === 0 || !canManage) return null;
    return saved;
  });

  /**
   * Which token type to fetch — set once the user commits to a view.
   * null = user is on the select screen (no tokens needed yet).
   */
  const [activeTokenType, setActiveTokenType] = useState<"supervisor" | "visit" | "observer" | null>(() => {
    if (savedSelection) return managerTokenType; // resuming a persisted selection
    if (!canManage && canObserver) return "observer"; // observer-only: fetch tokens immediately
    return null; // supervisor or both: wait until station selection is committed
  });

  const [selectedStationIds, setSelectedStationIds] = useState<number[]>(() => savedSelection?.selectedStationIds ?? []);

  const { stations, serverUrl, tokenMap, isLoading, error, refetch } =
    useScreenProject(activeTokenType, selectedStationIds.length ? selectedStationIds : undefined);
  // Readable labels for the live monitoring debug panel (shown to report viewers only).
  const stationNames = useMemo(
    () => Object.fromEntries((stations ?? []).map((s) => [s.room_name, s.name])),
    [stations],
  );
  const [debugOpen, setDebugOpen] = useState(false);

  // Drive-through stations get their own dedicated UI elsewhere — exclude them
  // from the supervisor tile view, station selection, and observer view.
  const nonDriveThruStations = useMemo(
    () => stations.filter((s) => s.type !== "drive_through"),
    [stations],
  );

  const [mainId, setMainId] = useState<string>("");
  const mainIdRef = useRef(mainId);
  mainIdRef.current = mainId;
  const [screenStates, setScreenStates] = useState<Record<string, ScreenState>>({});

  const [myMicMuted, setMyMicMuted] = useState(true);
  const [myVideoOff, setMyVideoOff] = useState(true);
  /**
   * Everything the manager shares, on any number of stations at once (lib/screen-share/shares.ts):
   * each share stays on its station while they move between stations, unless set to follow them.
   */
  const [shares, setShares] = useState<ShareItem[]>([]);
  const sharesRef = useRef<ShareItem[]>([]);
  sharesRef.current = shares;
  /** Screen / audio captures, made once and sent to every station that shares them (share-captures.ts). */
  const capturesRef = useRef(new Map<string, { capture: Capture; unsubscribe: () => void }>());
  const [captureVersion, setCaptureVersion] = useState(0);
  /** True while the browser's share picker is open, so the control can't be double-fired. */
  const [sharePending, setSharePending] = useState(false);
  /** Whether the share menu is open. */
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const shareIdRef = useRef(0);
  const [linkDraft, setLinkDraft] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  /** Ask the browser not to play a shared tab's audio on this device. */
  const [muteShareLocally, setMuteShareLocally] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(MUTE_SHARE_LOCALLY_KEY) === "1",
  );
  const toggleMuteShareLocally = useCallback((on: boolean) => {
    setMuteShareLocally(on);
    try { window.localStorage.setItem(MUTE_SHARE_LOCALLY_KEY, on ? "1" : "0"); } catch { /* private mode */ }
  }, []);
  const [myCamVisible, setMyCamVisible] = useState(false);
  /** Self-view size multiplier, 1 = base size, capped at SELF_VIEW_MAX_SCALE. */
  const [selfViewScale, setSelfViewScale] = useState(1);
  /** Main-tile width as a fraction of its full width — 1 = widest, floored at MIN_MAIN_WIDTH_SCALE. */
  const [mainWidthScale, setMainWidthScale] = useState(1);
  const [broadcastToAll, setBroadcastToAll] = useState(false);
  const [sideScroll, setSideScroll] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [sessionExited, setSessionExited] = useState(false);
  /** Why the session ended: the person left, or their timed visit ran out. */
  const [exitReason, setExitReason] = useState<"left" | "expired">("left");
  /**
   * Local viewer fullscreen — distinct from `ScreenState.stationFullscreen`,
   * which is a remote command telling a station device to go fullscreen.
   */
  const [isViewerFullscreen, setIsViewerFullscreen] = useState(false);

  /** "supervisor" = normal tile view, "observer" = station picker grid, "select" = view selector, "station-select" = station checklist before connecting */
  const [viewMode, setViewMode] = useState<"supervisor" | "observer" | "select" | "station-select">(() => {
    if (savedSelection) return "supervisor"; // resuming a persisted selection
    if (canManage && canObserver) return "select";
    if (!canManage && canObserver) return "observer";
    return "station-select"; // supervisor-only: go to station selection before connecting
  });
  /** room_name of the station currently open in the ObserverDialog */
  const [observingRoom, setObservingRoom] = useState<string | null>(null);

  // Start/stop local camera preview for the PiP self-view
  useEffect(() => {
    const shouldCapture = myCamVisible && !myVideoOff;
    if (!shouldCapture) {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      })
      .catch(() => {});
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
  }, [myCamVisible, myVideoOff]);

  // Initialise per-screen state when stations load (or store changes)
  useEffect(() => {
    if (nonDriveThruStations.length === 0) {
      setMainId("");
      setScreenStates({});
      return;
    }
    setMainId((prev) => {
      const stillExists = nonDriveThruStations.some((s) => s.room_name === prev);
      if (stillExists) return prev;
      // Prefer a station within the current selection so the main tile isn't
      // filtered out of visibleStations by picking one outside it.
      const preferred = selectedStationIds.length > 0
        ? nonDriveThruStations.find((s) => selectedStationIds.includes(s.id))
        : undefined;
      return (preferred ?? nonDriveThruStations[0]).room_name;
    });
    setScreenStates((prev) => {
      const next: Record<string, ScreenState> = {};
      nonDriveThruStations.forEach((s, i) => {
        next[s.room_name] = prev[s.room_name] ?? {
          audioEnabled: i === 0,
          videoEnabled: true,
          volume: 1,
          myCamEnabled: false,
          stationMicEnabled:  true,
          stationCamEnabled:  true,
          stationAudioInput:  "",
          stationVideoInput:  "",
          stationAudioOutput: "",
          stationFullscreen:  false,
          // Defaults reproduce the previous hard-coded behaviour: voice at full
          // volume on the station, media silent.
          stationSpeakerVolume: 1,
          stationMediaVolume:   0,
          stationDevices:     null,
          stationDisplayMode: "",
        };
      });
      return next;
    });
  }, [nonDriveThruStations, selectedStationIds]);

  // Reset side-panel scroll when the stations list changes
  useEffect(() => { setSideScroll(0); }, [nonDriveThruStations]);

  // "M"/"C"/"F" shortcuts: focus the mic/camera/fullscreen button (doesn't
  // toggle it — a focused native <button> already responds to Enter/Space
  // with a click).
  useEffect(() => {
    const targets: Record<string, React.RefObject<HTMLButtonElement | null>> = {
      m: micButtonRef,
      c: camButtonRef,
      f: fullscreenButtonRef,
    };
    const onKey = (e: KeyboardEvent) => {
      const target = targets[e.key.toLowerCase()];
      if (!target) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return; // don't hijack OS/browser shortcuts
      const active = document.activeElement;
      const typing = active instanceof HTMLElement &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable);
      if (typing) return; // e.g. StationsDialog's search/password fields
      target.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /**
   * Viewer fullscreen.
   *
   * We fullscreen `document.documentElement` rather than the view wrapper so
   * that Radix portals (StationsDialog, tooltips) — which mount on
   * document.body — stay inside the fullscreen element and remain visible.
   * The wrapper then gets a `fixed inset-0` takeover so the tiles actually
   * fill the screen instead of just sitting in a taller dashboard.
   *
   * The CSS state flips regardless of whether the API call resolves, so a
   * browser that refuses fullscreen still gets a full-viewport takeover.
   */
  const exitViewerFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setIsViewerFullscreen(false);
  }, []);

  const handleToggleViewerFullscreen = useCallback(() => {
    if (isViewerFullscreen) {
      exitViewerFullscreen();
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsViewerFullscreen(true);
    }
  }, [isViewerFullscreen, exitViewerFullscreen]);

  // Esc (or F11) leaves native fullscreen without telling React — without this
  // the CSS takeover would stay stuck covering the app.
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) setIsViewerFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Leave fullscreen on unmount, so navigating away doesn't strand the rest of
  // the dashboard in fullscreen.
  useEffect(() => () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, []);

  /**
   * PiP activation on route leave.
   * When this component unmounts (user navigates away), if there is an active
   * main station with a valid token and server URL, we hand it off to the
   * global PiP store so it survives across routes.
   * We use a ref to capture the latest values without re-running the effect.
   */
  const pipHandoffRef = useRef<{
    mainId: string;
    stations: typeof nonDriveThruStations;
    tokenMap: Record<string, string>;
    serverUrl: string;
    storeId: string;
    visitMode: boolean;
    visitId?: number;
    recordUsage: boolean;
  } | null>(null);

  /** Tracks which room_names are currently live (connected + video track). */
  const liveRoomsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pipHandoffRef.current = {
      mainId,
      stations: nonDriveThruStations,
      tokenMap,
      serverUrl,
      storeId,
      visitMode,
      visitId: visitMode ? useScreenVisitStore.getState().visit?.id : undefined,
      recordUsage,
    };
  });

  useEffect(() => {
    // On mount, hide any existing PiP — we are on the Screen Project page now
    closePiP();
    return () => {
      // On unmount (route leave), activate PiP only for a live station
      const snap = pipHandoffRef.current;
      if (!snap) return;
      const { mainId: id, stations: stns, tokenMap: tMap, serverUrl: sUrl, storeId: sId } = snap;
      // A visitor's mini-player must carry the visit (so it closes with it): none running, no PiP.
      if (snap.visitMode && snap.visitId === undefined) return;
      if (!id || !sUrl) return;

      const liveSet = liveRoomsRef.current;
      // Priority: main station if live, otherwise first live station
      const pipRoomName = liveSet.has(id)
        ? id
        : stns.find((s) => liveSet.has(s.room_name))?.room_name ?? null;
      if (!pipRoomName) return; // nothing live — skip PiP

      const station = stns.find((s) => s.room_name === pipRoomName);
      const token = tMap[pipRoomName];
      if (!station || !token) return;
      activatePiP({
        roomName: station.room_name,
        name: station.name,
        token,
        serverUrl: sUrl,
        storeId: sId,
        visitId: snap.visitId,
        recordUsage: snap.recordUsage,
      });
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Filter to only the stations the user selected before connecting (supervisor view only)
  const visibleStations =
    viewMode === "supervisor" && selectedStationIds.length > 0
      ? nonDriveThruStations.filter((s) => selectedStationIds.includes(s.id))
      : nonDriveThruStations;

  /** Name of the station currently in the main slot — the default share target. */
  const mainStationName = visibleStations.find((s) => s.room_name === mainId)?.name ?? null;
  const stationNameOf = (room: string) => visibleStations.find((s) => s.room_name === room)?.name ?? room;

  // A share whose station is no longer on screen (deselected or deleted) ends, so it can't keep
  // running with no way to stop it.
  const visibleRoomsKey = visibleStations.map((s) => s.room_name).join("|");
  useEffect(() => {
    const visible = new Set(visibleRoomsKey.split("|"));
    setShares((prev) => (prev.every((s) => visible.has(s.room)) ? prev : keepRooms(prev, visible)));
  }, [visibleRoomsKey]);

  // The manager opened another station: a share set to follow them moves there (never onto a
  // station with a pinned share); every other share stays where it is.
  useEffect(() => {
    if (!mainId) return;
    const { list, blocked } = followTo(sharesRef.current, mainId);
    if (list.some((s, i) => s.room !== sharesRef.current[i]?.room)) setShares(list);
    if (blocked.length > 0) {
      toast("A share stayed where it was", { description: "This station already has a share pinned to it." });
    }
  }, [mainId]);

  // A capture no share sends any more is ended (the browser's sharing bar goes away).
  useEffect(() => {
    const used = capturesInUse(shares);
    capturesRef.current.forEach(({ capture, unsubscribe }, id) => {
      if (used.has(id)) return;
      unsubscribe();
      releaseCapture(capture);
      capturesRef.current.delete(id);
    });
  }, [shares]);
  useEffect(() => {
    const captures = capturesRef.current;
    return () => captures.forEach(({ capture, unsubscribe }) => {
      unsubscribe();
      releaseCapture(capture);
    });
  }, []);

  /** What each station's tile shares, by room. */
  const tileShares = useMemo(() => {
    const out = new Map<string, TileShare>();
    shares.forEach((sh) => {
      if (sh.mode === "link" && sh.link) {
        out.set(sh.room, { key: `${sh.id}:${sharedLinkKey(sh.link)}`, mode: "link", link: sh.link, video: null, audio: null });
        return;
      }
      const c = sh.captureId ? capturesRef.current.get(sh.captureId)?.capture : undefined;
      if (c) out.set(sh.room, { key: `${sh.id}:${c.id}`, mode: sh.mode, link: null, video: c.video, audio: c.audio });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- captureVersion: a capture was added to the ref
  }, [shares, captureVersion]);

  const hasSidePanel = visibleStations.length > 1;
  const anyAudioEnabled = visibleStations.some((s) => screenStates[s.room_name]?.audioEnabled);
  const anyMyCamEnabled = visibleStations.some((s) => screenStates[s.room_name]?.myCamEnabled);

  // Side-panel virtual scroll limits
  const isLg = containerSize.width >= LG_BREAKPOINT;
  /** Drag-to-resize affordances are tablet-and-up only — too fiddly on a phone. */
  const isTabletUp = containerSize.width >= TABLET_BREAKPOINT;
  /** Below tablet the self-view always sits at its base size, so it can never get stuck enlarged. */
  const effectiveSelfViewScale = isTabletUp ? selfViewScale : 1;
  // Reset scroll when layout mode flips (desktop ↔ mobile)
  useEffect(() => { setSideScroll(0); }, [isLg]);

  /**
   * Desktop split. The main tile is at its maximum when mainWidthScale is 1;
   * narrowing it hands every reclaimed pixel to the side column, so the mini
   * screens grow. Side-tile height tracks the width so they keep their shape.
   */
  const fullMainW = Math.max(0, containerSize.width - DESK_SIDE_W - PANEL_GAP);
  const deskSideW = hasSidePanel
    ? Math.round(containerSize.width - PANEL_GAP - fullMainW * mainWidthScale)
    : DESK_SIDE_W;
  const deskSideH = Math.round(deskSideW * (DESK_SIDE_H / DESK_SIDE_W));

  const sideTileCount = Math.max(0, visibleStations.length - 1);
  const sideContentLen =
    sideTileCount > 0
      ? sideTileCount * (isLg ? deskSideH : MOB_SIDE_W) +
        (sideTileCount - 1) * PANEL_GAP
      : 0;
  const maxSideScroll = Math.max(
    0,
    sideContentLen - (isLg ? containerSize.height : containerSize.width) + PANEL_GAP,
  );
  const clampedSideScroll = Math.min(sideScroll, maxSideScroll);
  const canScrollBack = clampedSideScroll > 0;
  const canScrollFwd = clampedSideScroll < maxSideScroll;

  /**
   * Cross-fade swap:
   * 1. Fade out only the two tiles changing roles (opacity → 0, 150 ms)
   * 2. At peak-invisible: snap both tiles to their new positions
   * 3. Fade back in (opacity → 1, 150 ms)
   * No position animation needed — position changes while tiles are invisible.
   */
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [fadingIds, setFadingIds] = useState<Set<string>>(new Set());

  const handleSwap = useCallback(
    (id: string) => {
      setMyVideoOff(true); // always turn camera off before navigating to another screen
      if (swapTimerRef.current) clearTimeout(swapTimerRef.current);
      setFadingIds(new Set([id, mainId]));
      swapTimerRef.current = setTimeout(() => {
        setMainId(id);
        setFadingIds(new Set());
        swapTimerRef.current = null;
      }, 150);
    },
    [mainId],
  );

  /**
   * Drag-to-resize the self-view from its top-right corner.
   *
   * Runs on the CAPTURE phase and stops propagation so framer-motion's drag
   * gesture — whose listener sits on the parent motion.div — never starts;
   * otherwise grabbing the handle would move the PiP instead of resizing it.
   * All the work therefore happens here, since stopping propagation during
   * capture means the bubble-phase handlers never run.
   *
   * The PiP is anchored bottom-left, so growing it naturally expands up and to
   * the right from a fixed corner — no position compensation needed.
   */
  const startSelfViewResize = useCallback((e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startScale = selfViewScale;
    const onMove = (ev: PointerEvent) => {
      // Right and up both grow it; averaging the two axes keeps a diagonal
      // drag feeling natural while the aspect ratio stays locked.
      const delta = ((ev.clientX - startX) + (startY - ev.clientY)) / 2;
      const next = startScale + delta / SELF_VIEW_W;
      setSelfViewScale(Math.min(SELF_VIEW_MAX_SCALE, Math.max(1, next)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [selfViewScale]);

  /**
   * Drag the divider between the main tile and the side column. Dragging left
   * narrows the main tile and widens the mini screens; full width is the
   * maximum and MIN_MAIN_WIDTH_SCALE the floor, so the main tile can never be
   * squeezed to nothing.
   */
  const startMainWidthResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startScale = mainWidthScale;
    const onMove = (ev: PointerEvent) => {
      if (fullMainW <= 0) return;
      const next = startScale + (ev.clientX - startX) / fullMainW;
      setMainWidthScale(Math.min(1, Math.max(MIN_MAIN_WIDTH_SCALE, next)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }, [mainWidthScale, fullMainW]);

  const handleToggleVideo = useCallback((id: string) => {
    setScreenStates((prev) => ({
      ...prev,
      [id]: { ...prev[id], videoEnabled: !prev[id].videoEnabled },
    }));
  }, []);

  const handleToggleAudio = useCallback((id: string) => {
    setScreenStates((prev) => ({
      ...prev,
      [id]: { ...prev[id], audioEnabled: !prev[id].audioEnabled },
    }));
  }, []);

  const handleVolumeChange = useCallback((id: string, v: number) => {
    setScreenStates((prev) => ({
      ...prev,
      [id]: { ...prev[id], volume: v },
    }));
  }, []);

  const handleMuteAllToggle = useCallback(() => {
    const target = !anyAudioEnabled;
    setScreenStates((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = { ...next[id], audioEnabled: target };
      });
      return next;
    });
  }, [anyAudioEnabled]);

  const handleToggleMyCam = useCallback((id: string) => {
    setScreenStates((prev) => ({
      ...prev,
      [id]: { ...prev[id], myCamEnabled: !prev[id].myCamEnabled },
    }));
  }, []);

  // ── Monitoring: the control log and sharing time (lib/screen-usage/recorder.ts) ──
  const storeIdRef = useRef(storeId);
  const screenStatesRef = useRef(screenStates);
  useEffect(() => {
    storeIdRef.current = storeId;
    screenStatesRef.current = screenStates;
  });
  const logControl = useCallback((roomName: string, action: ControlAction, value: string | null = null) => {
    usageRecorder.control(storeIdRef.current, roomName, action, value);
  }, []);
  const volumeLogTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const timers = volumeLogTimers.current;
    return () => timers.forEach(clearTimeout);
  }, []);
  /** Each share's open `share` segment, and the station it is on (monitoring: sharing time). */
  const shareRecordsRef = useRef(new Map<string, { segment: string | null; room: string; mode: ShareItem["mode"] }>());
  const closeShareRecord = useCallback((shareId: string) => {
    const open = shareRecordsRef.current.get(shareId);
    if (!open) return;
    shareRecordsRef.current.delete(shareId);
    usageRecorder.close(open.segment);
    usageRecorder.control(storeIdRef.current, open.room, "share_stop", open.mode);
  }, []);
  // A share that ended or moved closes its segment.
  useEffect(() => {
    shareRecordsRef.current.forEach((open, shareId) => {
      const share = shares.find((s) => s.id === shareId);
      if (!share || share.room !== open.room) closeShareRecord(shareId);
    });
  }, [shares, closeShareRecord]);
  useEffect(() => {
    const records = shareRecordsRef.current;
    return () => [...records.keys()].forEach(closeShareRecord);
  }, [closeShareRecord]);

  const nextShareId = () => {
    shareIdRef.current += 1;
    return `share-${shareIdRef.current}`;
  };

  /**
   * Share the screen or its audio to a station. The capture already running is sent again (no
   * picker); otherwise the browser's picker opens once.
   */
  const handleStartCapture = useCallback(async (roomName: string, mode: CaptureMode) => {
    setShareMenuOpen(false);
    const used = capturesInUse(sharesRef.current);
    let entry = [...capturesRef.current.values()].find(({ capture }) => capture.mode === mode && used.has(capture.id));
    if (!entry) {
      setSharePending(true);
      try {
        const capture = await captureShare(mode, muteShareLocally);
        entry = { capture, unsubscribe: onCaptureEnded(capture, () => setShares((prev) => removeCapture(prev, capture.id))) };
        capturesRef.current.set(capture.id, entry);
        setCaptureVersion((v) => v + 1);
      } catch (err) {
        if (err instanceof NoAudioShareError) {
          toast.error("No audio was shared", {
            description: "Pick a Chrome tab and turn on \"Share tab audio\". Firefox and Safari can't share audio.",
          });
        }
        return;
      } finally {
        setSharePending(false);
      }
    }
    const captureId = entry.capture.id;
    setShares((prev) => addShare(prev, { id: nextShareId(), room: roomName, mode, link: null, captureId, follow: false, started: false }));
  }, [muteShareLocally]);

  /** Share a YouTube video / playlist or a video link: the station plays it itself. */
  const handleShareLink = useCallback((roomName: string) => {
    const link = parseSharedLink(linkDraft);
    if (!link) {
      setLinkError("Paste a YouTube video or playlist link, or a link to a video file.");
      return;
    }
    setLinkError(null);
    setShareMenuOpen(false);
    setShares((prev) => addShare(prev, { id: nextShareId(), room: roomName, mode: "link", link, captureId: null, follow: false, started: false }));
  }, [linkDraft]);

  const handleStopShare = useCallback((shareId: string) => {
    setShares((prev) => removeShare(prev, shareId));
  }, []);

  const handleStopAllShares = useCallback(() => {
    setSharePending(false);
    setShares([]);
  }, []);

  const handleShareFollow = useCallback((shareId: string, follow: boolean) => {
    setShares((prev) => setFollow(prev, shareId, follow));
  }, []);

  /**
   * Ends the session: every tile unmounts (they render only while !sessionExited), which
   * disconnects every station. "left" = the Exit button; "expired" = the timed visit ran out.
   */
  const exitSession = useCallback((reason: "left" | "expired") => {
    useScreenProjectSelectionStore.getState().clearSelection();
    // Tiles unmount right after this without ever reporting "not live" back
    // here — clear it explicitly so a later navigate-away doesn't find stale
    // entries and hand off to PiP anyway.
    liveRoomsRef.current.clear();
    exitViewerFullscreen();
    handleStopAllShares();
    setExitReason(reason);
    setSessionExited(true);
  }, [exitViewerFullscreen, handleStopAllShares]);

  // The timed visit ran out (ScreenVisitWatcher): leave every station at once.
  useEffect(() => {
    if (!visitMode || expiredVisitId === null || viewMode !== "supervisor" || sessionExited) return;
    exitSession("expired");
  }, [visitMode, expiredVisitId, viewMode, sessionExited, exitSession]);

  /** A share is really playing on a station now. */
  const handleShareStarted = useCallback((roomName: string) => {
    const share = sharesRef.current.find((s) => s.room === roomName);
    if (!share) return;
    setShares((prev) => markStarted(prev, roomName));
    const open = shareRecordsRef.current.get(share.id);
    if (open?.room !== roomName) {
      if (open) closeShareRecord(share.id);
      const segment = usageRecorder.open({ storeId: storeIdRef.current, room: roomName, kind: "share", state: share.mode, surface: "page" });
      shareRecordsRef.current.set(share.id, { segment, room: roomName, mode: share.mode });
      logControl(roomName, "share_start", share.mode === "link" && share.link ? `link: ${share.link.url}` : share.mode);
    }
    // Camera and screen share compete for the station's one video slot; the camera goes to the
    // station on the main screen only.
    if (share.mode === "screen" && roomName === mainIdRef.current) setMyVideoOff(true);
  }, [closeShareRecord, logControl]);

  /** A share failed to start on a station, or ended there on its own. */
  const handleShareStopped = useCallback((roomName: string, reason?: ShareStopReason, detail?: string) => {
    setShares((prev) => prev.filter((s) => s.room !== roomName));
    if (reason === "no-audio") {
      toast.error("No audio was shared", {
        description: "Pick a Chrome tab and turn on \"Share tab audio\". Firefox and Safari can't share audio.",
      });
    } else if (reason === "link-failed") {
      toast.error("The station could not play this link", { description: detail });
    } else if (reason === "link-no-answer") {
      toast.error("The station did not start the link", {
        description: "It may be offline, or still on an older page. It updates on its next reload.",
      });
    }
  }, []);

  const handleCamToAllToggle = useCallback(() => {
    const target = !anyMyCamEnabled;
    setScreenStates((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((id) => {
        next[id] = { ...next[id], myCamEnabled: target };
      });
      return next;
    });
  }, [anyMyCamEnabled]);

  // ── Station remote control handlers ──────────────────────────────────────
  const handleToggleStationMic = useCallback((roomName: string) => {
    logControl(roomName, "station_mic", screenStatesRef.current[roomName]?.stationMicEnabled === false ? "on" : "off");
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: { ...prev[roomName], stationMicEnabled: !prev[roomName].stationMicEnabled },
    }));
  }, [logControl]);

  const handleToggleStationCam = useCallback((roomName: string) => {
    logControl(roomName, "station_camera", screenStatesRef.current[roomName]?.stationCamEnabled === false ? "on" : "off");
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: { ...prev[roomName], stationCamEnabled: !prev[roomName].stationCamEnabled },
    }));
  }, [logControl]);

  const handleToggleStationFullscreen = useCallback((roomName: string) => {
    logControl(roomName, "fullscreen", screenStatesRef.current[roomName]?.stationFullscreen ? "off" : "on");
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: { ...prev[roomName], stationFullscreen: !prev[roomName].stationFullscreen },
    }));
  }, [logControl]);

  const handleStationDeviceChange = useCallback((roomName: string, kind: "audioinput" | "videoinput" | "audiooutput", deviceId: string) => {
    const devices = screenStatesRef.current[roomName]?.stationDevices;
    const KIND_LOG = {
      videoinput: { action: "camera_device", list: devices?.cameras },
      audioinput: { action: "mic_device", list: devices?.mics },
      audiooutput: { action: "speaker_device", list: devices?.speakers },
    } as const;
    const { action, list } = KIND_LOG[kind];
    logControl(roomName, action, list?.find((d) => d.deviceId === deviceId)?.label ?? deviceId);
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: {
        ...prev[roomName],
        stationAudioInput:  kind === "audioinput"  ? deviceId : prev[roomName].stationAudioInput,
        stationVideoInput:  kind === "videoinput"  ? deviceId : prev[roomName].stationVideoInput,
        stationAudioOutput: kind === "audiooutput" ? deviceId : prev[roomName].stationAudioOutput,
      },
    }));
  }, [logControl]);

  const handleStationVolumeChange = useCallback((roomName: string, target: "speaker" | "media", level: number) => {
    // A slider drag sends many steps: only where it comes to rest goes in the log.
    const key = `${roomName}|${target}`;
    const timers = volumeLogTimers.current;
    const pending = timers.get(key);
    if (pending) clearTimeout(pending);
    timers.set(key, setTimeout(() => {
      timers.delete(key);
      logControl(roomName, target === "speaker" ? "voice_volume" : "media_volume", String(Math.round(level * PERCENT)));
    }, VOLUME_LOG_SETTLE_MS));
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: {
        ...prev[roomName],
        stationSpeakerVolume: target === "speaker" ? level : prev[roomName].stationSpeakerVolume,
        stationMediaVolume:   target === "media"   ? level : prev[roomName].stationMediaVolume,
      },
    }));
  }, [logControl]);

  const handleStationDisplayModeChange = useCallback((roomName: string, mode: DisplayMode) => {
    logControl(roomName, "monitor", mode);
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: { ...prev[roomName], stationDisplayMode: mode },
    }));
  }, [logControl]);

  const handleStationStateReceived = useCallback((roomName: string, state: StationStateMsg) => {
    setScreenStates((prev) => ({
      ...prev,
      [roomName]: { ...prev[roomName], stationDevices: state },
    }));
  }, []);

  const handleSidePanelWheel = useCallback(
    (e: WheelEvent) => {
      if (!hasSidePanel || maxSideScroll <= 0) return;
      const target = tileAreaDomRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const inSidePanel =
        containerSize.width >= LG_BREAKPOINT
          ? e.clientX - rect.left >= containerSize.width - deskSideW
          : e.clientY - rect.top >= containerSize.height - MOB_SIDE_H;
      if (!inSidePanel) return;
      e.preventDefault();
      setSideScroll((prev) =>
        Math.max(0, Math.min(maxSideScroll, prev + e.deltaY)),
      );
    },
    [hasSidePanel, maxSideScroll, containerSize, deskSideW],
  );

  // Attach a non-passive wheel listener so preventDefault() actually works.
  // (React's onWheel prop registers a passive listener in modern browsers.)
  const wheelHandlerRef = useRef(handleSidePanelWheel);
  useEffect(() => { wheelHandlerRef.current = handleSidePanelWheel; }, [handleSidePanelWheel]);
  useEffect(() => {
    const el = tileAreaDomRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => wheelHandlerRef.current(e);
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  // Re-attach when the DOM element itself changes (callback ref fires again)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tileAreaDomRef.current]);

  /* ── Loading ────────────────────────────────────────────────────── */
  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground/20 border-t-muted-foreground/70" />
          <p className="text-sm">Loading stations...</p>
        </div>
      </div>
    );
  }

  /* ── Error ──────────────────────────────────────────────────────── */
  if (error) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <AlertCircle className="h-8 w-8 text-destructive" />
          <p className="text-sm text-destructive">{error}</p>
          <Button variant="outline" size="sm" onClick={refetch} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  /* ── No store selected / no stations (supervisor mode only) ────────────── */
  if ((visibleStations.length === 0 || !mainId) && viewMode === "supervisor") {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-sm text-muted-foreground">
            {isSuperAdmin() ? "No stations found. Create one to get started." : "No stations found."}
          </p>
          <StationsDialog
            storeId={storeId}
            stations={stations}
            onRefetch={refetch}
          />
        </div>
      </div>
    );
  }

  /* ── Derive per-tile metadata ────────────────────────────────────── */
  // Build a flat annotated list so we can render all tiles in one .map()
  // from a single container — key never changes = no remount = no reconnect.
  let sideCounter = 0;
  const stationsMeta = visibleStations.map((s) => {
    const isMain = s.room_name === mainId;
    return { ...s, isMain, sideIdx: isMain ? -1 : sideCounter++ };
  });

  /* ── View selection (both auth rules available) ──────────────────── */
  if (viewMode === "select") {
    return (
      <div className="flex h-full items-center justify-center px-4">
        <div className="flex flex-col items-center gap-8 w-full max-w-2xl">
          <div className="flex flex-col items-center gap-1.5 text-center">
            <h2 className="text-xl font-semibold tracking-tight">How do you want to connect?</h2>
            <p className="text-sm text-muted-foreground">
              Choose a view based on what you need to do in this session.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full">
            {/* Observer card */}
            <button
              onClick={() => { setViewMode("observer"); setActiveTokenType("observer"); }}
              className={cn(
                "group relative flex flex-col items-start gap-4 rounded-2xl border p-6 text-left",
                "transition-all duration-200",
                "hover:border-amber-400/50 hover:bg-amber-400/5 hover:shadow-lg",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60",
              )}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-400/10 ring-1 ring-amber-400/20 transition-colors group-hover:bg-amber-400/15">
                  <Eye className="h-5 w-5 text-amber-400" />
                </div>
                <span className="rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[0.65rem] font-medium text-amber-400 ring-1 ring-inset ring-amber-400/25">
                  Passive
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-foreground">Observer View</p>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Watch any station silently. Nothing is broadcast from your device — audio and camera stay off.
                </p>
              </div>
              <ul className="flex flex-col gap-1.5 w-full">
                {["View all station live feeds", "Open any station in fullscreen", "Listen with volume control"].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="h-1 w-1 rounded-full bg-amber-400/60 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
            </button>

            {/* Store Manager card */}
            <button
              onClick={() => { setViewMode("station-select"); }}
              className={cn(
                "group relative flex flex-col items-start gap-4 rounded-2xl border p-6 text-left",
                "transition-all duration-200",
                "hover:border-primary/50 hover:bg-primary/5 hover:shadow-lg",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60",
              )}
            >
              <div className="flex items-center justify-between w-full">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/20 transition-colors group-hover:bg-primary/15">
                  <Monitor className="h-5 w-5 text-primary" />
                </div>
                <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[0.65rem] font-medium text-primary ring-1 ring-inset ring-primary/25">
                  Active
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-foreground">Store Manager View</p>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Full control over all stations. Broadcast audio, push your camera, and manage station rooms.
                </p>
              </div>
              <ul className="flex flex-col gap-1.5 w-full">
                {["Broadcast voice to all stations", "Push your camera to any screen", "Manage station rooms & passwords"].map((item) => (
                  <li key={item} className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="h-1 w-1 rounded-full bg-primary/60 shrink-0" />
                    {item}
                  </li>
                ))}
              </ul>
              <div className="flex items-start gap-2 rounded-lg bg-amber-400/8 border border-amber-400/15 px-3 py-2 w-full mt-auto">
                <AlertCircle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs text-amber-400 leading-snug">
                  Active interaction with stations. Use with caution.
                </p>
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ── Station selection (before connecting as supervisor) ─────────── */
  if (viewMode === "station-select") {
    const allSelected =
      nonDriveThruStations.length > 0 && nonDriveThruStations.every((s) => selectedStationIds.includes(s.id));

    function toggleStation(id: number) {
      setSelectedStationIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
      );
    }

    function handleSelectAll() {
      setSelectedStationIds(allSelected ? [] : nonDriveThruStations.map((s) => s.id));
    }

    function handleConnect() {
      if (selectedStationIds.length === 0) return;
      const firstSelected = nonDriveThruStations.find((s) => selectedStationIds.includes(s.id));
      if (firstSelected) setMainId(firstSelected.room_name);
      useScreenProjectSelectionStore.getState().setSelection(storeId, selectedStationIds);
      setActiveTokenType(managerTokenType);
      setViewMode("supervisor");
    }

    return (
      <div className="flex h-full flex-col gap-3">
        {/* Header bar */}
        <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-2.5 shrink-0 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3 min-w-0">
            {canManage && canObserver && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setSelectedStationIds([]); setViewMode("select"); }}
                className="shrink-0 gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="h-4 w-4" />
                Back
              </Button>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Select Stations</p>
              <p className="text-xs text-muted-foreground">Choose which stations to connect to</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0 sm:ml-auto">
            {canMonitor && (
              <Button asChild variant="ghost" size="sm" className="shrink-0 gap-1.5 text-xs">
                <Link href={`/${locale}/dashboard/screen-project/monitoring`}>
                  <Activity className="h-4 w-4" />
                  {tMonitoring("openLink")}
                </Link>
              </Button>
            )}
            <StationsDialog
              storeId={storeId}
              stations={stations}
              onRefetch={refetch}
            />
            <Button
              variant="ghost"
              size="sm"
              className="shrink-0 text-xs"
              onClick={handleSelectAll}
              disabled={nonDriveThruStations.length === 0}
            >
              {allSelected ? "Deselect All" : "Select All"}
            </Button>
          </div>
        </div>

        {/* Station grid */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {nonDriveThruStations.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <p className="text-sm text-muted-foreground">No stations found for this store.</p>
              <StationsDialog
                storeId={storeId}
                stations={stations}
                onRefetch={refetch}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {nonDriveThruStations.map((s) => {
                const checked = selectedStationIds.includes(s.id);
                return (
                  <button
                    key={s.id}
                    onClick={() => toggleStation(s.id)}
                    className={cn(
                      "flex items-center gap-4 rounded-xl border p-4 text-left transition-all duration-150",
                      checked
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "hover:border-muted-foreground/30 hover:bg-muted/30",
                    )}
                  >
                    <div
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors",
                        checked ? "border-primary bg-primary" : "border-muted-foreground/30",
                      )}
                    >
                      {checked && <Check className="h-3 w-3 text-primary-foreground" />}
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-sm truncate">{s.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{s.room_name}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 shrink-0 rounded-xl border bg-card px-4 py-2.5">
          <p className="text-sm text-muted-foreground">
            {selectedStationIds.length} of {nonDriveThruStations.length} selected
          </p>
          <Button
            onClick={handleConnect}
            disabled={selectedStationIds.length === 0}
            className="gap-2"
          >
            <Monitor className="h-4 w-4" />
            {selectedStationIds.length > 0
              ? `Connect (${selectedStationIds.length})`
              : "Connect"}
          </Button>
        </div>
      </div>
    );
  }

  /* ── Observer mode — station picker grid ────────────────────────── */
  if (viewMode === "observer") {
    const observingStation = observingRoom
      ? nonDriveThruStations.find((s) => s.room_name === observingRoom) ?? null
      : null;

    return (
      <div className="flex h-full flex-col gap-3">
        {/* Observer header bar */}
        <div className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-2.5 shrink-0 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <Eye className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="text-sm font-semibold">Observer View</span>
            <span className="inline-flex items-center rounded-full bg-amber-400/10 px-2 py-0.5 text-[0.65rem] font-medium text-amber-400 ring-1 ring-inset ring-amber-400/30">
              Passive · listen only
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
          {canMonitor && <UsageDebugToggle open={debugOpen} onToggle={() => setDebugOpen((o) => !o)} />}
          {canManage && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (canManage && canObserver) {
                  setViewMode("select");
                } else {
                  setViewMode("station-select");
                }
              }}
              className="shrink-0 self-start gap-1.5 text-muted-foreground hover:text-foreground sm:self-auto"
            >
              <ChevronLeft className="h-4 w-4" />
              Supervisor View
            </Button>
          )}
          </div>
        </div>
        {canMonitor && <UsageDebugPanel open={debugOpen} onClose={() => setDebugOpen(false)} stationNames={stationNames} observer />}

        {/* Station cards grid */}
        {nonDriveThruStations.length === 0 ? (
          <div className="flex flex-1 items-center justify-center">
            <p className="text-sm text-muted-foreground">No stations to observe.</p>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {nonDriveThruStations.map((s) => (
                <button
                  key={s.room_name}
                  onClick={() => setObservingRoom(s.room_name)}
                  className="group relative aspect-video overflow-hidden rounded-xl bg-neutral-900 ring-2 ring-transparent transition-all duration-200 hover:ring-amber-400/50 focus-visible:outline-none focus-visible:ring-amber-400/70"
                  aria-label={`Observe ${s.name}`}
                >
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4">
                    <div className="rounded-full bg-neutral-800 p-3 transition-colors group-hover:bg-amber-400/10">
                      <Eye className="h-6 w-6 text-neutral-500 transition-colors group-hover:text-amber-400" />
                    </div>
                    <div className="text-center">
                      <p className="text-sm font-semibold leading-tight text-white">
                        {s.name}
                      </p>
                      <p className="mt-0.5 max-w-full truncate text-[0.6rem] text-white/35">
                        {s.room_name}
                      </p>
                    </div>
                  </div>
                  <div className="absolute inset-0 bg-amber-400/0 transition-colors group-hover:bg-amber-400/5" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Observer dialog — opens when a station card is clicked */}
        {observingStation && tokenMap[observingStation.room_name] && (
          <ObserverDialog
            stationName={observingStation.name}
            roomName={observingStation.room_name}
            token={tokenMap[observingStation.room_name] ?? ""}
            serverUrl={serverUrl}
            onClose={() => setObservingRoom(null)}
            onRetry={refetch}
          />
        )}
      </div>
    );
  }

  /* ── Main view ──────────────────────────────────────────────────── */
  return (
    <div
      className={cn(
        "relative flex flex-col gap-3",
        isViewerFullscreen ? "fixed inset-0 z-50 bg-background p-3" : "h-full",
      )}
    >
      {canMonitor && <UsageDebugPanel open={debugOpen} onClose={() => setDebugOpen(false)} stationNames={stationNames} />}
      {/*
       * Single tile area — ALL ScreenTile instances live here permanently.
       * Clicking a side tile only changes `mainId` state. Each tile's
       * absolute position/size is animated by framer-motion `layout` (FLIP),
       * so no tile ever unmounts and LiveKit connections stay alive.
       */}
      <div className="relative flex-1 min-h-0 overflow-hidden" ref={tileAreaRef} data-guide-id="sp-tile-area">
        {!sessionExited && containerSize.width > 0 &&
          stationsMeta.map((s) => {
            const rect = computeTileRect(
              s.isMain,
              s.sideIdx,
              containerSize.width,
              containerSize.height,
              hasSidePanel,
              clampedSideScroll,
              deskSideW,
              deskSideH,
            );
            return (
              <motion.div
                key={s.room_name}
                data-sp-tile={s.room_name}
                data-sp-tile-name={s.name}
                data-sp-main={s.isMain}
                style={{ position: "absolute", ...rect }}
                animate={{ opacity: fadingIds.has(s.room_name) ? 0 : 1 }}
                transition={{ duration: 0.15, ease: "easeInOut" }}
              >
                <ScreenTile
                  name={s.name}
                  roomName={s.room_name}
                  token={tokenMap[s.room_name] ?? ""}
                  serverUrl={serverUrl}
                  isMain={s.isMain}
                  myMicEnabled={!myMicMuted && (broadcastToAll || s.isMain)}
                  myCamEnabled={!myVideoOff && (s.isMain || (screenStates[s.room_name]?.myCamEnabled ?? false))}
                  onToggleMyCam={!s.isMain ? () => handleToggleMyCam(s.room_name) : undefined}
                  myShare={tileShares.get(s.room_name) ?? null}
                  onScreenShareStarted={() => handleShareStarted(s.room_name)}
                  onScreenShareStopped={(reason, detail) => handleShareStopped(s.room_name, reason, detail)}
                  onClick={!s.isMain ? () => handleSwap(s.room_name) : undefined}
                  isVideoEnabled={screenStates[s.room_name]?.videoEnabled ?? true}
                  isAudioEnabled={screenStates[s.room_name]?.audioEnabled ?? false}
                  onToggleVideo={() => handleToggleVideo(s.room_name)}
                  onToggleAudio={() => handleToggleAudio(s.room_name)}
                  volume={screenStates[s.room_name]?.volume ?? 1}
                  onVolumeChange={(v) => handleVolumeChange(s.room_name, v)}
                  videoQuality={s.isMain || boostedRooms.includes(s.room_name) ? VideoQuality.HIGH : VideoQuality.LOW}
                  onLiveChange={(live) => {
                    if (live) liveRoomsRef.current.add(s.room_name);
                    else liveRoomsRef.current.delete(s.room_name);
                  }}
                  stationNumber={s.id}
                  storeId={storeId}
                  onRetry={refetch}
                  className="h-full w-full"
                  stationMicEnabled={screenStates[s.room_name]?.stationMicEnabled ?? true}
                  stationCamEnabled={screenStates[s.room_name]?.stationCamEnabled ?? true}
                  stationAudioInput={screenStates[s.room_name]?.stationAudioInput ?? ""}
                  stationVideoInput={screenStates[s.room_name]?.stationVideoInput ?? ""}
                  stationAudioOutput={screenStates[s.room_name]?.stationAudioOutput ?? ""}
                  stationFullscreen={screenStates[s.room_name]?.stationFullscreen ?? false}
                  stationSpeakerVolume={screenStates[s.room_name]?.stationSpeakerVolume ?? 1}
                  stationMediaVolume={screenStates[s.room_name]?.stationMediaVolume ?? 0}
                  onToggleStationMic={() => handleToggleStationMic(s.room_name)}
                  onToggleStationCam={() => handleToggleStationCam(s.room_name)}
                  onToggleStationFullscreen={() => handleToggleStationFullscreen(s.room_name)}
                  onStationDeviceChange={(kind, deviceId) => handleStationDeviceChange(s.room_name, kind, deviceId)}
                  onStationVolumeChange={(target, level) => handleStationVolumeChange(s.room_name, target, level)}
                  onStationStateReceived={(state) => handleStationStateReceived(s.room_name, state)}
                  stationDisplayMode={screenStates[s.room_name]?.stationDisplayMode ?? ""}
                  onStationDisplayModeChange={(mode) => handleStationDisplayModeChange(s.room_name, mode)}
                  usage={recordUsage ? { storeId, surface: "page", isMain: s.isMain, talkAll: broadcastToAll } : undefined}
                />
              </motion.div>
            );
          })}

        {/* Main/side split divider — drag left to shrink the main tile and grow the mini screens */}
        {!sessionExited && hasSidePanel && isLg && containerSize.width > 0 && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize main screen"
            title="Drag to resize the main screen"
            onPointerDown={startMainWidthResize}
            className="group absolute inset-y-0 z-30 flex cursor-col-resize items-center justify-center"
            style={{ left: containerSize.width - deskSideW - PANEL_GAP, width: PANEL_GAP }}
          >
            <div className="h-10 w-1 rounded-full bg-white/25 transition-colors group-hover:bg-white/60" />
          </div>
        )}

        {/* Side-panel scroll arrows */}
        {!sessionExited && hasSidePanel && containerSize.width > 0 && maxSideScroll > 0 && (
          isLg ? (
            <>
              {canScrollBack && (
                <button
                  onClick={() => setSideScroll((p) => Math.max(0, p - (deskSideH + PANEL_GAP)))}
                  className="absolute top-2 right-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/80 hover:bg-black/80 hover:text-white transition-colors"
                  aria-label="Scroll side panel up"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
              )}
              {canScrollFwd && (
                <button
                  onClick={() => setSideScroll((p) => Math.min(maxSideScroll, p + (deskSideH + PANEL_GAP)))}
                  className="absolute bottom-2 right-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/80 hover:bg-black/80 hover:text-white transition-colors"
                  aria-label="Scroll side panel down"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              )}
            </>
          ) : (
            <>
              {canScrollBack && (
                <button
                  onClick={() => setSideScroll((p) => Math.max(0, p - (MOB_SIDE_W + PANEL_GAP)))}
                  className="absolute bottom-4 left-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/80 hover:bg-black/80 hover:text-white transition-colors"
                  aria-label="Scroll side panel left"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}
              {canScrollFwd && (
                <button
                  onClick={() => setSideScroll((p) => Math.min(maxSideScroll, p + (MOB_SIDE_W + PANEL_GAP)))}
                  className="absolute bottom-4 right-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white/80 hover:bg-black/80 hover:text-white transition-colors"
                  aria-label="Scroll side panel right"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}
            </>
          )
        )}

        {/* PiP self-view — draggable overlay constrained to the tile area */}
        {!sessionExited && <motion.div
          drag
          dragConstraints={tileAreaDomRef}
          dragElastic={0.08}
          dragMomentum={false}
          animate={myCamVisible ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.9 }}
          transition={{ duration: 0.2 }}
          className={cn(
            "absolute bottom-14 left-3 z-20 cursor-grab active:cursor-grabbing",
            !myCamVisible && "pointer-events-none",
          )}
        >
          <div
            className="relative rounded-lg ring-2 ring-white/30 shadow-xl bg-neutral-800"
            style={{ width: SELF_VIEW_W * effectiveSelfViewScale, height: SELF_VIEW_H * effectiveSelfViewScale }}
          >
            <div className="absolute inset-0 overflow-hidden rounded-lg">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={cn(
                  "absolute inset-0 h-full w-full object-cover scale-x-[-1]",
                  myVideoOff && "hidden",
                )}
              />
              {myVideoOff && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-neutral-800">
                  <UserCircle2 className="h-8 w-8 text-white/40" />
                  <span className="text-[0.6rem] text-white/40">Camera off</span>
                </div>
              )}
              {myMicMuted && (
                <div className="absolute top-1 left-1 rounded bg-black/60 p-0.5">
                  <MicOff className="h-2.5 w-2.5 text-white" />
                </div>
              )}
            </div>
            {/* Resize grip — drag out from the top-right corner to enlarge (tablet and up) */}
            {isTabletUp && <button
              type="button"
              onPointerDownCapture={startSelfViewResize}
              title="Drag to resize self view"
              aria-label="Drag to resize self view"
              className="absolute -top-1.5 -right-1.5 flex h-4 w-4 cursor-nesw-resize items-center justify-center rounded-full bg-black/70 text-white/60 ring-1 ring-white/30 transition-colors hover:bg-black/90 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ChevronUp className="h-2.5 w-2.5 rotate-45" />
            </button>}
          </div>
        </motion.div>}

        {/* Task panel over the side column, due-task toast on the main tile */}
        {!sessionExited && storeId && (
          <ScreenTasksLayer storeNumber={storeId} layout={{ isLg, sideWidth: deskSideW, hasSidePanel }} />
        )}
      </div>

      {/* Bottom control bar — modern floating dark toolbar */}
      <div data-guide-id="sp-bottom-bar" className="flex items-center rounded-2xl border border-white/6 bg-neutral-900/95 backdrop-blur-md px-3 py-2 shrink-0 shadow-xl shadow-black/30 max-[425px]:overflow-x-auto">
      <div className="flex w-full min-w-full items-center justify-between gap-3 max-[425px]:w-max">

        {/* ── Left: status + station management ── */}
        <div data-guide-id="sp-left-controls" className="flex items-center gap-2 shrink-0">
          <NetworkBadge status={networkStatus} />
          <div className="w-px h-5 bg-white/10" />
          <StationsDialog
            storeId={storeId}
            stations={stations}
            onRefetch={refetch}
          />
          <div className="w-px h-5 bg-white/10" />
          {/* Your own presence and talking time today, live */}
          <MyUsageTodayChip />
          {/* Timed visit (drive-thru permission): time left, Extend in the last minute */}
          {visitMode && <VisitTimer />}
          {/* Today's tasks: done/total and the next one, opens the task panel */}
          {storeId && <TasksChip storeNumber={storeId} />}
        </div>

        {/* ── Center: personal A/V controls ── */}
        <div data-guide-id="sp-av-controls" className="flex items-center gap-1 shrink-0">

          {/* Mic toggle */}
          <button
            ref={micButtonRef}
            onClick={() => {
              setMyMicMuted((v) => {
                if (!v) setBroadcastToAll(false);
                return !v;
              });
            }}
            title={myMicMuted ? "Unmute microphone" : "Mute microphone"}
            aria-label={myMicMuted ? "Unmute microphone" : "Mute microphone"}
            className={cn(
              "relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150",
              "outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900",
              myMicMuted
                ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                : "bg-white/5 text-white/70 hover:bg-white/10 hover:text-white",
            )}
          >
            {myMicMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {myMicMuted && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-neutral-900" />
            )}
          </button>

          {/* Camera toggle */}
          <button
            ref={camButtonRef}
            onClick={() => {
              // Camera and screen share are mutually exclusive on a station — it only ever
              // shows the share, so the camera's station (the main one) stops sharing its screen.
              if (myVideoOff) setShares((prev) => prev.filter((sh) => !(sh.room === mainId && sh.mode === "screen")));
              setMyVideoOff((v) => !v);
            }}
            title={myVideoOff ? "Turn on camera" : "Turn off camera"}
            aria-label={myVideoOff ? "Turn on camera" : "Turn off camera"}
            className={cn(
              "relative flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150",
              "outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900",
              myVideoOff
                ? "bg-red-500/20 text-red-400 hover:bg-red-500/30"
                : "bg-white/5 text-white/70 hover:bg-white/10 hover:text-white",
            )}
          >
            {myVideoOff ? <CameraOff className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
            {myVideoOff && (
              <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-neutral-900" />
            )}
          </button>

          {/* Self-view toggle */}
          <button
            onClick={() => setMyCamVisible((v) => !v)}
            title={myCamVisible ? "Hide self view" : "Show self view"}
            aria-label={myCamVisible ? "Hide self view" : "Show self view"}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150",
              myCamVisible
                ? "bg-white/15 text-white ring-1 ring-white/20"
                : "bg-white/5 text-white/50 hover:bg-white/10 hover:text-white",
            )}
          >
            <UserCircle2 className="h-4 w-4" />
          </button>

          {/* Sharing — several at once, each on its own station; it stays there unless set to follow you */}
          {(() => {
            const SHARE_ICONS = { screen: Monitor, audio: AudioLines, link: Link2 } as const;
            const shareWhat = (sh: ShareItem) =>
              sh.mode === "link" && sh.link ? sharedLinkLabel(sh.link) : sh.mode === "screen" ? "Your screen" : "Your audio";
            const used = capturesInUse(shares);
            const running = (mode: CaptureMode) => [...capturesRef.current.values()].some(({ capture }) => capture.mode === mode && used.has(capture.id));
            const onMain = shares.find((sh) => sh.room === mainId);
            const buttonLabel = shares.length === 1 ? stationNameOf(shares[0].room) : `${shares.length} sharing`;
            return (
              <Popover open={shareMenuOpen} onOpenChange={setShareMenuOpen}>
                <PopoverTrigger asChild>
                  <button
                    disabled={sharePending || (!mainId && shares.length === 0)}
                    title={shares.length > 0 ? `Sharing on ${shares.map((sh) => stationNameOf(sh.room)).join(", ")}` : mainStationName ? `Share to ${mainStationName}` : "Share"}
                    aria-label="Sharing"
                    className={cn(
                      "flex h-9 items-center gap-1.5 rounded-xl transition-all duration-150 disabled:pointer-events-none disabled:opacity-40",
                      shares.length > 0
                        ? "bg-red-500/20 px-2.5 text-red-400 hover:bg-red-500/30"
                        : "w-9 justify-center bg-white/5 text-white/50 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <Monitor className="h-4 w-4 shrink-0" />
                    {sharePending ? (
                      <span className="text-xs">Starting…</span>
                    ) : (
                      shares.length > 0 && <span className="max-w-24 truncate text-xs">{buttonLabel}</span>
                    )}
                  </button>
                </PopoverTrigger>
                <PopoverContent side="top" align="center" className="w-80 border-white/10 bg-neutral-900 p-1 text-white">
                  {shares.length > 0 && (
                    <div className="mb-1 border-b border-white/10 pb-1">
                      <p className="px-2 py-1.5 text-[0.65rem] uppercase tracking-wide text-white/50">Sharing now</p>
                      {shares.map((sh) => {
                        const Icon = SHARE_ICONS[sh.mode];
                        return (
                          <div key={sh.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs">
                            <Icon className="h-3.5 w-3.5 shrink-0 text-white/70" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-white">{shareWhat(sh)}</p>
                              <p className="truncate text-[0.65rem] text-white/50">
                                {sh.started ? "On" : "Starting on"} {stationNameOf(sh.room)}
                              </p>
                            </div>
                            <label
                              className="flex shrink-0 cursor-pointer items-center gap-1 text-[0.65rem] text-white/60"
                              title={sh.follow ? "Moves to the station you open" : "Stays on this station while you move around"}
                            >
                              <input
                                type="checkbox"
                                checked={sh.follow}
                                onChange={(e) => handleShareFollow(sh.id, e.target.checked)}
                                className="accent-white"
                              />
                              Follow me
                            </label>
                            <button
                              onClick={() => handleStopShare(sh.id)}
                              title="Stop"
                              aria-label={`Stop ${shareWhat(sh)} on ${stationNameOf(sh.room)}`}
                              className="rounded-md p-1 text-red-400 hover:bg-red-500/10"
                            >
                              <MonitorOff className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        );
                      })}
                      {shares.length > 1 && (
                        <button
                          onClick={handleStopAllShares}
                          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-red-400 hover:bg-red-500/10"
                        >
                          <MonitorOff className="h-3.5 w-3.5 shrink-0" />
                          Stop all
                        </button>
                      )}
                    </div>
                  )}
                  {mainStationName && (
                    <p className="px-2 py-1.5 text-[0.65rem] uppercase tracking-wide text-white/50">
                      {onMain ? `Replace what plays on ${mainStationName}` : `Share to ${mainStationName}`}
                    </p>
                  )}
                  <button
                    onClick={() => mainId && void handleStartCapture(mainId, "screen")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-white hover:bg-white/10"
                  >
                    <Monitor className="h-3.5 w-3.5 shrink-0" />
                    {running("screen") ? "Share the same screen here" : "Share screen"}
                  </button>
                  <button
                    onClick={() => mainId && void handleStartCapture(mainId, "audio")}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-white hover:bg-white/10"
                  >
                    <AudioLines className="h-3.5 w-3.5 shrink-0" />
                    {running("audio") ? "Share the same audio here" : "Share audio only"}
                  </button>
                  <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-xs text-white/80 hover:bg-white/5">
                    <input
                      type="checkbox"
                      checked={muteShareLocally}
                      onChange={(e) => toggleMuteShareLocally(e.target.checked)}
                      className="mt-0.5 accent-white"
                    />
                    <span>
                      Don&apos;t play it on my device
                      <span className="block text-[0.65rem] text-white/45">Works when you share a browser tab.</span>
                    </span>
                  </label>
                  <form
                    className="mt-1 space-y-1.5 border-t border-white/10 px-2 pb-1.5 pt-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (mainId) handleShareLink(mainId);
                    }}
                  >
                    <p className="flex items-center gap-2 text-xs text-white">
                      <Link2 className="h-3.5 w-3.5 shrink-0" />
                      Play a link on the station
                    </p>
                    <input
                      type="url"
                      inputMode="url"
                      value={linkDraft}
                      onChange={(e) => { setLinkDraft(e.target.value); setLinkError(null); }}
                      placeholder="YouTube video, playlist or video link"
                      aria-label="Link to play on the station"
                      aria-invalid={!!linkError}
                      className="h-7 w-full rounded-md border border-white/15 bg-white/5 px-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:ring-1 focus:ring-white/40"
                    />
                    {linkError && <p className="text-[0.65rem] text-red-400">{linkError}</p>}
                    <button
                      type="submit"
                      disabled={!linkDraft.trim()}
                      className="h-7 w-full rounded-md bg-white/10 text-xs text-white hover:bg-white/20 disabled:opacity-40"
                    >
                      Play{mainStationName ? ` on ${mainStationName}` : ""}
                    </button>
                  </form>
                </PopoverContent>
              </Popover>
            );
          })()}

          <div className="w-px h-5 bg-white/10 mx-1" />

          {/* Talk to All — hold to broadcast */}
          <button
            data-guide-id="sp-talk-all"
            disabled={myMicMuted}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              setBroadcastToAll(true);
            }}
            onPointerUp={() => setBroadcastToAll(false)}
            onPointerCancel={() => setBroadcastToAll(false)}
            onContextMenu={(e) => e.preventDefault()}
            title={myMicMuted ? "Unmute mic first" : "Hold to broadcast to all screens"}
            aria-label="Hold to talk to all screens"
            aria-pressed={broadcastToAll}
            className={cn(
              "inline-flex select-none items-center gap-1.5 rounded-xl px-3 h-9 text-xs font-medium transition-all duration-150",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              "disabled:pointer-events-none disabled:opacity-40",
              broadcastToAll
                ? "bg-red-600 text-white shadow-lg shadow-red-900/40 ring-2 ring-red-500/40"
                : "bg-white/5 text-white/60 hover:bg-white/10 hover:text-white",
            )}
          >
            <Radio className={cn("h-4 w-4 shrink-0", broadcastToAll && "animate-pulse")} />
            <span className="hidden sm:inline">
              {broadcastToAll ? "Broadcasting…" : "Talk to All"}
            </span>
          </button>
        </div>

        {/* ── Right: broadcast to screens ── */}
        <div data-guide-id="sp-broadcast-controls" className="flex items-center gap-1 shrink-0">
          <div className="w-px h-5 bg-white/10 mr-1" />

          {/* Mute / unmute all screens */}
          <button
            onClick={handleMuteAllToggle}
            title={anyAudioEnabled ? "Mute all screens" : "Unmute all screens"}
            aria-label={anyAudioEnabled ? "Mute all screens" : "Unmute all screens"}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150",
              anyAudioEnabled
                ? "bg-white/5 text-white/70 hover:bg-white/10 hover:text-white"
                : "bg-white/5 text-white/30 hover:bg-white/10 hover:text-white/70",
            )}
          >
            {anyAudioEnabled ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          {/* Cam to all screens */}
          <button
            onClick={handleCamToAllToggle}
            disabled={myVideoOff}
            title={
              myVideoOff
                ? "Turn on your camera first"
                : anyMyCamEnabled
                ? "Remove your camera from all screens"
                : "Show your camera on all screens"
            }
            aria-label={anyMyCamEnabled ? "Disable camera on all screens" : "Enable camera on all screens"}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-xl transition-all duration-150",
              "disabled:pointer-events-none disabled:opacity-40",
              anyMyCamEnabled
                ? "bg-white/15 text-white ring-1 ring-white/20 hover:bg-white/20"
                : "bg-white/5 text-white/50 hover:bg-white/10 hover:text-white",
            )}
          >
            {anyMyCamEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
          </button>

          <div className="w-px h-5 bg-white/10 mx-1" />

          {/* Fullscreen button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={fullscreenButtonRef}
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-white/50 hover:text-white hover:bg-white/10 rounded-xl"
                onClick={handleToggleViewerFullscreen}
                aria-label={isViewerFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
              >
                {isViewerFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">
              {isViewerFullscreen ? "Exit fullscreen" : "Fullscreen"}
            </TooltipContent>
          </Tooltip>

          <div className="w-px h-5 bg-white/10 mx-1" />

          {/* Live monitoring debug — only for people who can read the monitoring report */}
          {canMonitor && (
            <>
              <UsageDebugToggle open={debugOpen} onToggle={() => setDebugOpen((o) => !o)} tone="dark" />
              <div className="w-px h-5 bg-white/10 mx-1" />
            </>
          )}

          {/* Guide button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-white/50 hover:text-white hover:bg-white/10 rounded-xl"
                onClick={() => setGuideOpen(true)}
                aria-label="Open page guide"
              >
                <HelpCircle className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Page guide</TooltipContent>
          </Tooltip>

          <div className="w-px h-5 bg-white/10 mx-1" />

          {/* Exit session button */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                data-guide-id="sp-exit-session"
                className="h-9 w-9 text-white/50 hover:text-red-400 hover:bg-red-500/10 rounded-xl"
                onClick={() => exitSession("left")}
                aria-label="Exit session"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Exit session</TooltipContent>
          </Tooltip>
        </div>

      </div>
      </div>

      <PageGuide
        steps={guideSteps}
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
      />

      {/* Exit overlay — covers tile area + bottom bar; actual disconnect via tile suppression above */}
      {sessionExited && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm rounded-2xl">
          <div className="flex flex-col items-center gap-5 text-center px-8 max-w-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-white/5 ring-1 ring-white/10">
              <LogOut className="h-7 w-7 text-white/60" />
            </div>
            <div className="flex flex-col gap-1.5">
              <p className="text-lg font-semibold text-white">
                {exitReason === "expired" ? tVisit("endedTitle") : "You have exited the session"}
              </p>
              <p className="text-sm text-white/50 leading-relaxed">
                {exitReason === "expired" ? tVisit("endedBody") : "All station connections have been disconnected."}
              </p>
            </div>
            <Button
              onClick={() => {
                setSessionExited(false);
                setExitReason("left");
                setBroadcastToAll(false);
                handleStopAllShares();
                setSelectedStationIds([]);
                setActiveTokenType(null);
                setViewMode("station-select");
              }}
              className="gap-2 bg-white text-black hover:bg-white/90 rounded-xl px-6"
            >
              <Radio className="h-4 w-4" />
              {exitReason === "expired" ? tVisit("joinAgain") : "Reconnect"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}