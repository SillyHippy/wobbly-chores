/* ==========================================================================
   BallIcon.tsx — the one ball in the app.

   Joe, 2026-11-14: "Play is a tennis emoji" — a flying 🎾 reads as a broken
   placeholder, and it is the wrong object entirely (this is a pet toy, not
   Wimbledon). One drawn SVG is used by the Play care button and by the throw
   animation, so the thing on the button is the thing that flies.

   No dependencies, no animation: the caller owns motion via CSS.
   ========================================================================== */

export interface BallIconProps {
  /** Rendered square, in px. */
  size?: number;
  /** Extra class on the <svg>. */
  class?: string;
  /** Accessible name; omit for a decorative ball. */
  title?: string;
}

export function BallIcon(props: BallIconProps) {
  const size = props.size ?? 22;
  return (
    <svg
      class={props.class}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      role={props.title ? 'img' : undefined}
      aria-hidden={props.title ? undefined : 'true'}
      aria-label={props.title}
    >
      <defs>
        <radialGradient id="kc-ball-fill" cx="34%" cy="28%" r="78%">
          <stop offset="0%" stop-color="#FFE9A8" />
          <stop offset="55%" stop-color="#FFC93C" />
          <stop offset="100%" stop-color="#E08A1E" />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="10.4" fill="url(#kc-ball-fill)" stroke="#241533" stroke-width="1.5" />
      {/* two panel seams, so it is a ball and not a dot */}
      <path d="M2.4 8.9c4.4 1.1 9.6 1.2 15-1.6" fill="none" stroke="#C2410C" stroke-width="1.7" stroke-linecap="round" opacity=".85" />
      <path d="M6.1 21.2c1.6-4.6 6.2-8.2 12-9.6" fill="none" stroke="#C2410C" stroke-width="1.7" stroke-linecap="round" opacity=".85" />
      <ellipse cx="8.2" cy="7.4" rx="2.7" ry="1.5" fill="#FFFFFF" opacity=".6" transform="rotate(-26 8.2 7.4)" />
    </svg>
  );
}

export default BallIcon;
