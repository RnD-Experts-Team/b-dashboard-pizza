import axios, { type AxiosRequestConfig } from "axios";
import { CourseError, parseCourseError } from "./errors";

/**
 * The one HTTP seam the four Courses services share.
 *
 * Bare `axios` against our own BFF (`/api/toolbox/*`), never `axiosClient`: its
 * 401 interceptor wipes the token and redirects to login, and a Courses 401 must
 * instead be a typed `NOT_AUTHENTICATED` the page can explain (the unsent video
 * progress is kept, nothing is lost).
 */

export const COURSES_BASE = "/api/toolbox";
export const REQUEST_TIMEOUT_MS = 30_000;
/** A multipart create/update with a cover image. */
export const COVER_UPLOAD_TIMEOUT_MS = 120_000;

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem("auth-token");
  if (!raw) return null;
  try {
    return JSON.parse(raw)?.state?.token ?? null;
  } catch {
    return null;
  }
}

/** `Authorization` + `Accept`. Throws a typed error when nobody is signed in. */
export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getToken();
  if (!token) {
    throw new CourseError({
      code: "NOT_AUTHENTICATED",
      message: "You must be signed in.",
    });
  }
  return { Authorization: `Bearer ${token}`, Accept: "application/json", ...extra };
}

/** A `responseType: "blob"` error body is a Blob: read it back as the JSON error envelope. */
async function withJsonBody(err: unknown): Promise<unknown> {
  if (
    axios.isAxiosError(err) &&
    err.response &&
    typeof Blob !== "undefined" &&
    err.response.data instanceof Blob
  ) {
    try {
      err.response.data = JSON.parse(await err.response.data.text());
    } catch {
      err.response.data = {};
    }
  }
  return err;
}

/** Run a request and return the response body; every failure is a `CourseError`. */
export async function request<T>(config: AxiosRequestConfig): Promise<T> {
  try {
    const res = await axios.request<T>({
      timeout: REQUEST_TIMEOUT_MS,
      ...config,
      headers: authHeaders(config.headers as Record<string, string> | undefined),
    });
    return res.data;
  } catch (err) {
    throw parseCourseError(await withJsonBody(err));
  }
}

/** Like `request`, but also gives back the headers (the export reads `Content-Disposition`). */
export async function requestWithHeaders<T>(
  config: AxiosRequestConfig,
): Promise<{ data: T; headers: Record<string, string> }> {
  try {
    const res = await axios.request<T>({
      timeout: REQUEST_TIMEOUT_MS,
      ...config,
      headers: authHeaders(config.headers as Record<string, string> | undefined),
    });
    return { data: res.data, headers: res.headers as Record<string, string> };
  } catch (err) {
    throw parseCourseError(await withJsonBody(err));
  }
}

/** The API wraps every success in `{ data: … }` except the course list (a bare paginator). */
export function unwrap<T>(body: { data: T } | null | undefined): T {
  if (!body || typeof body !== "object" || !("data" in body)) {
    throw new CourseError({
      code: "UNKNOWN",
      message: "The server sent an unexpected answer.",
    });
  }
  return body.data;
}

/** Drops `undefined` / empty-string values so a query string only carries what is set. */
export function cleanParams<T extends object>(params: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    out[key] = value;
  }
  return out as Partial<T>;
}

/** An id that goes into a URL path. */
export function seg(value: string | number): string {
  return encodeURIComponent(String(value));
}
