/* ==========================================================================
   compose.ts — one function that turns (species, stage, mood, loadout, house)
   into a finished 200x200 SVG string.

   Composing a string (rather than a deep component tree) is deliberate: it is
   memoised per loadout hash, keeps a parade row under the DOM budget, and lets
   the exact same markup be used for the stage, a thumbnail, or an export.
   ========================================================================== */

import type { PetMood, PetStage } from '../lib/types';
import { buildCreature, getSpecies, renderCreatureLayers, type CreatureOptions } from './creatures';
import { GROUND_Y } from './rig';
import { getHouse, renderOutfits, type LoadoutItem } from './outfits';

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
}

export interface ComposedPet {
  svg: string;
  inner: string;
  label: string;
  speciesSlug: string;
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

export function composePet(opts: ComposeOptions = {}): ComposedPet {
  const slug = opts.speciesSlug ?? 'capybara';
  const species = getSpecies(slug);
  const built = buildCreature(slug, opts);
  const rig = built.rig;
  const outfits = renderOutfits(rig, opts.equipped ?? []);
  const stage: PetStage = opts.stage ?? 'adult';
  const mood: PetMood = opts.mood ?? 'idle';

  const pieces: { z: number; svg: string }[] = [];

  // creature layers carry their own z inside renderCreatureLayers; rebuild the
  // list here so outfits can interleave with body parts rather than stacking.
  const l = built.layers;
  const add = (z: number, svg?: string): void => {
    if (svg) pieces.push({ z, svg });
  };
  add(12, stage === 'elite' ? eliteRing(rig) : '');
  add(20, outfits.auraBack);
  add(30, outfits.back);
  add(40, l.tailBack);
  add(50, l.bodyBase);
  add(54, l.bodyMarkings);
  add(58, outfits.body);
  add(65, l.legs);
  add(66, outfits.feet);
  add(68, l.bodyShading);
  add(70, l.headBase);
  add(72, l.ears);
  add(74, l.muzzle);
  add(76, l.eyes);
  add(78, l.mouth);
  add(80, outfits.eyewear);
  add(82, outfits.face);
  add(84, outfits.hat);
  add(86, l.armFront);
  add(88, outfits.held);
  add(90, outfits.auraFront);
  add(92, l.fx);
  add(93, stage === 'elite' ? eliteStars(rig) : '');
  add(94, zzz(mood));

  pieces.sort((a, b) => a.z - b.z);

  const shadow =
    opts.shadow === false
      ? ''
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
    opts.rigClass ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const inner =
    house +
    shadow +
    `<g class="${classes}" data-species="${species.slug}" data-stage="${stage}" data-mood="${mood}">` +
    `<g class="kc-pet-anchor">` +
    pieces.map((p) => p.svg).join('') +
    `</g></g>`;

  const label = `${species.name} the ${species.family === 'avatar' ? 'Wobbly' : species.name}`;

  if (opts.inner) return { svg: inner, inner, label, speciesSlug: species.slug };

  const svg =
    `<svg class="kc-pet-svg" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" ` +
    `role="img" aria-label="${escapeAttr(label)}" preserveAspectRatio="xMidYMid meet">` +
    inner +
    `</svg>`;

  return { svg, inner, label, speciesSlug: species.slug };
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
