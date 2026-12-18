"use client";

import { createContext, useContext } from "react";
import type { CaptureApi } from "@/lib/perfect-day/capture";

/**
 * The Screens view provides the camera screenshot helper; on the Perfect Day
 * page there is none (no live tiles), and the camera button explains that.
 */
const CaptureContext = createContext<CaptureApi | null>(null);

export const CaptureProvider = CaptureContext.Provider;

export const useCaptureApi = (): CaptureApi | null => useContext(CaptureContext);
