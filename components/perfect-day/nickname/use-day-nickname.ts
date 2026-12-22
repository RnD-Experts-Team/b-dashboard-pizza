"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { isStepUp, nicknameOf, scoreDay, type DayScore, type Nickname } from "@/lib/perfect-day/nickname";
import type { GroupedTask } from "@/lib/perfect-day/sort";

/** One entry: the last nickname this browser showed, and for which store and day. */
const STORAGE_KEY = "perfect-day-nickname";
type Shown = Record<string, { date: string; name: Nickname }>;

function readShown(): Shown {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return parsed !== null && typeof parsed === "object" ? (parsed as Shown) : {};
  } catch {
    return {};
  }
}

function writeShown(store: string, date: string, name: Nickname): void {
  try {
    // Yesterday's entries go as today's come in, so it never grows past one per store.
    const today = Object.entries(readShown()).filter(([, entry]) => entry?.date === date);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...Object.fromEntries(today), [store]: { date, name } }));
  } catch {
    // Private windows may refuse storage: the reveal then shows again next time.
  }
}

interface DayNicknameInput {
  rows: readonly GroupedTask[];
  store: string | null;
  date: string | null;
  isToday: boolean;
  /** Everything that counts has loaded; a half-loaded day would show the wrong name first. */
  ready: boolean;
  /** A task is open: a worse name waits until it is closed. */
  busy: boolean;
}

export interface DayNickname {
  name: Nickname | null;
  score: DayScore;
  /** The name now shown in front of the user, or null. */
  revealed: Nickname | null;
  reveal: () => void;
  dismiss: () => void;
}

/**
 * The day's nickname, and when to show it in front of the user: the first time they open the
 * store's day, and each time the name changes. Only for today; an old day just wears its badge.
 */
export function useDayNickname({ rows, store, date, isToday, ready, busy }: DayNicknameInput): DayNickname {
  const score = useMemo(() => scoreDay(rows), [rows]);
  const current = ready ? nicknameOf(score) : null;
  // An old day is over: it is not warming up.
  const name = current === "warmingUp" && !isToday ? null : current;
  const [revealed, setRevealed] = useState<{ store: string; name: Nickname } | null>(null);

  useEffect(() => {
    if (!name || !store || !date || !isToday) return undefined;
    // A frame later, so two boards on screen (page and floating panel) do not both show it.
    const frame = requestAnimationFrame(() => {
      const last = readShown()[store];
      const previous = last?.date === date ? last.name : null;
      if (previous === name || (busy && !isStepUp(previous, name)) || (busy && previous === null)) return;
      writeShown(store, date, name);
      setRevealed({ store, name });
    });
    return () => cancelAnimationFrame(frame);
  }, [name, store, date, isToday, busy]);

  const reveal = useCallback(() => {
    if (name && store) setRevealed({ store, name });
  }, [name, store]);
  const dismiss = useCallback(() => setRevealed(null), []);

  return { name, score, revealed: revealed && revealed.store === store ? revealed.name : null, reveal, dismiss };
}
