import { StationLinkView } from "@/components/screen-project/station/station-link-view";
import { StationMediaWindow } from "@/components/screen-project/station/station-media-window";
import { MEDIA_WINDOW_PARAM } from "@/components/screen-project/station/display-mode";

interface Props {
  params: Promise<{ locale: string; key: string }>;
  searchParams: Promise<{ debug?: string | string[]; display?: string | string[] }>;
}

/**
 * The station page behind a secret link — PUBLIC, no login: the key in the URL
 * plus a secret kept on the device are the only credentials (the link binds to
 * the first device that opens it). Lives outside the (dashboard) group, so
 * there is no auth gate and no dashboard shell. Made for a locked kiosk: it
 * needs no interaction at all. `?debug=1` shows the witness's live readings.
 *
 * `?display=media`: the window the kiosk opens on a station's other monitor.
 * It only shows the station's media (fed by the station page in the same
 * browser), never joins the call and never uses the link.
 */
export default async function StationLinkPage({ params, searchParams }: Props) {
  const [{ key }, { debug, display }] = await Promise.all([params, searchParams]);

  if (display === MEDIA_WINDOW_PARAM) {
    return (
      <main className="relative h-dvh overflow-hidden bg-black">
        <StationMediaWindow />
      </main>
    );
  }

  return (
    <main className="h-dvh overflow-hidden bg-background text-foreground">
      <StationLinkView linkKey={key} debug={debug === "1"} />
    </main>
  );
}
