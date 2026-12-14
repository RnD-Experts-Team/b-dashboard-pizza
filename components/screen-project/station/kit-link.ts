"use client";

/**
 * The station page ↔ the station kit's watchdog on the same PC (shared contract §2):
 *  - `useKitFacts`        reads `GET http://127.0.0.1:47613/facts` every second;
 *  - `useKitPageReport`   tells it how many managers are connected (`POST /page`), every 10 s
 *                         and on every change, so the kit's updater knows when the station is idle.
 *
 * A PC with an older kit has no listener: every request fails at once, nothing is shown and
 * the decisions simply have no kit facts. Nothing here can affect the call: every failure is
 * swallowed and nothing is awaited by the page.
 *
 * Local Network Access: Chrome / Edge ask the user before a public page may reach 127.0.0.1.
 * The kit's installer grants it by policy (LocalNetworkAccessAllowedForUrls). On a PC without
 * that policy (an older kit) a request would pop a permission prompt on a kiosk nobody can
 * click, so nothing is requested unless the browser says the permission is already granted
 * (or the browser has no such permission at all, so no prompt can appear).
 */

import { useEffect, useState } from "react";
import { KIT_FACTS_URL, KIT_PAGE_URL, isFresh, parseKitFacts, type KitFacts } from "@/lib/station-witness/kit-facts";

const FACTS_POLL_MS = 1_000;
/** After this many failures in a row (no listener: an older kit), ask less often. */
const ABSENT_AFTER_FAILURES = 10;
const ABSENT_POLL_MS = 5_000;
/** The listener is on this PC: an answer slower than this is no answer. */
const FACTS_TIMEOUT_MS = 900;
const PAGE_REPORT_MS = 10_000;
const PAGE_TIMEOUT_MS = 3_000;
/** How long a Local Network Access answer is trusted before it is asked again. */
const ACCESS_RECHECK_MS = 60_000;
/** The permission's names, newest first (Chrome split "local-network-access" in two). */
const LOCAL_ACCESS_PERMISSIONS = ["loopback-network", "local-network-access"];

let accessCheckedAt = 0;
let accessAllowed: Promise<boolean> | null = null;

async function queryLocalAccess(): Promise<boolean> {
  const answers = await Promise.all(
    LOCAL_ACCESS_PERMISSIONS.map(async (name) => {
      try {
        const status = await navigator.permissions.query({ name: name as PermissionName });
        return status.state;
      } catch {
        return null; // this browser does not know that permission
      }
    }),
  );
  const known = answers.filter((state): state is PermissionState => state !== null);
  // No such permission at all: this browser never prompts for loopback.
  return known.length === 0 || known.includes("granted");
}

/** May this page reach the kit on loopback without making the browser ask? Cached for a minute. */
function localAccessAllowed(): Promise<boolean> {
  const now = Date.now();
  if (!accessAllowed || now - accessCheckedAt >= ACCESS_RECHECK_MS) {
    accessCheckedAt = now;
    accessAllowed = queryLocalAccess(); // never rejects: every query failure is caught inside
  }
  return accessAllowed;
}

export interface KitFactsReading {
  /** Fresh facts (< 5 s old), or null: "no kit facts". */
  facts: KitFacts | null;
  /** The last facts read, fresh or not (debug). */
  last: KitFacts | null;
  /** When `last` arrived (0: never). */
  receivedAt: number;
  /** Failed requests in a row. */
  failures: number;
}

const NO_FACTS: KitFactsReading = { facts: null, last: null, receivedAt: 0, failures: 0 };

async function fetchFacts(): Promise<KitFacts | null> {
  if (!(await localAccessAllowed())) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FACTS_TIMEOUT_MS);
  try {
    const res = await fetch(KIT_FACTS_URL, { cache: "no-store", signal: controller.signal });
    if (!res.ok) return null;
    return parseKitFacts(await res.json());
  } catch {
    return null; // no listener (older kit), blocked, or a bad answer
  } finally {
    clearTimeout(timer);
  }
}

/** The kit's facts while `enabled`, re-read every second. */
export function useKitFacts(enabled: boolean): KitFactsReading {
  const [reading, setReading] = useState<KitFactsReading>(NO_FACTS);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let last: KitFacts | null = null;
    let receivedAt = 0;
    let failures = 0;

    const poll = async () => {
      const facts = await fetchFacts();
      if (disposed) return;
      const now = Date.now();
      if (facts) {
        last = facts;
        receivedAt = now;
        failures = 0;
      } else {
        failures += 1;
      }
      setReading({ facts: isFresh(last, receivedAt, now) ? last : null, last, receivedAt, failures });
      timer = setTimeout(() => void poll(), failures >= ABSENT_AFTER_FAILURES ? ABSENT_POLL_MS : FACTS_POLL_MS);
    };
    void poll();

    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      setReading(NO_FACTS);
    };
  }, [enabled]);

  return reading;
}

async function postManagers(managers: number): Promise<void> {
  if (!(await localAccessAllowed())) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PAGE_TIMEOUT_MS);
  try {
    await fetch(KIT_PAGE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ managers, at: new Date().toISOString() }),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    /* no listener: an older kit */
  } finally {
    clearTimeout(timer);
  }
}

/** Tells the kit how many managers are connected: now, on every change, and every 10 s. */
export function useKitPageReport(managers: number) {
  useEffect(() => {
    void postManagers(managers);
    const timer = setInterval(() => void postManagers(managers), PAGE_REPORT_MS);
    return () => clearInterval(timer);
  }, [managers]);
}
