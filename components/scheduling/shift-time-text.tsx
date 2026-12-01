import { formatTime } from "@/lib/scheduling/constants";

/** "12 PM", "9:30 AM": the clock time without ":00", for a narrow card. */
function shortTime(time: string): string {
  const full = formatTime(time);
  return full.replace(":00 ", " ");
}

/**
 * A shift card's time line.
 *
 * With `fit`, the card is a size container and the time shortens itself
 * ("12 PM - 5 PM") when the card is too narrow for "12:00 PM - 5:00 PM" — the
 * full-screen view, where seven days share a laptop screen. Only there: on the
 * page the cards keep the full time, and a size container inside the page's
 * auto-width table would change how its columns are measured.
 */
export function ShiftTimeText({
  start,
  end,
  fit,
}: {
  start: string;
  end: string;
  fit?: boolean;
}) {
  const full = `${formatTime(start)} - ${formatTime(end)}`;
  if (!fit) return <span className="truncate">{full}</span>;
  return (
    <>
      <span className="truncate @max-[9.5rem]:hidden">{full}</span>
      <span className="hidden truncate @max-[9.5rem]:inline">
        {shortTime(start)} - {shortTime(end)}
      </span>
    </>
  );
}

/** The class a card's root needs for `fit` to measure it. */
export const FIT_TIME_CONTAINER = "@container";

/** On the narrowest cards (a 1024px window) the clock icon gives its room to the time. */
export const FIT_TIME_ICON = "@max-[6.5rem]:hidden";
