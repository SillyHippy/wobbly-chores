/* ==========================================================================
   HouseMoveIn.tsx — the 1600ms move-in vignette (blueprint §4.2 State C).

   Timeline (one-shot, exactly the blueprint's):
      0ms     camera dollies in   scale 1 -> 1.12 (600ms, --kc-ease-out)
      0-600ms the pet walks in from the room's door side (translateX(-90px) -> 0, 3-step wiggle)
      1100ms  🏠 Home sweet home! speech bubble pops
      1400ms  hearts fire
      1600ms  camera eases back to 1.0, overlay unmounts

   Any tap skips it. It never plays twice for the same house on the same device
   (`kc.houseSeen.<slug>`, owned by HomeScreen — this component is dumb about persistence).
   Under `prefers-reduced-motion` there is no dolly and no walk: a plain cross-fade instead.

   The camera/pet movement is authored in kid.css against `.kc-hero.is-movein`, because the pet
   art is a sibling of this overlay, not a child of it.
   ========================================================================== */

import { useEffect } from 'preact/hooks';

export const MOVEIN_MS = 1600;
export const MOVEIN_REDUCED_MS = 700;

export interface HouseMoveInProps {
  /** DB house slug — used only as a stable animation key, never for art. */
  slug: string;
  houseName: string;
  reduced?: boolean;
  onDone: () => void;
}

export function HouseMoveIn(props: HouseMoveInProps) {
  const still = Boolean(props.reduced);

  useEffect(() => {
    const id = window.setTimeout(() => props.onDone(), still ? MOVEIN_REDUCED_MS : MOVEIN_MS);
    return () => window.clearTimeout(id);
  }, [props.slug]);

  return (
    <button
      type="button"
      class={still ? 'kc-movein is-still' : 'kc-movein'}
      data-testid="house-movein"
      aria-label={`${props.houseName}! Home sweet home.`}
      onClick={() => props.onDone()}
    >
      {!still && (
        <>
          <span class="kc-movein__bubble" aria-hidden="true">
            🏠 Home sweet home!
          </span>
          <span class="kc-movein__hearts" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <span key={i} style={{ '--kc-i': i } as never}>
                {'\u{1F49B}'}
              </span>
            ))}
          </span>
        </>
      )}
    </button>
  );
}

export default HouseMoveIn;
