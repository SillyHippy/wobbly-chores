import type { PetSummary } from './types';
import type { PetView } from '../engine/types';
import { speciesModel, speciesTint } from '../engine/speciesMap';

export function toPet3D(pet: PetSummary, happiness = 80): PetView | null {
  const model = speciesModel(pet.speciesId);
  return model ? {
    id: pet.id, name: pet.name, model, stage: pet.stage, hunger: pet.hunger,
    happiness, skeleton: pet.isSkeleton, tint: speciesTint(pet.speciesId),
    loadout: pet.equipped.map((item) => ({
      id: item.outfitId, key: item.svgKey || item.slug, slot: item.slot, name: item.name, color: item.colorHex
    }))
  } : null;
}
