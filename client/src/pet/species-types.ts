/* ==========================================================================
   species-types.ts — the contract between the roster and the renderer.
   Kept in its own module so roster files and creatures.ts can both import it
   without a cycle.
   ========================================================================== */

import type { PetMood, PetStage, Rarity } from '../lib/types';
import type { Palette } from './art';
import type { BodyClass, RigManifest } from './rig';

export type Family = 'starter' | 'draw' | 'mythic' | 'avatar';

/** Painter's layers. Keys map 1:1 onto the z-order in OUTFIT-LAYER-SYSTEM §5. */
export interface CreatureLayers {
  /** per-instance <defs> (gradients + blur filters) — compose renders these first */
  defs?: string;
  tailBack?: string;
  bodyBase: string;
  bodyMarkings?: string;
  legs?: string;
  bodyShading?: string;
  headBase: string;
  ears?: string;
  muzzle?: string;
  eyes: string;
  mouth?: string;
  /** the near arm — renders above a hat brim on purpose */
  armFront?: string;
  /** particle / sparkle bits owned by the creature itself */
  fx?: string;
}

export interface ArtCtx {
  rig: RigManifest;
  stage: PetStage;
  pal: Palette;
  /** elite adds crests, extra glow, sparkles */
  elite: boolean;
  /** 0 baby, 1 teen, 2 adult/elite — gates optional line detail and crests */
  detail: 0 | 1 | 2;
  mood: PetMood;
  skeleton: boolean;
  /** unique id prefix so gradient ids never collide across a parade */
  uid: string;
  /**
   * Which side of the creature we are painting. Only species that declare
   * `hasBackView` are ever asked for 'back'; everyone else is always 'front'.
   * The turntable cross-fades the two so a drag can show the real 180.
   */
  view?: 'front' | 'back';
}

export interface SpeciesDef {
  slug: string;
  name: string;
  family: Family;
  rarity: Rarity;
  /** one line, kid-facing */
  blurb: string;
  power?: string;
  bodyClass: BodyClass;
  palette: Palette;
  /** authored at adult; every other stage is derived by rigForStage() */
  base: RigManifest;
  build: (a: ArtCtx) => CreatureLayers;
  defaultHouse?: string;
  /** 0.6-1.0 — used by thumbnails/parade when a silhouette needs shrinking */
  thumbScale?: number;
  /** true when the art is always bone (skele-t-rex) */
  alwaysSkeletal?: boolean;
  /** true when `build` honours ctx.view === 'back' (the turntable can turn it) */
  hasBackView?: boolean;
}
