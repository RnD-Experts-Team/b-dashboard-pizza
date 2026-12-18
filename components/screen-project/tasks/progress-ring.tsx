const HALF = 2;
const VIEW_SIZE = 14;
const CENTER = VIEW_SIZE / HALF;
const RADIUS = 5.5;
const STROKE_WIDTH = 2;
const TRACK_OPACITY = 0.25;
const CIRCUMFERENCE = HALF * Math.PI * RADIUS;
const START_ANGLE = -90;

interface ProgressRingProps {
  /** Share of the day done, 0 to 1. Anything outside is clamped. */
  fraction: number;
  className?: string;
}

/** A 14 px ring that fills as the day's tasks get done; it takes the text colour of its parent. */
export function ProgressRing({ fraction, className }: ProgressRingProps) {
  const filled = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0)) * CIRCUMFERENCE;
  return (
    <svg viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`} className={className ?? "size-3.5 shrink-0"} aria-hidden="true">
      <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="currentColor" strokeOpacity={TRACK_OPACITY} strokeWidth={STROKE_WIDTH} />
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE_WIDTH}
        strokeLinecap="round"
        strokeDasharray={`${filled.toFixed(1)} ${CIRCUMFERENCE.toFixed(1)}`}
        transform={`rotate(${START_ANGLE} ${CENTER} ${CENTER})`}
        className="transition-[stroke-dasharray] duration-300 motion-reduce:transition-none"
      />
    </svg>
  );
}
