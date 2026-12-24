/** Where the install steps differ: iPhone/iPad (Share menu) or any other browser (its own menu). */
export type InstallPlatform = "ios" | "other";

/** iPadOS says it is a Mac; a Mac has no touch screen. */
export function installPlatform(): InstallPlatform {
  const { userAgent, platform, maxTouchPoints } = navigator;
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (platform === "MacIntel" && maxTouchPoints > 1);
  return ios ? "ios" : "other";
}

const APP_MODES = ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"] as const;

/** True when the page runs as the installed app rather than in a browser tab. */
export function isRunningAsApp(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || APP_MODES.some((mode) => window.matchMedia(`(display-mode: ${mode})`).matches);
}

const INSTALLED_KEY = "app-installed";

export function readInstalled(): boolean {
  try {
    return localStorage.getItem(INSTALLED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveInstalled(installed: boolean): void {
  try {
    if (installed) localStorage.setItem(INSTALLED_KEY, "1");
    else localStorage.removeItem(INSTALLED_KEY);
  } catch {
    /* storage blocked: the button simply shows again after a reload */
  }
}
