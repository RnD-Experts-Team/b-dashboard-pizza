import {
  Briefcase,
  Bell,
  CalendarClock,
  Coffee,
  FileBarChart,
  GraduationCap,
  ListChecks,
  Megaphone,
  MessageSquareWarning,
  SprayCan,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { isPerfectDayNotification, isReportNotification } from "@/lib/notifications/notification-routing";
import type { Notification } from "@/types/notification.types";

export type NotificationGroupKey =
  | "tasks"
  | "hiring"
  | "cleaning"
  | "breaks"
  | "tickets"
  | "announcements"
  | "calendar"
  | "courses"
  | "employees"
  | "reports"
  | "other";

export interface NotificationGroup {
  key: NotificationGroupKey;
  label: string;
  icon: LucideIcon;
}

/** Display order of the panel's filter chips. */
export const NOTIFICATION_GROUPS: readonly NotificationGroup[] = [
  { key: "tasks", label: "Your Perfect Day", icon: ListChecks },
  { key: "hiring", label: "Hiring", icon: Briefcase },
  { key: "cleaning", label: "Cleaning", icon: SprayCan },
  { key: "breaks", label: "Breaks", icon: Coffee },
  { key: "tickets", label: "Tickets", icon: MessageSquareWarning },
  { key: "announcements", label: "Announcements", icon: Megaphone },
  { key: "calendar", label: "Calendar", icon: CalendarClock },
  { key: "courses", label: "Courses", icon: GraduationCap },
  { key: "employees", label: "Employees", icon: TrendingUp },
  { key: "reports", label: "Reports", icon: FileBarChart },
  { key: "other", label: "Other", icon: Bell },
];

/**
 * Which filter chip a notification belongs to. Explicit type prefixes only,
 * the same families notification-item.tsx and notification-routing.ts
 * recognise; anything else lands in "other" so it stays reachable.
 */
export function getNotificationGroupKey(notification: Notification): NotificationGroupKey {
  const { type } = notification;
  if (isPerfectDayNotification(type)) return "tasks";
  if (
    type.startsWith("hiring_request") ||
    type.startsWith("shirt_milestone") ||
    type.startsWith("separation_request")
  ) {
    return "hiring";
  }
  if (type.startsWith("cleaning_")) return "cleaning";
  if (type.startsWith("break_")) return "breaks";
  if (type.startsWith("ticket_") || type.startsWith("maintenance_")) return "tickets";
  if (type.startsWith("announcement")) return "announcements";
  if (type.startsWith("calendar_")) return "calendar";
  if (type.startsWith("course_")) return "courses";
  if (type.startsWith("employee_promoted")) return "employees";
  if (isReportNotification(notification)) return "reports";
  return "other";
}

export interface NotificationGroupCount {
  total: number;
  unread: number;
}

/** Total and unread notification counts per group; groups with none are absent. */
export function countByGroup(
  notifications: readonly Notification[]
): Map<NotificationGroupKey, NotificationGroupCount> {
  const counts = new Map<NotificationGroupKey, NotificationGroupCount>();
  for (const notification of notifications) {
    const key = getNotificationGroupKey(notification);
    const entry = counts.get(key) ?? { total: 0, unread: 0 };
    entry.total += 1;
    if (notification.read_at === null) entry.unread += 1;
    counts.set(key, entry);
  }
  return counts;
}
