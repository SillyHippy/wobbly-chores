/**
 * trayEmoji.ts — the emoji each furniture piece shows in the tray AND in the
 * room box. One map, two surfaces, so a placed piece always matches what the
 * kid picked from the tray.
 *
 * Why not real art: furniture slugs (furn_*) have no drawing in the outfit
 * catalogue — the server sets art_key = slug, but no furn_* art was authored,
 * so ShopItemArt's house route falls back to HOUSES.house_default and a placed
 * bed rendered the whole Cozy Room drawing squeezed into its cell (fleet bug
 * 2026-11-14). Until real furn_* art exists, the emoji IS the art.
 */

export const TRAY_EMOJI: Record<string, string> = {
  furn_bed: '🛏️',
  furn_bowl: '🥣',
  furn_rug: '🟣',
  furn_lamp: '💡',
  furn_plant: '🪴',
  furn_toy_chest: '🧸',
  furn_poster: '🖼️',
  furn_window: '🪟',
  furn_bookshelf: '📚',
  furn_ball: '⚽'
};

/** Fallback for a slug with no emoji (unknown / future item). */
export const TRAY_EMOJI_FALLBACK = '📦';
