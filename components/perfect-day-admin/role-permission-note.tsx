"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import type { RoleCatalog } from "@/lib/hooks/use-perfect-day-admin";

/** A link to the Roles page, where the head grants permissions. */
function RolesLink({ children }: { children: ReactNode }) {
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  return (
    <Link href={`/${locale}/dashboard/roles`} className="underline underline-offset-2 hover:text-foreground">
      {children}
    </Link>
  );
}

/** The `<link>` tag of the rich messages. */
function rolesLink(chunks: ReactNode) {
  return <RolesLink>{chunks}</RolesLink>;
}

interface HintProps {
  /** A rich message under `perfectDayAdmin` with a `<link>` tag. */
  messageKey: "details.overseersAll";
}

/** A muted line that ends in a link to the Roles page. */
export function RolesPageHint({ messageKey }: HintProps) {
  const t = useTranslations("perfectDayAdmin");
  return <p className="text-xs text-muted-foreground">{t.rich(messageKey, { link: rolesLink })}</p>;
}

interface WarningProps {
  /** The picked roles to check. */
  roles: string[];
  /** A role passes when it holds at least one of these permissions. */
  anyOf: readonly string[];
  catalog: RoleCatalog;
  /** A rich message under `perfectDayAdmin`, with `{role}` and a `<link>` tag. */
  messageKey: "details.overseerWarning" | "types.approverWarning";
}

/** One amber line for each picked role that lacks the permission, so nothing is configured and silently unseen. */
export function RolePermissionNote({ roles, anyOf, catalog, messageKey }: WarningProps) {
  const t = useTranslations("perfectDayAdmin");

  const lacking = roles.filter((role) => {
    const held = catalog.permissionsOf(role);
    return held !== null && !anyOf.some((permission) => held.has(permission));
  });
  if (lacking.length === 0) return null;

  return (
    <div className="space-y-1">
      {lacking.map((role) => (
        <p key={role} role="status" className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t.rich(messageKey, { role, link: rolesLink })}</span>
        </p>
      ))}
    </div>
  );
}
