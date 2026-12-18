import {
  AlertTriangle,
  CalendarClock,
  GraduationCap,
  Info,
  Megaphone,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  KNOWN_ANNOUNCEMENT_TYPES,
  type AnnouncementType,
} from "@/types/announcement.types";

/**
 * One place for how an announcement type looks. v1 copy-pasted this table into
 * three files.
 *
 * Types are deliberately neutral (no colour): the icon and the label carry the
 * meaning. The colour of an announcement is its own accent, chosen by the admin.
 */

export interface AnnouncementTypeMeta {
  /** A known type's key, or the raw text the backend sent (a course type such as "Meeting"). */
  type: string;
  /** The known type this is, or null for free text. */
  known: AnnouncementType | null;
  /** Key under the `announcements` namespace; null for free text (show `label`). */
  labelKey: `types.${AnnouncementType}` | null;
  /** The raw text, shown as is for a type the UI does not know. */
  label: string;
  icon: LucideIcon;
  /** Pill: soft fill + border + text. */
  pill: string;
  /** Text / icon colour on its own. */
  text: string;
  /** Soft round icon background. */
  iconBg: string;
}

const META: Record<AnnouncementType, AnnouncementTypeMeta> = {
  general: {
    type: "general",
    known: "general",
    labelKey: "types.general",
    label: "General",
    icon: Info,
    pill: "border-border bg-muted text-muted-foreground",
    text: "text-muted-foreground",
    iconBg: "bg-muted",
  },
  maintenance: {
    type: "maintenance",
    known: "maintenance",
    labelKey: "types.maintenance",
    label: "Maintenance",
    icon: Wrench,
    pill: "border-border bg-muted text-muted-foreground",
    text: "text-muted-foreground",
    iconBg: "bg-muted",
  },
  urgent: {
    type: "urgent",
    known: "urgent",
    labelKey: "types.urgent",
    label: "Urgent",
    icon: AlertTriangle,
    pill: "border-border bg-muted text-muted-foreground",
    text: "text-muted-foreground",
    iconBg: "bg-muted",
  },
};

/** A known type, matched without caring about case or padding ("Urgent " is "urgent"). */
function knownTypeOf(type: string | null | undefined): AnnouncementType | null {
  const key = (type ?? "").trim().toLowerCase();
  return (KNOWN_ANNOUNCEMENT_TYPES as readonly string[]).includes(key) ? (key as AnnouncementType) : null;
}

/** Courses and training get a cap, meetings a clock, anything else a megaphone. */
function iconOfFreeText(type: string): LucideIcon {
  if (/course|training/i.test(type)) return GraduationCap;
  if (/meeting/i.test(type)) return CalendarClock;
  return Megaphone;
}

/**
 * The meta for any type string the backend sent. A known type keeps its icon
 * and translated label; any other text is shown as it is, with a neutral icon.
 */
export function typeMetaOf(type: string | null | undefined): AnnouncementTypeMeta {
  const known = knownTypeOf(type);
  if (known) return META[known];
  const raw = (type ?? "").trim();
  if (!raw) return META.general;
  return {
    type: raw,
    known: null,
    labelKey: null,
    label: raw,
    icon: iconOfFreeText(raw),
    pill: META.general.pill,
    text: META.general.text,
    iconBg: META.general.iconBg,
  };
}

/** The label to show: translated for a known type, the raw text otherwise. */
export function typeLabel(
  meta: AnnouncementTypeMeta,
  t: (key: `types.${AnnouncementType}`) => string,
): string {
  return meta.labelKey ? t(meta.labelKey) : meta.label;
}

/** The feed filter's "All" choice. `typeKeyOf` never returns it, so no type can collide with it. */
export const ALL_TYPES_FILTER = "all";

/**
 * What the feed filter groups by: the known key, or the free text lower-cased and
 * prefixed (`custom:meeting`), so a free-text type named "All" stays a type.
 */
export function typeKeyOf(type: string | null | undefined): string {
  const known = knownTypeOf(type);
  if (known) return known;
  const raw = (type ?? "").trim().toLowerCase();
  return raw ? `custom:${raw}` : "general";
}

/** Every type the composer offers, in display order. */
export const ANNOUNCEMENT_TYPE_METAS: readonly AnnouncementTypeMeta[] =
  KNOWN_ANNOUNCEMENT_TYPES.map((t) => META[t]);
