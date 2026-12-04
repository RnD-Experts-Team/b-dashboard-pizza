"use client";

import { useLocale } from "next-intl";
import { isValidLocale, localeDirections } from "@/lib/i18n/config";

/**
 * The text direction of the current locale. Radix Tabs (and other primitives
 * with roving focus) default to "ltr" and write `dir="ltr"` on their root
 * unless told otherwise, which flips tables and arrow keys inside them in
 * Arabic. Pass this as their `dir`.
 */
export function useLocaleDir(): "ltr" | "rtl" {
  const locale = useLocale();
  return isValidLocale(locale) ? localeDirections[locale] : "ltr";
}
