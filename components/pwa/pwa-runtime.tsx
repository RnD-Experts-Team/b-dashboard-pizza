"use client";

import { useEffect } from "react";
import { INSTALL_PROMPT_EVENT } from "@/lib/pwa/config";
import { usePwaInstallStore } from "@/lib/store/pwa-install.store";

/** Production only: in development the worker would outlive the dev server's own pages. */
const REGISTER_WORKER = process.env.NODE_ENV === "production";

/** Follows the browser's install offer and the moment the app is installed. */
function useInstallState() {
  useEffect(() => {
    const { detect, offered, markInstalled } = usePwaInstallStore.getState();
    const takeOffer = () => {
      if (window.__installPrompt) offered(window.__installPrompt);
    };
    detect();
    takeOffer();
    window.addEventListener(INSTALL_PROMPT_EVENT, takeOffer);
    window.addEventListener("appinstalled", markInstalled);
    return () => {
      window.removeEventListener(INSTALL_PROMPT_EVENT, takeOffer);
      window.removeEventListener("appinstalled", markInstalled);
    };
  }, []);
}

/** Registers the worker that shows the offline page (public/sw.js). */
function useServiceWorker() {
  useEffect(() => {
    if (!REGISTER_WORKER || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((error: unknown) => {
      console.warn("The offline page could not be set up", error);
    });
  }, []);
}

/**
 * Paints the phone's status bar in the colour of the page. The theme is picked in the app
 * (light or dark, and the user's own colours), so a fixed colour in the manifest would not
 * match it. A canvas turns the theme's oklch() into a colour every browser accepts here.
 */
function useStatusBarColor() {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
    const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

    const paint = () => {
      if (!pixel) return;
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = getComputedStyle(document.body).backgroundColor;
      pixel.fillRect(0, 0, 1, 1);
      const [r, g, b] = pixel.getImageData(0, 0, 1, 1).data;
      const color = `rgb(${r}, ${g}, ${b})`;
      if (meta.content !== color) meta.content = color;
    };
    paint();
    // Every theme change goes through <html>: the dark class, or the colour variables on its style.
    const observer = new MutationObserver(paint);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme-id"] });
    return () => {
      observer.disconnect();
      meta.remove();
    };
  }, []);
}

/** The installable app's plumbing. Draws nothing. Mounted by the dashboard and sign-in layouts. */
export function PwaRuntime() {
  useInstallState();
  useServiceWorker();
  useStatusBarColor();
  return null;
}
