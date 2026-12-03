import { expect, test } from 'bun:test';
import { speciesModel, speciesTint, has3D } from './engine/speciesMap';
test('all eight verified species IDs map to their original models', () => {
  for (const [id, model] of Object.entries({ sp_capybara: 'capybara', sp_axolotl: 'axolotl', sp_cat: 'cat', sp_corgi: 'corgi', sp_frog: 'frog', sp_t_rex: 'trex', sp_penguin: 'penguin', sp_dragon: 'dragon' })) expect(speciesModel(id)).toBe(model);
});
test('unknown IDs and prototype names never choose a different pet', () => {
  expect(speciesModel('sp_unbuilt')).toBeNull(); expect(speciesModel('__proto__')).toBeNull();
});
test('an enabled flag alone is not enough to opt in a species', () => {
  expect(has3D('sp_capybara', false, 'sp_capybara')).toBe(false);
  expect(has3D('sp_capybara', true, '')).toBe(false);
  expect(has3D('sp_capybara', true, 'sp_cat')).toBe(false);
  expect(has3D('sp_capybara', true, ' sp_cat, sp_capybara ')).toBe(true);
  expect(has3D('sp_unbuilt', true, 'sp_unbuilt')).toBe(false);
});
test('Frost Dragon reuses the dragon geometry with a specific tint', () => {
  expect(speciesModel('sp_frost_dragon')).toBe('dragon');
  expect(speciesTint('sp_frost_dragon')).toBe('#b6d8ed');
});
