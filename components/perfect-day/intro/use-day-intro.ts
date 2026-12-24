"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/lib/auth/auth.store";
import { nicknameOf, scoreDay, type Nickname } from "@/lib/perfect-day/nickname";
import type { GroupedTask } from "@/lib/perfect-day/sort";

/** Which stores' opening scene has been seen, by whom, and on which day. Only today's entry is kept. */
const STORAGE_KEY = "perfect-day-intro";
/** How long the list waits for the rest of the day (the cleaning tasks) so the scene can come first. */
const HOLD_MS = 2_500;

interface Seen {
  date: string;
  /** "user|store" */
  visits: string[];
}

function readSeen(date: string): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Seen> | null;
    return parsed?.date === date && Array.isArray(parsed.visits) ? parsed.visits : [];
  } catch {
    return [];
  }
}

function writeSeen(date: string, visit: string): void {
  try {
    const seen: Seen = { date, visits: [...new Set([...readSeen(date), visit])] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seen));
  } catch {
    // Private windows may refuse storage: the scene then plays again next time.
  }
}

/**
 * undecided: the store's day is still loading · playing: the scene covers the panel · landing: the character
 * flies into its badge while the list builds · skipped: due, but a task was opened first or the day was slow · off.
 */
type Phase = "undecided" | "playing" | "landing" | "skipped" | "off";

interface IntroState {
  phase: Phase;
  /** Held from the start, so a refresh of the list cannot change the character halfway. */
  name: Nickname | null;
  store: string | null;
  /** What was open under the scene when it began. */
  view: string | null;
}

interface DayIntroInput {
  enabled: boolean;
  rows: readonly GroupedTask[];
  store: string | null;
  date: string | null;
  isToday: boolean;
  ready: boolean;
  /** What is open instead of the list (a task, a form), or null. */
  view: string | null;
  /** The panel was asked to open on a task that is still loading. */
  opening: boolean;
}

export interface DayIntro {
  phase: Phase;
  name: Nickname | null;
  /** The list waits under the scene. */
  covering: boolean;
  /** The scene is due and the day is almost here: the list keeps its loading look instead of flashing first. */
  holding: boolean;
  play: (name: Nickname) => void;
  land: () => void;
  end: () => void;
  /** Ends at once, whatever it was doing. */
  close: () => void;
}

/**
 * Plays the opening scene the first time a person enters a store each day, by opening the panel or by
 * switching store in it. Decided once per store entered, so it never interrupts work already begun.
 */
export function useDayIntro({ enabled, rows, store, date, isToday, ready, view, opening }: DayIntroInput): DayIntro {
  const user = useAuthStore((s) => String(s.user?.id ?? ""));
  const [state, setState] = useState<IntroState>({ phase: "undecided", name: null, store, view: null });
  const visit = `${user}|${store ?? ""}`;
  const undecided = enabled && state.phase === "undecided";
  const covering = state.phase === "playing";

  if (enabled && state.store !== store) {
    // Another store is another day: whatever was playing ends, and this one is decided afresh.
    setState({ phase: "undecided", name: null, store, view: null });
  } else if (undecided && date !== null) {
    if (!isToday || readSeen(date).includes(visit)) setState({ ...state, phase: "off" });
    else if (view !== null || opening) setState({ ...state, phase: "skipped" });
    else if (ready) {
      const name = nicknameOf(scoreDay(rows));
      setState({ ...state, phase: name ? "playing" : "off", name });
    }
  } else if ((covering || state.phase === "landing") && view !== null && view !== state.view) {
    // Something was opened meanwhile (an alert's "Do it"): it comes first.
    setState({ ...state, phase: "off" });
  }

  const holding = undecided && date !== null;
  useEffect(() => {
    if (!holding) return undefined;
    const id = setTimeout(() => setState((s) => (s.phase === "undecided" ? { ...s, phase: "skipped" } : s)), HOLD_MS);
    return () => clearTimeout(id);
  }, [holding, store]);

  useEffect(() => {
    if (covering && date) writeSeen(date, visit);
  }, [covering, date, visit]);

  const play = useCallback((name: Nickname) => setState({ phase: "playing", name, store, view }), [store, view]);
  const land = useCallback(() => setState((s) => (s.phase === "playing" ? { ...s, phase: "landing" } : s)), []);
  const end = useCallback(() => setState((s) => (s.phase === "landing" ? { ...s, phase: "off" } : s)), []);
  const close = useCallback(() => setState((s) => ({ ...s, phase: "off" })), []);

  return { phase: state.phase, name: state.name, covering, holding, play, land, end, close };
}
