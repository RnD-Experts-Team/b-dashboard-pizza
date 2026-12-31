/* ────────────────────────────────────────────────────────────────────────── */
/*  Maintenance — the technician's trip page (public, no login, §3)       */
/*                                                                            */
/*  Everything goes to /api/public/maintenance-trips/{token}/… with NO       */
/*  Authorization header — the token in the link is the credential.          */
/*  Upstream answers 404 for an unknown token and 410 for an expired/closed  */
/*  one; both surface as a MaintenanceTicketsError (codes NOT_FOUND / GONE), */
/*  which portalErrorKind() turns into what the page shows.                  */
/*                                                                            */
/*  Every call returns the refreshed public trip (state included).           */
/*                                                                            */
/*  A technician with an account does the same signed in: the trip is then   */
/*  named by its id, under /api/maintenance-tickets/my/trips/{id}/…          */
/* ────────────────────────────────────────────────────────────────────────── */

import { MaintenanceTicketsError } from "@/lib/api/maintenance-error";
import { http, PUBLIC_TRIPS_API, seg, type RequestOptions } from "@/lib/api/maintenance-system/http";
import type {
  ArrivePayload,
  ClockInPayload,
  ClockOutPayload,
  IdName,
  MyTrips,
  PublicAddStopPayload,
  PublicEventPayload,
  PublicIssueDonePayload,
  PublicNotDonePayload,
  PublicNotePayload,
  PublicPurchasePayload,
  PublicTrip,
  TripPortalErrorKind,
} from "@/types/maintenance-system";

const PUBLIC: Pick<RequestOptions, "auth" | "base"> = { auth: false, base: PUBLIC_TRIPS_API };

/** Which trip: the token of a link, or the id of one of his own trips when he is signed in. */
export type TripRef = string | number;

const own = (ref: TripRef) => typeof ref === "number";
const root = (ref: TripRef) => (own(ref) ? `/my/trips/${seg(ref)}` : `/${seg(ref)}`);
const access = (ref: TripRef) => (own(ref) ? {} : PUBLIC);
const stopPath = (stopId: number) => `/stops/${seg(stopId)}`;
const stopIssuePath = (stopId: number, ticketIssueId: number) =>
  `${stopPath(stopId)}/issues/${seg(ticketIssueId)}`;

const post = (ref: TripRef, path: string, body: object = {}) => http.post<PublicTrip>(`${root(ref)}${path}`, body, access(ref));

/** What the page should show for a failure. */
export function portalErrorKind(err: unknown): TripPortalErrorKind {
  if (!(err instanceof MaintenanceTicketsError)) return "server";
  const byCode: Partial<Record<MaintenanceTicketsError["code"], TripPortalErrorKind>> = {
    GONE: "expired",
    NOT_FOUND: "not_found",
    NETWORK_ERROR: "network",
    TIMEOUT: "network",
    VALIDATION_ERROR: "validation",
    RATE_LIMITED: "rate_limited",
  };
  return byCode[err.code] ?? "server";
}

export const tripPortalService = {
  /** The signed-in technician's trips: open ones soonest first, closed ones latest first. */
  async listMine(status: "open" | "closed", perPage: number, signal?: AbortSignal): Promise<MyTrips> {
    const body = await http.raw<{ data: PublicTrip[]; technician: IdName | null; meta: { total: number } }>("GET", "/my/trips", {
      query: { status, perPage },
      signal,
    });
    return { trips: body.data, technician: body.technician, total: body.meta.total };
  },
  /** Opening the link counts as use (keeps it alive). */
  getTrip(ref: TripRef, signal?: AbortSignal): Promise<PublicTrip> {
    return http.get<PublicTrip>(root(ref), { ...access(ref), signal });
  },
  /** Refused when he is already clocked in anywhere. */
  clockIn: (ref: TripRef, payload: ClockInPayload = {}) => post(ref, `/clock-in`, payload),
  /** Closes any open break/driving/parts run first. */
  clockOut: (ref: TripRef, payload: ClockOutPayload = {}) => post(ref, `/clock-out`, payload),
  /** Start/end a break, driving, or a parts run; `at` is now. */
  addEvent: (ref: TripRef, payload: PublicEventPayload) => post(ref, `/events`, payload),

  addStop: (ref: TripRef, payload: PublicAddStopPayload) => post(ref, `/stops`, payload),
  arrive: (ref: TripRef, stopId: number, payload: ArrivePayload = {}) => post(ref, `${stopPath(stopId)}/arrive`, payload),
  leave: (ref: TripRef, stopId: number) => post(ref, `${stopPath(stopId)}/leave`),
  stopNotDone: (ref: TripRef, stopId: number, payload: PublicNotDonePayload) =>
    post(ref, `${stopPath(stopId)}/not-done`, payload),

  /** Work visit: the issue → work done. Inspection visit: findings + estimate. */
  issueDone: (ref: TripRef, stopId: number, ticketIssueId: number, payload: PublicIssueDonePayload) =>
    post(ref, `${stopIssuePath(stopId, ticketIssueId)}/done`, payload),
  issueNotDone: (ref: TripRef, stopId: number, ticketIssueId: number, payload: PublicNotDonePayload) =>
    post(ref, `${stopIssuePath(stopId, ticketIssueId)}/not-done`, payload),

  /** "I bought something". supplierName creates the supplier when new. */
  addPurchase: (ref: TripRef, payload: PublicPurchasePayload) => post(ref, `/purchases`, payload),
  /** Always visible to the office (never private). */
  addNote: (ref: TripRef, payload: PublicNotePayload) => post(ref, `/notes`, payload),

  /** Name lookups for the purchase form. */
  searchSuppliers(ref: TripRef, search: string, signal?: AbortSignal): Promise<IdName[]> {
    return http.rows<IdName>(`${root(ref)}/suppliers`, { ...access(ref), query: { search }, signal });
  },
  searchParts(ref: TripRef, search: string, signal?: AbortSignal): Promise<IdName[]> {
    return http.rows<IdName>(`${root(ref)}/parts`, { ...access(ref), query: { search }, signal });
  },
};
