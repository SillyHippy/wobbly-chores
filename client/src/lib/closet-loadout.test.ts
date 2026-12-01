import { describe, expect, test } from 'bun:test';
import { isWornOnTarget, previewLoadout, removeLoadoutItem } from './closet-loadout';
import type { EquippedItem } from './types';

const item = (inventoryId: string, outfitId: string, slot: string): EquippedItem => ({
  inventoryId,
  outfitId,
  slug: outfitId,
  name: outfitId,
  slot,
  svgKey: outfitId,
  colorHex: null,
  rarity: 'white'
});

describe('closet loadout updates', () => {
  test('selecting an unowned item does not hide the currently worn item', () => {
    const hat = item('hat-1', 'cap', 'head');
    expect(previewLoadout([hat], {
      id: 'crown', slug: 'crown', name: 'Crown', slot: 'head', rarity: 'gold'
    }, null)).toEqual([hat]);
  });
  test('trying on a face item preserves the hat, body, and cape', () => {
    const loadout = [
      item('hat-1', 'cap', 'head'),
      item('glasses-old', 'old-glasses', 'face'),
      item('shirt-1', 'hoodie', 'body'),
      item('cape-1', 'cape', 'back')
    ];
    const next = previewLoadout(loadout, {
      id: 'new-glasses',
      slug: 'sunglasses',
      name: 'Sunglasses',
      slot: 'face',
      rarity: 'blue'
    }, { id: 'glasses-new', outfitId: 'new-glasses', svgKey: 'acc_sunglasses', colorHex: '#123456' });

    expect(next.map((entry) => entry.inventoryId)).toEqual(['hat-1', 'shirt-1', 'cape-1', 'glasses-new']);
    expect(next.find((entry) => entry.slot === 'head')?.outfitId).toBe('cap');
    expect(next.find((entry) => entry.slot === 'face')?.outfitId).toBe('new-glasses');
    expect(next.find((entry) => entry.slot === 'face')?.colorHex).toBe('#123456');
  });

  test('unequipping one item preserves every other slot', () => {
    const next = removeLoadoutItem([
      item('hat-1', 'cap', 'head'),
      item('glasses-1', 'shades', 'face'),
      item('cape-1', 'cape', 'back')
    ], 'glasses-1');
    expect(next.map((entry) => entry.inventoryId)).toEqual(['hat-1', 'cape-1']);
  });

  test('target-scoped loadout decides whether the selected outfit is worn', () => {
    const activePetLoadout = [item('pet-hat', 'cap', 'head')];
    const otherTargetLoadout = [item('other-hat', 'other-cap', 'head')];
    expect(isWornOnTarget(activePetLoadout, 'cap')).toBe(true);
    expect(isWornOnTarget(activePetLoadout, 'other-cap')).toBe(false);
    expect(isWornOnTarget(otherTargetLoadout, 'other-cap')).toBe(true);
  });
});
