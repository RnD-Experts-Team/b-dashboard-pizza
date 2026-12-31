/* ────────────────────────────────────────────────────────────────────────── */
/*  Storage & Stock — locations, the movement ledger, and on-hand balances   */
/*                                                                            */
/*  ALL GLOBAL, not store-scoped. Note the absence of a storeId anywhere in   */
/*  these shapes — that is deliberate, not an omission.                      */
/*                                                                            */
/*  THE MENTAL MODEL EVERYTHING HERE SERVES:                                 */
/*                                                                            */
/*    On hand is SUM(quantity × direction) over every movement line,          */
/*    unfiltered. The ledger is APPEND-ONLY. A mistake is corrected by        */
/*    recording an equal-and-opposite REVERSAL, never by editing or deleting. */
/*    The `mistaken` flag is a DISPLAY MARKER with NO effect on arithmetic.   */
/*                                                                            */
/*  So a movement flagged mistaken still counts. Nothing in this feature may  */
/*  sum, count or filter in a way that excludes one.                         */
/*                                                                            */
/*  Conventions inherited from the rest of this backend:                     */
/*   - decimals arrive as STRINGS ("49.99"); the Api* mirrors say so          */
/*   - `null` = relation not loaded, `[]` = loaded and empty — never merge    */
/*   - enums arrive as { value, label }; filters take the bare value          */
/* ────────────────────────────────────────────────────────────────────────── */

import type { Decimal, Part } from "@/types/maintenance-system";
import type {
  EnumField,
  LaravelPaginationLinks,
  LaravelPaginationMeta,
  TicketAttachment,
  TicketNote,
  UserRef,
  ApiTicketAttachment,
  ApiTicketNote,
} from "@/types/maintenance-tickets.types";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Enums                                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

/**
 * Every movement type the ledger knows about (`AppEnumsStockMovementType`).
 *
 * Three are written by the BACKEND ONLY: `bought` (from a parts payment
 * line), `stock_count` (applying a count) and `undone` (marking a movement
 * as a mistake). The postable subset below excludes them at the type level.
 * Plain-words labels and icons: lib/maintenance/vocabulary.ts.
 */
export type StockMovementType =
  | "bought"
  | "used"
  | "returned"
  | "moved"
  | "taken"
  | "brought_back"
  | "opening_stock"
  | "stock_count"
  | "damaged_lost"
  | "undone";

/** The types `POST stock-movements` accepts. */
export type PostableStockMovementType = Exclude<StockMovementType, "bought" | "stock_count" | "undone">;

/** +1 adds to a location, −1 takes away. `quantity` is always positive. */
export type StockDirection = 1 | -1;


/* ────────────────────────────────────────────────────────────────────────── */
/*  Locations                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

export interface StorageLocation {
  id: number;
  name: string;
  /** Optional short code, unique among LIVE locations only. */
  code: string | null;
  address: string | null;
  /**
   * Soft-deleted rather than removed, so a retired location keeps its history
   * and its balances stay readable. Non-null means retired.
   */
  deletedAt: string | null;
  notes: TicketNote[] | null;
  attachments: TicketAttachment[] | null;
  createdBy: number | null;
  creator: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Movements                                                                */
/* ────────────────────────────────────────────────────────────────────────── */

/** Minimal part reference carried on a movement line. */
export interface StockPartRef {
  id: number;
  name: string;
}

/** Minimal location reference carried on a movement line. */
export interface StockLocationRef {
  id: number;
  name: string;
  code: string | null;
  /** Set when it is not a place but what this technician has with him. */
  technicianId: number | null;
}

/** GET stock-held: what one technician took and has not used or brought back. */
export interface HeldStock {
  technician: { id: number; name: string; userId: number | null };
  storageLocationId: number;
  items: HeldItem[];
}

export interface HeldItem {
  part: Part;
  quantity: Decimal;
  serials: string[];
  lastTakenAt: string | null;
}

export interface StockMovementLine {
  id: number;
  stockMovementId: number;
  partId: number;
  part: StockPartRef | null;
  storageLocationId: number;
  storageLocation: StockLocationRef | null;
  /** ALWAYS a positive magnitude. `direction` carries the sign. */
  quantity: number;
  unitCost: number | null;
  direction: StockDirection;
  /** quantity × direction — the signed contribution to on hand. */
  signedQuantity: number;
  /** Serial numbers moved by this line (serial-tracked parts). */
  serials: string[];
}

export interface StockMovement {
  id: number;
  type: EnumField;
  /**
   * WIRE SHAPE UNCONFIRMED. The client sends a naked local `YYYY-MM-DDTHH:mm`
   * (see CreateStockMovementPayload), but what the API echoes back has never
   * been checked — it may be date-only, RFC3339, or MySQL `Y-m-d H:i:s`.
   *
   * Render it through `formatWireDateTime`, which handles all three. NARROW
   * THIS TYPE and switch to `formatTimestamp` the day the contract is confirmed.
   */
  movedAt: string;
  /** `used` on a ticket: which issue. */
  ticketIssue: { id: number; ticketId: number; title: string; storeNumber: string | null } | null;
  /** `bought`: the payment whose parts line wrote it. */
  payment: { id: number; paidToName: string | null } | null;
  /** `stock_count`: the count that was applied. */
  stockCountId: number | null;
  /** Sum of the lines' quantity × unit cost; null when not sent. */
  totalCost?: number | null;
  /** The movement's own short text (e.g. "Reverses movement #12."). */
  body?: string | null;
  /**
   * A display marker ONLY. It does NOT remove this movement from any balance —
   * the correction is the separate reversal movement, not this flag.
   */
  mistaken: boolean;
  /** When the API links the pair explicitly. Null means it did not. */
  reversalOfId: number | null;
  reversedByIds: number[];
  /** Null when the relation was not loaded (the list endpoint may omit it). */
  lines: StockMovementLine[] | null;
  notes: TicketNote[] | null;
  attachments: TicketAttachment[] | null;
  createdBy: number | null;
  creator: UserRef | null;
  /** Who did it (took, moved, returned the parts), when recorded. */
  technician: { id: number; name: string; userId: number | null } | null;
  /**
   * Edits (POST stock-movements/{id}/edit): the old movement is marked
   * mistaken (and undone) and `replacedById` names the new version, which
   * carries `revisionOfId` and who edited it.
   */
  revisionOfId: number | null;
  replacedById: number | null;
  editedBy: { id: number; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Balances                                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

export interface StockBalance {
  partId: number;
  part: StockPartRef | null;
  storageLocationId: number;
  storageLocation: StockLocationRef | null;
  /** The row's own id, needed to set its address. */
  id: number;
  /** Where inside that location it sits, level by level. EMPTY means nobody has
   *  said -- not "nowhere". */
  place: StockPlaceLine[];
  /**
   * CAN BE NEGATIVE — only ever as the trace of a reversal applied after the
   * stock had already been consumed. Render it; never clamp to zero. It is a
   * real signal that something needs reconciling.
   */
  onHand: number;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  List envelopes                                                           */
/* ────────────────────────────────────────────────────────────────────────── */

export interface StockMovementListResponse {
  data: StockMovement[];
  links: LaravelPaginationLinks;
  meta: LaravelPaginationMeta;
}

export interface StockBalanceListResponse {
  data: StockBalance[];
  links: LaravelPaginationLinks;
  meta: LaravelPaginationMeta;
}

export interface StorageLocationListResponse {
  data: StorageLocation[];
  links: LaravelPaginationLinks;
  meta: LaravelPaginationMeta;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Filters                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export type StockMovementSortColumn = "moved_at" | "created_at" | "id";
export type StockSortDir = "asc" | "desc";

export interface StockMovementFilters {
  types?: StockMovementType[];
  part_ids?: number[];
  storage_location_ids?: number[];
  /** Who did it, not who paid. */
  done_by_technician_ids?: number[];
  ticket_issue_id?: number;
  stock_count_id?: number;
  moved_from?: string;
  moved_to?: string;
  sort?: StockMovementSortColumn;
  dir?: StockSortDir;
  page?: number;
  per_page?: number;
}

/**
 * One row per PART, with the total across every location.
 *
 * The per-(part, location) listing is the honest shape of the data, but it
 * means a part on four shelves appears four times and "how many do we have" is
 * nowhere on screen. This cannot be derived on the client: the endpoint
 * paginates, so summing a page is not summing a part.
 */
export interface PartStockTotal {
  partId: number;
  part: StockPartRef | null;
  /** Across every location. Identical to Part::onHand() upstream, by construction. */
  onHand: number;
  /**
   * What that stock cost, from the FIFO layers.
   *
   * NULL means "not computed", never "worth nothing" -- an older backend does
   * not send it. Render an em dash, not a zero.
   */
  value: number | null;
  averageUnitCost: number | null;
  /**
   * How much of `onHand` we have NO recorded price for. That stock contributes
   * ZERO to `value`, so a non-zero figure here means the value is an
   * understatement -- and saying so is the difference between a number that is
   * incomplete and one that is wrong.
   */
  unknownCostQuantity: number | null;
  /** How many shelves it sits on. */
  locationCount: number;
  /** The breakdown behind the total. `[]` when loaded and empty; the API always
   *  sends it for this shape, so there is no "not loaded" case here. */
  locations: PartStockLocation[];
  updatedAt: string | null;
}

export interface PartStockLocation {
  storageLocationId: number;
  storageLocation: StockLocationRef | null;
  /** The balance row's id, so the address can be set straight from the stock
   *  list -- which is where tagging actually happens. */
  stockBalanceId: number | null;
  /** Where inside that location it sits, level by level. EMPTY means nobody has
   *  said -- which is not the same as "nowhere", so render it as unknown rather
   *  than as a blank. */
  place: StockPlaceLine[];
  /** CAN BE NEGATIVE, same as the ungrouped listing. Never clamp it. */
  onHand: number;
}

export interface ApiPartStockTotal {
  part_id: number;
  part?: ApiStockPartRef | null;
  quantity: string;
  value?: string | null;
  average_unit_cost?: string | null;
  unknown_cost_quantity?: string | null;
  location_count: number;
  locations?: Array<{
    id?: number | null;
    storage_location_id: number;
    storage_location?: ApiStockLocationRef | null;
    place?: ApiStockPlaceLine[] | null;
    quantity: string;
  }> | null;
  updated_at?: string | null;
}

export interface PartStockTotalListResponse {
  data: PartStockTotal[];
  links: LaravelPaginationLinks;
  meta: LaravelPaginationMeta;
}

export interface StockBalanceFilters {
  part_ids?: number[];
  storage_location_ids?: number[];
  /** Parts in these categories; "none" = in no category. */
  part_category_ids?: (number | "none")[];
  /**
   * Hides pairs that netted back to ZERO. Does NOT hide negatives.
   * With group_by=part it applies to the TOTAL instead: a part that is +5 on
   * one shelf and -5 on another has nothing, and hides.
   */
  non_zero?: boolean;
  /**
   * Keeps ONLY the pairs below zero -- the shortages. Independent of
   * `non_zero`, which hides what netted to nothing: conflating the two would
   * let "hide the empties" hide the shortages too.
   * With group_by=part it applies to the TOTAL, so a part short on one shelf
   * and long on another owes nothing and does not appear.
   */
  negative_only?: boolean;
  /** "part" rolls the pairs up into one row per part. */
  group_by?: "part";
  page?: number;
  per_page?: number;
}

/**
 * How a location addresses the space inside it.
 *
 * A location answers "Storage A". Its LEVELS -- Shelf, Row, Column, Section, as
 * many as it wants -- and the VALUES declared on each answer "shelf C, row 8,
 * column 5". A part carries at most one value per level and every level is
 * optional, so a thing that lives in a column and nothing else says exactly
 * that.
 *
 * NOT a stock dimension. Quantities stay per (part, location); this records
 * where a part LIVES, so you can walk over and pick it up.
 *
 * Values are DECLARED rather than typed freehand, which is the only thing that
 * makes "what is on Shelf C?" answerable -- "C", "c" and "Shelf C" cannot
 * become three shelves. The picker lets a new value be declared inline, so
 * tagging onto a brand-new shelf is still one flow rather than two.
 */
export interface StoragePlaceLevel {
  id: number;
  storageLocationId: number;
  name: string;
  sortOrder: number;
  /** NULL when the API did not load them -- which is not the same as a level
   *  with no values declared yet. */
  values: StoragePlaceValue[] | null;
  deletedAt: string | null;
}

export interface StoragePlaceValue {
  id: number;
  storagePlaceLevelId: number;
  value: string;
  sortOrder: number;
  deletedAt: string | null;
}

export interface ApiStoragePlaceLevel {
  id: number;
  storage_location_id: number;
  name: string;
  sort_order?: number | null;
  values?: ApiStoragePlaceValue[] | null;
  deleted_at?: string | null;
}

export interface ApiStoragePlaceValue {
  id: number;
  storage_place_level_id: number;
  value: string;
  sort_order?: number | null;
  deleted_at?: string | null;
}

export interface CreateStoragePlaceLevelPayload {
  name: string;
  sort_order?: number;
}

export interface CreateStoragePlaceValuePayload {
  value: string;
  sort_order?: number;
}

/**
 * One line of a part's address, as the API renders it.
 *
 * An ORDERED LIST rather than a map, because the order is the address: "C / 8 /
 * 5" only means shelf-row-column if it comes out that way every time. The
 * backend sorts by the location's own level order.
 *
 * An EMPTY array means nobody has said. That is a real answer and a different
 * one from "nowhere", so it must not be rendered as a dash.
 */
export interface StockPlaceLine {
  levelId: number;
  level: string;
  valueId: number;
  value: string;
}

export interface ApiStockPlaceLine {
  level_id: number;
  level: string;
  value_id: number;
  value: string;
}

export interface SetStockPlacePayload {
  /** The COMPLETE address. A level left out is cleared -- a part has one
   *  address per location, so a partial update has nothing to mean. */
  place_value_ids: number[];
}

export interface StorageLocationFilters {
  trashed?: "with" | "only";
  page?: number;
  per_page?: number;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Payloads                                                                 */
/* ────────────────────────────────────────────────────────────────────────── */

export interface CreateStorageLocationPayload {
  name: string;
  code?: string;
  address?: string;
}

export interface CreateStockMovementLinePayload {
  part_id: number;
  storage_location_id: number;
  /** Positive magnitude only. */
  quantity: number;
  unit_cost?: number;
  /** Serial-tracked parts: one serial per unit (count = quantity). */
  serials?: string[];
  /**
   * Sent on EVERY line for EVERY type, even when the type fixes it.
   *
   * Harmless when it agrees with the type's fixed direction, and it is the
   * only shape that works if a transfer really is one movement carrying both
   * a −1 source line and a +1 destination line. See lib/storage/movement-types.
   */
  direction: StockDirection;
}

export interface CreateStockMovementPayload {
  /**
   * Local `YYYY-MM-DDTHH:mm` with NO offset — the server infers the zone.
   *
   * This deliberately does NOT match attendance, despite both using the same
   * DateTimePicker: attendance converts to UTC RFC3339 via
   * `toRfc3339OrUndefined` before sending. Same control, two wire contracts.
   * Recorded as a known divergence rather than silently aligned, because
   * changing it changes what gets persisted and needs a backend answer first.
   */
  moved_at: string;
  type: PostableStockMovementType;
  /** `used` from the ticket page or the storage page. */
  ticket_issue_id?: number;
  /** The technician who did it. Optional. */
  technician_id?: number | null;
  /** Contiguous from 0 — a hole is silently dropped upstream. */
  lines: CreateStockMovementLinePayload[];
  notes?: { body: string; type?: string; files?: File[] }[];
}

/** `mistaken` returns the flagged original AND the reversal it just wrote. */
export interface MarkMistakenResponse {
  data: StockMovement;
  reversal: StockMovement | null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Error state (used by the Zustand store)                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export interface StorageErrorState {
  message: string;
  code: string;
  retryable: boolean;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Raw API snake_case mirrors — every decimal a string                      */
/* ────────────────────────────────────────────────────────────────────────── */

export interface ApiStockPartRef {
  id: number;
  name: string;
}

export interface ApiStockLocationRef {
  id: number;
  name: string;
  code?: string | null;
  technician_id?: number | null;
}

export interface ApiStorageLocation {
  id: number;
  name: string;
  code?: string | null;
  address?: string | null;
  deleted_at?: string | null;
  notes?: ApiTicketNote[] | null;
  attachments?: ApiTicketAttachment[] | null;
  created_by?: number | null;
  creator?: { id: number; name: string; email?: string | null } | null;
  created_at: string;
  updated_at: string;
}

export interface ApiStockMovementLine {
  id: number;
  stock_movement_id: number;
  part_id: number;
  part?: ApiStockPartRef | null;
  storage_location_id: number;
  storage_location?: ApiStockLocationRef | null;
  quantity: string;
  unit_cost?: string | null;
  direction: number | string;
  serials?: string[] | null;
}

export interface ApiStockMovement {
  id: number;
  type: { value: string; label: string } | string;
  type_label?: string | null;
  moved_at: string;
  ticket_issue?: { id: number; ticket_id: number; title: string; store_number?: string | null } | null;
  payment?: { id: number; paid_to_name?: string | null; paid_to?: { name?: string | null } | null } | null;
  stock_count_id?: number | null;
  mistaken: boolean;
  /** Optional: the API may not link the pair explicitly. */
  reversal_of_id?: number | null;
  /** What the API actually sends on an `undone` movement. */
  reverses_stock_movement_id?: number | null;
  total_cost?: string | null;
  body?: string | null;
  reversed_by_ids?: number[] | null;
  lines?: ApiStockMovementLine[] | null;
  notes?: ApiTicketNote[] | null;
  attachments?: ApiTicketAttachment[] | null;
  created_by?: number | null;
  creator?: { id: number; name: string; email?: string | null } | null;
  /** Who did it (took, moved, returned the parts). */
  technician?: { id: number; name: string; user_id?: number | null } | null;
  /** An edit: the movement it replaced. */
  revision_of_id?: number | null;
  /** An edited movement: the movement that replaced it. */
  replaced_by_id?: number | null;
  /** An edit: who made it. */
  edited_by?: { id: number; name: string } | null;
  created_at: string;
  updated_at: string;
}

export interface ApiStockBalance {
  id: number;
  part_id: number;
  part?: ApiStockPartRef | null;
  storage_location_id: number;
  storage_location?: ApiStockLocationRef | null;
  place?: ApiStockPlaceLine[] | null;
  // The wire field is `quantity`, NOT `on_hand` -- see StockService::presentBalance().
  // This mirror used to declare `on_hand`, which made the transform read undefined
  // and render every balance as 0 with TypeScript unable to see it. Do not rename.
  quantity: string;
  updated_at: string;
}

/**
 * The envelope shape for these endpoints is undocumented, so the service
 * normalises BOTH the nested resource envelope and Laravel's flat
 * simple-pagination root — same defensive treatment as daily pay.
 */
export interface ApiPaginatedResponse<T> {
  data: T[];
  links?: {
    first: string | null;
    last: string | null;
    prev: string | null;
    next: string | null;
  } | null;
  meta?: {
    current_page: number;
    from: number | null;
    last_page: number;
    per_page: number;
    to: number | null;
    total: number;
  } | null;
  current_page?: number;
  first_page_url?: string | null;
  from?: number | null;
  last_page?: number;
  last_page_url?: string | null;
  next_page_url?: string | null;
  per_page?: number;
  prev_page_url?: string | null;
  to?: number | null;
  total?: number;
}

export interface ApiStockMovementResponse {
  data: ApiStockMovement;
  reversal?: ApiStockMovement | null;
}

export interface ApiStorageLocationResponse {
  data: ApiStorageLocation;
}
