"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The browser's own full screen, for a view that already covers the app.
 *
 * Always requested on `document.documentElement`, never on the view's element:
 * the dialogs, menus and toasts it opens are portalled to `<body>`, and only
 * descendants of the full-screen element are drawn while it is full screen —
 * on the view itself they would open invisibly. (Same reasoning as the Screen
 * Project's full screen.)
 *
 * Optional by design. A refusal (no user gesture, an iframe without
 * permission, a browser without the API) is swallowed, and the caller's view
 * simply stays a covering overlay. Leaving the browser's full screen (Esc, F11)
 * only ends the full screen; the view stays open until the caller closes it.
 */
export function useDocumentFullscreen() {
  const [active, setActive] = useState(false);
  // Whether WE asked for it, so leaving only undoes our own request.
  const ours = useRef(false);

  useEffect(() => {
    const sync = () => {
      const on = document.fullscreenElement === document.documentElement;
      if (!on) ours.current = false;
      setActive(on);
    };
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const enter = useCallback(async () => {
    const root = document.documentElement;
    if (document.fullscreenElement || !root.requestFullscreen) return;
    try {
      await root.requestFullscreen({ navigationUI: "hide" });
      ours.current = true;
    } catch {
      // Refused: the covering view is enough on its own.
    }
  }, []);

  const exit = useCallback(async () => {
    if (!ours.current || !document.fullscreenElement) return;
    ours.current = false;
    try {
      await document.exitFullscreen();
    } catch {
      // Already gone.
    }
  }, []);

  // Never leave the browser full screen behind the view that asked for it.
  useEffect(
    () => () => {
      if (ours.current && document.fullscreenElement) {
        ours.current = false;
        void document.exitFullscreen().catch(() => {});
      }
    },
    [],
  );

  return { active, enter, exit };
}
