/**
 * Station witness — is the station's monitor still there?
 *
 * A page cannot see a pulled cable directly, so this watches what the browser
 * says about the screen the window is on, with the Window Management API
 * (`window.getScreenDetails()`; the kiosk grants it by policy,
 * `WindowManagementAllowedForUrls`). Without that permission it falls back
 * silently to the plain `window.screen` (size only, no label).
 *
 * The first screen ever seen is remembered in localStorage (`station-monitor`).
 * The monitor counts as gone ("no_monitor") when:
 *   - the browser reports no screen at all, or
 *   - the window is now on a screen with a different label, or
 *   - the resolution fell to a fallback size (<= 1024x768) when it was larger.
 *
 * UNVERIFIED on real hardware: what Windows reports with the cable pulled has
 * to be read from the debug overlay on the pilot PC and the rules tuned.
 * Module singleton, never throws.
 */

const STORAGE_KEY = "station-monitor";
/** With no monitor Windows falls back to a small default display; a real one remembered larger than this did not shrink by itself. */
const FALLBACK_MAX_WIDTH = 1024;
const FALLBACK_MAX_HEIGHT = 768;

interface ScreenLike {
  label?: string;
  width: number;
  height: number;
}

interface ScreenDetailsLike extends EventTarget {
  screens: ScreenLike[];
  currentScreen: ScreenLike | null;
}

export interface MonitorSignature {
  label: string | null;
  width: number;
  height: number;
}

export type MonitorApi = "pending" | "granted" | "unavailable";

export interface MonitorReading {
  /** Window Management API: granted, not there / refused, or still being asked. */
  api: MonitorApi;
  /** How many screens the browser sees (null without the API). */
  screens: number | null;
  current: MonitorSignature;
  remembered: MonitorSignature | null;
  noMonitor: boolean;
  /** Which rule says the monitor is gone. */
  why: "no_screens" | "label_changed" | "fallback_resolution" | null;
}

let api: MonitorApi = "pending";
/**
 * Set once a manager chose the station's monitor(s): the kiosk then moves the
 * window between monitors on purpose, so a new monitor label is followed
 * instead of read as "the monitor is gone". The resolution rules still apply.
 */
let followCurrent = false;

export function followCurrentMonitor(on: boolean): void {
  followCurrent = on;
}
let details: ScreenDetailsLike | null = null;
let ready: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* a broken listener never breaks the watch */
    }
  });
}

function currentSignature(): MonitorSignature {
  const screen = details?.currentScreen ?? null;
  if (screen) return { label: screen.label || null, width: screen.width, height: screen.height };
  return { label: null, width: window.screen.width, height: window.screen.height };
}

function loadRemembered(): MonitorSignature | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<MonitorSignature> | null;
    if (!saved || typeof saved.width !== "number" || typeof saved.height !== "number") return null;
    return { label: typeof saved.label === "string" ? saved.label : null, width: saved.width, height: saved.height };
  } catch {
    return null;
  }
}

function remember(signature: MonitorSignature) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(signature));
  } catch {
    /* storage blocked: the monitor is only compared within this page load */
  }
}

/** The first screen seen becomes the reference; its label is added once the API gives one. */
function rememberedFor(current: MonitorSignature): MonitorSignature | null {
  const saved = loadRemembered();
  if (api === "pending" || !(current.width > 0 && current.height > 0)) return saved;
  if (!saved) {
    remember(current);
    return current;
  }
  if (saved.label === null && current.label !== null && saved.width === current.width && saved.height === current.height) {
    remember(current);
    return current;
  }
  if (followCurrent && current.label !== saved.label) {
    const isFallback = current.width <= FALLBACK_MAX_WIDTH && current.height <= FALLBACK_MAX_HEIGHT;
    // A fallback-sized screen keeps the remembered size, so it still reads as "no monitor".
    const next = isFallback ? { ...saved, label: current.label } : current;
    remember(next);
    return next;
  }
  return saved;
}

function verdict(current: MonitorSignature, remembered: MonitorSignature | null): MonitorReading["why"] {
  if (details && details.screens.length === 0) return "no_screens";
  if (!remembered) return null;
  if (details && remembered.label !== null && current.label !== remembered.label) return "label_changed";
  const isFallback = current.width <= FALLBACK_MAX_WIDTH && current.height <= FALLBACK_MAX_HEIGHT;
  const wasLarger = remembered.width > FALLBACK_MAX_WIDTH || remembered.height > FALLBACK_MAX_HEIGHT;
  return isFallback && wasLarger ? "fallback_resolution" : null;
}

/** What is known about the monitor right now (synchronous, safe to poll). */
export function readMonitor(): MonitorReading {
  try {
    const current = currentSignature();
    const remembered = rememberedFor(current);
    const why = verdict(current, remembered);
    return { api, screens: details ? details.screens.length : null, current, remembered, noMonitor: why !== null, why };
  } catch {
    return { api, screens: null, current: { label: null, width: 0, height: 0 }, remembered: null, noMonitor: false, why: null };
  }
}

async function start() {
  try {
    const ask = (window as Window & { getScreenDetails?: () => Promise<ScreenDetailsLike> }).getScreenDetails;
    if (typeof ask !== "function") {
      api = "unavailable";
      return;
    }
    // Rejects without the permission; on the kiosk the policy grants it without a prompt.
    details = await ask.call(window);
    api = "granted";
    details.addEventListener("screenschange", notify);
    details.addEventListener("currentscreenchange", notify);
  } catch {
    api = "unavailable";
  } finally {
    notify();
  }
}

/** Starts the watch once; the promise settles when the API has answered (it may never, if a prompt is left open). */
export function startMonitorWatch(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!ready) {
    ready = start();
    try {
      (window.screen as Screen & Partial<EventTarget>).addEventListener?.("change", notify);
    } catch {
      /* ignore */
    }
  }
  return ready;
}

/** Called whenever the screens change (the caller still polls: not every change has an event). */
export function subscribeMonitor(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
