import axios from "axios";
import type {
  AnnouncementReport,
  ReportFilters,
  ReportListKey,
  ReportPage,
  ReportRowByList,
  ReportsOverview,
} from "@/types/announcement.types";
import {
  REPORT_ROW_READERS,
  normalizeReport,
  normalizeReportPage,
  normalizeReportsOverview,
} from "@/lib/announcements/normalize";

/**
 * Admin reports (Notifications service, admin only). Two endpoints: the
 * overview of every post, and one post's report — whole (every list on page 1),
 * one list's page (`list` + `page`), or one list as CSV.
 *
 * Bare axios, never `axiosClient` (its 401 interceptor logs the user out).
 * Every method throws the raw axios error; callers use `parseAnnouncementError`.
 */

function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.state?.token ?? null;
  } catch {
    return null;
  }
}

function buildHeaders() {
  const token = getToken();
  if (!token) throw new Error("Not logged in.");
  return { Authorization: `Bearer ${token}`, Accept: "application/json" };
}

const REQUEST_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 125_000;
/** Rows per report table (the server allows up to 100). */
export const REPORT_PAGE_SIZE = 20;

/** Only the filters that are set (empty strings are left out). */
function filterParams(filters: ReportFilters): Record<string, string> {
  const out: Record<string, string> = {};
  if (filters.from) out.from = filters.from;
  if (filters.to) out.to = filters.to;
  if (filters.store_id) out.store_id = filters.store_id;
  return out;
}

const FILENAME_RE = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i;

function filenameFrom(disposition: string | undefined, fallback: string): string {
  const m = disposition?.match(FILENAME_RE);
  if (!m) return fallback;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** Saves a Blob through a temporary object URL (the bearer rules out a plain link). */
function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a moment to start the download before the URL goes.
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** A blob-typed request fails with a Blob body; read it back as JSON so the error parser sees it. */
async function withJsonBody(err: unknown): Promise<unknown> {
  if (!axios.isAxiosError(err) || !(err.response?.data instanceof Blob)) return err;
  try {
    const parsed: unknown = JSON.parse(await err.response.data.text());
    return Object.assign(err, { response: { ...err.response, data: parsed } });
  } catch {
    return err;
  }
}

export const announcementReportsService = {
  /** GET /api/announcements/reports/overview */
  async getOverview(filters: ReportFilters = {}, signal?: AbortSignal): Promise<ReportsOverview> {
    const { data } = await axios.get<unknown>("/api/announcements/reports/overview", {
      headers: buildHeaders(),
      params: filterParams(filters),
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeReportsOverview(data);
  },

  /** The whole report for the page: summary + every list, page 1. GET /api/announcements/reports/:id */
  async getReport(
    id: number,
    filters: ReportFilters = {},
    signal?: AbortSignal,
  ): Promise<AnnouncementReport> {
    const { data } = await axios.get<unknown>(`/api/announcements/reports/${id}`, {
      headers: buildHeaders(),
      params: { ...filterParams(filters), per_page: REPORT_PAGE_SIZE },
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeReport(data);
  },

  /** One page of one list. GET /api/announcements/reports/:id?list=&page= */
  async getReportList<K extends ReportListKey>(
    id: number,
    list: K,
    page: number,
    filters: ReportFilters = {},
    { optionId }: { optionId?: number | null } = {},
    signal?: AbortSignal,
  ): Promise<ReportPage<ReportRowByList[K]>> {
    const { data } = await axios.get<unknown>(`/api/announcements/reports/${id}`, {
      headers: buildHeaders(),
      params: {
        ...filterParams(filters),
        list,
        page,
        per_page: REPORT_PAGE_SIZE,
        ...(list === "voters" && optionId ? { option_id: optionId } : {}),
      },
      timeout: REQUEST_TIMEOUT_MS,
      signal,
    });
    return normalizeReportPage(data, REPORT_ROW_READERS[list] as (raw: unknown) => ReportRowByList[K]);
  },

  /** Every row of one list as a CSV file, saved with the server's file name. */
  async downloadCsv(
    id: number,
    list: ReportListKey,
    filters: ReportFilters = {},
    { optionId }: { optionId?: number | null } = {},
  ): Promise<void> {
    try {
      const res = await axios.get<Blob>(`/api/announcements/reports/${id}`, {
        headers: { ...buildHeaders(), Accept: "text/csv, application/json" },
        params: {
          ...filterParams(filters),
          format: "csv",
          list,
          ...(list === "voters" && optionId ? { option_id: optionId } : {}),
        },
        responseType: "blob",
        timeout: DOWNLOAD_TIMEOUT_MS,
      });
      const disposition = res.headers["content-disposition"] as string | undefined;
      saveBlob(res.data, filenameFrom(disposition, `announcement-${id}-${list}.csv`));
    } catch (err) {
      throw await withJsonBody(err);
    }
  },
};
