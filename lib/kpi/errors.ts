import axios from "axios";

/**
 * One error for everything a KPI call can end in. The screens branch on `code`;
 * `serverMessage` is the backend's own sentence, shown as it came because it says
 * what is actually wrong ("This line is already disputed for that week.").
 */
export type KpiErrorCode =
  | "NOT_AUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "RATE_LIMITED"
  /** 503: Hiring or Screens isn't answering. Never shown as 0. */
  | "UNAVAILABLE"
  | "TOO_LARGE"
  | "TIMEOUT"
  | "NETWORK"
  | "SERVER"
  | "CANCELLED"
  | "UNKNOWN";

const RETRYABLE: readonly KpiErrorCode[] = ["RATE_LIMITED", "UNAVAILABLE", "TIMEOUT", "NETWORK", "SERVER", "UNKNOWN"];

const MAY_HAVE_LANDED: readonly KpiErrorCode[] = ["TIMEOUT", "NETWORK", "SERVER", "UNKNOWN"];

export class KpiError extends Error {
  readonly code: KpiErrorCode;
  readonly status: number | null;
  readonly serverMessage: string | null;
  /** Laravel's `errors`: field → messages. */
  readonly fields: Record<string, string[]>;
  readonly retryAfterSeconds: number | null;

  constructor(
    code: KpiErrorCode,
    extra: {
      status?: number | null;
      serverMessage?: string | null;
      fields?: Record<string, string[]>;
      retryAfterSeconds?: number | null;
    } = {},
  ) {
    super(extra.serverMessage || code);
    this.name = "KpiError";
    this.code = code;
    this.status = extra.status ?? null;
    this.serverMessage = extra.serverMessage?.trim() || null;
    this.fields = extra.fields ?? {};
    this.retryAfterSeconds = extra.retryAfterSeconds ?? null;
  }

  /** Trying the same thing again can work. */
  get retryable(): boolean {
    return RETRYABLE.includes(this.code);
  }

  /** A save that ended like this may still have reached the server and been done. */
  get mayHaveLanded(): boolean {
    return MAY_HAVE_LANDED.includes(this.code);
  }

  /** The message for a field; `files` also answers for `files.0`, `files.1`, … */
  fieldMessage(...names: string[]): string | null {
    for (const [field, messages] of Object.entries(this.fields)) {
      if (names.some((name) => field === name || field.startsWith(`${name}.`)) && messages[0]) return messages[0];
    }
    return null;
  }

  /** What no field on screen can show: the rest of the 422, or the message itself. */
  messageOutside(...shown: string[]): string | null {
    const rest = Object.entries(this.fields).filter(
      ([field]) => !shown.some((name) => field === name || field.startsWith(`${name}.`)),
    );
    if (rest.length > 0) return rest[0][1][0] ?? this.serverMessage;
    return Object.keys(this.fields).length > 0 ? null : this.serverMessage;
  }
}

const CODE_BY_STATUS: Record<number, KpiErrorCode> = {
  401: "NOT_AUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "VALIDATION",
  413: "TOO_LARGE",
  422: "VALIDATION",
  429: "RATE_LIMITED",
  503: "UNAVAILABLE",
  504: "TIMEOUT",
};

function toFields(value: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [field, raw] of Object.entries(value as Record<string, unknown>)) {
    const messages = (Array.isArray(raw) ? raw : [raw]).filter((m): m is string => typeof m === "string" && m.length > 0);
    if (messages.length > 0) out[field] = messages;
  }
  return out;
}

function toSeconds(value: unknown): number | null {
  const seconds = Number(value);
  return value !== null && value !== undefined && value !== "" && Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null;
}

/** An HTTP answer → `KpiError`. Reads our BFF's envelope and a bare Laravel body alike. */
export function kpiErrorFromHttp(status: number, body: unknown, retryAfter?: unknown): KpiError {
  const data = (body && typeof body === "object" ? body : {}) as {
    message?: unknown;
    errors?: unknown;
    error?: { code?: unknown; message?: unknown; details?: { errors?: unknown } };
  };
  const envelope = data.error && typeof data.error === "object" ? data.error : {};
  const said = typeof envelope.message === "string" ? envelope.message : typeof data.message === "string" ? data.message : null;
  // The proxy could not reach the Data API at all: not the same as Hiring being down.
  const unreachable = envelope.code === "NETWORK_ERROR";
  const code = unreachable ? "NETWORK" : (CODE_BY_STATUS[status] ?? (status >= 500 ? "SERVER" : "UNKNOWN"));
  return new KpiError(code, {
    status,
    serverMessage: unreachable ? null : said,
    fields: toFields(envelope.details?.errors ?? data.errors),
    retryAfterSeconds: toSeconds(retryAfter),
  });
}

/** Any thrown value → a `KpiError`. */
export function toKpiError(err: unknown): KpiError {
  if (err instanceof KpiError) return err;
  if (axios.isCancel(err)) return new KpiError("CANCELLED");
  if (!axios.isAxiosError(err)) return new KpiError("UNKNOWN");
  if (err.code === "ERR_CANCELED") return new KpiError("CANCELLED");
  if (err.response) return kpiErrorFromHttp(err.response.status, err.response.data, err.response.headers?.["retry-after"]);
  if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") return new KpiError("TIMEOUT");
  return new KpiError("NETWORK");
}
