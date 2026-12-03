import type { Metadata } from "next";

/**
 * Same idea as the store stations layout (a standalone, app-like page), minus
 * the web manifest: a manifest would have to carry the secret link as its
 * start_url. Never indexed, and no referrer is sent, so the key in the URL
 * never leaks to another host.
 */
export const metadata: Metadata = {
  title: "Station",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Station",
  },
  icons: {
    apple: "/logo.svg",
  },
};

export default function StationLinkLayout({ children }: { children: React.ReactNode }) {
  return children;
}
