import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { PwaRuntime } from "@/components/pwa/pwa-runtime";
import { appMetadata } from "@/lib/pwa/config";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return appMetadata(locale);
}

/** Makes every dashboard page part of the installable app. The shell itself is in dashboard/layout.tsx. */
export default async function DashboardGroupLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    <>
      {children}
      <PwaRuntime />
    </>
  );
}
