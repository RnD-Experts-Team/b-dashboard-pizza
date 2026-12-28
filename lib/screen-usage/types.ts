/**
 * Screen Project usage monitoring — shapes shared by the recorder (manager's
 * browser → ScreensPizza) and the monitoring report (ScreensPizza → HQ).
 *
 * One segment = one continuous state. A state change closes the segment and
 * opens a new one; talking is a counter on mic/talk_all segments.
 */

/**
 * session / main / camera / mic / talk_all are the measurements. The last three are
 * anti-cheat FLAGS recorded next to them (docs/SCREEN-PROJECT.md §17): they never add
 * to present or talking time.
 *   tab       the Screen Project browser tab is hidden while connected (state `hidden`)
 *   device    the camera looks like a virtual camera (state `virtual`)
 *   liveness  a face is detected but has not moved at all, like a photo (state `static`)
 */
/** share: sharing to the station (state screen | audio | link). control: a remote change to the station, a moment. */
/** speak: the manager's own LiveKit speaking detection at one station (the strict talking rule). */
export type UsageKind = "session" | "main" | "camera" | "mic" | "talk_all" | "tab" | "device" | "liveness" | "share" | "control" | "speak";

/**
 * camera: visible (face) | no_face | covered | unverified (on and uncovered, but the face
 * check could not run: never present) — mic/talk_all: open | dead — tab: hidden —
 * device: virtual — liveness: static — session/main: null
 */
export type UsageState =
  | "visible"
  | "no_face"
  | "covered"
  | "unverified"
  | "open"
  | "dead"
  | "hidden"
  | "virtual"
  | "static"
  | "screen"
  | "audio"
  | "link"
  | null;

/** What a `control` row records (ScreenControlEvent::ACTIONS on the backend). */
export type ControlAction =
  | "station_mic"
  | "station_camera"
  | "camera_device"
  | "mic_device"
  | "speaker_device"
  | "voice_volume"
  | "media_volume"
  | "fullscreen"
  | "monitor"
  | "share_start"
  | "share_stop";

export type UsageSurface = "page" | "pip";

/**
 * What a station reported while a manager was connected to it (surface `station`), saved
 * under that manager: connected to them, page shown / hidden, speaker heard / silent.
 */
/** st_talk (state `speaking`) / st_video (state `receiving`): what reached the station from the manager (contract §5). */
export type StationUsageKind = "st_online" | "st_display" | "st_audio" | "st_camera" | "st_mic" | "st_talk" | "st_video" | "st_hear";

/** What the browser sends. `room` is the station's LiveKit room (null for talk_all). */
export interface UsageSegmentReport {
  id: string;
  room: string | null;
  kind: UsageKind;
  state: UsageState;
  surface: UsageSurface;
  started_at: string;
  ended_at: string;
  talking_seconds: number;
  end_reason: string | null;
  /** kind `control` only. */
  action?: ControlAction;
  value?: string | null;
}

/* ── The report (GET /usage/report) — every duration in SECONDS ──────────── */

/**
 * What the watched station witnessed, and the manager-side flags (§17). Optional on the
 * wire: days stored before 2026-12-02 and an older ScreensPizza lack them. Read them
 * through `lib/screen-usage/witness.ts`, which treats a missing number as 0.
 */
export interface UsageWitnessFields {
  /** Present while the watched station's page was really shown / was hidden or covered by another window. */
  present_delivered?: number;
  present_blocked?: number;
  /** Present on the manager's side, but no station reported them connected (two-way verification): not counted. */
  present_unconfirmed?: number;
  /** Talking no station reported hearing them connected for: not counted. */
  talking_unconfirmed?: number;
  /** Present while every station showing them had its camera or mic switched off from the dashboard: not counted. */
  present_controls_off?: number;
  /** Time sharing a screen, audio or a link to a station. */
  sharing?: number;
  /** Talking while the station's speaker was verified audible / verified silent. */
  talking_heard?: number;
  talking_unheard?: number;
  /** Camera on and uncovered, but the face check could not run. Never present. */
  unverified?: number;
  /** Present while the Screen Project browser tab was hidden. */
  present_tab_hidden?: number;
  /** Camera on with a virtual-camera label. */
  virtual_cam?: number;
  /** A face that did not move at all for 3 minutes or more. */
  static_face?: number;
}

export interface UsageUserRow extends UsageWitnessFields {
  user_id: number;
  name: string;
  /** Store numbers the manager was seen in. */
  stores: string[];
  on_screen: number;
  present: number;
  away: number;
  no_face: number;
  covered: number;
  camera_off: number;
  mic_open: number;
  talking: number;
  silent: number;
  dead_mic: number;
  talk_all: number;
  talk_all_talking: number;
  pip: number;
  /** Separate stretches on Screen Project. */
  visits: number;
  /** Sessions cut because another login used the same store's identity. */
  kicks: number;
  last_seen: string;
  favorite: { station_id: number; name: string; store: string | null; seconds: number } | null;
}

export interface UsageStoreRow {
  store: string;
  managers: number;
  on_screen: number;
  present: number;
  talking: number;
  kicks: number;
}

export interface UsageScreenRow {
  station_id: number;
  name: string;
  store: string | null;
  /** Time in the big main tile (all managers). */
  main: number;
  mic: number;
  camera: number;
  managers: number;
  /** Managers' time while this screen was in their main tile: connected, a face on camera, talking. */
  connected: number;
  present: number;
  talking: number;
  /**
   * The station's own witness seconds in the range (§17): connected to its room, its page
   * really shown / hidden, its speaker verified audible / silent, its own camera covered.
   * Missing on days stored before the station witness existed.
   */
  online?: number;
  shown?: number;
  hidden?: number;
  heard?: number;
  silent?: number;
  covered?: number;
  /** The station's camera / microphone was unplugged (the mic: unplugged or dead). */
  camera_missing?: number;
  mic_missing?: number;
  /** Switched off from the dashboard by a manager (who: the control log). */
  camera_switched_off?: number;
  mic_switched_off?: number;
  /** The station was online but its page check / speaker check gave no verdict: in neither shown nor hidden, heard nor silent. */
  unchecked_display?: number;
  unchecked_audio?: number;
  /** When the station link was bound to its device (null or missing: no device bound). */
  device_bound_at?: string | null;
  /** Joins refused because another device tried the station's link. */
  rejected_joins?: number;
  last_rejected_at?: string | null;
}

export interface UsageDayRow {
  /** Local day "YYYY-MM-DD" in the viewer's time zone. */
  date: string;
  on_screen: number;
  present: number;
  talking: number;
  managers: number;
}

export interface UsageReport {
  range: { from: string; to: string; tz: string };
  totals: UsageWitnessFields & {
    managers: number;
    on_screen: number;
    present: number;
    away: number;
    no_face: number;
    covered: number;
    mic_open: number;
    talking: number;
    dead_mic: number;
    talk_all: number;
    pip: number;
    visits: number;
    kicks: number;
    screens: number;
    screens_watched: number;
  };
  users: UsageUserRow[];
  stores: UsageStoreRow[];
  screens: UsageScreenRow[];
  days: UsageDayRow[];
  /** [weekday 0=Mon..6=Sun][hour 0..23] → seconds, viewer's clock. */
  hours: { present: number[][]; away: number[][] };
  camera: { present: number; no_face: number; covered: number; off: number; unverified?: number; blocked?: number };
  mic: { talking: number; silent: number; dead: number; off: number };
  /** Everyone seen in these stores and dates — the manager filter's options. */
  managers: { user_id: number; name: string }[];
}

export interface UsageReportParams {
  /** Store NUMBERS. */
  stores: string[];
  from: string;
  to: string;
  tz: string;
  users?: number[];
}

/* ── One manager's day (GET /usage/timeline) ─────────────────────────────── */

export interface UsageTimelineSegment {
  id: string;
  store: string | null;
  station: string | null;
  kind: UsageKind;
  state: UsageState;
  surface: UsageSurface;
  started_at: string;
  ended_at: string;
  talking_seconds: number;
  end_reason: string | null;
}

/** One remote change the manager made to a station (the control log). */
export interface UsageControlEvent {
  id: string;
  store: string | null;
  station: string | null;
  action: ControlAction;
  value: string | null;
  at: string;
}

/** The manager's day: their segments and their control log. */
export interface UsageTimeline {
  segments: UsageTimelineSegment[];
  /** Missing from a ScreensPizza that predates the control log. */
  controls?: UsageControlEvent[];
}

/* ── Boots on the Ground (GET /usage/boots-on-the-ground) — the store dashboards' slice ─ */

/** Connected / present (a face on camera) / talking, in SECONDS. */
export interface BootsTimes {
  connected: number;
  present: number;
  talking: number;
  /** Present time not counted: every watched station had its camera or mic switched off from the dashboard. Missing from an older ScreensPizza. */
  controls_off?: number;
  /** Time sharing a screen, audio or a link to a station. Missing from an older ScreensPizza. */
  sharing?: number;
}

export interface BootsManager extends BootsTimes {
  user_id: number;
  name: string;
  /** Store numbers the manager was seen in. */
  stores: string[];
  /** Their time per station in their main tile; stations they never watched are left out. */
  stations: (BootsTimes & { station_id: number })[];
}

export interface BootsOnTheGround {
  range: { from: string; to: string; tz: string };
  totals: BootsTimes;
  managers: BootsManager[];
  /** Every standard station of the stores, watched or not. */
  stations: { station_id: number; name: string; store: string | null }[];
}

/* ── The signed-in person's own segments (GET /usage/mine) — the live "Today" view ── */

export interface MyUsageSegment {
  id: string;
  /** The station the segment belongs to; null for talk_all. Missing from an older ScreensPizza. */
  station_id?: number | null;
  /** The person's own kinds, and (surface `station`) what a station reported about them. */
  kind: UsageKind | StationUsageKind;
  state: UsageState | "shown" | "heard" | "silent" | "ok" | "missing" | (string & {});
  surface: UsageSurface | "station";
  started_at: string;
  ended_at: string;
  talking_seconds: number;
}

/** Seconds per measure, computed by ScreenUsageReport itself for this person over [since, until). */
export interface SettledTotals {
  connected: number;
  present: number;
  talking: number;
  present_blocked: number;
  talking_unheard: number;
  present_controls_off: number;
}

/**
 * The part of the current shift that is final (contract 2 §C): what the report will say for
 * [since, until), and will keep saying. Time after `until` is still being checked.
 */
export interface SettledUsage {
  /** Start of the current shift, ms (the report's shift rules); null when not on a shift. */
  since: number | null;
  /** Everything before this (ms, server clock) is final. */
  until: number;
  totals: SettledTotals;
}

export interface MyUsage {
  /** Server clock in ms when the answer was built — lines this browser's unsent segments up with the saved ones. */
  now: number;
  /**
   * The settled totals of the current shift; null when the person has no shift. Missing
   * (undefined) from an older ScreensPizza: the page then shows its own live count, as an estimate.
   */
  settled?: SettledUsage | null;
  /** From this moment (ms) only station-confirmed time counts; null: never. Missing from an older ScreensPizza. */
  verify_from?: number | null;
  /** From this moment (ms) the fact-based rules count (shared contract §7); null: never. Missing from an older ScreensPizza. */
  facts_from?: number | null;
  /**
   * Optional (not sent yet): station_id → [start, end) ms of the days that station reported facts,
   * from any manager's rows (ScreenUsageReport::reportingDays). Without it the browser reads them
   * from this person's own st_talk / st_video rows.
   */
  reporting_days?: Record<string, [number, number][]>;
  /** From this moment (ms) the strict rules count (ScreenUsageReport::strictFrom()); null: never. */
  strict_from?: number | null;
  /** station_id → [start, end) ms of the days that station sent st_hear (ScreenUsageReport::hearDays). */
  hear_days?: Record<string, [number, number][]>;
  /** [first `speak` of the work day, day end) ms for this person (ScreenUsageReport::speakDays). */
  speak_days?: [number, number][];
  /** The report's shift rules: a new shift after this long without being connected, none longer than max. */
  shift_gap_seconds?: number;
  shift_max_seconds?: number;
  /** station_id → LiveKit room name, for the stations in `segments`. */
  rooms?: Record<string, string>;
  segments: MyUsageSegment[];
}

/* ── Station kits (GET /kiosk/stations, HQ only) — shared contract §4 ── */

export type KioskUpdaterState = "ok" | "applying" | "rolled_back" | "verify_failed" | "error";

/** One station and the state of the station kit on its PC. */
export interface KioskStationRow {
  /** Store number. */
  store: string;
  station_id: number;
  name: string;
  type: "standard" | "drive_through" | (string & {});
  /** The secret link was opened by a device. */
  linked: boolean;
  /** The kit version from the last heartbeat; null: never reported (an older kit, or none). */
  kit: string | null;
  kit_current: boolean;
  last_seen: string | null;
  /** Seen less than 3 minutes ago. */
  online: boolean;
  /** The kit's last `/facts` (KitFacts in lib/station-witness/kit-facts.ts), as sent. */
  facts: unknown;
  updater: { state: KioskUpdaterState | (string & {}); note?: string | null } | null;
}

export interface KioskStations {
  stations: KioskStationRow[];
  /** The newest released kit version. */
  current_version: string | null;
}

/* ── Suspected playback (lib/screen-usage/playback.ts) ─────────────────── */

/** What the manager's page reports for one flag. */
export interface PlaybackFlagReport {
  /** Made by the page (ULID): a re-send updates the same flag. */
  id: string;
  /** The station's room; null for Talk to All. */
  room: string | null;
  started_at: string;
  ended_at: string;
  /** Share of the stretch that was quiet, in thousandths. */
  quiet_permille: number;
  /** This browser's clock when it was sent. */
  sent_at: string;
  clock_offset_ms?: number;
}

/** One flag in the monitoring report (GET /usage/playback). */
export interface PlaybackFlag {
  id: string;
  store: string | null;
  station: string | null;
  user_id: number;
  user_name: string | null;
  started_at: string;
  ended_at: string;
  seconds: number;
  quiet_permille: number;
  has_clip: boolean;
}

export interface PlaybackFlags {
  flags: PlaybackFlag[];
  /** How many days a clip is kept; null from a server that does not say. */
  clip_days: number | null;
}
