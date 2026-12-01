/* ==========================================================================
   PetStage.tsx — the DOM adapter for the string renderer in compose.ts.

   `composePet()` is the single source of truth for pet art (stage, mood,
   skeleton, loadout, house). This component memoises its SVG output per
   (species, stage, mood, loadout, house) and drops it into the page, so the
   screens never need to know how the art is assembled.

   Kept deliberately dumb: no data fetching, no persistence, no layout beyond
   the square the caller asks for. The ONE exception is `turnable`, which asks
   for a second pass painted from behind so <Turntable> can dissolve to it —
   the CSS here reads `--kc-yaw-*` and never owns the gesture.
   ========================================================================== */

import { useMemo, useRef } from 'preact/hooks';
import type { PetMood, PetStage as PetStageKey, PetSummary, Rarity } from '../lib/types';
import { composePet } from './compose';
import { getSpecies } from './creatures';
import { getHouse } from './outfits';
import { blinkTiming } from './interaction';
import { pokePet } from './clock';

export interface StageLoadoutItem {
  slug: string;
  svgKey?: string;
  slot?: string;
  colorHex?: string | null;
  rarity?: Rarity | string;
}

export interface PetStageProps {
  pet?: PetSummary | null;
  /** Stable id used to namespace gradient ids when the same pet renders twice. */
  petId?: string;
  speciesSlug?: string | null;
  /** Alias kept for callers that pass `species`. */
  species?: string | null;
  stage?: PetStageKey;
  mood?: PetMood;
  isSkeleton?: boolean;
  hunger?: number;
  equipped?: StageLoadoutItem[];
  houseSlug?: string | null;
  size?: number;
  width?: number;
  height?: number;
  /** Idle bob. Off while celebrating so the pop animation reads cleanly. */
  animate?: boolean;
  celebrating?: boolean;
  /**
   * Render the rear view too, and let --kc-yaw-front/--kc-yaw-back cross-fade
   * the two. Only does anything for species that declare hasBackView.
   */
  turnable?: boolean;
  className?: string;
  onClick?: () => void;
}

const ANIM_CSS = `
.kc-ps { display: block; max-width: 100%; height: auto; position: relative; transform: translateY(var(--kc-hop, 0px)) scaleY(var(--kc-squash, 1)); }
.kc-ps-wrap { display: flex; align-items: center; justify-content: center; }
.kc-ps-wrap--anim .kc-pet-rig { transform-origin: 100px 178px; animation: kc-ps-bob 3.4s ease-in-out infinite; }
.kc-ps-wrap--celebrate .kc-pet-rig { transform-origin: 100px 178px; animation: kc-ps-pop 900ms cubic-bezier(.2,1.4,.4,1) 2; }
.kc-ps-wrap--hungry .kc-pet-rig { animation-duration: 5.2s; }
/* A3 eye blink: ~126ms close, 2.8-5s interval, per-pet random start. Squashes the existing .kc-eyes rig group. */
.kc-ps-wrap--anim .kc-eyes { transform-box: fill-box; transform-origin: center; animation: kc-ps-blink var(--kc-blink-dur, 4s) ease-in-out var(--kc-blink-delay, 1s) infinite; }
@keyframes kc-ps-blink {
  0%, 95%, 100% { transform: scaleY(1); }
  97.5% { transform: scaleY(0.08); }
}
@keyframes kc-ps-bob {
  0%, 100% { transform: translateY(0) rotate(-1.1deg); }
  50% { transform: translateY(-5px) rotate(1.1deg); }
}

/* ------------------------------------------------------- toy-render puppet
   Idle life lives here, not in JS: the body breathes from the ground line,
   the head lags a beat behind it, ears/floof sway and the tail counter-swings.
   Only transform/opacity animate; every blur filter sits on a static sibling.
   --kc-i staggers a row of pets so they never breathe in lockstep. */
.kc-ps-wrap--anim .kc-j-body { transform-box: view-box; transform-origin: 100px 178px; animation: kc-breathe 4.2s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s); }
.kc-ps-wrap--anim .kc-j-head { transform-box: view-box; transform-origin: 100px 128px; animation: kc-head-lag 4.2s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s + 0.18s); }
.kc-ps-wrap--anim .kc-sway { transform-box: fill-box; transform-origin: 50% 95%; animation: kc-sway 5.4s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.53s); }
.kc-ps-wrap--anim .kc-sway:nth-of-type(2),
.kc-ps-wrap--anim .kc-sway.r { animation-delay: calc(var(--kc-i, 0) * -0.53s - 2.7s); }
.kc-ps-wrap--anim .kc-tail { transform-box: view-box; transform-origin: 100px 168px; animation: kc-tail-sway 3.6s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.41s); }
.kc-ps-wrap--anim .kc-shadow-sway { transform-box: view-box; transform-origin: 100px 181px; animation: kc-shadow-breathe 4.2s ease-in-out infinite; animation-delay: calc(var(--kc-i, 0) * -0.37s); }
@keyframes kc-breathe {
  0%, 100% { transform: scale(1, 1); }
  50% { transform: scale(1.018, 0.982); }
}
@keyframes kc-head-lag {
  0%, 100% { transform: translateY(0) rotate(0.5deg); }
  50% { transform: translateY(-1.4px) rotate(-0.6deg); }
}
@keyframes kc-sway {
  0%, 100% { transform: rotate(0deg); }
  50% { transform: rotate(4.5deg); }
}
@keyframes kc-tail-sway {
  0%, 100% { transform: rotate(-2.5deg); }
  50% { transform: rotate(3.5deg); }
}
@keyframes kc-shadow-breathe {
  0%, 100% { transform: scaleX(1); opacity: .96; }
  50% { transform: scaleX(1.025); opacity: 1; }
}
@keyframes kc-ps-pop {
  0% { transform: scale(1); }
  35% { transform: translateY(-10px) scale(1.07); }
  70% { transform: scale(0.97); }
  100% { transform: scale(1); }
}

/* ------------------------------------------------------------- turntable
   The 2.5D spin. Each paint layer carries a fake Z in --kc-depth; the head
   (1.2) travels further than the torso (1.0) and the far arm (0.6) travels the
   other way, which is what sells the rotation without a 3D engine. */
.kc-ps .kc-pet-anchor { transform-box: view-box; transform-origin: 100px 178px; transform: scaleX(var(--kc-yaw-squash, 1)); }
.kc-ps .kc-depth { transform: translateX(calc(var(--kc-yaw-s, 0) * (var(--kc-depth, 1) - 1) * 11px)); }
.kc-ps__side { position: absolute; inset: 0; transform-origin: 50% 82%; }
.kc-ps__side--front { opacity: 1; }
.kc-ps--turn .kc-ps__side--front { opacity: var(--kc-yaw-front, 1); }
.kc-ps--turn .kc-ps__side--back { opacity: var(--kc-yaw-back, 0); pointer-events: none; }
.kc-ps:not(.kc-ps--turn) .kc-ps__side { position: static; }
.kc-ps--turn .kc-ps__side { position: absolute; }
.kc-ps__room { position: absolute; inset: 0; pointer-events: none; }
.kc-ps__room svg, .kc-ps__side svg { display: block; width: 100%; height: 100%; }

@media (prefers-reduced-motion: reduce) {
  .kc-ps-wrap--anim .kc-pet-rig, .kc-ps-wrap--celebrate .kc-pet-rig, .kc-ps-wrap--anim .kc-eyes,
  .kc-ps-wrap--anim .kc-j-body, .kc-ps-wrap--anim .kc-j-head, .kc-ps-wrap--anim .kc-sway,
  .kc-ps-wrap--anim .kc-tail, .kc-ps-wrap--anim .kc-shadow-sway { animation: none; }
}
`;

function loadoutKey(items: StageLoadoutItem[]): string {
  if (!items.length) return '';
  return items
    .map((i) => `${i.slot ?? ''}:${i.svgKey ?? i.slug}:${i.colorHex ?? ''}`)
    .sort()
    .join('|');
}

export function PetStage(props: PetStageProps) {
  const pet = props.pet ?? null;
  const size = props.size ?? 220;
  const width = props.width ?? size;
  const height = props.height ?? size;

  const slug = props.speciesSlug ?? props.species ?? pet?.speciesSlug ?? 'capybara';
  const stage = props.stage ?? pet?.stage ?? 'adult';
  const mood = props.mood ?? pet?.mood ?? 'idle';
  const skeleton = props.isSkeleton ?? pet?.isSkeleton ?? false;
  const equipped = props.equipped ?? pet?.equipped ?? [];
  const houseSlug = props.houseSlug ?? pet?.houseSlug ?? null;
  const uid = props.petId ?? pet?.id ?? slug;

  const equippedKey = loadoutKey(equipped);
  /**
   * Can this species actually be turned? Only species with a painted rear view can.
   *
   * This used to be decided AFTER composing, from `composed.hasBackView`, while the compose call
   * was already told `showHouse: !wantsTurn` — so every species WITHOUT a back view (all of them
   * except the wobbly avatar) composed with the house suppressed, then failed the turn check and
   * never painted the room separately either. Result: a bought Spaceship House rendered the plain
   * page background behind the pet while the plaque said "Spaceship House". Read the capability
   * from the species table up front so `turn` and the house decision cannot disagree.
   */
  const canTurn = useMemo(() => getSpecies(slug).hasBackView === true, [slug]);
  const turn = props.turnable === true && canTurn;

  const composed = useMemo(
    () =>
      composePet({
        speciesSlug: slug,
        stage,
        mood,
        isSkeleton: skeleton,
        uid,
        equipped: equipped.map((item) => ({
          slug: item.slug,
          svgKey: item.svgKey,
          slot: item.slot,
          colorHex: item.colorHex ?? null,
          rarity: item.rarity as Rarity | undefined
        })),
        houseSlug,
        // when the stage can turn, the room is painted ONCE outside the two
        // cross-fading sides, otherwise it would fade to half alpha at 90deg
        showHouse: !turn,
        shadow: !turn
      }),
    // `equippedKey` captures every field that changes the rendered outfits.
    [slug, stage, mood, skeleton, uid, equippedKey, houseSlug, turn]
  );

  const room = useMemo(
    () => (turn ? getHouse(houseSlug).svg : ''),
    [turn, houseSlug]
  );

  const backMarkup = useMemo(
    () =>
      turn
        ? composePet({
            speciesSlug: slug,
            stage,
            mood,
            isSkeleton: skeleton,
            uid: `${uid}-b`,
            equipped: equipped.map((item) => ({
              slug: item.slug,
              svgKey: item.svgKey,
              slot: item.slot,
              colorHex: item.colorHex ?? null,
              rarity: item.rarity as Rarity | undefined
            })),
            houseSlug,
            showHouse: false,
            shadow: false,
            view: 'back'
          }).svg
        : '',
    [turn, slug, stage, mood, skeleton, uid, equippedKey, houseSlug]
  );

  const animate = props.animate !== false && !props.celebrating;

  const wrapClass = [
    'kc-ps-wrap',
    animate ? 'kc-ps-wrap--anim' : '',
    props.celebrating ? 'kc-ps-wrap--celebrate' : '',
    mood === 'hungry' ? 'kc-ps-wrap--hungry' : '',
    props.className ?? ''
  ]
    .filter(Boolean)
    .join(' ');

  const blink = blinkTiming(uid, mood);
  // Stable 0..5 index so a row of pets never breathes in lockstep.
  const stagger = (() => {
    let h = 0;
    for (let i = 0; i < uid.length; i++) h = (Math.imul(h, 31) + uid.charCodeAt(i)) | 0;
    return Math.abs(h) % 6;
  })();
  const wrapRef = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={wrapRef}
      class={wrapClass}
      style={{ width: `${width}px`, height: `${height}px`, '--kc-blink-dur': `${blink.durS}s`, '--kc-blink-delay': `${blink.delayS}s`, '--kc-i': String(stagger) } as any}
      role="img"
      aria-label={pet?.name ? `${pet.name} the ${pet.speciesName ?? 'pet'}` : 'Your pet'}
      onClick={props.onClick}
      onPointerDown={() => pokePet(wrapRef.current, 1)}
    >
      <style>{ANIM_CSS}</style>
      <div class={turn ? 'kc-ps kc-ps--turn' : 'kc-ps'} style={{ width: `${width}px`, height: `${height}px` }}>
        {turn && (
          <div
            class="kc-ps__room"
            aria-hidden="true"
            dangerouslySetInnerHTML={{
              __html:
                `<svg class="kc-pet-svg" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">` +
                `<ellipse class="kc-pet-shadow" cx="100" cy="182" rx="40" ry="7" fill="#241533" opacity=".22"/>` +
                `<g class="kc-room" aria-hidden="true">${room}</g></svg>`
            }}
          />
        )}
        <div
          class="kc-ps__side kc-ps__side--front"
          style={{ width: `${width}px`, height: `${height}px` }}
          dangerouslySetInnerHTML={{ __html: composed.svg }}
        />
        {turn && (
          <div
            class="kc-ps__side kc-ps__side--back"
            style={{ width: `${width}px`, height: `${height}px` }}
            aria-hidden="true"
            dangerouslySetInnerHTML={{ __html: backMarkup }}
          />
        )}
      </div>
    </div>
  );
}

/** Small square crop for lists, parade rows and the starter picker. */
export interface CreatureThumbnailProps {
  pet?: PetSummary | null;
  speciesSlug?: string | null;
  species?: string | null;
  stage?: PetStageKey;
  mood?: PetMood;
  isSkeleton?: boolean;
  equipped?: StageLoadoutItem[];
  size?: number;
  width?: number;
  height?: number;
  className?: string;
}

export function CreatureThumbnail(props: CreatureThumbnailProps) {
  const size = props.size ?? 48;
  const slug = props.speciesSlug ?? props.species ?? props.pet?.speciesSlug ?? 'capybara';
  const stage = props.stage ?? props.pet?.stage ?? 'adult';
  const mood = props.mood ?? props.pet?.mood ?? 'idle';
  const skeleton = props.isSkeleton ?? props.pet?.isSkeleton ?? false;
  const equipped = props.equipped ?? props.pet?.equipped ?? [];
  const equippedKey = loadoutKey(equipped);

  const markup = useMemo(
    () =>
      composePet({
        speciesSlug: slug,
        stage,
        mood,
        isSkeleton: skeleton,
        uid: `thumb-${props.pet?.id ?? slug}`,
        equipped: equipped.map((item) => ({
          slug: item.slug,
          svgKey: item.svgKey,
          slot: item.slot,
          colorHex: item.colorHex ?? null
        })),
        showHouse: false,
        shadow: false
      }).svg,
    [slug, stage, mood, skeleton, props.pet?.id, equippedKey]
  );

  return (
    <div
      class={['kc-ps', 'kc-ps--thumb', props.className ?? ''].filter(Boolean).join(' ')}
      style={{ width: `${size}px`, height: `${size}px`, lineHeight: 0 }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export default PetStage;
