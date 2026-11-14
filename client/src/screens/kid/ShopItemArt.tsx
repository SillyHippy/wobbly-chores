/* ==========================================================================
   ShopItemArt.tsx — the REAL art of one shop item, drawn on its shelf card.

   Joe, 2026-11-14: every hat in the Shop showed 🎩 because the shelf row only
   carried a per-category emoji (server/src/marketplace.ts emojiFor). The outfit
   art has always existed — hats, eyewear, body, back, aura, rooms — so the card
   draws that instead, exactly like PetShopCard draws the real creature.

   The emoji survives only as the fallback in PrizeButton, for privilege/cash
   rows and any cosmetic whose art key is missing from the client catalogue:
   a shelf must never go blank because of an art-key drift.

   No fetching, no state. The caller owns the tile.
   ========================================================================== */

import { getHouse, getOutfit } from '../../pet/outfits';

export interface ShopItemArtProps {
  /** DB `outfits.svg_key` — the art key (`acc_disco_hat`, `house_spaceship`…). */
  svgKey?: string | null;
  /** DB `outfits.slug` — the fallback key when svg_key is not in the catalogue. */
  slug: string;
  /** Outfit category (hat / face / body / back / aura / house / consumable). */
  category?: string | null;
  /** Layer slot from the server (head / face / body / back / aura / room). */
  slot?: string | null;
  colorHex?: string | null;
  /** Rendered square, in px. */
  size?: number;
}

/**
 * Frame per slot: the art is authored in 100x100 slot space with a grip point,
 * so a hat lives above y=70 and a body garment below y=0. Cropping to where each
 * slot's art actually sits is what makes a card read as that item rather than a
 * tiny speck in an empty square.
 */
const FRAME: Record<string, string> = {
  hat: '12 18 76 64',
  head: '12 18 76 64',
  eyewear: '16 26 68 48',
  face: '16 26 68 48',
  body: '8 0 84 84',
  back: '0 0 100 100',
  aura: '0 0 100 100',
  held: '18 18 64 64',
  feet: '10 8 80 92',
  skin: '10 10 80 80',
  none: '14 22 72 64',
};

export function ShopItemArt(props: ShopItemArtProps) {
  const size = props.size ?? 62;
  const category = props.category ?? null;
  const slot = props.slot ?? null;
  const isRoom = category === 'house' || slot === 'room';

  if (isRoom) {
    const art = getHouse(props.slug ?? props.svgKey);
    // Variant rooms (castle-night) share the parent art; the DB colour is the differentiator.
    // House art is authored with hardcoded fills, so a CSS var would be a no-op — apply the
    // variant colour as a soft multiply overlay so day/night variants read as distinct rooms.
    const roomInner = props.colorHex
      ? `<g>${art.svg}<rect x="0" y="0" width="200" height="200" fill="${props.colorHex}" opacity="0.28" style="mix-blend-mode:multiply"/></g>`
      : art.svg;
    return (
      <svg
        class="kc-shop-art"
        width={size}
        height={size}
        viewBox="0 0 200 200"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        data-testid={`shop-art-${props.slug}`}
        data-art-key={art.slug}
        data-art-kind="room"
        dangerouslySetInnerHTML={{ __html: roomInner }}
      />
    );
  }

  const art = getOutfit(props.svgKey) ?? getOutfit(props.slug);
  if (!art) return null;

  const viewBox = FRAME[slot ?? art.slot] ?? '10 10 80 80';
  const inner = props.colorHex ? `<g style="--kc-item-a:${props.colorHex}">${art.svg}</g>` : art.svg;

  return (
    <svg
      class="kc-shop-art"
      width={size}
      height={size}
      viewBox={viewBox}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      data-testid={`shop-art-${props.slug}`}
      data-art-key={art.slug}
      data-art-kind={art.slot}
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}

export default ShopItemArt;
