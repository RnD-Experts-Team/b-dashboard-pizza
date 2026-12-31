/**
 * A station PC's Wi-Fi as its kit reports it (kit 2026.12.31.1, kiosk/README.md "Wi-Fi"): `facts.wifi`
 * from the last heartbeat, read for the HQ Stations kit list. Stations on Wi-Fi lose their link for
 * seconds at a time and each drop takes the station out of its call; the drops are what to look at.
 *
 * Pure, so it is unit tested. Run: `npm test`.
 */

/** Drops in the last hour from which the link counts as bad. */
export const WIFI_BAD_DROPS_HOUR = 1;
/** Drops in the last day from which the link counts as bad (Store 20 had 25 on a bad day). */
export const WIFI_BAD_DROPS_DAY = 5;
/** Under this signal (percent) the link is weak whatever the drops. */
export const WIFI_WEAK_SIGNAL = 50;

/** How the link looks, worst first for sorting. */
export const KIT_WIFI_STATES = ["dropping", "weak", "wifi", "wired", "unknown"] as const;
export type KitWifiState = (typeof KIT_WIFI_STATES)[number];

export interface KitWifi {
  state: KitWifiState;
  /** Percent; null where Windows did not say. */
  signal: number | null;
  /** "2.4", "5", "6"; null where Windows did not say. */
  band: string | null;
  drops1h: number | null;
  drops24h: number | null;
  /** Windows may switch the adapter off to save power. */
  powerSave: boolean | null;
  /** The adapter settings were changed by the kit. */
  hardened: boolean;
  adapter: string | null;
}

/** For a kit that sends no Wi-Fi facts (older than 2026.12.31.1) or no facts at all. */
export const UNKNOWN_KIT_WIFI: KitWifi = {
  state: "unknown", signal: null, band: null, drops1h: null, drops24h: null, powerSave: null, hardened: false, adapter: null,
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const numberOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const textOrNull = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/** `facts.wifi` from the kit's last heartbeat; anything missing or unreadable is "unknown". */
export function parseKitWifi(facts: unknown): KitWifi {
  const wifi = isRecord(facts) ? facts.wifi : null;
  if (!isRecord(wifi)) return UNKNOWN_KIT_WIFI;
  const base = {
    signal: numberOrNull(wifi.signal),
    band: textOrNull(wifi.band),
    drops1h: numberOrNull(wifi.drops1h),
    drops24h: numberOrNull(wifi.drops24h),
    powerSave: typeof wifi.powerSave === "boolean" ? wifi.powerSave : null,
    hardened: wifi.hardened === true,
    adapter: textOrNull(wifi.adapter),
  };
  // On a cable (no wireless adapter up, or both): the Wi-Fi is not what carries the call.
  if (wifi.wired === true) return { ...base, state: "wired" };
  if (wifi.wifi !== true) return { ...base, state: "unknown" };
  const dropping = (base.drops1h ?? 0) >= WIFI_BAD_DROPS_HOUR || (base.drops24h ?? 0) >= WIFI_BAD_DROPS_DAY;
  const weak = base.signal !== null && base.signal < WIFI_WEAK_SIGNAL;
  return { ...base, state: dropping ? "dropping" : weak ? "weak" : "wifi" };
}

/** Sort value: higher = more of a problem (dropping first, more drops first); -1 for unknown. */
export function kitWifiSortOf(wifi: KitWifi): number {
  if (wifi.state === "unknown") return -1;
  const rank = KIT_WIFI_STATES.length - 1 - KIT_WIFI_STATES.indexOf(wifi.state);
  const DROPS_CAP = 9_999;
  const RANK_STEP = 10_000;
  return rank * RANK_STEP + Math.min(DROPS_CAP, wifi.drops24h ?? 0);
}
