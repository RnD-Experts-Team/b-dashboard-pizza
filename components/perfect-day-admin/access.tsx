"use client";

import type { ReactNode } from "react";
import type { CanAccessParams } from "@/lib/auth/can-access";
import { useAuthStore } from "@/lib/auth/auth.store";
import { NoAccess } from "./no-access";

/* ────────────────────────────────────────────────────────────────────────── */
/*  Perfect Day setup access. Every route is a Data rule with store scope     */
/*  "none" (head only, `keys handling`), so each probe carries NO storeId —   */
/*  like Workbooks and Tickets. The sidebar item uses the same probe.         */
/* ────────────────────────────────────────────────────────────────────────── */

export const PD_RULES = {
  templates: { service: "Data", method: "GET", path: "/engine/task-templates" },
  createTemplate: { service: "Data", method: "POST", path: "/engine/task-templates" },
  template: { service: "Data", method: "GET", path: "/engine/task-templates/{id}" },
  busyDays: { service: "Data", method: "GET", path: "/engine/busy-days" },
  cashSettings: { service: "Data", method: "GET", path: "/engine/cash-settings" },
  supplierSchedules: { service: "Data", method: "GET", path: "/engine/supplier-schedules" },
} as const satisfies Record<string, CanAccessParams>;

/** Renders its page only when the rule lets the caller in; otherwise a no-access state. */
export function AccessGate({ rule, children }: { rule: CanAccessParams; children: ReactNode }) {
  // Re-runs when the auth rules arrive, so the page opens once they have loaded.
  const allowed = useAuthStore((s) => s.canAccessRoute(rule));
  return allowed ? <>{children}</> : <NoAccess />;
}
