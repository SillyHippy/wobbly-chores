// K9 — Closet: dress the pet, the Wobbly avatar, and the room.
// Trying on is free and instant; only WEAR / UNEQUIP mutates state.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './kid.css';
import './lists-v2.css';
import { useFlag } from '../../lib/flags';
import { SkeletonList } from '../../ui/SkeletonList';
import {
  api,
  errorMessage,
  isOffline,
  type InventoryItem,
  type OutfitItem
} from '../../lib/api';
import { cn, formatNumber, kidCopy } from '../../lib/format';
import { prefersReducedMotion } from '../../pet/interaction';
import { whoaParticles, whoaPlan, type WhoaPlan } from '../../pet/whoa';
import { speciesName } from '../../lib/species';
import { getOutfit } from '../../pet/outfits';
import { isWornOnTarget, previewLoadout } from '../../lib/closet-loadout';
import { newestMe } from './home-me';
import { ShopItemArt } from './ShopItemArt';
import { WobblyAvatar } from './WobblyAvatar';
import { WorldRoomPane } from '../../world/WorldRoomPane';
import { playSound, primeAudio } from '../../lib/sound';
import type { MePayload, PetSummary } from '../../lib/types';
import { useMe, useOnline, useToasts } from '../../lib/use-kid-data';
import {
  Button,
  Card,
  EmptyState,
  Glyph,
  OfflineChip,
  Pill,
  PetThumb,
  PetView,
  ProgressBar,
  Segmented,
  ToastStack
} from './ui';

type Target = 'pet' | 'avatar' | 'room';
type Category = 'all' | 'hat' | 'face' | 'outfit' | 'back' | 'room' | 'skin';

const CATEGORIES: { value: Category; label: string; emoji: string }[] = [
  { value: 'all', label: 'All', emoji: '✨' },
  { value: 'hat', label: 'Hats', emoji: '🎩' },
  { value: 'face', label: 'Face', emoji: '🕶️' },
  { value: 'outfit', label: 'Outfits', emoji: '🧥' },
  { value: 'back', label: 'Back', emoji: '🎒' },
  { value: 'room', label: 'Rooms', emoji: '🏰' },
  { value: 'skin', label: 'Skins', emoji: '🎨' }
];

/** Outfit slots vs the preview's chip slots: a hat is worn on `head`, glasses on `face`. */
function slotMatchesWhoa(chipSlot: string, outfitSlot: string): boolean {
  if (chipSlot === outfitSlot) return true;
  if (chipSlot === 'head') return outfitSlot === 'hat';
  if (chipSlot === 'face') return outfitSlot === 'eyewear' || outfitSlot === 'face';
  if (chipSlot === 'body') return outfitSlot === 'outfit' || outfitSlot === 'body';
  return false;
}

export interface ClosetAndPetsScreenProps {
  me?: MePayload | null;
  onBack?: () => void;
  onOpenStore?: () => void;
  onAdopt?: () => void;
  initialTarget?: Target;
  class?: string;
}

export function ClosetAndPetsScreen(props: ClosetAndPetsScreenProps) {
  const v2 = useFlag('ui.v2');
  const [loading, setLoading] = useState(true);
  const hook = useMe();
  const me = newestMe(null, props.me, hook.me);
  const online = useOnline();
  const { toasts, push, dismiss } = useToasts();

  const [target, setTarget] = useState<Target>(props.initialTarget ?? 'pet');
  const [category, setCategory] = useState<Category>('all');
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [catalog, setCatalog] = useState<OutfitItem[]>([]);
  const [pets, setPets] = useState<PetSummary[]>(me?.pets ?? []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /* Item 13: the 420ms "whoa" beat. Fires on every successful equip (blueprint §5.5). */
  const [whoa, setWhoa] = useState<{ slug: string; slot: string; plan: WhoaPlan; key: number } | null>(null);
  const whoaTimer = useRef(0);
  const whoaChime = useRef(0);

  const fireWhoa = (slug: string, slot: string) => {
    const plan = whoaPlan(slot, prefersReducedMotion());
    window.clearTimeout(whoaTimer.current);
    window.clearTimeout(whoaChime.current);
    setWhoa({ slug, slot, plan, key: Date.now() });
    // coin fires at 0 (with the equip); approve is the "you look great" half.
    whoaChime.current = window.setTimeout(() => playSound('approve'), plan.sounds[1]?.at ?? 300);
    whoaTimer.current = window.setTimeout(() => setWhoa(null), plan.totalMs + 40);
  };

  useEffect(
    () => () => {
      window.clearTimeout(whoaTimer.current);
      window.clearTimeout(whoaChime.current);
    },
    []
  );

  const activePet = pets.find((p) => p.isActive) ?? me?.activePet ?? null;
  const multiUnlocked = me?.user.multiPetUnlocked ?? false;

  useEffect(() => {
    setPets(me?.pets?.length ? me.pets : me?.activePet ? [me.activePet] : []);
  }, [me?.pets, me?.activePet]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const [inv, outfits, petList] = await Promise.all([api.inventory(), api.outfits(), api.pets()]);
        if (cancelled) return;
        setInventory(inv);
        if (outfits.length) setCatalog(outfits);
        if (petList.length) setPets(petList);
      } catch {
        if (cancelled) return;
        // Offline: derive what we can from /me.
        const equipped = (me?.activePet?.equipped ?? []).map((e) => ({
          id: e.inventoryId,
          outfitId: e.outfitId,
          name: e.name,
          category: e.slot,
          slot: e.slot,
          rarity: e.rarity,
          quantity: 1,
          equipped: true,
          targetKind: 'pet',
          targetId: me?.activePet?.id ?? null
        } satisfies InventoryItem));
        setInventory([
          ...equipped,
          ...(me?.avatarEquipped ?? []).map((e) => ({
            id: e.inventoryId,
            outfitId: e.outfitId,
            name: e.name,
            category: e.slot,
            slot: e.slot,
            rarity: e.rarity,
            quantity: 1,
            equipped: true,
            targetKind: 'avatar',
            targetId: me?.user.id ?? null
          } satisfies InventoryItem))
        ]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [me?.user.id]);

  const targetId = target === 'avatar' ? me?.user.id ?? '' : activePet?.id ?? '';

  const equippedForTarget = useMemo(
    () =>
      inventory.filter((i) => {
        if (!i.equipped) return false;
        if (target === 'avatar') return i.targetKind === 'avatar';
        /**
         * Exact pet only. With several pets owned, `targetKind === 'pet'` alone reported the OTHER
         * pet's hat as worn on the active one — the closet showed a stack the new pet did not have.
         */
        if (target === 'room') return i.slot === 'room' && i.targetKind === 'pet' && (!i.targetId || i.targetId === activePet?.id);
        return i.targetKind === 'pet' && (!i.targetId || i.targetId === activePet?.id);
      }),
    [inventory, target, activePet?.id, me?.avatarEquipped]
  );

  const ownedOutfits = useMemo(() => {
    const byOutfit = new Map<string, InventoryItem>();
    inventory.forEach((i) => {
      if (!byOutfit.has(i.outfitId)) byOutfit.set(i.outfitId, i);
    });
    return byOutfit;
  }, [inventory]);

  const items = useMemo(() => {
    return catalog
      .filter((o) => category === 'all' || o.category === category || (category === 'room' && o.slot === 'room'))
      .filter((o) => (target === 'room' ? o.slot === 'room' : target === 'avatar' ? o.appliesTo !== 'pet' : true));
  }, [catalog, category, target]);

  const selected = items.find((o) => o.id === selectedId) ?? null;
  const selectedInv = selected ? ownedOutfits.get(selected.id) ?? inventory.find((i) => i.outfitId === selected.id) ?? null : null;
  // Inventory.equipped is global to the account item. The current target's
  // inventory target is authoritative: an item worn by another pet isn't "worn"
  // here and must remain available to move to this target.
  const selectedEquipped = Boolean(selected && isWornOnTarget(
    equippedForTarget,
    selected.id
  ));

  const previewEquipped = useMemo(() => {
    if (!activePet) return [];
    /**
     * Item 5: the preview is the whole worn stack, one item per slot. Only the slot being
     * replaced is swapped out; hat + glasses + shirt + cape + aura all stay on together.
     * `selected.slot` used to arrive undefined from /outfits (the route sent only `layerSlot`),
     * which made this comparison false for every item and double-drew the slot.
     */
    return previewLoadout(activePet.equipped, selected, selectedInv);
  }, [activePet, selected, selectedInv]);

  const wear = async (outfit: OutfitItem) => {
    const inv = ownedOutfits.get(outfit.id);
    if (!inv) {
      push('Not in your closet yet — grab it in the Shop.', 'info');
      props.onOpenStore?.();
      return;
    }
    if (!online) {
      push('Dressing up needs the internet. Try again when you have signal.', 'warn');
      return;
    }
    const kind = target === 'avatar' ? 'avatar' : 'pet';
    setBusy(inv.id);
    primeAudio();
    try {
      if (selectedEquipped) {
        await api.unequip(inv.id);
        setInventory((prev) => prev.map((i) => (i.id === inv.id ? { ...i, equipped: false } : i)));
        // Drop the try-on so the pet visibly loses the item — leaving it selected kept the
        // preview wearing a hat the server had just taken off (item 13: the render must change).
        setSelectedId(null);
        playSound('step');
      } else {
        await api.equip(inv.id, kind, targetId);
        setInventory((prev) =>
          prev.map((i) => {
            if (i.id === inv.id) return { ...i, equipped: true, targetKind: kind, targetId };
            const sameTarget = i.targetKind === kind && (kind === 'avatar' || i.targetId === targetId);
            const sameSlot = i.slot === inv.slot && sameTarget;
            return sameSlot ? { ...i, equipped: false } : i;
          })
        );
        playSound('coin');
        // Blueprint §5.5: the item lands with a 420ms beat (coin at 0, approve at 300).
        fireWhoa(outfit.slug, outfit.slot);
      }
      // Moving an inventory item also removes it from its previous pet/avatar.
      // Refresh the whole snapshot instead of patching only the destination,
      // which left the old target wearing a ghost copy until a page reload.
      try {
        const fresh = await api.me();
        hook.setMe(fresh);
        setPets(fresh.pets?.length ? fresh.pets : fresh.activePet ? [fresh.activePet] : []);
      } catch {
        push('Outfit saved. Reopen the closet to refresh the preview.', 'info');
      }
    } catch (err) {
      push(isOffline(err) ? 'No signal — try again in a bit.' : kidCopy(errorMessage(err), "Couldn't change that."), 'warn');
      playSound('error');
    } finally {
      setBusy(null);
    }
  };

  const switchPet = async (pet: PetSummary) => {
    if (pet.isActive) {
      setSelectedId(null);
      return;
    }
    /**
     * Joe, 2026-11-14: he bought pets specifically to test them and could not switch between
     * them. Switching among pets you ALREADY OWN is not a new adoption — the Adult gate keeps
     * governing adoptions (server: /pets/adopt) and duplicate draws, never the active pet.
     */
    if (!online) {
      push('Switching pets needs the internet.', 'warn');
      return;
    }
    setBusy(pet.id);
    try {
      await api.activatePet(pet.id);
      setPets((prev) => prev.map((p) => ({ ...p, isActive: p.id === pet.id })));
      playSound('step');
      push(`${pet.name} is now your buddy.`, 'success');
      void hook.refresh();
    } catch (err) {
      push(kidCopy(errorMessage(err), "Couldn't switch pets."), 'warn');
    } finally {
      setBusy(null);
    }
  };

  if (!activePet && !pets.length) {
    return (
      <div class={cn('kc-screen', props.class)}>
        <div class="kc-screen__inner">
          <SimpleTop title="Closet" onBack={props.onBack} />
          <div class="kc-content">
            <EmptyState emoji="🥚" title="No pet yet" body="Pick a starter first — then the closet fills up." action={<Button onClick={props.onAdopt}>Pick my pet</Button>} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class={cn('kc-screen', props.class)}>
      <div class="kc-screen__inner">
        <header class="kc-topbar">
          {props.onBack && (
            <button type="button" class="kc-icon-btn" aria-label="Back" onClick={props.onBack}>
              <Glyph name="back" />
            </button>
          )}
          <div class="kc-topbar__title">
            <h1>{target === 'avatar' ? 'Your wardrobe' : target === 'room' ? 'Your rooms' : `${activePet?.name ?? 'Pet'}'s closet`}</h1>
            <p>{items.filter((i) => ownedOutfits.has(i.id)).length} of {catalog.length} pieces owned</p>
          </div>
          <div class="kc-topbar__right">
            <OfflineChip online={online} />
            <span class="kc-stat kc-stat--sc">
              <span class="kc-stat__emoji" aria-hidden="true">🪙</span>
              <span class="kc-num">{formatNumber(me?.balances.scBalance ?? 0)}</span>
            </span>
          </div>
        </header>

        <div class="kc-content">
          <Segmented<Target>
            value={target}
            onChange={(v) => {
              primeAudio();
              playSound('tap');
              setTarget(v);
              setSelectedId(null);
            }}
            options={[
              { value: 'pet', label: 'Pet', emoji: '🐾' },
              { value: 'avatar', label: 'Me', emoji: '🧍' },
              { value: 'room', label: 'Room', emoji: '🏠' }
            ]}
          />

          {/* Preview */}
          <div class={cn('kc-closet-preview', whoa && 'is-whoa')} data-whoa-slot={whoa?.slot ?? undefined} data-testid="closet-preview">
          {target === 'room' ? (
            /* The Pocket-Love room box: world state, room switcher, grid, tray. */
            <WorldRoomPane spendableCp={me?.balances.cpEarned ?? 0} onOpenStore={props.onOpenStore} />
          ) : target === 'avatar' ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', padding: '10px 0' }}>
              {/* The real Wobbly avatar (av_wobbly.ts art), wearing me.avatarEquipped. */}
              <WobblyAvatar
                equipped={(me?.avatarEquipped ?? []).map((e) => ({
                  slug: e.slug,
                  svgKey: e.svgKey || undefined,
                  slot: e.slot,
                  colorHex: e.colorHex
                }))}
                color={me?.user.accentColor}
                size={150}
                ariaLabel={`${me?.user.displayName ?? 'Your'} Wobbly avatar`}
              />
              <strong style={{ fontFamily: 'var(--kc-font-ui)' }}>{me?.user.displayName ?? 'You'}</strong>
              <span style={{ fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>
                {me?.hasWobblyAvatar === false ? 'Wobbly avatar · set up in Home' : 'Wobbly avatar · dress-up'}
              </span>
            </div>
          ) : (
              <div class="kc-preview-stage" style={{ position: 'relative' }}>
                <PetView pet={activePet ? { ...activePet, equipped: previewEquipped } : null} size={190} />
                {/* Item 13 — the beat. Sparkles come from the slot's own anchor (§5.5), never
                    screen centre; the item itself drops/flashes via the scoped rule below. */}
                {whoa && whoa.plan.particles > 0 && (
                  <div
                    class="kc-whoa-burst"
                    key={`burst-${whoa.key}`}
                    aria-hidden="true"
                    data-testid="whoa-burst"
                    style={{ left: `${whoa.plan.anchor.x}%`, top: `${whoa.plan.anchor.y}%` }}
                  >
                    {whoaParticles(whoa.plan.anchor, whoa.plan.particles).map((p, i) => (
                      <span
                        key={i}
                        class="kc-whoa-spark"
                        style={{
                          '--kc-wx': `${p.dx}px`,
                          '--kc-wy': `${p.dy}px`,
                          '--kc-wd': `${p.delay}ms`,
                          '--kc-ws': `${p.scale}`
                        }}
                      />
                    ))}
                  </div>
                )}
                {whoa && (
                  <>
                    <span class="kc-whoa-ping" aria-hidden="true" key={`ping-${whoa.key}`} />
                    <style
                      key={`rule-${whoa.key}`}
                      dangerouslySetInnerHTML={{
                        __html: `.kc-closet-preview.is-whoa [data-item="${whoa.slug}"]{animation:kc-whoa-land ${whoa.plan.durationMs}ms cubic-bezier(.2,1.4,.4,1) both;}`
                      }}
                    />
                  </>
                )}
              </div>
            )}

            <div class="kc-slot-chips" aria-label="Equipped slots" data-testid="equipped-chips">
              {/*
                Item 5: the worn stack is shown slot by slot so a kid can SEE that a hat, glasses,
                a shirt, a cape, an aura and a room are all on at once. The old list stopped at
                five chips (`slice(0, 5)`) and never included `aura`, so the most impressive
                stacking looked like an empty slot.
              */}
              {(['head', 'face', 'body', 'back', 'aura', 'feet'] as string[])
                .concat(target === 'room' ? ['room'] : [])
                .map((slot) => {
                  const worn = equippedForTarget.find((e) => e.slot === slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      class={cn('kc-slot-chip', worn ? 'is-active' : 'is-empty', whoa && slotMatchesWhoa(slot, whoa.slot) && 'is-whoa')}
                      data-testid={`slot-chip-${slot}`}
                      data-worn={worn ? 'true' : 'false'}
                      onClick={() => {
                        const cat = slot === 'head' ? 'hat' : slot === 'face' ? 'face' : slot === 'room' ? 'room' : slot === 'back' ? 'back' : slot === 'aura' ? 'all' : 'outfit';
                        setCategory(cat as Category);
                      }}
                    >
                      {worn ? worn.name : `+ ${slot}`}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Category tabs */}
          <div class="kc-room-chips" role="tablist" aria-label="Closet categories">
            {CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                role="tab"
                aria-selected={category === c.value}
                class={cn('kc-chip', category === c.value && 'is-active')}
                onClick={() => setCategory(c.value)}
              >
                <span aria-hidden="true">{c.emoji}</span> {c.label}
              </button>
            ))}
          </div>

          {/* Grid */}
          <div class="kc-item-grid">
            {items.map((outfit) => {
              const owned = ownedOutfits.get(outfit.id);
              const equipped = equippedForTarget.some((e) => e.outfitId === outfit.id);
              const affordable = (me?.balances.scBalance ?? 0) >= (outfit.priceSc ?? 0);
              return (
                <button
                  key={outfit.id}
                  type="button"
                  class={cn('kc-item', selectedId === outfit.id && 'is-selected', equipped && 'is-equipped', !owned && 'is-locked')}
                  onClick={() => {
                    primeAudio();
                    playSound('tap');
                    setSelectedId(outfit.id);
                  }}
                  aria-label={`${outfit.name}${equipped ? ', wearing' : owned ? ', owned' : `, ${outfit.priceSc ?? 0} coins in the Shop`}`}
                >
                  <span class={`kc-item__rarity kc-item__rarity--${outfit.rarity}`} aria-hidden="true" />
                  <span class="kc-item__emoji" aria-hidden="true">
                    {outfit.category === 'house' || outfit.slot === 'room' ? (
                      <ShopItemArt slug={outfit.slug} svgKey={outfit.svgKey} category={outfit.category} slot="room" size={56} />
                    ) : getOutfit(outfit.svgKey) ?? getOutfit(outfit.slug) ? (
                      <ShopItemArt slug={outfit.slug} svgKey={outfit.svgKey} category={outfit.category} slot={outfit.slot ?? outfit.layerSlot ?? null} size={56} />
                    ) : (
                      outfit.emoji ?? fallbackEmoji(outfit.category)
                    )}
                  </span>
                  <span class="kc-item__name">{outfit.name}</span>
                  {equipped && <span class="kc-item__badge" aria-hidden="true">✓</span>}
                  {!owned && (
                    <span class="kc-item__price" style={{ fontSize: '10px', fontWeight: 700, color: affordable ? 'var(--kc-sc-text)' : 'var(--kc-text-subtle)' }}>
                      {outfit.priceSc ? `${formatNumber(outfit.priceSc)} 🪙` : 'Shop'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {v2 && loading && !items.length && <SkeletonList count={4} grid label="Loading your closet…" />}
          {!items.length && !(v2 && loading) && (
            <EmptyState
              emoji="🧺"
              title="Nothing here yet"
              body="Earn coins on the Job Board, then check the Shop for this category."
              action={props.onOpenStore ? <Button variant="secondary" size="md" onClick={props.onOpenStore}>Open Shop</Button> : undefined}
            />
          )}

          {/* Action bar */}
          <div style={{ position: 'sticky', bottom: '12px', marginTop: '4px' }}>
            {selected ? (
              <Button
                full
                size="lg"
                onClick={() => void wear(selected)}
                loading={busy === selectedInv?.id}
                variant={selectedEquipped ? 'secondary' : 'primary'}
              >
                {selectedEquipped ? `Unequip ${selected.name}` : ownedOutfits.has(selected.id) ? `Wear ${selected.name}` : `Get ${selected.name} · ${formatNumber(selected.priceSc ?? 0)} 🪙`}
              </Button>
            ) : (
              <p style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
                Tap an item to try it on — nothing is worn until you tap Wear.
              </p>
            )}
          </div>

          {/* Pets collection */}
          <section aria-label="Your pets" style={{ marginTop: '10px' }}>
            <div class="kc-section-title">
              <h2>Your creatures</h2>
              <Pill tone="mint">{pets.length > 1 ? `${pets.length} pets — tap to swap` : 'Switch any time'}</Pill>
            </div>
            <div class="kc-pet-collection">
              {pets.map((pet) => (
                <button
                  key={pet.id}
                  type="button"
                  class={cn('kc-pet-card', pet.isActive && 'is-active')}
                  onClick={() => void switchPet(pet)}
                  data-testid={`pet-switch-${pet.id}`}
                  data-active={pet.isActive ? 'true' : 'false'}
                  aria-label={`${pet.name}, ${speciesName(pet.speciesSlug)}, ${pet.stage}${pet.isActive ? ', active' : ', tap to switch'}`}
                >
                  <PetThumb pet={pet} size={64} />
                  <span class="kc-pet-card__name">{pet.name}</span>
                  <span class="kc-pet-card__meta">{speciesName(pet.speciesSlug)} · {pet.stage}</span>
                  {pet.isActive ? <Pill tone="brand">Active</Pill> : <Pill tone="sky">Tap to switch</Pill>}
                  <div style={{ width: '100%', marginTop: '4px' }}>
                    <ProgressBar
                      value={pet.growthEp}
                      max={Math.max(1, pet.growthEp + (pet.epToNextStage ?? 0))}
                      tone="ep"
                      height={6}
                      label={`${pet.name} growth`}
                    />
                  </div>
                </button>
              ))}
              {props.onAdopt && (
                <button type="button" class="kc-pet-card" onClick={props.onAdopt} aria-label="Adopt another pet">
                  <span style={{ fontSize: '40px' }} aria-hidden="true">🥚</span>
                  <span class="kc-pet-card__name">Adopt</span>
                  <span class="kc-pet-card__meta">Another creature</span>
                </button>
              )}
            </div>
            {!multiUnlocked && (
              <p style={{ margin: '10px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
                Pets you already own can be swapped right here. Growing one to <strong>Adult</strong> unlocks
                adopting a new one and turns draw duplicates into real pets.
              </p>
            )}
          </section>

          {props.onOpenStore && (
            <Card tone="grape" onClick={props.onOpenStore} class="kc-card--tap">
              <div class="kc-row" style={{ gap: '10px' }}>
                <span style={{ fontSize: '26px' }} aria-hidden="true">🛍️</span>
                <div style={{ flex: 1 }}>
                  <strong style={{ fontFamily: 'var(--kc-font-ui)' }}>Need more fits?</strong>
                  <p style={{ margin: 0, fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-muted)' }}>
                    Hats, houses, and the Wobbly Giant Starter Pack live in the Shop.
                  </p>
                </div>
                <Glyph name="chevron" />
              </div>
            </Card>
          )}
        </div>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

function SimpleTop(props: { title: string; onBack?: () => void }) {
  return (
    <header class="kc-topbar">
      {props.onBack && (
        <button type="button" class="kc-icon-btn" aria-label="Back" onClick={props.onBack}>
          <Glyph name="back" />
        </button>
      )}
      <div class="kc-topbar__title"><h1>{props.title}</h1></div>
    </header>
  );
}

function fallbackEmoji(category: string): string {
  switch (category) {
    case 'hat': return '🎩';
    case 'face': return '🕶️';
    case 'outfit': return '🧥';
    case 'back': return '🎒';
    case 'room': return '🏰';
    default: return '✨';
  }
}

export default ClosetAndPetsScreen;