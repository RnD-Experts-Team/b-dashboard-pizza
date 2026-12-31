import {
  LayoutDashboard,
  Users,
  Megaphone,
  Monitor,
  Activity,
  Building2,
  ClipboardList,
  UserCog,
  ShieldCheck,
  Sparkles,
  CookingPot,
  ClipboardCheck,
  Lock,
  GitBranch,
  Key,
  Database,
  FolderPlus,
  Tag,
  Target,
  Ruler,
  Boxes,
  Link2,
  Ticket,
  Wallet,
  Warehouse,
  Gauge,
  Wrench,
  Briefcase,
  Package,
  Landmark,
  Coffee,
  MessageSquareWarning,
  BarChart3,
  LifeBuoy,
  CalendarDays,
  Award,
  Table2,
  HardHat,
  Route,
  FileSpreadsheet,
  GraduationCap,
  ListChecks,
  ScanSearch,
  Clapperboard,
  Trophy,
  SlidersHorizontal,
  ReceiptText,
  Store as StoreIcon,
  MapPinned,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { CanAccessParams } from "@/lib/auth/can-access";
import type { FeatureId } from "@/lib/config/features.types";
import { DS_ROUTES } from "@/lib/dough-sauce/access";
import { KPI_NAV } from "@/lib/kpi/access";

/**
 * Mirrors components/layout/sidebar.tsx's nav item metadata/order 1:1 — every
 * item a user could see in the sidebar must have a matching entry here, kept
 * as an independent flat list so the bottom nav doesn't require modifying
 * sidebar.tsx (a Core file restricted to "add nav items only" per CLAUDE.md).
 * Keep this in sync manually whenever sidebar.tsx's items change — sidebar.tsx
 * itself must never be imported from here. Dev-tools items are intentionally
 * excluded (not relevant to a mobile quick-nav).
 */
export interface BottomNavItem {
  id: string;
  href: (locale: string) => string;
  icon: LucideIcon;
  /** next-intl key under the "nav" namespace */
  titleKey: string;
  /** At least one must satisfy canAccessRoute() when present. */
  requirements?: (storeId?: string) => CanAccessParams[];
  /** Direct permission check via hasPermission(), when present. */
  requiredPermission?: string;
  exact?: boolean;
  /** Shown only while this feature flag is on (mirrors a flag-gated sidebar item). */
  feature?: FeatureId;
  /**
   * Matches one of BOTTOM_NAV_GROUPS' keys when this item belongs to a
   * collapsible sidebar group. Omitted for sidebar's flat (ungrouped) items
   * (announcements, screenProject) — same mirroring rule as everything else
   * in this file.
   */
  groupKey?: string;
}

export interface BottomNavGroup {
  labelKey: string;
  icon: LucideIcon;
}

/** Mirrors sidebar.tsx's NavGroup labels/icons, keyed to match BottomNavItem.groupKey. */
export const BOTTOM_NAV_GROUPS: Record<string, BottomNavGroup> = {
  dashboards: { labelKey: "dashboards", icon: LayoutDashboard },
  storeManagement: { labelKey: "storeManagement", icon: Building2 },
  userManagement: { labelKey: "userManagement", icon: Users },
  qaManagement: { labelKey: "qaManagement", icon: ClipboardCheck },
  dataManagement: { labelKey: "dataManagement", icon: Database },
  kpi: { labelKey: "kpi", icon: Trophy },
  maintenance: { labelKey: "maintenance", icon: Wrench },
  employeeManagement: { labelKey: "employeeManagement", icon: Briefcase },
  inventoryManagement: { labelKey: "inventoryManagement", icon: Package },
  toolbox: { labelKey: "toolbox", icon: Boxes },
  highLevelMgmt: { labelKey: "highLevelMgmt", icon: Landmark },
};

export const BOTTOM_NAV_ELIGIBLE_ITEMS: BottomNavItem[] = [
  // Dashboards
  {
    id: "dashboard",
    href: (locale) => `/${locale}/dashboard`,
    icon: LayoutDashboard,
    titleKey: "dashboard",
    exact: true,
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/reports/dspr/", storeId },
    ],
    groupKey: "dashboards",
  },
  {
    id: "laborDashboard",
    href: (locale) => `/${locale}/dashboard/labor`,
    icon: Users,
    titleKey: "laborDashboard",
    requirements: (storeId) => [
      { service: "Hiring", method: "GET", path: "/v1/stores/*/labor/*", storeId },
    ],
    groupKey: "dashboards",
  },
  {
    id: "businessReports",
    href: (locale) => `/${locale}/dashboard/business-reports`,
    icon: BarChart3,
    titleKey: "businessReports",
    requirements: (storeId) => [
      { service: "Data", method: "POST", path: "/reports/business/sales", storeId },
    ],
    groupKey: "dashboards",
  },

  // Flat items
  {
    id: "announcements",
    href: (locale) => `/${locale}/dashboard/announcements`,
    icon: Megaphone,
    titleKey: "announcements",
  },
  {
    id: "screenProject",
    href: (locale) => `/${locale}/dashboard/screen-project`,
    icon: Monitor,
    titleKey: "screenProject",
    requirements: (storeId) => [
      { service: "Screens", method: "POST", path: "/*/tokens/supervisor", storeId },
      { service: "Screens", method: "POST", path: "/*/tokens/visit", storeId }, // drive-thru permission: timed visits
    ],
  },
  {
    id: "screenMonitoring",
    href: (locale) => `/${locale}/dashboard/screen-project/monitoring`,
    icon: Activity,
    titleKey: "screenMonitoring",
    requirements: (storeId) => [
      { service: "Screens", method: "GET", path: "/usage/report", storeId },
    ],
  },
  {
    id: "screenMediaLibrary",
    href: (locale) => `/${locale}/dashboard/screen-project/media`,
    icon: Clapperboard,
    titleKey: "screenMediaLibrary",
    requirements: (storeId) => [
      { service: "Screens", method: "GET", path: "/media-library", storeId },
    ],
  },

  // Store Management
  {
    id: "stores",
    href: (locale) => `/${locale}/dashboard/stores`,
    icon: Building2,
    titleKey: "stores",
    requiredPermission: "manage stores",
    groupKey: "storeManagement",
  },
  {
    id: "userStoreAssignment",
    href: (locale) => `/${locale}/dashboard/user-store-assignment`,
    icon: ClipboardList,
    titleKey: "userStoreAssignment",
    requiredPermission: "manage user role assignments",
    groupKey: "storeManagement",
  },
  {
    id: "scheduling",
    href: (locale) => `/${locale}/dashboard/scheduling`,
    icon: CalendarDays,
    titleKey: "scheduling",
    requirements: (storeId) => [
      { service: "Operations", method: "GET", path: "/v1/stores/*/schedule/week", storeId },
    ],
    groupKey: "storeManagement",
  },
  {
    id: "skills",
    href: (locale) => `/${locale}/dashboard/skills`,
    icon: Award,
    titleKey: "skills",
    requirements: (storeId) => [
      { service: "Operations", method: "GET", path: "/v1/skills/overview", storeId },
    ],
    groupKey: "storeManagement",
  },

  // User Management
  {
    id: "users",
    href: (locale) => `/${locale}/dashboard/users`,
    icon: Users,
    titleKey: "users",
    requiredPermission: "manage users",
    groupKey: "userManagement",
  },
  {
    id: "roles",
    href: (locale) => `/${locale}/dashboard/roles`,
    icon: UserCog,
    titleKey: "roles",
    requiredPermission: "manage roles",
    groupKey: "userManagement",
  },
  {
    id: "permissions",
    href: (locale) => `/${locale}/dashboard/permissions`,
    icon: ShieldCheck,
    titleKey: "permissions",
    requiredPermission: "manage permissions",
    groupKey: "userManagement",
  },

  // QA Management
  {
    id: "cleaningChart",
    href: (locale) => `/${locale}/dashboard/cleaning-chart`,
    icon: Sparkles,
    titleKey: "cleaningChart",
    groupKey: "qaManagement",
    // Mirrors sidebar.tsx: Cleaning Specialist head (unscoped tasks rule) or
    // `cleaning specialist` at the selected store (per-store due rule).
    requirements: (storeId) => [
      { service: "QA", method: "GET", path: "/cleaning/tasks" },
      { service: "QA", method: "GET", path: "/cleaning/stores/*/due-range", storeId },
    ],
  },
  {
    id: "doughSauce",
    href: (locale) => `/${locale}/dashboard/dough-sauce`,
    icon: CookingPot,
    titleKey: "doughSauce",
    groupKey: "qaManagement",
    // Specialist (unscoped plans rule) or a dough & sauce worker at the selected store (per-store plan rule).
    requirements: (storeId) => [
      DS_ROUTES.plans(),
      ...(storeId ? [DS_ROUTES.planGet(storeId)] : []),
    ],
  },

  // Data Management
  {
    id: "perfectDay",
    href: (locale) => `/${locale}/dashboard/perfect-day`,
    icon: ListChecks,
    titleKey: "perfectDay",
    // Or an approver without data entry here (Upper MGMT, Schedule Specialist): the approvals rule.
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/engine/stores/{store_id}/tasks", storeId },
      { service: "Data", method: "GET", path: "/engine/approvals", storeId },
    ],
    exact: true,
    groupKey: "dataManagement",
  },
  {
    id: "taskReview",
    href: (locale) => `/${locale}/dashboard/perfect-day/review`,
    icon: ScanSearch,
    titleKey: "taskReview",
    // The selected store's scoped probe, or the unscoped `/all` twin (review all tasks).
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/engine/oversight", storeId },
      { service: "Data", method: "GET", path: "/engine/oversight/all" },
    ],
    groupKey: "dataManagement",
  },
  {
    id: "exportImport",
    href: (locale) => `/${locale}/dashboard/export-import`,
    icon: FolderPlus,
    titleKey: "exportImport",
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/export/list", storeId },
      { service: "Data", method: "GET", path: "/manual-import", storeId },
    ],
    groupKey: "dataManagement",
  },
  {
    id: "tags",
    href: (locale) => `/${locale}/dashboard/tags`,
    icon: Tag,
    titleKey: "tags",
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/tags", storeId },
    ],
    groupKey: "dataManagement",
  },
  {
    id: "goals",
    href: (locale) => `/${locale}/dashboard/goals`,
    icon: Target,
    titleKey: "goals",
    requirements: (storeId) => [
      { service: "Data", method: "GET", path: "/stores/*/goals", storeId },
    ],
    groupKey: "dataManagement",
  },
  {
    id: "reportBuilder",
    href: (locale) => `/${locale}/dashboard/report-builder`,
    icon: FileSpreadsheet,
    titleKey: "reportBuilder",
    // Zero-arg: the templates path carries no store and its rule is unscoped.
    requirements: () => [
      { service: "Data", method: "GET", path: "/report-builder/templates" },
    ],
    feature: "reportBuilder",
    groupKey: "dataManagement",
  },

  // KPI. Hidden for now, with its group in components/layout/sidebar.tsx: uncomment both together.
  // {
  //   id: "storeKpi",
  //   href: (locale) => `/${locale}/dashboard/store-kpi`,
  //   icon: Gauge,
  //   titleKey: "storeKpi",
  //   requirements: (storeId) => KPI_NAV.store(storeId),
  //   groupKey: "kpi",
  // },
  // {
  //   id: "kpiManagement",
  //   href: (locale) => `/${locale}/dashboard/kpi-management`,
  //   icon: SlidersHorizontal,
  //   titleKey: "kpiManagement",
  //   requirements: () => KPI_NAV.management(),
  //   groupKey: "kpi",
  // },

  // Maintenance
  {
    id: "myTrips",
    href: (locale) => `/${locale}/dashboard/my-trips`,
    icon: MapPinned,
    titleKey: "myTrips",
    requirements: () => [
      { service: "Maintenance", method: "GET", path: "/my/trips" },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenanceTickets",
    href: (locale) => `/${locale}/dashboard/maintenance-tickets`,
    icon: Ticket,
    titleKey: "maintenanceTickets",
    requirements: (storeId) => [
      { service: "Maintenance", method: "GET", path: "/stores/*/tickets", storeId },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenanceAnalytics",
    href: (locale) => `/${locale}/dashboard/maintenance-analytics`,
    icon: BarChart3,
    titleKey: "maintenanceAnalytics",
    requirements: (storeId) => [
      { service: "Maintenance", method: "GET", path: "/maintenance-analytics/summary", storeId },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenanceStores",
    href: (locale) => `/${locale}/dashboard/maintenance-stores`,
    icon: StoreIcon,
    titleKey: "maintenanceStores",
    requirements: (storeId) => [
      { service: "Maintenance", method: "GET", path: "/stores/*/profile", storeId },
    ],
    groupKey: "maintenance",
  },
  // Trips and Payments are global: zero-arg probes, no storeId (like storage).
  {
    id: "maintenanceTrips",
    href: (locale) => `/${locale}/dashboard/maintenance-trips`,
    icon: Route,
    titleKey: "maintenanceTrips",
    requirements: () => [
      { service: "Maintenance", method: "GET", path: "/trips" },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenancePayments",
    href: (locale) => `/${locale}/dashboard/maintenance-payments`,
    icon: Wallet,
    titleKey: "maintenancePayments",
    requirements: () => [
      { service: "Maintenance", method: "GET", path: "/payments" },
    ],
    groupKey: "maintenance",
  },
  {
    id: "storage",
    href: (locale) => `/${locale}/dashboard/storage`,
    icon: Warehouse,
    titleKey: "storage",
    // Zero-arg: storage is global, so no storeId is threaded through.
    requirements: () => [
      { service: "Maintenance", method: "GET", path: "/storage-locations" },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenanceTechnicians",
    href: (locale) => `/${locale}/dashboard/maintenance-technicians`,
    icon: HardHat,
    titleKey: "maintenanceTechnicians",
    requirements: () => [
      { service: "Maintenance", method: "GET", path: "/technicians" },
    ],
    groupKey: "maintenance",
  },
  {
    id: "maintenanceTroubleshooting",
    href: (locale) => `/${locale}/dashboard/maintenance-troubleshooting`,
    icon: LifeBuoy,
    titleKey: "maintenanceTroubleshooting",
    requirements: (storeId) => [
      { service: "Maintenance", method: "GET", path: "/troubleshooting-guides", storeId },
    ],
    groupKey: "maintenance",
  },
  {
    id: "sensors",
    href: (locale) => `/${locale}/dashboard/sensors`,
    icon: Gauge,
    titleKey: "sensors",
    requirements: (storeId) => [
      { service: "Sensors", method: "GET", path: "/stores/*/reports", storeId },
    ],
    groupKey: "maintenance",
  },

  // Employee Management
  {
    id: "manageRequests",
    href: (locale) => `/${locale}/dashboard/hiring-request`,
    icon: ClipboardList,
    titleKey: "manageRequests",
    requirements: (storeId) => [
      { service: "Hiring", method: "GET", path: "/v1/stores/*/requests", storeId },
      { service: "Hiring", method: "GET", path: "/v1/shirt-milestones" },
    ],
    groupKey: "employeeManagement",
  },
  {
    id: "employees",
    href: (locale) => `/${locale}/dashboard/employees`,
    icon: Users,
    titleKey: "employees",
    requirements: (storeId) => [
      { service: "Hiring", method: "GET", path: "/v1/stores/*/employees", storeId },
    ],
    groupKey: "employeeManagement",
  },
  {
    id: "paystubs",
    href: (locale) => `/${locale}/dashboard/paystubs`,
    icon: ReceiptText,
    titleKey: "paystubs",
    requirements: (storeId) => [
      { service: "Hiring", method: "GET", path: "/v1/stores/*/paystubs", storeId },
    ],
    groupKey: "employeeManagement",
  },

  // Inventory Management
  {
    id: "inventoryUnits",
    href: (locale) => `/${locale}/dashboard/inventory/units`,
    icon: Ruler,
    titleKey: "inventoryUnits",
    requirements: () => [
      { service: "Inventory", method: "GET", path: "/inventory/units" },
    ],
    groupKey: "inventoryManagement",
  },
  {
    id: "inventoryItems",
    href: (locale) => `/${locale}/dashboard/inventory/items`,
    icon: Boxes,
    titleKey: "inventoryItems",
    requirements: (storeId) => [
      { service: "Inventory", method: "GET", path: "/inventory/items", storeId },
    ],
    groupKey: "inventoryManagement",
  },
  {
    id: "inventoryLinks",
    href: (locale) => `/${locale}/dashboard/inventory/links`,
    icon: Link2,
    titleKey: "inventoryLinks",
    requirements: (storeId) => [
      { service: "Inventory", method: "POST", path: "/inventory/links", storeId },
      { service: "Inventory", method: "GET", path: "/inventory/links/*", storeId },
    ],
    groupKey: "inventoryManagement",
  },
  {
    id: "inventoryEntries",
    href: (locale) => `/${locale}/dashboard/inventory/entries`,
    icon: ClipboardList,
    titleKey: "inventoryEntries",
    requirements: (storeId) => [
      { service: "Inventory", method: "GET", path: "/inventory/entries/*", storeId },
    ],
    groupKey: "inventoryManagement",
  },

  // Toolbox
  {
    id: "workbooks",
    href: (locale) => `/${locale}/dashboard/workbooks`,
    icon: Table2,
    titleKey: "workbooks",
    // Zero-arg: neither Toolbox path carries a store, so none is threaded through.
    requirements: () => [
      { service: "Toolbox", method: "GET", path: "/v1/workbook-folders" },
    ],
    groupKey: "toolbox",
  },
  {
    id: "breaks",
    href: (locale) => `/${locale}/dashboard/break-logger`,
    icon: Coffee,
    titleKey: "breaks",
    groupKey: "toolbox",
  },
  // Mirrors the sidebar's Calendar item 1:1 (no gate: each feed layer is decided upstream).
  // To hide Calendar again, comment out this entry, the sidebar item and the topbar button together.
  {
    id: "calendar",
    href: (locale) => `/${locale}/dashboard/calendar`,
    icon: CalendarDays,
    titleKey: "calendar",
    groupKey: "toolbox",
  },
  {
    id: "tickets",
    href: (locale) => `/${locale}/dashboard/tickets`,
    icon: MessageSquareWarning,
    titleKey: "tickets",
    requirements: () => [
      { service: "Toolbox", method: "GET", path: "/v1/tickets" },
    ],
    groupKey: "toolbox",
  },
  {
    // Mirrors the sidebar's Courses item: always shown, because every signed-in
    // user has "My courses"; the tabs inside the page decide the rest.
    id: "courses",
    href: (locale) => `/${locale}/dashboard/courses`,
    icon: GraduationCap,
    titleKey: "courses",
    groupKey: "toolbox",
  },

  // High Level Management
  {
    id: "authRules",
    href: (locale) => `/${locale}/dashboard/auth-rules`,
    icon: Lock,
    titleKey: "authRules",
    requiredPermission: "manage auth rules",
    groupKey: "highLevelMgmt",
  },
  {
    id: "hierarchy",
    href: (locale) => `/${locale}/dashboard/hierarchy`,
    icon: GitBranch,
    titleKey: "hierarchy",
    requiredPermission: "manage role hierarchy",
    groupKey: "highLevelMgmt",
  },
  {
    id: "serviceClients",
    href: (locale) => `/${locale}/dashboard/service-clients`,
    icon: Key,
    titleKey: "serviceClients",
    requiredPermission: "manage service clients",
    groupKey: "highLevelMgmt",
  },
];
