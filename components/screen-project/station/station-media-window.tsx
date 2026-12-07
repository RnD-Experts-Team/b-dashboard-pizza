"use client";

import { useEffect, useState } from "react";
import { useStationMediaAsset } from "@/lib/hooks/use-station-media-asset";
import type { StationMedia } from "@/types/screen-project-media.types";
import { DISPLAY_CHANNEL, type DisplayChannelMsg, MEDIA_WINDOW_MARKER } from "./display-mode";

/** The station page may open after this window: ask again until it answers. */
const HELLO_RETRY_MS = 5_000;

/**
 * The second monitor of a station, when the station page is on the other one:
 * only the station's media library item, or the background logo. It never
 * joins the call and never asks the server for anything new: the station page
 * in the same browser tells it which media to show (BroadcastChannel), and the
 * bytes come from the media cache the station page already filled. Always muted.
 */
export function StationMediaWindow() {
  const [primary, setPrimary] = useState<StationMedia | null>(null);
  const [heard, setHeard] = useState(false);

  useEffect(() => {
    document.title = `Station media ${MEDIA_WINDOW_MARKER}`;
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(DISPLAY_CHANNEL);
    const hello: DisplayChannelMsg = { type: "hello" };
    channel.onmessage = (e: MessageEvent<DisplayChannelMsg>) => {
      if (e.data?.type !== "primary") return;
      setPrimary(e.data.media ?? null);
      setHeard(true);
    };
    channel.postMessage(hello);
    const retry = setInterval(() => channel.postMessage(hello), HELLO_RETRY_MS);
    return () => {
      clearInterval(retry);
      channel.close();
    };
  }, []);

  const { media, src } = useStationMediaAsset(primary, { enabled: heard });
  const [failedId, setFailedId] = useState<StationMedia["id"] | null>(null);
  const showMedia = media && src && failedId !== media.id;

  if (showMedia && media.type === "image") {
    return (
      <div className="absolute inset-0 bg-black">
        <img src={src} alt="" onError={() => setFailedId(media.id)} className="absolute inset-0 h-full w-full object-contain" />
      </div>
    );
  }
  if (showMedia) {
    return (
      <div className="absolute inset-0 bg-black">
        <video
          src={src}
          autoPlay
          loop
          muted
          playsInline
          onError={() => setFailedId(media.id)}
          className="absolute inset-0 h-full w-full object-cover"
        />
      </div>
    );
  }
  return (
    <div className="absolute inset-0 bg-white">
      <img src="/report-logo.png" alt="" aria-hidden className="absolute inset-0 m-auto max-h-[55%] max-w-[70%] object-contain p-6" />
    </div>
  );
}
