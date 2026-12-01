import type { EquippedItem } from './types';

export interface ClosetOutfitSelection {
  id: string;
  slug: string;
  name: string;
  slot: string;
  layerSlot?: string | null;
  svgKey?: string | null;
  colorHex?: string | null;
  rarity: EquippedItem['rarity'];
}

export interface ClosetInventorySelection {
  id: string;
  outfitId: string;
  svgKey?: string | null;
  colorHex?: string | null;
}

/** A row counts as worn only when it is in the current target's loadout. */
export function isWornOnTarget(loadout: Pick<EquippedItem, 'outfitId'>[], outfitId: string): boolean {
  return loadout.some((item) => item.outfitId === outfitId);
}

/** Remove one exact inventory item without disturbing other outfit slots. */
export function removeLoadoutItem(loadout: EquippedItem[], inventoryId: string): EquippedItem[] {
  return loadout.filter((item) => item.inventoryId !== inventoryId);
}

/** Preview a new item by replacing only its slot and preserving the rest. */
export function previewLoadout(
  loadout: EquippedItem[],
  selected: ClosetOutfitSelection | null,
  inventory: ClosetInventorySelection | null
): EquippedItem[] {
  if (!selected || !inventory) return [...loadout];
  const slot = selected.slot || selected.layerSlot || '';
  if (!slot || slot === 'room') return [...loadout];
  const next = loadout.filter((item) => item.slot !== slot);
  next.push({
    inventoryId: inventory.id,
    outfitId: inventory.outfitId,
    slug: selected.slug,
    name: selected.name,
    slot,
    svgKey: inventory.svgKey ?? selected.svgKey ?? '',
    colorHex: inventory.colorHex ?? selected.colorHex ?? null,
    rarity: selected.rarity
  });
  return next;
}
