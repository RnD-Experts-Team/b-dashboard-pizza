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

export default async function AuthLayout({ children, params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  return (
    // The page itself never scrolls (globals.css), so this box does: on a small phone, or one
    // held sideways, the form is taller than the screen.
    <div className="h-dvh overflow-y-auto bg-muted/30">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="w-full max-w-4xl">{children}</div>
      </div>
      <PwaRuntime />
    </div>
  );
}
