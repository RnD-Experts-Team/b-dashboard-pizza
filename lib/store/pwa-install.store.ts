"use client";

import { create } from "zustand";
import type { InstallPromptEvent } from "@/lib/pwa/config";
import { isRunningAsApp, readInstalled, saveInstalled } from "@/lib/pwa/platform";

interface PwaInstallState {
  /** False until the browser has been asked, so nothing flashes on the first paint. */
  ready: boolean;
  /** Installed on this device, or running as the installed app right now. */
  installed: boolean;
  /** The browser's own install offer. Good for one use; null on iPhone and iPad. */
  prompt: InstallPromptEvent | null;
  /** Reads where the page runs. Called once by PwaRuntime. */
  detect: () => void;
  /** The browser offered to install, which it only does when the app is NOT installed. */
  offered: (prompt: InstallPromptEvent) => void;
  markInstalled: () => void;
  /** Shows the browser's install window. False when there is no offer to show. */
  install: () => Promise<boolean>;
}

export const usePwaInstallStore = create<PwaInstallState>()((set, get) => ({
  ready: false,
  installed: false,
  prompt: null,
  detect: () => {
    const asApp = isRunningAsApp();
    if (asApp) saveInstalled(true);
    set({ ready: true, installed: asApp || readInstalled() });
  },
  offered: (prompt) => {
    if (isRunningAsApp()) return;
    saveInstalled(false);
    set({ prompt, installed: false });
  },
  markInstalled: () => {
    saveInstalled(true);
    window.__installPrompt = null;
    set({ installed: true, prompt: null });
  },
  install: async () => {
    const { prompt } = get();
    if (!prompt) return false;
    // An offer can be shown once, whatever the answer. The next click falls back to the steps.
    window.__installPrompt = null;
    set({ prompt: null });
    try {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      if (outcome === "accepted") get().markInstalled();
      return true;
    } catch {
      return false;
    }
  },
}));
