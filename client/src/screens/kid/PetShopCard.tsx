/* ==========================================================================
   PetShopCard.tsx — one buyable creature on the Shop's "Pets & Eggs" shelf.

   Joe, 2026-11-14: "make it so you could buy every single type of pet in the
   store." The shelf row is `kind: 'pet'` (server/src/petStore.ts); this card
   draws the real creature with the same rig the Home screen uses, so the kid
   sees exactly who they are buying — not an emoji stand-in.

   Deliberately dumb: no fetching, no purchase. It calls onPick and the screen
   owns the confirm sheet, so every path in the shop asks the same way.
   ========================================================================== */

import type { Prize } from '../../lib/api';
import { cn, formatNumber } from '../../lib/format';
import { PetStage } from '../../pet/PetStage';
import './pet-shop.css';

const RARITY_LABEL: Record<string, string> = { white: 'Common', blue: 'Rare', gold: 'Epic', purple: 'Mythic' };

export interface PetShopCardProps {
  prize: Prize;
  /** The kid's Store Coin balance, for the dimmed "can't afford it yet" state. */
  balance: number;
  onPick: (prize: Prize) => void;
}

export function PetShopCard(props: PetShopCardProps) {
  const { prize } = props;
  const slug = prize.speciesSlug ?? prize.slug;
  const rarity = prize.rarity ?? 'white';
  const price = prize.effectivePriceSc ?? prize.priceSc;
  const affordable = props.balance >= price;
  const ownedCount = prize.ownedCount ?? 0;

  return (
    <button
      type="button"
      class={cn('kc-prize', 'kc-pet-card', !affordable && 'is-poor')}
      data-testid={`shop-pet-${slug}`}
      data-species-id={prize.speciesId ?? ''}
      data-rarity={rarity}
      onClick={() => props.onPick(prize)}
      aria-label={`${prize.name}, ${RARITY_LABEL[rarity] ?? rarity}, ${price} coins`}
    >
      <span class="kc-pet-card__art" aria-hidden="true">
        <PetStage speciesSlug={slug} stage="baby" size={86} animate={false} petId={`shop-${slug}`} />
      </span>
      <span class="kc-prize__name">{prize.name}</span>
      <span class={cn('kc-pet-card__rarity', `kc-pet-card__rarity--${rarity}`)}>{RARITY_LABEL[rarity] ?? rarity}</span>
      <span class="kc-prize__price" style={{ opacity: affordable ? 1 : 0.6 }}>
        {formatNumber(price)} 🪙
      </span>
      {ownedCount > 0 && (
        <span class="kc-pet-card__owned" data-testid={`shop-pet-owned-${slug}`}>
          {ownedCount === 1 ? 'You have one' : `You have ${ownedCount}`}
        </span>
      )}
    </button>
  );
}

export default PetShopCard;
