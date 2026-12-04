"use client";

import { useParams } from "next/navigation";
import { AnnouncementReportView } from "@/components/announcements/reports/announcement-report-view";

/**
 * /dashboard/announcements/reports/:id — one announcement's admin report.
 * The Notifications service decides who may see it (403 → a no-access card).
 */
export default function AnnouncementReportPage() {
  const params = useParams<{ id: string }>();
  const raw = params?.id ?? "";
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;

  if (id === null) {
    // A malformed id: the view shows "not found" the same way the server would.
    return <AnnouncementReportView id={0} />;
  }
  return <AnnouncementReportView key={id} id={id} />;
}
