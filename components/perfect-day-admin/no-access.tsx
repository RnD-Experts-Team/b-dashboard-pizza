"use client";

import { ShieldAlert } from "lucide-react";
import { useTranslations } from "next-intl";

/** Shown instead of a Perfect Day setup page when its upstream auth rule does not let the user in. */
export function NoAccess() {
  const t = useTranslations("perfectDayAdmin");
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24 text-center">
      <ShieldAlert className="h-10 w-10 text-muted-foreground" />
      <div className="space-y-1">
        <p className="font-medium">{t("noAccess.title")}</p>
        <p className="text-sm text-muted-foreground">{t("noAccess.body")}</p>
      </div>
    </div>
  );
}
