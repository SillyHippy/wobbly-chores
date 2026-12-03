import type { PetAction } from './pet/behaviours';
export type { PetAction };
export interface Outfit3D { id: string; key: string; slot: string; color?: string | null; name?: string }
export interface PetView {
  id: string;
  model: string;
  name: string;
  stage: 'baby' | 'teen' | 'adult' | 'elite';
  hunger: number;
  happiness: number;
  skeleton?: boolean;
  bedtime?: boolean;
  tint?: string;
  loadout?: Outfit3D[];
}
export interface RayHit {
  hit: 'pet' | 'floor' | 'furniture' | 'wall' | 'none';
  id: string | null;
  point: { x: number; y: number; z: number } | null;
}
