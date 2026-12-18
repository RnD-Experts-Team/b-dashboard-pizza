import {
  AlarmClockOff,
  Ban,
  Banknote,
  BellRing,
  CalendarDays,
  Camera,
  Check,
  Circle,
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleOff,
  CircleX,
  Clock,
  FileText,
  Flag,
  History,
  Lightbulb,
  ListChecks,
  Package,
  PartyPopper,
  Paperclip,
  RotateCcw,
  ScanSearch,
  Send,
  ShoppingCart,
  Sparkles,
  Stamp,
  Store,
  StickyNote,
  TriangleAlert,
  Users,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { DisplayStatus, TaskCategory } from "@/types/perfect-day.types";
import {
  ArrowDownUp,
  ArrowRightLeft,
  Cake,
  ClipboardList,
  Droplets,
  Flame,
  HandCoins,
  HeartPulse,
  KeyRound,
  Lock,
  MessageSquareWarning,
  PackageX,
  Phone,
  PiggyBank,
  Receipt,
  ShieldAlert,
  Thermometer,
  Trash2,
  Truck,
  UserRoundPen,
  UserX,
  Wallet,
  Wrench,
} from "lucide-react";
import { TEMPLATE_ICONS, type TemplateIcon } from "@/types/perfect-day-admin.types";


/* ────────────────────────────────────────────────────────────────────────── */
/*  The one icon map of Perfect Day: one lucide icon per concept, so the      */
/*  same thing looks the same on every surface. A row shows at most two:      */
/*  the category first, the status last. Groups (To approve, Now, Next,       */
/*  Done) have no icon.                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

export const CATEGORY_ICON: Record<TaskCategory, LucideIcon> = {
  cash: Banknote,
  people: Users,
  scheduling: CalendarDays,
  store: Store,
  inventory: Package,
  ordering: ShoppingCart,
  cleaning: Sparkles,
  reporting: FileText,
};

export const STATUS_ICON: Record<DisplayStatus, LucideIcon> = {
  upcoming: CircleDashed,
  open: Circle,
  soon: Clock,
  due: BellRing,
  late: TriangleAlert,
  done: CircleCheck,
  skipped: CircleMinus,
  missed: CircleX,
  cancelled: CircleOff,
  waiting_approval: Stamp,
  rejected: Ban,
};

export const ACTION_ICON = {
  markDone: Check,
  sendForApproval: Send,
  approve: Check,
  reject: X,
  reopen: RotateCcw,
  snooze: AlarmClockOff,
  snap: Camera,
  attach: Paperclip,
  note: StickyNote,
  help: Lightbulb,
  stepHistory: History,
  /** Something happened, and Report again. */
  report: Flag,
} as const satisfies Record<string, LucideIcon>;

/** Perfect Day and its floating button, Task review, and the All done card. */
export const PLACE_ICON = {
  perfectDay: ListChecks,
  taskReview: ScanSearch,
  allDone: PartyPopper,
} as const satisfies Record<string, LucideIcon>;

/** The lucide icon behind each name a template may carry (`TEMPLATE_ICONS`, set in setup). */
export const TEMPLATE_ICON: Record<TemplateIcon, LucideIcon> = {
  banknote: Banknote,
  "hand-coins": HandCoins,
  "arrow-down-up": ArrowDownUp,
  wallet: Wallet,
  receipt: Receipt,
  "piggy-bank": PiggyBank,
  "user-round-pen": UserRoundPen,
  users: Users,
  "user-x": UserX,
  "arrow-right-left": ArrowRightLeft,
  "heart-pulse": HeartPulse,
  cake: Cake,
  phone: Phone,
  "package-x": PackageX,
  package: Package,
  "message-square-warning": MessageSquareWarning,
  wrench: Wrench,
  thermometer: Thermometer,
  flame: Flame,
  droplets: Droplets,
  truck: Truck,
  "shopping-cart": ShoppingCart,
  sparkles: Sparkles,
  "trash-2": Trash2,
  "key-round": KeyRound,
  lock: Lock,
  store: Store,
  "shield-alert": ShieldAlert,
  "clipboard-list": ClipboardList,
  "calendar-days": CalendarDays,
  clock: Clock,
  camera: Camera,
};

/** True for a name `TEMPLATE_ICON` has an icon for. */
export const isTemplateIcon = (name: string | null | undefined): name is TemplateIcon =>
  !!name && (TEMPLATE_ICONS as readonly string[]).includes(name);

/** The icon a template names, or null (unknown name, none set): the caller falls back to `CATEGORY_ICON`. */
export function templateIcon(name: string | null | undefined): LucideIcon | null {
  return isTemplateIcon(name) ? TEMPLATE_ICON[name] : null;
}
