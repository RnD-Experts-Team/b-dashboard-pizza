import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { isValidLocale, localeDirections } from "@/lib/i18n/config";
import { buildManifest } from "@/lib/pwa/config";

/** GET /{locale}/manifest.webmanifest: the dashboard as an installable app. */
export async function GET(_request: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isValidLocale(locale)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const t = await getTranslations({ locale, namespace: "pwa" });
  return NextResponse.json(buildManifest(locale, localeDirections[locale], t("description")), {
    headers: { "Content-Type": "application/manifest+json" },
  });
}
