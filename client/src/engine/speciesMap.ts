import { modelEntry } from './manifest';
const models: Record<string, string> = {
  sp_capybara: 'capybara', sp_axolotl: 'axolotl', sp_cat: 'cat', sp_corgi: 'corgi',
  sp_frog: 'frog', sp_t_rex: 'trex', sp_penguin: 'penguin', sp_dragon: 'dragon',
  sp_frost_dragon: 'dragon', sp_shadow_dragon: 'dragon', sp_gold_dragon: 'dragon',
  sp_golden_capybara: 'capybara', sp_void_axolotl: 'axolotl'
};
const tints: Record<string, string> = {
  sp_frost_dragon: '#b6d8ed', sp_shadow_dragon: '#9685b4', sp_gold_dragon: '#e8c979',
  sp_golden_capybara: '#e4c16e', sp_void_axolotl: '#a18bbe'
};
export function speciesModel(id: string) {
  const model = Object.prototype.hasOwnProperty.call(models, id) ? models[id] : null;
  return model && modelEntry(model) ? model : null;
}
export function speciesTint(id: string) { return Object.prototype.hasOwnProperty.call(tints, id) ? tints[id] : undefined; }
export function has3D(id: string, enabled: boolean, allowlist: string) {
  return enabled && allowlist.split(',').map((value) => value.trim()).filter(Boolean).includes(id) && speciesModel(id) !== null;
}
