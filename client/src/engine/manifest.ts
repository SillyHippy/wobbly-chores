import manifest from './assets.manifest.json';
export type PetModelKey = keyof typeof manifest.pets;
export const petModels = manifest.pets;
export function modelEntry(key: string) {
  return Object.prototype.hasOwnProperty.call(petModels, key) ? petModels[key as PetModelKey] : null;
}
