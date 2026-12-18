import axios from "axios";
import type {
  CourseDomainCode,
  CourseErrorCode,
  CourseReadinessProblem,
} from "@/types/courses.types";

/**
 * One normalised error for everything a Courses call can end in: the API's own
 * domain errors, Laravel validation, a 404, our BFF's envelope, or the network.
 *
 * Body shapes (docs/COURSES.md §14):
 *   1. Domain      { message, error: { code, ...extra } }       (409 / 422 / 404)
 *   2. Validation  { message, errors: { field: [msg] } }        (422)
 *   3. Not found   { message: "No query results …" }            (404, no code)
 *   4. Proxy       { success: false, error: { code, message } } (401 / 400 / 502 / 503 / 504)
 *
 * UI code branches on `code` only. `message` is the server's own sentence: safe
 * to show to the user, never compared against.
 */
export class CourseError extends Error {
  readonly code: CourseErrorCode;
  readonly status: number | null;
  /** Laravel `errors`, every message per field. */
  readonly validationErrors: Record<string, string[]>;
  /** The raw `error` block: `problems`, `blocking_lesson_id`, `allowed`, `reason`, `missing`, … */
  readonly details: Record<string, unknown>;
  /** Seconds the server asked us to wait (`Retry-After`), when it did. */
  readonly retryAfterSeconds: number | null;
  /** The request got no answer at all (offline, DNS, a refusal without CORS headers). */
  readonly networkFailure: boolean;

  constructor(init: {
    code: CourseErrorCode;
    message: string;
    status?: number | null;
    validationErrors?: Record<string, string[]>;
    details?: Record<string, unknown>;
    retryAfterSeconds?: number | null;
    networkFailure?: boolean;
  }) {
    super(init.message);
    this.name = "CourseError";
    this.code = init.code;
    this.status = init.status ?? null;
    this.validationErrors = init.validationErrors ?? {};
    this.details = init.details ?? {};
    this.retryAfterSeconds = init.retryAfterSeconds ?? null;
    this.networkFailure = init.networkFailure ?? false;
  }

  /** A plain retry can fix it. */
  get retryable(): boolean {
    return (
      this.code === "TIMEOUT" ||
      this.code === "NETWORK" ||
      this.code === "SERVER" ||
      this.code === "AUTH_UNAVAILABLE" ||
      this.code === "RATE_LIMITED"
    );
  }

  /** First message per field, for forms. */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [field, messages] of Object.entries(this.validationErrors)) {
      if (messages[0]) out[field] = messages[0];
    }
    return out;
  }

  /** `COURSE_NOT_READY`: what stops the course being published. */
  get problems(): CourseReadinessProblem[] {
    const raw = this.details.problems;
    return Array.isArray(raw) ? (raw as CourseReadinessProblem[]) : [];
  }

  /** `LESSON_LOCKED`: the lesson to finish first. */
  get blockingLessonId(): number | null {
    return numberOrNull(this.details.blocking_lesson_id);
  }

  /** `QUIZ_INVALID`: which question (0-based) and why. */
  get questionIndex(): number | null {
    return numberOrNull(this.details.question_index);
  }

  get reason(): string | null {
    return typeof this.details.reason === "string" ? this.details.reason : null;
  }

  /** `QUIZ_NO_ATTEMPTS_LEFT`: how many attempts the quiz allows. */
  get allowedAttempts(): number | null {
    return numberOrNull(this.details.allowed);
  }

  /** `LESSON_ORDER_MISMATCH`. */
  get missingLessonIds(): number[] {
    return numberList(this.details.missing);
  }

  get unknownLessonIds(): number[] {
    return numberList(this.details.unknown);
  }

  /** `COURSE_STATUS_TRANSITION`: where the course may go from where it is. */
  get allowedTransitions(): string[] {
    const raw = this.details.allowed;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  }

  /** `VIDEO_UPLOAD_INCOMPLETE`: the chunk indexes that never arrived. */
  get missingChunks(): number[] {
    return numberList(this.details.missing);
  }
}

const DOMAIN_CODES: ReadonlySet<string> = new Set<CourseDomainCode>([
  "COURSE_NOT_PUBLISHED",
  "COURSE_NOT_READY",
  "COURSE_ARCHIVED",
  "COURSE_STATUS_TRANSITION",
  "LESSON_ORDER_MISMATCH",
  "LESSON_LOCKED",
  "LESSON_HAS_PROGRESS",
  "QUIZ_LOCKED",
  "QUIZ_INVALID",
  "QUIZ_NO_ATTEMPTS_LEFT",
  "QUIZ_ALREADY_PASSED",
  "VIDEO_UPLOAD_NOT_FOUND",
  "VIDEO_UPLOAD_INCOMPLETE",
  "VIDEO_UPLOAD_INVALID",
  "VIDEO_UPLOAD_BUSY",
  "ENROLLMENT_NOT_ACTIVE",
]);

export function isCourseDomainCode(value: unknown): value is CourseDomainCode {
  return typeof value === "string" && DOMAIN_CODES.has(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberList(value: unknown): number[] {
  return Array.isArray(value)
    ? value.filter((v): v is number => typeof v === "number" && Number.isFinite(v))
    : [];
}

function toValidationErrors(errors: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!errors || typeof errors !== "object") return out;
  for (const [field, value] of Object.entries(errors as Record<string, unknown>)) {
    const list = Array.isArray(value) ? value : [value];
    const messages = list.filter((m): m is string => typeof m === "string");
    if (messages.length) out[field] = messages;
  }
  return out;
}

/** `Retry-After` as seconds (a number, or an HTTP date). */
export function parseRetryAfter(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const asNumber = Number(value);
  if (Number.isFinite(asNumber) && asNumber >= 0) return asNumber;
  if (typeof value === "string") {
    const when = Date.parse(value);
    if (Number.isFinite(when)) return Math.max(0, Math.ceil((when - Date.now()) / 1000));
  }
  return null;
}

/** Any thrown value → a `CourseError`. Idempotent. */
export function parseCourseError(err: unknown): CourseError {
  if (err instanceof CourseError) return err;

  if (axios.isCancel(err) || (axios.isAxiosError(err) && err.code === "ERR_CANCELED")) {
    return new CourseError({ code: "CANCELLED", message: "Request cancelled." });
  }

  if (!axios.isAxiosError(err)) {
    return new CourseError({
      code: "UNKNOWN",
      message: err instanceof Error ? err.message : "Something went wrong.",
    });
  }

  if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
    return new CourseError({
      code: "TIMEOUT",
      message: "The request timed out. Please try again.",
      networkFailure: !err.response,
    });
  }

  // No answer at all. A 413 refused by nginx usually carries no CORS headers, so
  // the browser reports only this: the upload code treats it like a 413.
  if (!err.response) {
    return new CourseError({
      code: "NETWORK",
      message: err.message,
      networkFailure: true,
    });
  }

  return errorFromHttp(
    err.response.status,
    err.response.data,
    err.response.headers?.["retry-after"],
    err.message,
  );
}

/** An HTTP answer (status + parsed body) → `CourseError`. Shared by axios and fetch callers. */
export function errorFromHttp(
  status: number,
  body: unknown,
  retryAfterHeader: unknown,
  fallbackMessage: string,
): CourseError {
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const block =
    data.error && typeof data.error === "object"
      ? (data.error as Record<string, unknown>)
      : {};
  const rawCode = typeof block.code === "string" ? block.code : null;
  const message =
    (typeof data.message === "string" && data.message) ||
    (typeof block.message === "string" && block.message) ||
    fallbackMessage;
  const retryAfterSeconds = parseRetryAfter(retryAfterHeader);
  const validationErrors = toValidationErrors(data.errors);
  const base = { message, status, details: block, validationErrors, retryAfterSeconds };

  // 1. Domain error: code-keyed, with its extras in `details`.
  if (rawCode && isCourseDomainCode(rawCode)) {
    return new CourseError({ ...base, code: rawCode });
  }

  // 2. Laravel validation.
  if (status === 422 || Object.keys(validationErrors).length > 0) {
    return new CourseError({ ...base, code: "VALIDATION" });
  }

  if (status === 401) return new CourseError({ ...base, code: "NOT_AUTHENTICATED" });
  // 403 comes from pizzasys: the caller lacks the permission. One 403 is different:
  // an EMPLOYEE token was sent, and Toolbox accepts user tokens only (courses are for
  // users). Told apart by its sentence, the only thing that tells them apart.
  if (status === 403) {
    return new CourseError({
      ...base,
      code: /user tokens only/i.test(message) ? "USER_TOKEN_ONLY" : "FORBIDDEN",
    });
  }
  // 404 is "not found" and "not yours" at once. Never say "forbidden".
  if (status === 404) return new CourseError({ ...base, code: "NOT_FOUND" });
  if (status === 413) return new CourseError({ ...base, code: "PAYLOAD_TOO_LARGE" });
  if (status === 429) return new CourseError({ ...base, code: "RATE_LIMITED" });
  if (rawCode === "CONFIG_MISSING") return new CourseError({ ...base, code: "CONFIG_MISSING" });
  if (status === 504 || rawCode === "TIMEOUT") return new CourseError({ ...base, code: "TIMEOUT" });
  // 503 "Auth server unavailable" + Retry-After: 5. pizzasys did not answer, so the
  // user's access is unknown, NOT denied: retry after the wait and never sign out.
  if (status === 503 && /auth server unavailable/i.test(message)) {
    return new CourseError({ ...base, code: "AUTH_UNAVAILABLE" });
  }
  if ((status ?? 0) >= 500 || rawCode === "UPSTREAM_ERROR") {
    return new CourseError({ ...base, code: "SERVER" });
  }

  return new CourseError({ ...base, code: "UNKNOWN" });
}

/**
 * A fetch (not axios) Response that is not ok → `CourseError`, for the few calls
 * that use `fetch` (keepalive on page leave). Reads the JSON body when there is one.
 */
export async function courseErrorFromResponse(res: Response): Promise<CourseError> {
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  return errorFromHttp(res.status, data, res.headers.get("retry-after"), `HTTP ${res.status}`);
}
