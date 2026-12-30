/* ────────────────────────────────────────────────────────────────────────── */
/*  Store profile — providers, equipment and its issue history (§8)          */
/* ────────────────────────────────────────────────────────────────────────── */

import type { IdName, IsoDate, IsoDateTime, MEnum, Money } from "./common.types";

/** The code of a utility ("internet"); the list is edited in Manage. */
export type Utility = string;
export type EquipmentStatus = "active" | "out_of_service" | "in_storage" | "replaced";
export type PhotoType = "full_view" | "serial_tag" | "connections" | "additional";

export interface UtilityProvider {
  id: number;
  utility: Utility;
  name: string;
}

/** A utility every store has, and the companies to pick from. */
export interface UtilityWithProviders {
  utility: Utility;
  label: string;
  providers: (IdName & { storesCount: number })[];
}

export interface StoreProvider {
  utility: Utility;
  label: string;
  provider: IdName | null;
}

export interface IssueTitle {
  id: number;
  title: string;
}

export interface EquipmentType {
  id: number;
  code: string | null;
  name: string;
  group: IdName;
  issues: IssueTitle[];
  /** Extra fields every unit of the type has. */
  fields: IdName[];
  unitsCount: number;
}

export interface EquipmentTypeList {
  data: EquipmentType[];
  groups: IdName[];
}

/** With its id a field is kept and renamed; without one it is added. */
export interface EquipmentTypeFieldInput {
  id?: number;
  name: string;
}

export interface EquipmentTypeInput {
  name?: string;
  groupId?: number;
  /** A new name makes the group. */
  groupName?: string;
  /** Replaces the list. */
  issueIds?: number[];
  /** Replaces the list. */
  fields?: EquipmentTypeFieldInput[];
}

export interface EquipmentStaySummary {
  fromDate: IsoDate | null;
  toDate: IsoDate | null;
  /** Store number it went to; null when it did not move. */
  movedTo: string | null;
}

export interface EquipmentUnitRow {
  id: number;
  name: string;
  type: IdName;
  group: IdName;
  manufacturer: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  locationInStore: string | null;
  status: MEnum<EquipmentStatus>;
  installedOn: IsoDate | null;
  warrantyUntil: IsoDate | null;
  photoUrl: string | null;
  issuesCount: number;
  openIssuesCount: number;
  lastIssue: { ticketId: number; title: string; reportedAt: IsoDateTime } | null;
  stay?: EquipmentStaySummary | null;
}

export interface OtherIssue {
  issueId: number;
  title: string;
  count: number;
  lastReportedAt: IsoDateTime | null;
}

/** Only what is sent changes; an empty address clears it. */
export interface StoreDetailsInput {
  address?: string;
  /** Takes the place of the store's photo. */
  photo?: File;
  removePhoto?: boolean;
}

export interface StoreProfile {
  storeNumber: string;
  address: string | null;
  photoUrl: string | null;
  providers: StoreProvider[];
  equipment: EquipmentUnitRow[];
  pastEquipment: EquipmentUnitRow[];
  otherIssues: OtherIssue[];
  issuesTotal: number;
}

export interface UnitPhoto {
  id: number;
  url: string;
  originalName: string;
  photoType: PhotoType | null;
  createdAt: IsoDateTime;
}

export interface UnitStay {
  storeNumber: string;
  fromDate: IsoDate | null;
  toDate: IsoDate | null;
}

export interface EquipmentUnit extends EquipmentUnitRow {
  notes: string | null;
  /** Every extra field of its type. */
  details: { fieldId: number; name: string; value: string | null }[];
  photos: UnitPhoto[];
  stays: UnitStay[];
  linkedIssues: IssueTitle[];
  sharedWith: IdName[];
}

/** Serial and model numbers are kept exactly as typed. */
export interface EquipmentUnitInput {
  equipmentTypeId: number;
  name: string;
  manufacturer: string | null;
  modelNumber: string | null;
  serialNumber: string | null;
  locationInStore: string | null;
  installedOn: IsoDate | null;
  warrantyUntil: IsoDate | null;
  status: EquipmentStatus;
  notes: string | null;
  /** A field of its type, or a new name, which every unit of the type then has. */
  details: ({ fieldId: number; value: string | null } | { name: string; value: string | null })[];
}

export interface UnitIssue {
  ticketIssueId: number;
  ticketId: number;
  title: string;
  description: string | null;
  status: MEnum;
  priority: MEnum;
  reportedAt: IsoDateTime;
  closedAt: IsoDateTime | null;
  workPerformed: string | null;
  technicians: IdName[];
}

export interface UnitCosts {
  total: Money;
  byIssue: { ticketIssueId: number; total: Money }[];
}
