/* ==========================================================================
   HousePicker.tsx — "Pick a home" bottom sheet (blueprint §4.3).

   The house art already existed; what was missing was a place a kid would find. The Closet's
   Room slot is one tab and eight chips away, which is the same as not existing. This sheet is
   one tap from the Home hero.

   Rules from the blueprint that are enforced here, not just drawn:
     - 3 across, 2 down, one tap wears it;
     - the thumbnail is the room art cropped to its upper 60% (a room reads at 90px, a full
       200×200 scene does not);
     - the worn house gets a `✓ wearing` chip, not a border colour alone;
     - an unowned house is never greyed into invisibility — it shows its price and opens the Shop.
   ========================================================================== */

import { HOUSES, getHouse } from '../../pet/outfits';
import { Sheet } from './ui';

export interface HouseOption {
  /** DB `outfits.slug` (`spaceship`, `dome-house`) or `cozy-room` for the default room. */
  slug: string;
  name: string;
  priceSc: number;
  /** Owned by this kid (the free Cozy Room is always owned). */
  owned: boolean;
  /** Currently worn on the active pet. */
  wearing: boolean;
  /** Inventory row id — null for the Cozy Room (there is no row to equip). */
  inventoryId: string | null;
}

export interface HousePickerProps {
  open: boolean;
  onClose: () => void;
  houses: HouseOption[];
  busySlug?: string | null;
  onPick: (house: HouseOption) => void;
  onOpenShop: () => void;
  /** True while the inventory/catalogue are still loading. */
  loading?: boolean;
}

/** Room art cropped to the upper 60% (viewBox 0 0 200 120), so the floor and walls both read. */
export function HouseThumb(props: { slug: string; size?: number; class?: string }) {
  const art = getHouse(props.slug);
  const size = props.size ?? 84;
  return (
    <span
      class={['kc-house-thumb', props.class ?? ''].filter(Boolean).join(' ')}
      style={{ width: `${size}px`, height: `${Math.round(size * 0.62)}px` }}
      aria-hidden="true"
      dangerouslySetInnerHTML={{
        __html: `<svg viewBox="0 0 200 124" width="100%" height="100%" preserveAspectRatio="xMidYMin slice" role="presentation">${art.svg}</svg>`
      }}
    />
  );
}

export function HousePicker(props: HousePickerProps) {
  const { open, onClose, houses, busySlug, onPick, onOpenShop, loading } = props;

  return (
    <Sheet open={open} onClose={onClose} title="Pick a home" subtitle="One tap and your pet moves in.">
      {loading && houses.length === 0 ? (
        <p class="kc-house-sheet__empty">Opening the door…</p>
      ) : (
        <div class="kc-house-sheet" data-testid="house-sheet">
          {houses.map((h) => {
            const locked = !h.owned;
            return (
              <button
                key={h.slug}
                type="button"
                class={[
                  'kc-house-card',
                  h.wearing ? 'is-wearing' : '',
                  locked ? 'is-locked' : ''
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-testid={`house-option-${h.slug}`}
                data-wearing={h.wearing ? 'true' : 'false'}
                disabled={busySlug === h.slug}
                aria-label={
                  h.wearing
                    ? `${h.name}, wearing`
                    : locked
                      ? `${h.name}, ${h.priceSc} coins, opens the Shop`
                      : `${h.name}, wear it`
                }
                onClick={() => {
                  if (locked) {
                    onClose();
                    onOpenShop();
                    return;
                  }
                  onPick(h);
                }}
              >
                <HouseThumb slug={h.slug} size={96} />
                <span class="kc-house-card__name">{h.name}</span>
                {h.wearing ? (
                  <span class="kc-house-card__chip is-wearing" data-testid={`house-wearing-${h.slug}`}>
                    ✓ wearing
                  </span>
                ) : locked ? (
                  <span class="kc-house-card__chip is-price">{h.priceSc > 0 ? `${h.priceSc} 🪙` : 'In the Shop'}</span>
                ) : (
                  <span class="kc-house-card__chip">Wear</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      <p class="kc-house-sheet__hint">
        {houses.filter((h) => h.owned).length} of {Math.max(houses.length, Object.keys(HOUSES).length)} rooms owned.
        New houses live in the Shop.
      </p>
    </Sheet>
  );
}

export default HousePicker;
