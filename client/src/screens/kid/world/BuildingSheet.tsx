/* ==========================================================================
   BuildingSheet.tsx — a shop interior as a bottom sheet over the street.
   Existing screens are too heavy to embed safely in v1, so each building
   hosts a small in-world panel wired to the REAL existing endpoints:
   Pet Shop → adoptable eggs + pet treats, Clothes → open the Closet tab,
   Furniture → room pane pointer, Snack bar → feed treats (visible effect).
   ========================================================================== */

import { useState } from 'preact/hooks';
import { api, errorMessage } from '../../../lib/api';
import type { MePayload } from '../../../lib/types';
import { PetThumb } from '../ui';
import { speciesEmoji } from '../../../lib/species';

export type BuildingSheetKind = 'closet' | 'pet-shop' | 'clothes' | 'furniture' | 'snack';

interface SheetDef {
  title: string;
  emoji: string;
  sub: string;
}

const SHEETS: Record<BuildingSheetKind, SheetDef> = {
  closet: { title: 'My House', emoji: '🏠', sub: 'Your room & your things' },
  'pet-shop': { title: 'Pet Shop', emoji: '🐾', sub: 'Adopt a friend' },
  clothes: { title: 'Clothes Shop', emoji: '👕', sub: 'Hats, tops & glasses' },
  furniture: { title: 'Furniture Tree', emoji: '🪑', sub: 'Decorate your room' },
  snack: { title: 'Snack Bar', emoji: '🥤', sub: 'Treats for your pet' }
};

export interface BuildingSheetProps {
  kind: BuildingSheetKind;
  me: MePayload | null;
  onClose: () => void;
  onSlushy?: () => void;
}

export function BuildingSheet(props: BuildingSheetProps) {
  const def = SHEETS[props.kind];
  const me = props.me;
  const pet = me?.activePet ?? null;
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const feedTreat = async () => {
    if (!pet) {
      setNote('Adopt a pet first!');
      return;
    }
    setBusy('treat');
    try {
      await api.care(pet.id, 'snack');
      setNote(`${pet.name} loved the slushy! ✨`);
      props.onSlushy?.();
    } catch (err) {
      setNote(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const goCloset = () => {
    window.location.hash = '#/closet';
    props.onClose();
  };

  const goStore = () => {
    window.location.hash = '#/store';
    props.onClose();
  };

  return (
    <div class="kc-world__sheet-veil" role="dialog" aria-modal="true" aria-label={def.title} data-testid="world-sheet">
      <div class="kc-world__sheet">
        <div class="kc-world__sheet-head">
          <span class="kc-world__sheet-emoji" aria-hidden="true">{def.emoji}</span>
          <div>
            <div class="kc-world__sheet-title">{def.title}</div>
            <div class="kc-world__sheet-sub">{def.sub}</div>
          </div>
          <button type="button" class="kc-world__sheet-close" aria-label="Close" onClick={props.onClose}>✕</button>
        </div>
        <div class="kc-world__sheet-body">
          {pet && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <PetThumb pet={pet} size={44} />
              <div style={{ fontWeight: 800, fontSize: 13 }}>
                {speciesEmoji(pet.speciesSlug)} {pet.name} is here with you!
              </div>
            </div>
          )}

          {(props.kind === 'pet-shop' || props.kind === 'snack' || props.kind === 'clothes') && (
            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                class="kc-world__sheet-close"
                style={{ width: 'auto', height: 44, borderRadius: 12, fontWeight: 800, fontSize: 14 }}
                onClick={props.kind === 'snack' ? feedTreat : goStore}
                disabled={busy === 'treat'}
                data-testid="world-sheet-primary"
              >
                {props.kind === 'snack'
                  ? busy === 'treat'
                    ? 'Fetching…'
                    : pet
                      ? `🥤 Give ${pet.name} a slushy (sparkles!)`
                      : '🥣 Food & eggs shop'
                  : props.kind === 'pet-shop'
                    ? '🐣 Open the Card Machine'
                    : '👕 Browse clothes & hats'}
              </button>
              {note && <div style={{ fontWeight: 700, fontSize: 12.5 }}>{note}</div>}
            </div>
          )}

          {(props.kind === 'closet' || props.kind === 'furniture') && (
            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                class="kc-world__sheet-close"
                style={{ width: 'auto', height: 44, borderRadius: 12, fontWeight: 800, fontSize: 14 }}
                onClick={goCloset}
                data-testid="world-sheet-primary"
              >
                {props.kind === 'closet' ? '🚪 Go into my room' : '🪑 Place furniture in my room'}
              </button>
              <p style={{ fontSize: 12.5, fontWeight: 600, opacity: 0.7, margin: '2px 0 0' }}>
                Your room box lives in the Closet tab — your furniture and rooms are all there.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
