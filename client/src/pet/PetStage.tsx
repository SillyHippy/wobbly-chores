/* ==========================================================================
   PetStage.tsx — the DOM adapter for the string renderer in compose.ts.

   `composePet()` is the single source of truth for pet art (stage, mood,
   skeleton, loadout, house). This component memoises its SVG output per
   (species, stage, mood, loadout, house) and drops it into the page, so the
   screens never need to know how the art is assembled.

   Kept deliberately dumb: no data fetching, no persistence, no layout beyond
   the square the caller asks for.
   ========================================================================== */

import { useMemo } from 'preact/hooks';
import type { PetMood, PetStage as PetStageKey, PetSummary, Rarity } from '../lib/types';
import { composePet } from './compose';
import { blinkTiming } from './interaction';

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
  className?: string;
  onClick?: () => void;
}

const ANIM_CSS = `
.kc-ps { display: block; max-width: 100%; height: auto; }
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
@keyframes kc-ps-pop {
  0% { transform: scale(1); }
  35% { transform: translateY(-10px) scale(1.07); }
  70% { transform: scale(0.97); }
  100% { transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .kc-ps-wrap--anim .kc-pet-rig, .kc-ps-wrap--celebrate .kc-pet-rig, .kc-ps-wrap--anim .kc-eyes { animation: none; }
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

  const markup = useMemo(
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
        showHouse: true
      }).svg,
    // `equippedKey` captures every field that changes the rendered outfits.
    [slug, stage, mood, skeleton, uid, equippedKey, houseSlug]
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

  return (
    <div
      class={wrapClass}
      style={{ width: `${width}px`, height: `${height}px`, '--kc-blink-dur': `${blink.durS}s`, '--kc-blink-delay': `${blink.delayS}s` } as any}
      role="img"
      aria-label={pet?.name ? `${pet.name} the ${pet.speciesName ?? 'pet'}` : 'Your pet'}
      onClick={props.onClick}
    >
      <style>{ANIM_CSS}</style>
      <div class="kc-ps" style={{ width: `${width}px`, height: `${height}px` }} dangerouslySetInnerHTML={{ __html: markup }} />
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
