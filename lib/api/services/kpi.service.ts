import axios, { type AxiosRequestConfig } from "axios";
import { clearKpiCache, readCache, writeCache, writesSoFar, type Remembered } from "@/lib/kpi/cache";
import { KpiError, toKpiError } from "@/lib/kpi/errors";
import {
  savedIds,
  savedWeeks,
  toDispute,
  toDisputePage,
  toPayments,
  toPeople,
  toPeriodKpiResponse,
  toStoreKpiResponse,
  toSuggestions,
} from "@/lib/kpi/normalize";
import type { PeriodRef } from "@/lib/kpi/periods";
import type {
  DecisionInput,
  DisputeInput,
  DisputePage,
  FlexDayInput,
  FlexSuggestion,
  KpiPayment,
  KpiPerson,
  PeriodKpiResponse,
  ScoreDispute,
  StoreKpiResponse,
} from "@/types/kpi.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  KPI service: component → hook → THIS → /api/data/** (BFF) → Data API.     */
/*                                                                            */
/*  Bare axios, never `axiosClient`: its 401 interceptor signs the user out,  */
/*  and a KPI 401 has to reach the page, which offers the sign-in itself.     */
/*  Every store is a store NUMBER ("03795-00001"), every week its Tuesday.    */
/*  Every read is remembered for two minutes (lib/kpi/cache.ts), and a write  */
/*  drops the answers whose numbers may have moved.                           */
/* ────────────────────────────────────────────────────────────────────────── */

const BASE = "/api/data";
/** The first load of a whole period is slow; the proxy itself waits 60 s. */
const READ_TIMEOUT_MS = 70_000;
const WRITE_TIMEOUT_MS = 40_000;
/** Saving a payment works out everyone's KPI first, so it gets as long as reading them. */
const PAYMENT_TIMEOUT_MS = READ_TIMEOUT_MS;
/** Several files of up to 50 MB each over a store's connection. */
const UPLOAD_TIMEOUT_MS = 10 * 60_000;
const TOKEN_KEY = "auth-token";
const TOKEN_TAIL = 24;
const PEOPLE_PATH = `${BASE}/kpi/people`;
/** Names change rarely, and the list is long. */
const PEOPLE_AGE_MS = 10 * 60_000;

function readToken(): string {
  try {
    const raw = typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY);
    const token: unknown = raw ? (JSON.parse(raw) as { state?: { token?: unknown } } | null)?.state?.token : null;
    if (typeof token === "string" && token) return token;
  } catch {
    // Unreadable storage reads as "not signed in".
  }
  throw new KpiError("NOT_AUTHENTICATED");
}

async function request(config: AxiosRequestConfig): Promise<unknown> {
  try {
    const headers = { Authorization: `Bearer ${readToken()}`, Accept: "application/json" };
    const response = await axios.request<unknown>({ timeout: READ_TIMEOUT_MS, ...config, headers });
    return response.data;
  } catch (err) {
    throw toKpiError(err);
  }
}

/** No KPI write changes who exists. */
const allButPeople = (key: string) => !key.endsWith(PEOPLE_PATH);

async function write(config: AxiosRequestConfig, moved: (key: string) => boolean = allButPeople): Promise<unknown> {
  try {
    return await request({ timeout: WRITE_TIMEOUT_MS, ...config });
  } finally {
    // Also after a failure: a write that timed out may still have landed.
    clearKpiCache(moved);
  }
}

const seg = encodeURIComponent;
const periodPath = ({ year, period }: PeriodRef) => `${BASE}/kpi/${year}/${period}`;

/** Cache keys hold the end of the token: another person never reads these entries. */
function cacheKey(path: string): string | null {
  try {
    return `${readToken().slice(-TOKEN_TAIL)}:${path}`;
  } catch {
    return null;
  }
}

function cached<T>(path: string, maxAge?: number): Remembered<T> | null {
  const key = cacheKey(path);
  return key ? readCache<T>(key, Date.now(), maxAge) : null;
}

async function readThrough<T>(path: string, signal: AbortSignal | undefined, read: (raw: unknown) => T): Promise<T> {
  const writes = writesSoFar();
  const value = read(await request({ method: "GET", url: path, signal }));
  const key = cacheKey(path);
  // Something was saved meanwhile: this may be the answer from before it, so it isn't kept.
  if (key && writes === writesSoFar()) writeCache(key, value);
  return value;
}

const storeKpiPath = (store: string, { year, period }: PeriodRef) => `${BASE}/stores/${seg(store)}/kpi/${year}/${period}`;

export interface DisputeQuery {
  pending: boolean;
  page: number;
  perPage: number;
}

const disputesPath = ({ pending, page, perPage }: DisputeQuery) =>
  `${BASE}/score-disputes?page=${page}&per_page=${perPage}${pending ? "&pending=1" : ""}`;

/** What one decision moves: the lists, every period's numbers and that store's own. */
const movedByDecision = (store: string) => (key: string) =>
  key.includes("/score-disputes?") || (/\/kpi\/\d+\/\d+$/.test(key) && (!key.includes("/stores/") || key.includes(`/stores/${seg(store)}/`)));

export const kpiService = {
  /* 1 */
  getStoreKpi: (store: string, ref: PeriodRef, signal?: AbortSignal): Promise<StoreKpiResponse> =>
    readThrough(storeKpiPath(store, ref), signal, toStoreKpiResponse),
  peekStoreKpi: (store: string, ref: PeriodRef): Remembered<StoreKpiResponse> | null => cached(storeKpiPath(store, ref)),

  /* 2 */
  async submitDispute(
    store: string,
    input: DisputeInput,
    options: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
  ): Promise<ScoreDispute> {
    const form = new FormData();
    form.append("week_start", input.week_start);
    form.append("line", input.line);
    form.append("category", input.category);
    form.append("reason", input.reason);
    input.files.forEach((file) => form.append("files[]", file, file.name));
    const data = await write({
      method: "POST",
      url: `${BASE}/stores/${seg(store)}/score-disputes`,
      data: form,
      signal: options.signal,
      timeout: UPLOAD_TIMEOUT_MS,
      onUploadProgress: ({ loaded, total }) => {
        if (total) options.onProgress?.(Math.round((loaded / total) * 100));
      },
    });
    return toDispute(unwrap(data));
  },

  /* 3 */
  getPeriod: (ref: PeriodRef, signal?: AbortSignal): Promise<PeriodKpiResponse> =>
    readThrough(periodPath(ref), signal, toPeriodKpiResponse),
  peekPeriod: (ref: PeriodRef): Remembered<PeriodKpiResponse> | null => cached(periodPath(ref)),

  /* 4 */
  getDisputes: (query: DisputeQuery, signal?: AbortSignal): Promise<DisputePage> =>
    readThrough(disputesPath(query), signal, toDisputePage),
  peekDisputes: (query: DisputeQuery): Remembered<DisputePage> | null => cached(disputesPath(query)),

  /* 5 */
  async decideDispute({ id, store }: Pick<ScoreDispute, "id" | "store">, input: DecisionInput): Promise<ScoreDispute> {
    const url = `${BASE}/score-disputes/${id}/decision`;
    return toDispute(unwrap(await write({ method: "PUT", url, data: input }, movedByDecision(store))));
  },

  /* 6 */
  getFlexSuggestions: (ref: PeriodRef, signal?: AbortSignal): Promise<FlexSuggestion[]> =>
    readThrough(`${periodPath(ref)}/flex-suggestions`, signal, toSuggestions),
  peekFlexSuggestions: (ref: PeriodRef): Remembered<FlexSuggestion[]> | null => cached(`${periodPath(ref)}/flex-suggestions`),

  /* 7 */
  async addFlexDay(input: FlexDayInput): Promise<void> {
    await write({ method: "POST", url: `${BASE}/kpi/flex-days`, data: input });
  },

  /* 8 */
  async removeFlexDay(id: number): Promise<void> {
    await write({ method: "DELETE", url: `${BASE}/kpi/flex-days/${id}` });
  },

  /* 9, 11 and 12 replace the whole list and resolve to the list as it was saved. */

  /* 9 */
  async setWeeks(ref: PeriodRef, weeks: string[]): Promise<string[]> {
    return savedWeeks(unwrap(await write({ method: "PUT", url: `${periodPath(ref)}/weeks`, data: { weeks } })), weeks);
  },

  /* 10: `null` clears it */
  async setStoreOfMonth(ref: PeriodRef, store: string | null): Promise<void> {
    await write({ method: "PUT", url: `${periodPath(ref)}/store-of-month`, data: { store } });
  },

  /* 11 */
  async setDoublers(ref: PeriodRef, userIds: number[]): Promise<number[]> {
    return savedIds(unwrap(await write({ method: "PUT", url: `${periodPath(ref)}/doublers`, data: { user_ids: userIds } })), userIds);
  },

  /* 12: empty = nobody ran it */
  async setStoreManagers(weekStart: string, store: string, userIds: number[]): Promise<number[]> {
    const url = `${BASE}/kpi/weeks/${seg(weekStart)}/stores/${seg(store)}/managers`;
    return savedIds(unwrap(await write({ method: "PUT", url, data: { user_ids: userIds } })), userIds);
  },

  /* 13 */
  getPeople: (signal?: AbortSignal): Promise<KpiPerson[]> => readThrough(PEOPLE_PATH, signal, toPeople),
  peekPeople: (): Remembered<KpiPerson[]> | null => cached(PEOPLE_PATH, PEOPLE_AGE_MS),

  /* 14: no body. A saved version can't be deleted: ask first. */
  async savePayment(ref: PeriodRef): Promise<number | null> {
    const data = (await write({ method: "POST", url: `${periodPath(ref)}/payments`, timeout: PAYMENT_TIMEOUT_MS })) as { version?: unknown } | null;
    const version = Number(data?.version);
    return Number.isInteger(version) && version > 0 ? version : null;
  },

  /* 15 */
  getPayments: (ref: PeriodRef, signal?: AbortSignal): Promise<KpiPayment[]> =>
    readThrough(`${periodPath(ref)}/payments`, signal, toPayments),
  peekPayments: (ref: PeriodRef): Remembered<KpiPayment[]> | null => cached(`${periodPath(ref)}/payments`),
};

/** The guide shows the bare dispute; a `{ data: … }` wrapper is accepted too. */
function unwrap(body: unknown): unknown {
  if (body && typeof body === "object" && "data" in body && !("id" in body)) return (body as { data: unknown }).data;
  return body;
}
