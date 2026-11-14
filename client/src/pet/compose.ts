/* ==========================================================================
   compose.ts — one function that turns (species, stage, mood, loadout, house)
   into a finished 200x200 SVG string.

   Composing a string (rather than a deep component tree) is deliberate: it is
   memoised per loadout hash, keeps a parade row under the DOM budget, and lets
   the exact same markup be used for the stage, a thumbnail, or an export.

   Every piece is wrapped in `<g class="kc-depth" style="--kc-depth:N">`. The N
   is a fake Z: the turntable shifts each layer sideways in proportion to it,
   which is what gives the 2.5D spin its parallax (nearer parts travel further
   than the body, the far arm travels the other way relative to the head).
   ========================================================================== */

import type { PetMood, PetStage } from '../lib/types';
import { buildCreature, getSpecies, renderCreatureLayers, type CreatureOptions } from './creatures';
import { GROUND_Y } from './rig';
import { getHouse, renderOutfits, type LoadoutItem } from './outfits';
import { contactShadow, uidOf } from './material';

export interface ComposeOptions extends CreatureOptions {
  speciesSlug?: string;
  equipped?: LoadoutItem[];
  houseSlug?: string | null;
  showHouse?: boolean;
  shadow?: boolean;
  /** extra classes for the animated rig wrapper */
  rigClass?: string;
  /** skip the outer <svg> and return just the inner groups */
  inner?: boolean;
  /** paint the creature from behind (only species with `hasBackView`) */
  view?: 'front' | 'back';
}

export interface ComposedPet {
  svg: string;
  inner: string;
  label: string;
  speciesSlug: string;
  /** true when this species can be turned to show a real back */
  hasBackView: boolean;
}

function zzz(mood: PetMood): string {
  if (mood !== 'sleeping') return '';
  return (
    `<g class="kc-zzz" fill="#8B7FA8" font-family="ui-rounded, system-ui, sans-serif" font-weight="700">` +
    `<text x="138" y="52" font-size="14" opacity=".8">z</text>` +
    `<text x="148" y="38" font-size="18" opacity=".6">z</text>` +
    `<text x="162" y="24" font-size="22" opacity=".4">z</text>` +
    `</g>`
  );
}

/** Elite gets a readable "grown up" flourish on EVERY species, not just dinos. */
function eliteRing(rig: { bodyW: number }): string {
  const rx = Math.round(Math.max(30, rig.bodyW * 0.58));
  return (
    `<g class="kc-elite-glow" aria-hidden="true">` +
    `<ellipse cx="100" cy="176" rx="${rx}" ry="12" fill="#FFC93C" opacity=".16"/>` +
    `<ellipse cx="100" cy="176" rx="${Math.round(rx * 0.7)}" ry="7" fill="#FFE9A8" opacity=".28"/>` +
    `</g>`
  );
}

function eliteStars(rig: { bodyW: number }): string {
  const x = Math.round(Math.max(34, rig.bodyW * 0.62));
  const star = (cx: number, cy: number, s: number): string =>
    `<path d="M${cx} ${cy - s} l${s * 0.3} ${s * 0.7} l${s * 0.7} ${s * 0.3} l${-s * 0.7} ${s * 0.3} l${-s * 0.3} ${s * 0.7} l${-s * 0.3} ${-s * 0.7} l${-s * 0.7} ${-s * 0.3} l${s * 0.7} ${-s * 0.3} Z"/>`;
  return (
    `<g class="kc-elite-stars" fill="#FFE9A8" aria-hidden="true">` +
    star(100 - x, 118, 5) +
    star(100 + x + 2, 104, 4) +
    star(100 + x - 4, 148, 3.2) +
    `</g>`
  );
}

/** Fake-Z per paint slot. Drives turntable parallax only; nothing depends on it for layout. */
const DEPTH = {
  auraBack: 0.4,
  back: 0.55,
  tailBack: 0.6,
  bodyBase: 1,
  bodyMarkings: 1,
  bodyOutfit: 1,
  legs: 0.9,
  feet: 0.95,
  bodyShading: 1,
  headBase: 1.2,
  ears: 1.24,
  muzzle: 1.32,
  eyes: 1.34,
  mouth: 1.38,
  eyewear: 1.34,
  face: 1.3,
  hat: 1.24,
  armFront: 1.48,
  held: 1.52,
  auraFront: 1.06,
  fx: 1.44,
} as const;

/**
 * Which puppet joint a paint slot belongs to. The joint groups are animated by
 * CSS only (breathe / head-bob / ear-sway), so an outfit inherits the motion of
 * the body part it is worn on without any per-item animation code.
 */
function jointClass(z: number): string {
  if (z >= 86 && z <= 89) return 'kc-j-arm';
  if (z >= 70 && z <= 84) return 'kc-j-head';
  if (z >= 40 && z <= 68) return 'kc-j-body';
  return '';
}

export function composePet(opts: ComposeOptions = {}): ComposedPet {
  const slug = opts.speciesSlug ?? 'capybara';
  const species = getSpecies(slug);
  const view = opts.view === 'back' && species.hasBackView ? 'back' : 'front';
  const built = buildCreature(slug, { ...opts, view });
  const rig = built.rig;
  // A face on the back of the head is the one thing that breaks the illusion,
  // so glasses/masks are dropped from the back pass.
  const equipped = (opts.equipped ?? []).filter(
    (i) => view === 'front' || (i.slot !== 'eyewear' && i.slot !== 'face')
  );
  const outfits = renderOutfits(rig, equipped);
  const stage: PetStage = opts.stage ?? 'adult';
  const mood: PetMood = opts.mood ?? 'idle';

  const pieces: { z: number; depth: number; svg: string }[] = [];

  // creature layers carry their own z inside renderCreatureLayers; rebuild the
  // list here so outfits can interleave with body parts rather than stacking.
  const l = built.layers;
  const add = (z: number, depth: number, svg?: string): void => {
    if (svg) pieces.push({ z, depth, svg });
  };
  add(12, 0.35, stage === 'elite' ? eliteRing(rig) : '');
  add(20, DEPTH.auraBack, outfits.auraBack);
  add(30, DEPTH.back, outfits.back);
  add(40, DEPTH.tailBack, l.tailBack);
  add(50, DEPTH.bodyBase, l.bodyBase);
  add(54, DEPTH.bodyMarkings, l.bodyMarkings);
  add(58, DEPTH.bodyOutfit, outfits.body);
  add(65, DEPTH.legs, l.legs);
  add(66, DEPTH.feet, outfits.feet);
  add(68, DEPTH.bodyShading, l.bodyShading);
  add(70, DEPTH.headBase, l.headBase);
  add(72, DEPTH.ears, l.ears);
  add(74, DEPTH.muzzle, l.muzzle);
  add(76, DEPTH.eyes, l.eyes);
  add(78, DEPTH.mouth, l.mouth);
  add(80, DEPTH.eyewear, outfits.eyewear);
  add(82, DEPTH.face, outfits.face);
  add(84, DEPTH.hat, outfits.hat);
  add(86, DEPTH.armFront, l.armFront);
  add(88, DEPTH.held, outfits.held);
  add(90, DEPTH.auraFront, outfits.auraFront);
  add(92, DEPTH.fx, l.fx);
  add(93, 1.5, stage === 'elite' ? eliteStars(rig) : '');
  add(94, 1.5, zzz(mood));

  pieces.sort((a, b) => a.z - b.z);

  // Toy Render pets ship their own <defs> (ramps + blur filters). They come
  // first so the contact shadow and every layer can reference them.
  const toyDefs = l.defs ?? '';
  const uid = uidOf(opts.uid ?? slug);

  const shadow =
    opts.shadow === false
      ? ''
      : toyDefs
        ? contactShadow(
            { b2: `url(#${uid}-b2)`, b5: `url(#${uid}-b5)`, b8: `url(#${uid}-b8)` },
            100,
            GROUND_Y + 3,
            Math.max(30, rig.bodyW * 0.52),
            { opacity: 0.34, sway: 'kc-shadow-sway' }
          )
        : `<ellipse class="kc-pet-shadow" cx="100" cy="182" rx="${Math.round(Math.max(26, rig.bodyW * 0.5))}" ry="7" fill="#241533" opacity=".22"/>`;

  const house =
    opts.showHouse === false
      ? ''
      : `<g class="kc-room" aria-hidden="true">${getHouse(opts.houseSlug).svg}</g>`;

  const classes = [
    'kc-pet-rig',
    `kc-stage-${stage}`,
    `kc-mood-${mood}`,
    built.skeleton ? 'is-skeleton' : '',
    view === 'back' ? 'kc-view-back' : '',
    opts.rigClass ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const inner =
    toyDefs +
    house +
    shadow +
    `<g class="${classes}" data-species="${species.slug}" data-stage="${stage}" data-mood="${mood}" data-view="${view}">` +
    `<g class="kc-pet-anchor">` +
    pieces
      .map((p) => {
        const joint = jointClass(p.z);
        const body = joint ? `<g class="${joint}">${p.svg}</g>` : p.svg;
        return `<g class="kc-depth" style="--kc-depth:${p.depth}" data-z="${p.z}">${body}</g>`;
      })
      .join('') +
    `</g></g>`;

  const label = `${species.name} the ${species.family === 'avatar' ? 'Wobbly' : species.name}`;

  if (opts.inner) return { svg: inner, inner, label, speciesSlug: species.slug, hasBackView: species.hasBackView === true };

  const svg =
    `<svg class="kc-pet-svg" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" ` +
    `role="img" aria-label="${escapeAttr(label)}" preserveAspectRatio="xMidYMid meet">` +
    inner +
    `</svg>`;

  return { svg, inner, label, speciesSlug: species.slug, hasBackView: species.hasBackView === true };
}

/** Convenience for cards and the starter picker. */
export function petSVG(speciesSlug: string, opts: Omit<ComposeOptions, 'speciesSlug'> = {}): string {
  return composePet({ ...opts, speciesSlug }).svg;
}

export function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Unused by the renderer but handy in tests: does this rig line up on the ground? */
export function standsOnGround(speciesSlug: string): boolean {
  const b = buildCreature(speciesSlug, { stage: 'adult' });
  const feet = b.rig.footL?.[1] ?? GROUND_Y;
  return Math.abs(feet - GROUND_Y) < 0.001;
}

/** The old, unused helper kept exported so tree-shakers can drop it cleanly. */
export const __layerOrder = renderCreatureLayers;
