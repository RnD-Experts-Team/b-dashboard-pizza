import type { Metadata } from "next";

/** The installed app's name, on the home screen and in the install steps. */
export const APP_NAME = "Area 14";

/** Light default-theme surface: the splash screen, and the status bar until the page sets its own. */
const SPLASH_COLOR = "#ffffff";

/** Pages that belong to the installable app. Station kiosks and public links (trips, counts) never do. */
const APP_PATH = "^/[a-z]{2}/(dashboard|auth)(/|$)";

/** Set by the inline script below, so an install offer that arrives before React is not lost. */
export const INSTALL_PROMPT_EVENT = "app:installprompt";

/** Chrome's install offer (Android and desktop). Not in TypeScript's DOM types; iPhone and iPad never send it. */
export interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __installPrompt?: InstallPromptEvent | null;
  }
}

/**
 * Inline script for <head>: keeps the browser's install offer for the top bar's download
 * button. The browser sends it once, sometimes before the page's own code has loaded.
 */
export function createInstallPromptScript(): string {
  return `(function(){window.addEventListener("beforeinstallprompt",function(e){if(!new RegExp(${JSON.stringify(APP_PATH)}).test(location.pathname))return;e.preventDefault();window.__installPrompt=e;window.dispatchEvent(new Event(${JSON.stringify(INSTALL_PROMPT_EVENT)}));});})();`;
}

/**
 * Metadata that makes a page part of the installable app. Used by the dashboard and the
 * sign-in layouts only: on a station or a public link it would install the wrong thing.
 */
export function appMetadata(locale: string): Metadata {
  return {
    manifest: `/${locale}/manifest.webmanifest`,
    appleWebApp: { capable: true, statusBarStyle: "default", title: APP_NAME },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

/** The web manifest. One per language, so the app opens in the language it was installed in. */
export function buildManifest(locale: string, dir: "ltr" | "rtl", description: string) {
  return {
    // The same id in every language: changing the language must not make a second app.
    id: "/area14-dashboard",
    name: APP_NAME,
    short_name: APP_NAME,
    description,
    lang: locale,
    dir,
    start_url: `/${locale}/dashboard`,
    scope: "/",
    display: "standalone",
    background_color: SPLASH_COLOR,
    theme_color: SPLASH_COLOR,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
