import { StationLinkView } from "@/components/screen-project/station/station-link-view";

interface Props {
  params: Promise<{ locale: string; key: string }>;
  searchParams: Promise<{ debug?: string | string[] }>;
}

/**
 * The station page behind a secret link — PUBLIC, no login: the key in the URL
 * plus a secret kept on the device are the only credentials (the link binds to
 * the first device that opens it). Lives outside the (dashboard) group, so
 * there is no auth gate and no dashboard shell. Made for a locked kiosk: it
 * needs no interaction at all. `?debug=1` shows the witness's live readings.
 */
export default async function StationLinkPage({ params, searchParams }: Props) {
  const [{ key }, { debug }] = await Promise.all([params, searchParams]);

  return (
    <main className="h-dvh overflow-hidden bg-background text-foreground">
      <StationLinkView linkKey={key} debug={debug === "1"} />
    </main>
  );
}
