"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  Users,
  Settings,
  Languages,
  Wrench,
  Shield,
  Building2,
  UserCog,
  Lock,
  GitBranch,
  Key,
  ShieldCheck,
  Check,
  ChevronDown,
  ChevronsUpDown,
  Briefcase,
  ClipboardList,
  HardHat,
  ClipboardCheck,
  FolderPlus,
  List,
  Landmark,
  Camera,
  Database,
  Gauge,
  Tag,
  BarChart3,
  CalendarDays,
  Award,
  Megaphone,
  Monitor,
  Target,
  Ticket,
  Wallet,
  Warehouse,
  Package,
  Boxes,
  Ruler,
  Link2,
  LogOut,
  ScanSearch,
  Sparkles,
  CookingPot,
  Coffee,
  Table2,
  MessageSquareWarning,
  LifeBuoy,
  Activity,
  Route,
  FileSpreadsheet,
  GraduationCap,
  ListChecks,
  Clapperboard,
  Trophy,
  SlidersHorizontal,
  ReceiptText,
  Store as StoreIcon,
  MapPinned,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { UserMenu } from "./user-menu";
import { ReportProblemSidebarButton } from "@/components/report-problem";
import { ImpersonateDialog } from "./impersonate-dialog";
import { useUIStore } from "@/lib/store/ui.store";
import { useSelectedStoreStore } from "@/lib/store/selected-store.store";
import { useFeature, Feature } from "@/lib/config";
import { useAuthStore } from "@/lib/auth/auth.store";
import { useAuth } from "@/lib/auth/use-auth";
import type { CanAccessParams } from "@/lib/auth/can-access";
import { DS_ROUTES } from "@/lib/dough-sauce/access";
import { KPI_NAV } from "@/lib/kpi/access";
import type { Store, StoreMetadata } from "@/types/store.types";
import type { LucideIcon } from "lucide-react";
import { useNotificationStore } from "@/lib/store/notification.store";
import { getNotificationPageSegment } from "@/lib/notifications/notification-routing";

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */
interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  /**
   * Rule-based requirements (API-driven pages).
   * At least one must satisfy canAccessRoute().
   */
  requirements?: CanAccessParams[];
  /**
   * Direct permission check (management UI pages).
   * Checked against globalPermissions via hasPermission().
   * Used for pages that have no corresponding auth rule.
   * e.g. "manage users", "manage roles"
   */
  requiredPermission?: string;
  /**
   * Match the pathname exactly instead of by prefix.
   * Needed for hrefs that are a prefix of sibling routes — e.g. the dashboard
   * root `/{locale}/dashboard`, which prefixes every other dashboard page.
   */
  exact?: boolean;
}

interface NavGroup {
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

interface SidebarProps {
  collapsed?: boolean;
  onNavigate?: () => void;
}

/* ------------------------------------------------------------------ */
/*  Small numbered badge for unread-notification counts               */
/* ------------------------------------------------------------------ */
function NotificationCountBadge({
  count,
  variant = "inline",
}: {
  count: number;
  variant?: "inline" | "corner";
}) {
  if (count <= 0) return null;
  const label = count > 9 ? "9+" : String(count);
  if (variant === "corner") {
    return (
      <span className="absolute -top-1 -end-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-destructive px-0.5 text-[8px] font-bold leading-none text-destructive-foreground">
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold leading-none text-destructive-foreground">
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Collapsible nav‑group rendered inside the sidebar                 */
/* ------------------------------------------------------------------ */
function SidebarNavGroup({
  group,
  pathname,
  locale,
  collapsed,
  onNavigate,
  getUnreadCount,
}: {
  group: NavGroup;
  pathname: string;
  locale: string;
  collapsed: boolean;
  onNavigate?: () => void;
  getUnreadCount: (item: NavItem) => number;
}) {
  const isItemActive = (item: NavItem) =>
    item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(item.href);
  const hasActiveChild = group.items.some(isItemActive);
  const groupUnreadCount = group.items.reduce((sum, item) => sum + getUnreadCount(item), 0);
  const [open, setOpen] = useState(hasActiveChild);
  const { setSidebarCollapsed } = useUIStore();

  // Auto-open when a child becomes active (e.g. direct URL navigation)
  useEffect(() => {
    if (hasActiveChild) setOpen(true);
  }, [hasActiveChild]);

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <button
          onClick={(e) => {
            // While collapsed, a click should expand the sidebar and open
            // this dropdown so the user can pick an item, instead of just
            // toggling `open` on content that isn't rendered yet.
            if (collapsed) {
              e.preventDefault();
              setSidebarCollapsed(false);
              setOpen(true);
            }
          }}
          className={cn(
            "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
            hasActiveChild
              ? "bg-sidebar-accent text-sidebar-accent-foreground"
              : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            collapsed && "justify-center px-2"
          )}
        >
          <div className="relative shrink-0">
            <group.icon className="h-5 w-5" />
            {collapsed && <NotificationCountBadge count={groupUnreadCount} variant="corner" />}
          </div>
          {!collapsed && (
            <>
              <span className="truncate inline-flex items-center gap-2.5">
                {group.label}
                <NotificationCountBadge count={groupUnreadCount} />
              </span>
              <ChevronDown
                className={cn(
                  "ms-auto h-4 w-4 shrink-0 transition-transform duration-200",
                  open && "rotate-180"
                )}
              />
            </>
          )}
        </button>
      </CollapsibleTrigger>

      {!collapsed && (
        <CollapsibleContent className="overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="ms-4 border-s ps-2 mt-1 space-y-0.5">
            {group.items.map((item) => {
              const isActive = isItemActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors",
                    isActive
                      ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate inline-flex items-center gap-2.5">
                    {item.title}
                    <NotificationCountBadge count={getUnreadCount(item)} />
                  </span>
                </Link>
              );
            })}
          </div>
        </CollapsibleContent>
      )}
    </Collapsible>
  );
}

/* ------------------------------------------------------------------ */
/*  Main Sidebar component                  /                           */
/* ------------------------------------------------------------------ */
export function Sidebar({ collapsed = false, onNavigate }: SidebarProps) {
  const pathname = usePathname();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const isRtl = locale === "ar";
  const t = useTranslations("nav");
  const tPerfectDay = useTranslations("perfectDayAdmin");
  const { toggleSidebar } = useUIStore();
  const { canAccessRoute, hasPermission, overviewStores, isSuperAdmin, user } =
    useAuthStore();
  const { isImpersonating, isImpersonationLoading, stopImpersonating } = useAuth();
  const [isImpersonateDialogOpen, setIsImpersonateDialogOpen] = useState(false);

  // Zustand store selection (must be declared before nav items that reference it)
  const { selectedStore: zustandSelectedStore, setSelectedStore } =
    useSelectedStoreStore();

  // Effective store id: prefer the user's explicit selection, fall back to the
  // first store from /auth/general-overview. Uses the same numeric string id
  // that keys storePermissions, so canAccessRoute lookups always match.
  const effectiveStoreId = zustandSelectedStore?.id ?? overviewStores?.[0]?.id;

  // Check feature flags
  const devToolsEnabled = useFeature("devTools");
  const i18nIntelligenceEnabled = useFeature("i18nIntelligence");
  const securityMonitorEnabled = useFeature("securityMonitor");
  const reportBuilderEnabled = useFeature("reportBuilder");

  /* ---- Unread-notification → sidebar count mapping ----
   * Derived from the same `notifications` array the bell's badge count and
   * popover list render, so the sidebar badge can never disagree with the bell. */
  const notifications = useNotificationStore((s) => s.notifications);
  const unreadPageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const notification of notifications) {
      if (notification.read_at !== null) continue;
      const segment = getNotificationPageSegment(notification);
      if (segment) counts.set(segment, (counts.get(segment) ?? 0) + 1);
    }
    return counts;
  }, [notifications]);

  /** First path segment after `/dashboard/` in a nav item's href, e.g.
   * `/${locale}/dashboard/hiring-request` → "hiring-request". */
  const getHrefPageSegment = (href: string): string =>
    href.split("/dashboard/")[1]?.split("/")[0] ?? "";

  const getUnreadCount = (item: NavItem): number =>
    unreadPageCounts.get(getHrefPageSegment(item.href)) ?? 0;

  /* ---- Flat nav items ---- */
  const screenProjectItem: NavItem = {
    title: t("screenProject"),
    href: `/${locale}/dashboard/screen-project`,
    icon: Monitor,
    requirements: [
      { service: "Screens", method: "POST", path: `/*/tokens/supervisor`, storeId: effectiveStoreId },
      { service: "Screens", method: "POST", path: `/*/tokens/visit`, storeId: effectiveStoreId }, // drive-thru permission: timed visits
    ],
  };

  const screenMonitoringItem: NavItem = {
    title: t("screenMonitoring"),
    href: `/${locale}/dashboard/screen-project/monitoring`,
    icon: Activity,
    // The report spans stores: shown when it is allowed at any of the user's stores.
    requirements: (overviewStores ?? []).map((s) => ({
      service: "Screens",
      method: "GET",
      path: "/usage/report",
      storeId: s.id,
    })),
  };

  // The media library across stores (`screens media`, held per store): shown when it is
  // allowed at any of the user's stores.
  const screenMediaLibraryItem: NavItem = {
    title: t("screenMediaLibrary"),
    href: `/${locale}/dashboard/screen-project/media`,
    icon: Clapperboard,
    // With no stores loaded yet, one store-less probe: an empty list would mean "no requirements" = shown.
    requirements: overviewStores?.length
      ? overviewStores.map((s) => ({ service: "Screens", method: "GET", path: "/media-library", storeId: s.id }))
      : [{ service: "Screens", method: "GET", path: "/media-library" }],
  };

  // Screen Project collapses into a group when two or more of its pages are
  // reachable; with just one, that page stays a flat link.
  const screenProjectGroup: NavGroup = {
    label: t("screenProject"),
    icon: Monitor,
    items: [
      { ...screenProjectItem, title: t("screens"), exact: true }, // `exact`: a prefix of the other pages' URLs
      screenMonitoringItem,
      screenMediaLibraryItem,
    ],
  };

  const dashboardItem: NavItem = {
    title: t("dashboard"),
    href: `/${locale}/dashboard`,
    icon: LayoutDashboard,
    requirements: [
          { service: "Data", method: "GET", path: "/reports/dspr/", storeId: effectiveStoreId },
        ],
    // Dashboard is always accessible — no requirements
  };

  const dashboardV1Item: NavItem = {
    title: "Dashboard V1",
    href: `/${locale}/dashboard/v1`,
    icon: LayoutDashboard,
    requirements: [
      { service: "Data", method: "GET", path: "/reports/dspr/", storeId: effectiveStoreId },
    ],
  };

  const businessReportsItem: NavItem = {
    title: t("businessReports"),
    href: `/${locale}/dashboard/business-reports`,
    icon: BarChart3,
    // Its own permission (`business reports`, Upper MGMT), held per store: shown
    // when the page's main section is allowed at any of the user's stores.
    requirements: (overviewStores ?? []).map((s) => ({
      service: "Data",
      method: "POST",
      path: "/reports/business/sales",
      storeId: s.id,
    })),
  };

  // const maintenanceItem: NavItem = {
  //   title: t("maintenance"),
  //   href: `/${locale}/dashboard/maintenance`,
  //   icon: HardHat,
  // };

  const settingsItem: NavItem = {
    title: t("settings"),
    href: `/${locale}/dashboard/settings`,
    icon: Settings,
    // Settings is always accessible — no requirements
  };

  const announcementsItem: NavItem = {
    title: "Announcements",
    href: `/${locale}/dashboard/announcements`,
    icon: Megaphone,
  };

  // Self-service break timer — every user manages only their own breaks, so
  // there is nothing to gate on.
  const breaksItem: NavItem = {
    title: t("breaks"),
    href: `/${locale}/dashboard/break-logger`,
    icon: Coffee,
  };

  // Store calendar: the 8 calendar feeds for the selected store. No gate here —
  // pizzasys decides each layer per feed (a layer the user can't see answers
  // 403 and is hidden). Mirrored 1:1 by the "calendar" entry in
  // lib/nav/bottom-nav-items.ts, and paired with the topbar's CalendarTopbarButton.
  // To hide Calendar again, comment out all three together (the page stays routable).
  const calendarItem: NavItem = {
    title: t("calendar"),
    href: `/${locale}/dashboard/calendar`,
    icon: CalendarDays,
  };

  /* ---- Collapsible groups ---- */
  // Dashboards — the DSPR dashboard keeps its existing `/dashboard` URL, so its
  // entry is marked `exact` (that href prefixes every other dashboard route).
  // ORDER MATTERS: signing in lands on the first of these the user can open
  // (lib/nav/landing.ts, which reads the bottom-nav mirror of this list).
  const dashboardsGroup: NavGroup = {
    label: "Dashboards",
    icon: LayoutDashboard,
    items: [
      { ...dashboardItem, title: "DSPR Dashboard", exact: true },
      {
        title: "Labor Dashboard",
        href: `/${locale}/dashboard/labor`,
        icon: Users,
        requirements: [
          { service: "Hiring", method: "GET", path: "/v1/stores/*/labor/*", storeId: effectiveStoreId },
        ],
      },
    ],
  };

  const storeManagementGroup: NavGroup = {
    label: t("storeManagement"),
    icon: Building2,
    items: [
      {
        title: t("stores"),
        href: `/${locale}/dashboard/stores`,
        icon: Building2,
        requiredPermission: "manage stores",

      },
      {
        title: t("userStoreAssignment"),
        href: `/${locale}/dashboard/user-store-assignment`,
        icon: ClipboardList,
        requiredPermission: "manage user role assignments",

      },
      {
        title: t("scheduling"),
        href: `/${locale}/dashboard/scheduling`,
        icon: CalendarDays,
        requirements: [
          { service: "Operations", method: "GET", path: "/v1/stores/*/schedule/week", storeId: effectiveStoreId },
        ],
      },
      {
        title: t("skills"),
        href: `/${locale}/dashboard/skills`,
        icon: Award,
        requirements: [
          { service: "Operations", method: "GET", path: "/v1/skills/overview", storeId: effectiveStoreId },
        ],
      },
    ],
  };

  // const employeesItem: NavItem = {
  //   title: t("employees"),
  //   href: `/${locale}/dashboard/employees`,
  //   icon: Briefcase,
  //   // No rule or management permission defined yet — always visible
  // };

  const userManagementGroup: NavGroup = {
    label: t("userManagement"),
    icon: Users,
    items: [
      {
        title: t("users"),
        href: `/${locale}/dashboard/users`,
        icon: Users,
        requiredPermission: "manage users",
      },
      {
        title: t("roles"),
        href: `/${locale}/dashboard/roles`,
        icon: UserCog,
        requiredPermission: "manage roles",
      },
      {
        title: t("permissions"),
        href: `/${locale}/dashboard/permissions`,
        icon: ShieldCheck,
        requiredPermission: "manage permissions",
      },
    ],
  };

  const qaManagementGroup: NavGroup = {
    label: t("qaManagement"),
    icon: ClipboardCheck,
    items: [
      // {
      //   title: t("cameraForms"),
      //   href: `/${locale}/dashboard/quality-assurance`,
      //   icon: ClipboardCheck,
      //   requirements: [
      //     { service: "QA", method: "GET", path: "/camera-forms", storeId: effectiveStoreId },
      //   ],
      // },
      // {
      //   title: t("cameraReport"),
      //   href: `/${locale}/dashboard/camera-report`,
      //   icon: Camera,
      //   requirements: [
      //     {
      //       service: "QA",
      //       method: "GET",
      //       path: "/audits/ratings-summary/{store_id}",
      //       storeId: effectiveStoreId,
      //     },
      //   ],
      // },
      // {
      //   title: t("entitiesAndCategories"),
      //   href: `/${locale}/dashboard/entities-and-categories`,
      //   icon: List,
      //   requirements: [
      //     { service: "QA", method: "POST", path: "/entities", storeId: effectiveStoreId },
      //     { service: "QA", method: "POST", path: "/categories", storeId: effectiveStoreId },
      //   ],
      // },
      {
        title: t("cleaningChart"),
        href: `/${locale}/dashboard/cleaning-chart`,
        icon: Sparkles,
        // Cleaning Specialist head via the unscoped tasks rule, or anyone holding
        // `cleaning specialist` at one of their stores (Store Manager, Cleaning
        // Specialist workers) via the per-store due rule.
        requirements: [
          { service: "QA", method: "GET", path: "/cleaning/tasks" },
          ...(overviewStores ?? []).map((s) => ({ service: "QA", method: "GET", path: "/cleaning/stores/*/due-range", storeId: s.id })),
        ],
      },
      {
        title: t("doughSauce"),
        href: `/${locale}/dashboard/dough-sauce`,
        icon: CookingPot,
        // Specialist (`dough and sauce` globally) via the unscoped plans rule, or a
        // worker holding `dough and sauce` at one of their stores via the per-store plan rule.
        // See lib/dough-sauce/access.ts / docs/DOUGH-SAUCE-ACCESS.md.
        requirements: [
          DS_ROUTES.plans(),
          ...(overviewStores ?? []).map((s) => DS_ROUTES.planGet(s.id)),
        ],
      },
    ],
  };

  const highLevelMgmtGroup: NavGroup = {
    label: t("highLevelMgmt"),
    icon: Landmark,
    items: [
      {
        title: t("authRules"),
        href: `/${locale}/dashboard/auth-rules`,
        icon: Lock,
        requiredPermission: "manage auth rules",

        // auth-rules management page — no rule in mock data yet; always visible for admins
        // TODO: add requiredPermission once backend defines one
      },
      {
        title: t("hierarchy"),
        href: `/${locale}/dashboard/hierarchy`,
        icon: GitBranch,
        requiredPermission: "manage role hierarchy",
      },
      {
        title: t("serviceClients"),
        href: `/${locale}/dashboard/service-clients`,
        icon: Key,
        requiredPermission: "manage service clients",
      },
    ],
  };

  const dataManagementGroup: NavGroup = {
    label: t("dataManagement"),
    icon: Database,
    items: [
      // Perfect Day setup (head only). Probed with NO storeId: the rule's store scope is "none".
      {
        title: tPerfectDay("navTitle"),
        href: `/${locale}/dashboard/perfect-day/templates`,
        icon: ClipboardList,
        requirements: [
          { service: "Data", method: "GET", path: "/engine/task-templates" },
        ],
      },
      {
        // Store Manager Perfect Day: the day's tasks (pizzasys rule `GET /engine/stores/**`, data entry).
        title: t("perfectDay"),
        href: `/${locale}/dashboard/perfect-day`,
        icon: ListChecks,
        // `exact`: the Task review and setup pages below sit under this path.
        exact: true,
        // Or an approver without data entry (Upper MGMT, Schedule Specialist): the approvals rule, per store.
        requirements: [
          { service: "Data", method: "GET", path: "/engine/stores/{store_id}/tasks", storeId: effectiveStoreId },
          ...(overviewStores ?? []).map((s) => ({ service: "Data", method: "GET", path: "/engine/approvals", storeId: s.id })),
        ],
      },
      {
        // Overseers: one scoped probe per store (Data `GET /engine/oversight`) or the unscoped `/all` twin (review all tasks).
        title: t("taskReview"),
        href: `/${locale}/dashboard/perfect-day/review`,
        icon: ScanSearch,
        requirements: [
          ...(overviewStores ?? []).map((s) => ({ service: "Data", method: "GET", path: "/engine/oversight", storeId: s.id })),
          { service: "Data", method: "GET", path: "/engine/oversight/all" },
        ],
      },
      {
        title: t("exportImport"),
        href: `/${locale}/dashboard/export-import`,
        icon: FolderPlus,
        requirements: [
          { service: "Data", method: "GET", path: "/export/list", storeId: effectiveStoreId },
          { service: "Data", method: "GET", path: "/manual-import", storeId: effectiveStoreId },
        ],
      },
      {
        title: t("tags"),
        href: `/${locale}/dashboard/tags`,
        icon: Tag,
        requirements: [
          { service: "Data", method: "GET", path: "/tags", storeId: effectiveStoreId }
        ],
      },
      {
        title: t("goals"),
        href: `/${locale}/dashboard/goals`,
        icon: Target,
        requirements: [
          { service: "Data", method: "GET", path: "/stores/*/goals", storeId: effectiveStoreId }
        ],
      },
      // Report Builder (behind the `reportBuilder` flag). Probed with NO storeId:
      // the templates path carries none and its rule is unscoped.
      ...(reportBuilderEnabled
        ? [
            {
              title: t("reportBuilder"),
              href: `/${locale}/dashboard/report-builder`,
              icon: FileSpreadsheet,
              requirements: [
                { service: "Data", method: "GET", path: "/report-builder/templates" },
              ],
            },
          ]
        : []),
    ],
  };

  // Hidden for whoever may open neither page.
  const kpiGroup: NavGroup = {
    label: t("kpi"),
    icon: Trophy,
    items: [
      {
        // One store's KPI: whoever sees that store's reports.
        title: t("storeKpi"),
        href: `/${locale}/dashboard/store-kpi`,
        icon: Gauge,
        requirements: KPI_NAV.store(effectiveStoreId),
      },
      {
        // The KPI Specialist (`manage kpi`, held globally): probed with NO storeId.
        title: t("kpiManagement"),
        href: `/${locale}/dashboard/kpi-management`,
        icon: SlidersHorizontal,
        requirements: KPI_NAV.management(),
      },
    ],
  };

  const hiringManagementGroup: NavGroup = {
    label: "Employee Management",
    icon: Briefcase,
    items: [
      {
        title: t("manageRequests"),
        href: `/${locale}/dashboard/hiring-request`,
        icon: ClipboardList,
        requirements: [
          { service: "Hiring", method: "GET", path: "/v1/stores/*/requests", storeId: effectiveStoreId },
          { service: "Hiring", method: "GET", path: "/v1/shirt-milestones" },
        ],
      },
      // {
      //   title: t("separationRequest"),
      //   href: `/${locale}/dashboard/hiring-management/separation-request`,
      //   icon: FileText,
      // },
      {
        title: t("employees"),
        href: `/${locale}/dashboard/employees`,
        icon: Users,
        requirements: [
          { service: "Hiring", method: "GET", path: "/v1/stores/*/employees", storeId: effectiveStoreId },
        ],
      },
      {
        title: t("paystubs"),
        href: `/${locale}/dashboard/paystubs`,
        icon: ReceiptText,
        requirements: [
          { service: "Hiring", method: "GET", path: "/v1/stores/*/paystubs", storeId: effectiveStoreId },
        ],
      },
    ],
  };

  // Inventory Management — all four items are gated. Units/Items use non-scoped
  // Inventory GET rules; Links and Entries use store-scoped rules (so they stay
  // visible to store_manager on their store).
  const inventoryManagementGroup: NavGroup = {
    label: t("inventoryManagement"),
    icon: Package,
    items: [
      {
        title: t("inventoryUnits"),
        href: `/${locale}/dashboard/inventory/units`,
        icon: Ruler,
        requirements: [
          { service: "Inventory", method: "GET", path: "/inventory/units" },
        ],
      },
      {
        title: t("inventoryItems"),
        href: `/${locale}/dashboard/inventory/items`,
        icon: Boxes,
        requirements: [
          { service: "Inventory", method: "GET", path: "/inventory/items", storeId: effectiveStoreId },
        ],
      },
      {
        title: t("inventoryLinks"),
        href: `/${locale}/dashboard/inventory/links`,
        icon: Link2,
        requirements: [
          { service: "Inventory", method: "POST", path: "/inventory/links", storeId: effectiveStoreId },
          { service: "Inventory", method: "GET", path: "/inventory/links/*", storeId: effectiveStoreId },
        ],
      },
      {
        title: t("inventoryEntries"),
        href: `/${locale}/dashboard/inventory/entries`,
        icon: ClipboardList,
        requirements: [
          { service: "Inventory", method: "GET", path: "/inventory/entries/*", storeId: effectiveStoreId },
        ],
      },
    ],
  };

  const Maintenance: NavGroup = {
    label: "Maintenance",
    icon: Wrench,
    items: [
      // Our own technicians: the trips booked for them (global, no storeId).
      {
        title: t("myTrips"),
        href: `/${locale}/dashboard/my-trips`,
        icon: MapPinned,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/my/trips" }
        ],
      },
      {
        title: t("maintenanceTickets"),
        href: `/${locale}/dashboard/maintenance-tickets`,
        icon: Ticket,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/stores/*/tickets", storeId: effectiveStoreId }
        ],
      },
      {
        title: t("maintenanceAnalytics"),
        href: `/${locale}/dashboard/maintenance-analytics`,
        icon: BarChart3,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/maintenance-analytics/summary", storeId: effectiveStoreId }
        ],
      },
      {
        title: t("maintenanceStores"),
        href: `/${locale}/dashboard/maintenance-stores`,
        icon: StoreIcon,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/stores/*/profile", storeId: effectiveStoreId }
        ],
      },
      // Trips and Payments are GLOBAL (no store in the path), so their probes
      // carry NO storeId, like storage below. Payments replaced Daily Pay.
      {
        title: t("maintenanceTrips"),
        href: `/${locale}/dashboard/maintenance-trips`,
        icon: Route,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/trips" }
        ],
      },
      {
        title: t("maintenancePayments"),
        href: `/${locale}/dashboard/maintenance-payments`,
        icon: Wallet,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/payments" }
        ],
      },
      {
        title: t("storage"),
        href: `/${locale}/dashboard/storage`,
        icon: Warehouse,
        requirements: [
          // NO storeId on purpose — storage endpoints are GLOBAL, and a
          // store-scoped probe would be wrong. Same as inventoryUnits above.
          { service: "Maintenance", method: "GET", path: "/storage-locations" }
        ],
      },
      {
        title: t("maintenanceTechnicians"),
        href: `/${locale}/dashboard/maintenance-technicians`,
        icon: HardHat,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/technicians" }
        ],
      },
      {
        title: t("maintenanceTroubleshooting"),
        href: `/${locale}/dashboard/maintenance-troubleshooting`,
        icon: LifeBuoy,
        requirements: [
          { service: "Maintenance", method: "GET", path: "/troubleshooting-guides", storeId: effectiveStoreId }
        ],
      },
      {
        title: t("sensors"),
        href: `/${locale}/dashboard/sensors`,
        icon: Gauge,
        requirements: [
          { service: "Sensors", method: "GET", path: "/stores/*/reports", storeId: effectiveStoreId }
        ],
      },
    ],
  };
  // Toolbox (ToolboxPizza). Breaks is self-service, so it has no gate. Workbooks
  // and Tickets are gated on the one list rule each page opens with; the
  // upstream still filters every list to what the caller may see, and each
  // item's own viewer.can decides what they can do with it.
  // NO storeId on purpose — neither path carries a store, so the server checks
  // these with no store context and the probe must match. Same as storage above.
  const workbooksItem: NavItem = {
    title: t("workbooks"),
    href: `/${locale}/dashboard/workbooks`,
    icon: Table2,
    requirements: [
      { service: "Toolbox", method: "GET", path: "/v1/workbook-folders" },
    ],
  };
  const ticketsItem: NavItem = {
    title: t("tickets"),
    href: `/${locale}/dashboard/tickets`,
    icon: MessageSquareWarning,
    requirements: [
      { service: "Toolbox", method: "GET", path: "/v1/tickets" },
    ],
  };
  // Courses: ONE entry, ALWAYS shown. Every signed-in user has "My courses" (the
  // learner side needs no permission or role), and the tabs inside the page decide
  // what else each person sees (`manage courses` / `view course reports`, both
  // global — see lib/courses/access.ts). No `requirements`: a rule here would hide
  // the item from everyone who only learns, e.g. store managers.
  const coursesItem: NavItem = {
    title: t("courses"),
    href: `/${locale}/dashboard/courses`,
    icon: GraduationCap,
  };
  const toolboxGroup: NavGroup = {
    label: t("toolbox"),
    icon: Boxes,
    items: [workbooksItem, breaksItem, calendarItem, ticketsItem, coursesItem],
  };
  // Dev tools navigation (controlled by feature flags)
  const devToolsItems: NavItem[] = [];
  if (devToolsEnabled && process.env.NODE_ENV === "development") {
    if (i18nIntelligenceEnabled) {
      devToolsItems.push({
        title: t("devTools.i18n"),
        href: `/${locale}/dashboard/dev-tools/i18n`,
        icon: Languages,
      });
    }
    if (securityMonitorEnabled) {
      devToolsItems.push({
        title: t("devTools.security"),
        href: `/${locale}/dashboard/dev-tools/security`,
        icon: Shield,
      });
    }
  }

  // Store selection state
  const [isStoreModalOpen, setIsStoreModalOpen] = useState(false);
  const [selectedStore, setLocalSelectedStore] = useState<Store | null>(null);
  const [isMounted, setIsMounted] = useState(false);

  // Derive the store list for the picker from the auth store's overviewStores
  // (loaded from /auth/general-overview during login/checkAuth — no extra API call).
  const userStores: Store[] = (overviewStores ?? []).map((s) => ({
    id: s.id,
    storeId: s.storeId ?? s.id,
    name: s.name,
    metadata: (s.metadata ?? {}) as StoreMetadata,
    isActive: s.isActive,
    createdAt: "",
    updatedAt: "",
  }));

  // Auto-select the first store from overviewStores when no store is selected.
  // This runs synchronously with the auth data — no async delay.
  useEffect(() => {
    if (!zustandSelectedStore && userStores.length > 0) {
      setSelectedStore(userStores[0]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overviewStores]);

  // Sync local state with the Zustand-persisted selection
  useEffect(() => {
    if (zustandSelectedStore) {
      setLocalSelectedStore(zustandSelectedStore);
    }
    setIsMounted(true);
  }, [zustandSelectedStore]);

  const currentStoreName = selectedStore?.name || "Select Store";
  const currentStoreId = selectedStore?.storeId || ""; // Default to 'N/A' if no store is selected

  /* ---- Authorization filtering ---- */

  /**
   * Returns true if the nav item should be rendered.
   * - No requirements → always visible (fail-open for items without rules yet)
   * - Requirements present → at least one must pass canAccessRoute()
   */
  const isNavItemVisible = (item: NavItem): boolean => {
    // 1. Direct management permission check (no auth-rule required)
    if (item.requiredPermission) {
      return hasPermission(item.requiredPermission);
    }
    // 2. Rule-driven check via auth-rules
    if (item.requirements && item.requirements.length > 0) {
      return item.requirements.some((req) => canAccessRoute(req));
    }
    // 3. No restrictions — always visible
    return true;
  };

  /**
   * Returns a copy of the group with only visible items.
   * If the resulting group has no items, returns null (hide the group).
   */
  const filterGroup = (group: NavGroup): NavGroup | null => {
    const visibleItems = group.items.filter(isNavItemVisible);
    if (visibleItems.length === 0) return null;
    return { ...group, items: visibleItems };
  };

  const visibleScreenProjectGroup = filterGroup(screenProjectGroup);

  // Pre-filter all groups and flat items
  const visibleDashboardsGroup = filterGroup(dashboardsGroup);
  const visibleStoreManagementGroup = filterGroup(storeManagementGroup);
  const visibleUserManagementGroup = filterGroup(userManagementGroup);
  const visibleQaManagementGroup = filterGroup(qaManagementGroup);
  const visibleDataManagementGroup = filterGroup(dataManagementGroup);
  const visibleKpiGroup = filterGroup(kpiGroup);
  const visibleMaintenance = filterGroup(Maintenance);
  const visibleHighLevelMgmtGroup = filterGroup(highLevelMgmtGroup);
  const visibleHiringManagementGroup = filterGroup(hiringManagementGroup);
  const visibleInventoryManagementGroup = filterGroup(inventoryManagementGroup);
  const visibleToolboxGroup = filterGroup(toolboxGroup);

  /* ---- Helper: render a single flat nav link ---- */
  const renderNavLink = (item: NavItem) => {
    const basePath = `/${locale}/dashboard`;
    const isActive =
      pathname === item.href ||
      (item.href !== basePath && pathname.startsWith(item.href));
    const unreadCount = getUnreadCount(item);

    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          collapsed && "justify-center px-2"
        )}
      >
        <div className="relative shrink-0">
          <item.icon className="h-5 w-5" />
          {collapsed && <NotificationCountBadge count={unreadCount} variant="corner" />}
        </div>
        {!collapsed && (
          <span className="truncate inline-flex items-center gap-2.5">
            {item.title}
            <NotificationCountBadge count={unreadCount} />
          </span>
        )}
      </Link>
    );
  };

  return (
    <div
      data-font-scope="primary"
      className={cn(
        "font-heading flex h-full flex-col border-r bg-sidebar transition-all duration-300",
        collapsed ? "w-16" : "w-64"
      )}
    >
      {/* Unified logo + store selector header */}
      <div className="flex h-14 items-center border-b px-2 sm:px-3">
        {collapsed ? (
          <button
            className="flex w-full items-center justify-center rounded-md p-1 hover:bg-sidebar-accent transition-colors"
            onClick={() => setIsStoreModalOpen(true)}
            aria-label="Select store"
          >
            <Image
              src="/logo.svg"
              alt="Area 14 Logo"
              width={32}
              height={32}
              className="h-8 w-8"
            />
          </button>
        ) : (
          <button
            className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 hover:bg-sidebar-accent transition-colors text-start"
            onClick={() => setIsStoreModalOpen(true)}
          >
            <Image
              src="/logo.svg"
              alt="Area 14 Logo"
              width={32}
              height={32}
              className="h-8 w-8 shrink-0"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-sidebar-foreground leading-none truncate">
                Area 14
              </p>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {currentStoreName}
                {currentStoreId ? ` – ${currentStoreId}` : ""}
              </p>
            </div>
            {/* Hidden below md: on mobile this sidebar renders inside the
                Sheet drawer, where the fixed top-4 end-4 close button
                overlaps this icon. */}
            <ChevronsUpDown className="hidden h-4 w-4 shrink-0 text-muted-foreground md:block" />
          </button>
        )}
      </div>

      {/* Store Selection Modal */}
      <Dialog open={isStoreModalOpen} onOpenChange={setIsStoreModalOpen}>
        <DialogContent className="w-[95vw] sm:w-full">
          <DialogHeader>
            <DialogTitle>{t("selectStore") || "Select Store"}</DialogTitle>
            <DialogDescription>
              {t("selectStoreDescription") || "Choose a store to manage"}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto">
            {userStores && userStores.length > 0 ? (
              <div className="space-y-2">
                {userStores.map((store) => (
                  <Button
                    key={store.id}
                    variant={
                      selectedStore?.id === store.id ? "default" : "outline"
                    }
                    className="w-full justify-start"
                    onClick={() => {
                      setLocalSelectedStore(store);
                      setSelectedStore(store);
                      setIsStoreModalOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        "me-2 h-4 w-4",
                        selectedStore?.id === store.id
                          ? "opacity-100"
                          : "opacity-0"
                      )}
                    />
                    <span className="truncate">{store.name} - <span className="text-xs">{store.storeId}</span></span>

                  </Button>
                ))}
              </div>
            ) : (
              <div className="p-4 text-center text-sm text-muted-foreground">
                {t("noStoresAvailable") || "No stores available"}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Navigation — scrollable when content overflows */}
      <ScrollArea className="flex-1 overflow-y-auto">
        <nav className="font-heading space-y-1 px-2 sm:px-3 py-2 sm:py-3">
          {/* 1. Dashboards (DSPR Dashboard + Labor Dashboard) */}
          {visibleDashboardsGroup && (
            <SidebarNavGroup
              group={visibleDashboardsGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 1a·1. Business Reports (flat link, right under Dashboard) */}
          {isNavItemVisible(businessReportsItem) && renderNavLink(businessReportsItem)}

          {/* 1·V1. Dashboard V1 (optimized) */}
           {/* {isNavItemVisible(dashboardV1Item) && renderNavLink(dashboardV1Item)} */}

          {/* 1a. Announcements */}
          {renderNavLink(announcementsItem)}

          {/* 1b. Screen Project — a group when two or more pages are reachable, else the one flat link */}
          {visibleScreenProjectGroup && visibleScreenProjectGroup.items.length > 1 ? (
            <SidebarNavGroup
              group={visibleScreenProjectGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          ) : (
            <>
              {isNavItemVisible(screenProjectItem) && renderNavLink(screenProjectItem)}
              {isNavItemVisible(screenMonitoringItem) && renderNavLink(screenMonitoringItem)}
              {isNavItemVisible(screenMediaLibraryItem) && renderNavLink(screenMediaLibraryItem)}
            </>
          )}

          {/* 2. Store Management */}
          {visibleStoreManagementGroup && (
            <SidebarNavGroup
              group={visibleStoreManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 3. User Management */}
          {visibleUserManagementGroup && (
            <SidebarNavGroup
              group={visibleUserManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 4. QA Management */}
          {visibleQaManagementGroup && (
            <SidebarNavGroup
              group={visibleQaManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 5. Data Management */}
          {visibleDataManagementGroup && (
            <SidebarNavGroup
              group={visibleDataManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 5b. KPI. Hidden for now, with its two items in lib/nav/bottom-nav-items.ts: uncomment both together. */}
          {/* {visibleKpiGroup && (
            <SidebarNavGroup
              group={visibleKpiGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )} */}

{/* 6. Maintenance */}
          {visibleMaintenance && (
            <SidebarNavGroup
              group={visibleMaintenance }
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}
          {/* 7. Hiring Management */}
          {visibleHiringManagementGroup && (
            <SidebarNavGroup
              group={visibleHiringManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 7b. Inventory Management */}
          {visibleInventoryManagementGroup && (
            <SidebarNavGroup
              group={visibleInventoryManagementGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 7c. Toolbox */}
          {visibleToolboxGroup && (
            <SidebarNavGroup
              group={visibleToolboxGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 8. High Level Management */}
          {visibleHighLevelMgmtGroup && (
            <SidebarNavGroup
              group={visibleHighLevelMgmtGroup}
              pathname={pathname}
              locale={locale}
              collapsed={collapsed}
              onNavigate={onNavigate}
              getUnreadCount={getUnreadCount}
            />
          )}

          {/* 8. Employees */}
          {/* {isNavItemVisible(employeesItem) && renderNavLink(employeesItem)} */}

          {/* 9. Maintenance */}
          {/* {renderNavLink(maintenanceItem)} */}

          {/* 10. Settings */}
          {/* {isNavItemVisible(settingsItem) && renderNavLink(settingsItem)} */}
        </nav>
      </ScrollArea>

      <Separator />

      {/* Report a problem — replaced the external Support link. Tablets and
          up; brings its own trailing separator so the phone drawer (where
          it's hidden) doesn't show two in a row. */}
      <ReportProblemSidebarButton collapsed={collapsed} onBeforeStart={onNavigate} />

      {/* Impersonate User — super admin only, or while impersonating (so
          the "exit" control stays available even after roles/menus have
          switched to the impersonated user's own permissions). */}
      {(isSuperAdmin() || isImpersonating) && (
        <div className={cn("px-2 sm:px-3 py-2", collapsed && "flex justify-center")}>
          <button
            type="button"
            disabled={isImpersonationLoading}
            onClick={() =>
              isImpersonating ? stopImpersonating() : setIsImpersonateDialogOpen(true)
            }
            title={
              isImpersonating
                ? `Exit Impersonation${user?.name ? ` (${user.name})` : ""}`
                : "Impersonate User"
            }
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors w-full",
              isImpersonating
                ? "text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              collapsed && "justify-center px-2",
              isImpersonationLoading && "opacity-60 cursor-not-allowed"
            )}
          >
            {isImpersonating ? (
              <LogOut className="h-5 w-5 shrink-0" />
            ) : (
              <UserCog className="h-5 w-5 shrink-0" />
            )}
            {!collapsed && (
              <span className="truncate">
                {isImpersonating
                  ? `Exit Impersonation${user?.name ? ` (${user.name})` : ""}`
                  : "Impersonate User"}
              </span>
            )}
          </button>
        </div>
      )}

      <ImpersonateDialog
        open={isImpersonateDialogOpen}
        onOpenChange={setIsImpersonateDialogOpen}
      />

      <Separator />

      {/* User Menu - conditionally rendered */}
      <Feature name="userMenu">
        <div
          className={cn(
            "px-2 sm:px-3 py-2 sm:py-3",
            collapsed && "flex justify-center"
          )}
        >
          <UserMenu collapsed={collapsed} />
        </div>
      </Feature>

    </div>
  );
}
