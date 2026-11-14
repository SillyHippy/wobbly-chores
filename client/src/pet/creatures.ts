/* ==========================================================================
   creatures.ts — registry + layer assembly.

   The roster is data. This module is the only place that knows the paint order,
   the stage derivation and the skeleton takeover rules.
   ========================================================================== */

import type { PetMood, PetStage } from '../lib/types';
import { skeletonLayers } from './art';
import { rigForStage, STAGE_SHAPE, type RigManifest } from './rig';
import { STARTERS } from './roster-starters';
import { DRAW_POOL } from './roster-draw';
import { MYTHICS, AVATARS } from './roster-mythic';
import { TOY_SPECS } from './roster-toy';
import { buildToy } from './toy';
import type { ArtCtx, CreatureLayers, SpeciesDef } from './species-types';

export type { ArtCtx, CreatureLayers, SpeciesDef, Family } from './species-types';

export const ALL_SPECIES: SpeciesDef[] = [...STARTERS, ...DRAW_POOL, ...MYTHICS, ...AVATARS];

export const SPECIES: Record<string, SpeciesDef> = ALL_SPECIES.reduce<Record<string, SpeciesDef>>(
  (acc, s) => {
    acc[s.slug] = s;
    return acc;
  },
  {}
);

export const STARTER_SLUGS: string[] = STARTERS.map((s) => s.slug);
export const DRAW_SLUGS: string[] = DRAW_POOL.map((s) => s.slug);
export const MYTHIC_SLUGS: string[] = MYTHICS.map((s) => s.slug);
export const AVATAR_SLUG = 'wobbly-avatar';

const FALLBACK = SPECIES.capybara;

export function getSpecies(slug: string | null | undefined): SpeciesDef {
  if (slug && SPECIES[slug]) return SPECIES[slug];
  return FALLBACK;
}

export function speciesName(slug: string | null | undefined): string {
  return getSpecies(slug).name;
}

export function listByFamily(family: SpeciesDef['family']): SpeciesDef[] {
  return ALL_SPECIES.filter((s) => s.family === family);
}

export interface CreatureOptions {
  stage?: PetStage;
  mood?: PetMood;
  isSkeleton?: boolean;
  /** stable per-instance prefix for gradient ids */
  uid?: string;
  /** force elite crests when previewing a maxed-out pet */
  elite?: boolean;
  /** 'back' asks the species to paint its rear view (turntable only) */
  view?: 'front' | 'back';
}

export interface BuiltCreature {
  species: SpeciesDef;
  rig: RigManifest;
  layers: CreatureLayers;
  skeleton: boolean;
  detail: 0 | 1 | 2;
  stage: PetStage;
}

/** Build the layer set for one creature at one stage/mood. */
export function buildCreature(slug: string | null | undefined, opts: CreatureOptions = {}): BuiltCreature {
  const species = getSpecies(slug);
  const stage: PetStage = opts.stage ?? 'adult';
  const rig = rigForStage(species.base, stage);
  const detail = STAGE_SHAPE[stage].detail;
  const skeleton = opts.isSkeleton === true || species.alwaysSkeletal === true;
  const elite = opts.elite === true || stage === 'elite';

  const ctx: ArtCtx = {
    rig,
    stage,
    pal: species.palette,
    elite,
    detail,
    mood: opts.mood ?? 'idle',
    skeleton,
    uid: opts.uid ?? species.slug,
    view: opts.view === 'back' && species.hasBackView ? 'back' : 'front',
  };

  // Toy Render species draw from a declarative spec; the hand-drawn build()
  // stays for species that have not been migrated yet.
  const toy = TOY_SPECS[species.slug];
  const drawn = toy && !skeleton ? buildToy(ctx, toy) : species.build(ctx);

  if (skeleton && !species.alwaysSkeletal) {
    const bones = skeletonLayers(rig);
    return {
      species,
      rig,
      skeleton,
      detail,
      stage,
      layers: {
        tailBack: '',
        bodyBase: bones.bodyBase,
        bodyMarkings: bones.bodyMarkings,
        legs: bones.legs,
        bodyShading: '',
        headBase: bones.headBase,
        ears: '',
        muzzle: '',
        eyes: bones.eyes,
        mouth: '',
        armFront: bones.armFront,
        fx: drawn.fx,
      },
    };
  }

  return { species, rig, skeleton, detail, stage, layers: drawn };
}

/**
 * Paint order (OUTFIT-LAYER-SYSTEM.md §5). Outfit layers are injected by
 * compose.ts at z 20/30/58/66/80/82/84/88/90, interleaved with these.
 */
export function renderCreatureLayers(l: CreatureLayers): string {
  const parts: [number, string, string][] = [
    [40, 'tail', l.tailBack ?? ''],
    [50, 'body', l.bodyBase],
    [54, 'markings', l.bodyMarkings ?? ''],
    [65, 'legs', l.legs ?? ''],
    [68, 'shading', l.bodyShading ?? ''],
    [70, 'head', l.headBase],
    [72, 'ears', l.ears ?? ''],
    [74, 'muzzle', l.muzzle ?? ''],
    [76, 'eyes', l.eyes],
    [78, 'mouth', l.mouth ?? ''],
    [86, 'arm', l.armFront ?? ''],
    [92, 'fx', l.fx ?? ''],
  ];
  return parts
    .filter(([, , svg]) => Boolean(svg))
    .sort((a, b) => a[0] - b[0])
    .map(([z, name, svg]) => `<g class="kc-layer kc-layer-${name}" data-z="${z}">${svg}</g>`)
    .join('');
}

/** Where the creature's own eyes sit, for eye-contact UI and speech bubbles. */
export function eyePoint(rig: RigManifest): { x: number; y: number } {
  return { x: (rig.eyes[0] + rig.eyes[2]) / 2, y: (rig.eyes[1] + rig.eyes[3]) / 2 };
}

/** Top of the head, in canvas units — used to park a speech bubble. */
export function crownPoint(rig: RigManifest): { x: number; y: number } {
  return { x: rig.head.cx, y: rig.head.cy - rig.head.r };
}
