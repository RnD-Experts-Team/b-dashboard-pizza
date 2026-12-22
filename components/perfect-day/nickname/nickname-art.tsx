import type { ReactNode } from "react";
import type { Nickname } from "@/lib/perfect-day/nickname";
import { cn } from "@/lib/utils";
import styles from "./nickname.module.css";

/*
 * The nine drawings, on a 120 × 120 sheet. They are pictures, so they keep the same paint in
 * every theme. A part that moves has a class of nickname.module.css; it moves only inside
 * `.live` (the reveal), so the small badges stand still.
 */

const INK = "#2b1a3d";

/** Two round eyes with a glint, looking ahead. */
const Eyes = ({ x1, x2, y }: { x1: number; x2: number; y: number }) => (
  <g className={styles.blink}>
    {[x1, x2].map((x) => (
      <g key={x}>
        <ellipse cx={x} cy={y} rx="4" ry="5" fill={INK} />
        <circle cx={x + 1.4} cy={y - 1.8} r="1.5" fill="#fff" />
      </g>
    ))}
  </g>
);

const Shadow = ({ rx = 34 }: { rx?: number }) => <ellipse cx="60" cy="111" rx={rx} ry="4.5" fill={INK} opacity="0.15" />;

const legend = (
  <>
    <Shadow />
    <path d="M36 32H16c0 24 10 34 26 36M84 32h20c0 24-10 34-26 36" fill="none" stroke="#e08a00" strokeWidth="8" strokeLinecap="round" />
    <path d="M32 20h56v28c0 22-11 36-28 36S32 70 32 48z" fill="#ffc72e" />
    <path d="M32 20h15v30c0 16 4 27 11 34C42 83 32 69 32 48z" fill="#ffe07a" />
    <rect x="28" y="15" width="64" height="10" rx="5" fill="#ffd95a" />
    <path d="M54 82h12v13H54z" fill="#e08a00" />
    <path d="M42 94h36l5 16H37z" fill="#7a3b10" />
    <rect x="49" y="99" width="22" height="5" rx="2.5" fill="#ffd95a" />
    <Eyes x1={50} x2={70} y={46} />
    <circle cx="42" cy="55" r="4" fill="#ff8f5a" opacity="0.7" />
    <circle cx="78" cy="55" r="4" fill="#ff8f5a" opacity="0.7" />
    <path d="M51 56q9 11 18 0z" fill="#a8231f" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <g className={styles.twinkle} fill="#fff">
      <path d="M20 8l2.5 6.5L29 17l-6.5 2.5L20 26l-2.5-6.5L11 17l6.5-2.5z" fill="#ff5c8a" />
      <path d="M102 6l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#3da5ff" />
    </g>
  </>
);

const rockstar = (
  <>
    <Shadow rx={30} />
    <g className={styles.rock}>
      <path d="M30 52L17 34l15 4-3-20 15 11 6-21 11 17 13-16 3 20 17-9-5 20 15-1-14 14z" fill="#ff3d8b" />
      <path d="M36 40l-5-14 13 9zM60 34l2-16 8 15zM80 38l12-7-6 12z" fill="#ff8fbd" />
      <circle cx="60" cy="64" r="32" fill="#ffcf9f" />
      <path d="M28 60q2-20 14-24l36 0q14 6 14 24-8-12-32-12T28 60z" fill="#ff3d8b" />
      <path d="M27 55h66v7l-5 2c-1 15-24 15-25 1h-6c-1 14-24 14-25-1l-5-2z" fill={INK} />
      <path d="M39 59h8l-6 9zM70 59h8l-6 9z" fill="#8a6bff" />
      <path d="M44 80q16 17 32 0z" fill="#a8231f" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
      <path d="M48 81.5h24l-2 3.5H50z" fill="#fff" />
      <path d="M70 87q8 12 1 13t-6-10z" fill="#ff5c7a" />
      <circle cx="29" cy="75" r="3" fill="#ffc72e" />
    </g>
    <g className={styles.notes}>
      <path d="M10 74V54l14-4v20" fill="none" stroke="#6a45ff" strokeWidth="4" strokeLinejoin="round" />
      <ellipse cx="7" cy="75" rx="5" ry="4" fill="#6a45ff" />
      <ellipse cx="21" cy="71" rx="5" ry="4" fill="#6a45ff" />
    </g>
    <g className={styles.notesLate}>
      <path d="M106 82V60q8 3 7 12" fill="none" stroke="#00a88f" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="102.5" cy="83" rx="5" ry="4" fill="#00a88f" />
    </g>
  </>
);

const onFire = (
  <>
    <Shadow rx={28} />
    <path className={styles.flame} d="M64 6c3 20 34 32 34 66 0 24-16 38-38 38S22 96 22 72c0-17 9-25 13-40 6 4 10 10 11 17 10-9 17-24 18-43z" fill="#ff4326" />
    <path className={styles.flameFast} d="M63 36c3 15 23 22 23 42 0 18-11 28-26 28S34 96 34 80c0-11 6-16 9-25 5 3 7 7 8 11 6-7 11-18 12-30z" fill="#ff9a1f" />
    <path className={styles.flame} d="M60 62c12 8 15 15 15 24 0 11-7 18-15 18s-15-6-15-17c0-9 7-15 15-25z" fill="#ffe14d" />
    <Eyes x1={52} x2={68} y={83} />
    <path d="M52 91q8 9 16 0z" fill="#a8231f" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
    <g className={styles.sparks} fill="#ffb41f">
      <circle cx="24" cy="42" r="3" />
      <circle cx="96" cy="40" r="3.5" fill="#ff6a3d" />
      <circle cx="86" cy="22" r="2.5" />
    </g>
  </>
);

const smooth = (
  <>
    <Shadow rx={30} />
    <circle cx="60" cy="66" r="38" fill="#ffd23d" />
    <path d="M60 104a38 38 0 0 0 38-38c0-6-1-11-3-16 0 26-16 44-46 52 4 1 7 2 11 2z" fill="#f2a900" />
    <path d="M26 50q4-32 34-32t34 32q-34-12-68 0z" fill="#008f86" />
    <path d="M27 44q33-12 66 0l1 6q-34-12-68 0z" fill="#ff7a2f" />
    <path d="M80 44q28-1 30 9-14 2-29-3z" fill="#006b69" />
    <g className={styles.shades}>
      <path d="M26 57h68v6l-5 2c-2 16-24 16-26 1h-6c-2 15-24 15-26-1l-5-2z" fill={INK} />
      <path d="M36 61h9l-7 10zM69 61h9l-7 10z" fill="#4fd6d2" />
    </g>
    <path d="M45 84q18 13 32-6" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    <path className={styles.twinkle} d="M100 74l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#fff" stroke="#008f86" strokeWidth="1.5" />
  </>
);

const comeback = (
  <>
    <Shadow rx={26} />
    <g className={styles.hero}>
      <path className={styles.cape} d="M44 52q-22 16-34 48 14-4 20 2 8-6 16 0 6-6 14 0l2-46z" fill="#e8283c" />
      <path d="M48 98h10v11H46q0-6 2-11zM64 98h10q2 5 2 11H64z" fill="#e8283c" />
      <path d="M42 62q18-10 38 0l-4 40H46z" fill="#1f7dff" />
      <path d="M61 68l12 6-3 11-9 7-9-7-3-11z" fill="#ffd23d" />
      <path d="M61 87V75M55.5 80l5.5-6 5.5 6" fill="none" stroke="#e8283c" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M78 64Q96 56 95 30" fill="none" stroke="#1f7dff" strokeWidth="11" strokeLinecap="round" />
      <circle cx="95" cy="24" r="9" fill="#ffcf9f" stroke="#f0a86d" strokeWidth="1.5" />
      <path d="M44 65Q30 74 40 86" fill="none" stroke="#1f7dff" strokeWidth="10" strokeLinecap="round" />
      <circle cx="42" cy="87" r="6.5" fill="#ffcf9f" />
      <circle cx="60" cy="38" r="23" fill="#ffcf9f" />
      <path d="M37 36q0-24 24-24 21 0 22 22-8-9-20-9 2 6-2 9-8-6-24 2z" fill="#6b3a1a" />
      <path d="M38 38q22-9 44 0v6q-9 8-17 1h-10q-8 7-17-1z" fill="#0b4fc4" />
      <circle cx="50" cy="42" r="3.5" fill="#fff" />
      <circle cx="70" cy="42" r="3.5" fill="#fff" />
      <path d="M51 51q9 9 18 0z" fill="#a8231f" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
    </g>
  </>
);

const turtle = (
  <>
    <Shadow rx={44} />
    <g className={styles.walk}>
      <path d="M20 84l-13 7 15 3z" fill="#7cc63f" />
      <rect className={styles.stepA} x="27" y="86" width="17" height="23" rx="8" fill="#6ab52e" />
      <rect className={styles.stepB} x="62" y="86" width="17" height="23" rx="8" fill="#6ab52e" />
      <path d="M74 86q8-6 8-22 0-20 16-20 15 0 15 16 0 14-13 16-4 18-20 18z" fill="#8fd94f" />
      <path d="M13 90q0-54 41-54t40 54z" fill="#1f8a4c" />
      <path d="M41 50h25l10 18-12 17H43L31 68z" fill="#ffb52e" />
      <path d="M41 50h25l10 18-12 17H43L31 68zM41 50l-7-7M66 50l7-8M31 68l-15 3M76 68l16 2" fill="none" stroke="#0f6636" strokeWidth="3" strokeLinejoin="round" />
      <rect x="9" y="85" width="88" height="9" rx="4.5" fill="#0f6636" />
      <ellipse cx="101" cy="57" rx="3" ry="4" fill={INK} />
      <circle cx="102" cy="55.5" r="1.2" fill="#fff" />
      <path d="M99 68q5 3 9-1" fill="none" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="94" cy="66" r="3" fill="#ff8f5a" opacity="0.7" />
      <path d="M85 48q10-12 27 0" fill="none" stroke="#ff4d6d" strokeWidth="5" strokeLinecap="round" />
    </g>
  </>
);

const snooze = (
  <>
    <Shadow rx={30} />
    <g className={styles.breathe}>
      <path d="M34 96l-9 13M86 96l9 13" stroke="#7a3b10" strokeWidth="7" strokeLinecap="round" />
      <circle cx="60" cy="70" r="37" fill="#ff5c6c" />
      <circle cx="60" cy="70" r="29" fill="#fff6e0" />
      <path d="M60 45v5M60 90v5M35 70h5M80 70h5" stroke="#c9b58a" strokeWidth="3" strokeLinecap="round" />
      <path d="M25 52Q32 14 74 14q24 2 28 28-10-9-20-6 8 7 11 18-32-16-68-2z" fill="#5046e5" />
      <path d="M40 27l5 4M58 21l3 5M75 28l5 3M52 34l4 4" stroke="#ffe14d" strokeWidth="4" strokeLinecap="round" />
      <path d="M25 55q34-15 69 2" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
      <circle cx="102" cy="45" r="8" fill="#fff" stroke="#c7d2fe" strokeWidth="2" />
      <path d="M42 70q6 5 12 0M66 70q6 5 12 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
      <circle cx="42" cy="79" r="4" fill="#ff8f9c" opacity="0.7" />
      <circle cx="78" cy="79" r="4" fill="#ff8f9c" opacity="0.7" />
      <ellipse cx="60" cy="84" rx="5" ry="6" fill="#a8231f" />
    </g>
    <g fill="none" stroke="#5046e5" strokeLinecap="round" strokeLinejoin="round">
      <path className={styles.zed} d="M97 66h9l-9 10h9" strokeWidth="4" />
      <path className={styles.zedLate} d="M108 52h7l-7 8h7" strokeWidth="3.5" />
    </g>
  </>
);

const couch = (
  <>
    <Shadow rx={48} />
    <path d="M22 103v8M98 103v8" stroke="#5b1a1f" strokeWidth="7" strokeLinecap="round" />
    <rect x="14" y="44" width="92" height="50" rx="14" fill="#e8485a" />
    <path d="M60 48v36" stroke="#c22d44" strokeWidth="3" />
    <g className={styles.slouch}>
      <path d="M36 98q-6-26 0-48 5-26 25-26t24 27q5 22-1 47z" fill="#dda25a" />
      <path d="M36 98q-6-26 0-48 3-15 11-21-6 30 1 69z" fill="#efbd7c" />
      <g fill="#a86d2c">
        <circle cx="70" cy="34" r="2.2" />
        <circle cx="78" cy="58" r="2" />
        <circle cx="45" cy="40" r="2" />
        <circle cx="75" cy="78" r="2.2" />
      </g>
      <circle cx="52" cy="50" r="6.5" fill="#fff" />
      <circle cx="70" cy="50" r="6.5" fill="#fff" />
      <circle cx="53" cy="53" r="3" fill={INK} />
      <circle cx="71" cy="53" r="3" fill={INK} />
      <path d="M45 50a7 7 0 0 1 14 0zM63 50a7 7 0 0 1 14 0z" fill="#c4873f" />
      <path d="M53 65q8 5 16-1" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
    </g>
    <rect x="12" y="80" width="96" height="24" rx="9" fill="#ff6b78" />
    <rect x="5" y="62" width="21" height="44" rx="10" fill="#d1364d" />
    <rect x="94" y="62" width="21" height="44" rx="10" fill="#d1364d" />
    <path d="M39 76q-6 8 2 12M84 74q3 4-4 8" fill="none" stroke="#c4873f" strokeWidth="6" strokeLinecap="round" />
    <path d="M34 85l7-2 4 13-7 2z" fill="#2f3b52" stroke="#2f3b52" strokeWidth="2" strokeLinejoin="round" />
    <g className={styles.pizza}>
      <path d="M69 74l23 4-17 17z" fill="#ffd23d" />
      <path d="M69 74l23 4" stroke="#c4701f" strokeWidth="6" strokeLinecap="round" />
      <circle cx="78" cy="82" r="2.8" fill="#e8283c" />
      <circle cx="76" cy="89" r="2" fill="#e8283c" />
    </g>
  </>
);

const warmingUp = (
  <>
    <Shadow rx={32} />
    <g fill="none" stroke="#ffb41f" strokeWidth="5" strokeLinecap="round">
      <path className={styles.steam} d="M42 34q-8-9 0-18" />
      <path className={styles.steamLate} d="M57 30q-8-10 0-20" />
      <path className={styles.steam} d="M72 34q-8-9 0-18" />
    </g>
    <path d="M84 58h9q15 2 12 17-4 15-25 14" fill="none" stroke="#0b63c4" strokeWidth="8" strokeLinecap="round" />
    <path d="M26 46h64v42q0 20-20 20H46q-20 0-20-20z" fill="#2f8fff" />
    <path d="M26 46h14v40q0 16 10 22h-4q-20 0-20-20z" fill="#74b6ff" />
    <ellipse cx="58" cy="46" rx="32" ry="8" fill="#dcecff" />
    <ellipse cx="58" cy="47" rx="26" ry="5.5" fill="#6b3a1a" />
    <Eyes x1={49} x2={69} y={72} />
    <circle cx="41" cy="81" r="4" fill="#ff8fbd" opacity="0.8" />
    <circle cx="77" cy="81" r="4" fill="#ff8fbd" opacity="0.8" />
    <path d="M51 82q8 9 16 0" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
  </>
);

const ART: Record<Nickname, ReactNode> = { legend, rockstar, onFire, smooth, comeback, turtle, snooze, couch, warmingUp };

interface NicknameArtProps {
  name: Nickname;
  /** Its parts move: the strumming, the flames, the steam. */
  live?: boolean;
  className?: string;
}

/** One nickname's drawing. Decorative: the name is always written beside it. */
export function NicknameArt({ name, live = false, className }: NicknameArtProps) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className={cn("overflow-visible", live && styles.live, className)}>
      {ART[name]}
    </svg>
  );
}
