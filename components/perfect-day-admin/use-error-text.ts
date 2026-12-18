"use client";

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { PerfectDayError, type PerfectDayErrorCode } from "@/lib/api/services/perfect-day-admin.service";

/** The i18n key (under `perfectDayAdmin.errors`) for each failure; validation uses the upstream's own message. */
const KEY_BY_CODE: Record<PerfectDayErrorCode, string> = {
  NOT_AUTHENTICATED: "notAuthenticated",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "notFound",
  VALIDATION_ERROR: "validation",
  BUSY: "busy",
  TIMEOUT: "timeout",
  NETWORK_ERROR: "network",
  SERVER_ERROR: "server",
  UNKNOWN: "unknown",
};

/** Words a failed call in plain language. */
export function useErrorText(): (err: unknown) => string {
  const t = useTranslations("perfectDayAdmin");
  return useCallback(
    (err: unknown) => {
      if (!(err instanceof PerfectDayError)) return t("errors.unknown");
      if (err.code === "VALIDATION_ERROR" && err.message) return err.message;
      return t(`errors.${KEY_BY_CODE[err.code]}`);
    },
    [t],
  );
}
