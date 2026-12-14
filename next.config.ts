import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const isDev = process.env.NODE_ENV === "development";
const apiUrl = process.env.NEXT_PUBLIC_API_URL || "";

// Extract the base domain from API URL for CSP
const getApiDomain = (url: string): string => {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "";
  }
};

const apiDomain = getApiDomain(apiUrl);
// NOTE: DSPR, DATA, QA, SENSORS, MAINTENANCE and SCREEN_PROJECT are reached ONLY
// through same-origin /api proxy routes — the browser never connects to them
// directly, so they are intentionally NOT listed in connect-src below (they are
// covered by 'self'). This keeps the CSP tight and keeps those internal
// hostnames out of the response header.
// LiveKit server — wss:// + https:// for the same host. Must match the
// server_url the Screen Project backend returns, or CSP blocks the connection.
const livekitDomain =
  process.env.SCREEN_PROJECT_LIVEKIT_DOMAIN || "https://screens.lcportal.cloud";
const livekitWss =
  process.env.SCREEN_PROJECT_LIVEKIT_WSS || "wss://screens.lcportal.cloud";
// Laravel Reverb WebSocket — wss:// uses the WS host directly
const reverbWsHost = process.env.NEXT_PUBLIC_REVERB_WS_HOST || "";
const reverbWss = reverbWsHost ? `wss://${reverbWsHost}` : "";
const reverbAuthUrl = process.env.NEXT_PUBLIC_REVERB_AUTH_ENDPOINT || "";
const reverbAuthDomain = getApiDomain(reverbAuthUrl);

// Inventory backend (remote testing host). Data/API calls are proxied through
// app/api/inventory/.../route.ts (server-side, auth-validated) — only the
// item-image storage path still goes through a Next.js rewrite below.
const inventoryApiUrl =
  process.env.NEXT_PUBLIC_INVENTORY_API_URL ||
  "https://inventorytesting.lcportal.cloud/api";
// Bare origin, e.g. "https://inventorytesting.lcportal.cloud" — used for the /storage image path.
const inventoryOrigin =
  getApiDomain(inventoryApiUrl) || "https://inventorytesting.lcportal.cloud";

// PNE LC AI (Lumina) bubble origin. Unset ⇒ production. Hosts the widget
// iframe (frame-src). The dashboard's only bridge call (logout-disconnect) now
// goes through the same-origin proxy at /api/lumina/cookies, so the bridge does
// NOT need to be in connect-src.
const luminaBase =
  process.env.NEXT_PUBLIC_LUMINA_BASE || "https://ai.lcportal.cloud";

// Cleaning Chart backend (AuditApp/QA). Data/API calls are proxied through
// app/api/cleaning/.../route.ts (server-side, auth-validated). Only the task
// completion photos in /storage still go through a Next.js rewrite below so
// they stay same-origin (covered by img-src 'self').
const qaApiUrl =
  process.env.QA_API_URL ||
  process.env.NEXT_PUBLIC_QA_API_URL ||
  "https://qatesting.lcportal.cloud/api";

// Scheduling backend (OperationsPizza). Data/API calls are proxied through
// app/api/scheduling/.../route.ts. Only the published-week screenshots in
// /storage go through the rewrite below, so they stay same-origin.
const operationsApiUrl =
  process.env.OPERATIONS_API_URL ||
  process.env.NEXT_PUBLIC_OPERATIONS_API_URL ||
  "https://operationstesting.lcportal.cloud/api";
const operationsOrigin =
  getApiDomain(operationsApiUrl) || "https://operationstesting.lcportal.cloud";
const qaOrigin = getApiDomain(qaApiUrl) || "https://qatesting.lcportal.cloud/api";

// Hiring backend (HiringPizza). Data/API calls are proxied through
// app/api/v1/.../route.ts. Only the shirt-milestone catalog assets in /storage
// go through the rewrite below. The template SVGs are FETCHED (not just shown
// in an <img>) so the live shirt preview can inline and recolour them — which
// connect-src 'self' would otherwise block, since the hiring host is not listed.
const hiringApiUrl =
  process.env.HIRING_API_URL ||
  process.env.NEXT_PUBLIC_HIRING_API_URL ||
  "https://hiring.lcportal.cloud/api";
const hiringOrigin =
  getApiDomain(hiringApiUrl) || "https://hiring.lcportal.cloud";

// Notifications backend. Announcement data/API calls (and the Giphy proxy and the
// chunked video upload) are proxied through app/api/announcements/**, so connect-src
// 'self' covers them. What the browser loads DIRECTLY is announcement media:
// <img> is already covered by img-src https:, but a <video> src from this host needs
// media-src. Same env chain and fallback as app/api/announcements/_lib/proxy.ts.
// The headers are fixed at build time: restart or rebuild after changing the env.
// If the real media host differs (see docs/ANNOUNCEMENTS.md, open question 7) or
// it does not answer Range requests with 206, replace this with a rewrite like the
// four above.
const notificationsApiUrl =
  process.env.NOTIFICATIONS_API_URL ||
  process.env.NEXT_PUBLIC_NOTIFICATIONS_API_URL ||
  "https://notifications.lcportal.cloud/api";
const notificationsOrigin =
  getApiDomain(notificationsApiUrl) || "https://notifications.lcportal.cloud";

// Toolbox backend (ToolboxPizza). Every Courses call goes through app/api/toolbox/**
// ('self'). What the browser loads DIRECTLY is the lesson video: the API hands out a
// signed `stream_url` (/api/media/course-videos/{id}?…, no bearer, valid 4 h) and the
// <video> element plays it from this host, so it needs media-src. Same env chain and
// fallback as app/api/toolbox/_lib/toolbox-proxy.ts. The headers are fixed at build
// time: restart or rebuild after changing the env. If the real stream host differs or
// it does not answer Range requests with 206 (docs/COURSES.md, "Verified"), replace
// this with a same-origin rewrite like the four above.
const toolboxApiUrl =
  process.env.TOOLBOX_API_URL ||
  process.env.NEXT_PUBLIC_TOOLBOX_API_URL ||
  "https://toolboxtesting.lcportal.cloud/api/v1";
const toolboxOrigin =
  getApiDomain(toolboxApiUrl) || "https://toolboxtesting.lcportal.cloud";

// Chat widget (rdexperts) loaded by app/[locale]/(dashboard)/dashboard/layout.tsx.
// Allowed in script-src / connect-src / frame-src below. Remove with the <Script>.
const CHAT_WIDGET_ORIGIN = "https://chat.rdexperts.tech";

// The station kit's watchdog on the station PC (ScreensPizza/kiosk, docs/SCREEN-PROJECT.md §17):
// the station page reads http://127.0.0.1:47613/facts and posts /page. Station page only.
// Must match KIT_ORIGIN in lib/station-witness/kit-facts.ts.
const STATION_KIT_ORIGIN = "http://127.0.0.1:47613";

/**
 * The Content-Security-Policy. The station page (`/{locale}/station/{key}`) also may reach the
 * station kit on the PC's loopback; it leaves out upgrade-insecure-requests so that one
 * http:// loopback address is never rewritten to https:// (it loads nothing else over http).
 */
function contentSecurityPolicy(stationPage: boolean): string {
  return [
    "default-src 'self'",
    // 'wasm-unsafe-eval' lets the drive-thru mic's RNNoise worklet compile its
    // WebAssembly (not JS eval). Dev's 'unsafe-eval' would hide a missing one.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${CHAT_WIDGET_ORIGIN}${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    // Station media plays from blob: object URLs (cached bytes) served
    // via our same-origin proxy. Without this, <video> falls back to
    // default-src 'self' and blob: playback is blocked.
    // Announcement videos play straight from the Notifications host,
    // course lesson videos from the Toolbox host (signed stream_url).
    // https: lets a station play a video link a manager shares (Screen Project).
    `media-src 'self' blob: https: ${notificationsOrigin} ${toolboxOrigin}`,
    "font-src 'self' data:",
    `connect-src 'self' ${CHAT_WIDGET_ORIGIN}${apiDomain ? ` ${apiDomain}` : ""} ${livekitDomain} ${livekitWss}${reverbWss ? ` ${reverbWss}` : ""}${reverbAuthDomain ? ` ${reverbAuthDomain}` : ""}${isDev ? " ws://localhost:3000 wss://localhost:3000" : ""}${stationPage ? ` ${STATION_KIT_ORIGIN}` : ""}`,
    // youtube.com: YouTube links a manager shares to a station (Screen Project).
    `frame-src 'self' ${luminaBase} ${CHAT_WIDGET_ORIGIN} https://www.youtube.com`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(!isDev && !stationPage ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

const nextConfig: NextConfig = {
  // Security headers
  async headers() {
    return [
      {
        // Apply to all routes
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-XSS-Protection",
            value: "1; mode=block",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=(), interest-cohort=()",
          },
          // HSTS only in production
          ...(!isDev
            ? [
                {
                  key: "Strict-Transport-Security",
                  value: "max-age=31536000; includeSubDomains; preload",
                },
              ]
            : []),
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(false),
          },
        ],
      },
      {
        // The station page: same policy plus the station kit on loopback. Declared last, so
        // its Content-Security-Policy replaces the one above for these paths.
        source: "/:locale/station/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(true),
          },
        ],
      },
    ];
  },
  // Powered by header disabled for security
  poweredByHeader: false,

  // ── Inventory item-image proxy (CORS-free) ───────────────────────────────
  // Data/API calls go through app/api/inventory/.../route.ts instead. Images are
  // static binary passthrough, so a plain rewrite (rather than a route.ts) is enough.
  // `beforeFiles` guarantees this wins over any App Router route matching.
  async rewrites() {
    return {
      beforeFiles: [
        // Item images: /inventory-storage/inventory/items/1/x.jpg → http://127.0.0.1:8000/storage/inventory/items/1/x.jpg
        // Keeps <img> same-origin so the existing CSP (img-src 'self') already allows it.
        {
          source: "/inventory-storage/:path*",
          destination: `${inventoryOrigin}/storage/:path*`,
        },
        // Cleaning task photos: /cleaning-storage/cleaning/x.jpg → {qaOrigin}/storage/cleaning/x.jpg
        // Keeps <img> same-origin so the existing CSP (img-src 'self') already allows it.
        {
          source: "/cleaning-storage/:path*",
          destination: `${qaOrigin}/storage/:path*`,
        },
        // Published-schedule screenshots: /operations-storage/schedules/x.png
        // → {operationsOrigin}/storage/schedules/x.png
        // Keeps <Image> same-origin, so neither the CSP nor next/image's
        // remotePatterns need touching.
        {
          source: "/operations-storage/:path*",
          destination: `${operationsOrigin}/storage/:path*`,
        },
        // Shirt-milestone catalog assets: /hiring-storage/shirt-templates/x.svg
        // → {hiringOrigin}/storage/shirt-templates/x.svg
        // Same-origin is load-bearing here, not just tidy: the preview fetch()es
        // the template SVG to inline it, and connect-src does not list the
        // hiring host (nor would the storage disk send CORS headers).
        {
          source: "/hiring-storage/:path*",
          destination: `${hiringOrigin}/storage/:path*`,
        },
      ],
    };
  },
};

export default withNextIntl(nextConfig);
