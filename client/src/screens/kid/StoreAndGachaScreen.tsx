// Shop — Card Machine (paid draw + tickets; the FREE daily draw starts from Home), Items (outfits, houses, pet treats), Real-Life + Cashout.
// The gacha is quarantined from chore pay: odds always visible, pity always visible,
// SKIP always available, and nothing here costs real money.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './kid.css';
import './lists-v2.css';
import {
  api,
  ApiError,
  DEFAULT_ODDS,
  errorMessage,
  isOffline,
  type DrawOdds,
  type DrawResult,
  type DrawState,
  type Prize
} from '../../lib/api';
import {
  cn,
  formatNumber,
  kidCopy,
  tierAtLeast,
  tierLabel
} from '../../lib/format';
import { speciesEmoji, speciesName } from '../../lib/species';
import { rewardModeOf, showsRealLife, storeSubtitle } from '../../lib/rewardCopy';
import { readStoreTab, writeStoreTab } from '../../lib/store-tab';
import { countText, SHOP_SECTIONS, sectionOf } from '../../lib/shopSections';
import { playSound, primeAudio } from '../../lib/sound';
import type { MePayload, Rarity, TierKey } from '../../lib/types';
import { useMe, useOnline, useToasts } from '../../lib/use-kid-data';
import { useFlag } from '../../lib/flags';
import { SkeletonList } from '../../ui/SkeletonList';
import { prefersReducedMotion } from '../../pet/interaction';
import { PetStage } from '../../pet/PetStage';
import { EggHatch } from './EggHatch';
import { PetShopCard } from './PetShopCard';
import { ShopItemArt } from './ShopItemArt';
import { ShopLockFeedback } from './ShopLockFeedback';
import {
  Button,
  Card,
  ConfettiBurst,
  Glyph,
  OfflineChip,
  Pill,
  ProgressBar,
  Segmented,
  Sheet,
  TierBadge,
  ToastStack
} from './ui';

type StoreTab = 'draw' | 'shop' | 'real';

const RARITY_LABEL: Record<string, string> = { white: 'Common', blue: 'Rare', gold: 'Epic', purple: 'Mythic' };
const RARITY_EMOJI: Record<string, string> = { white: '⚪', blue: '🔵', gold: '🟡', purple: '🟣' };

export interface StoreAndGachaScreenProps {
  me?: MePayload | null;
  initialTab?: StoreTab;
  /** Set when Home's Daily draw card sent the kid here: run the free daily draw once and reveal it. */
  autoDailyDraw?: boolean;
  onAutoDailyDrawStarted?: () => void;
  onBack?: () => void;
  onOpenCloset?: () => void;
  class?: string;
}

export function StoreAndGachaScreen(props: StoreAndGachaScreenProps) {
  const v2 = useFlag('ui.v2');
  const screenRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!v2 || !headerRef.current || typeof ResizeObserver === 'undefined') return;
    const header = headerRef.current;
    const measure = () => screenRef.current?.style.setProperty('--wc2-shop-header-height', `${header.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    return () => observer.disconnect();
  }, [v2]);
  const hook = useMe();
  const me = props.me ?? hook.me;
  const online = useOnline();
  const mode = rewardModeOf(me?.balances?.rewardMode);
  const [tab, setTab] = useState<StoreTab>(() => {
    // JOE-4: App unmounts us on every nav, so useState alone forgets the shelf.
    // A remembered tab wins unless this visit explicitly asked for one
    // (Home's Daily draw card deep-links to the Card Machine).
    const remembered = readStoreTab(window.sessionStorage);
    if (props.autoDailyDraw) return 'draw';
    if (props.initialTab && props.initialTab !== 'draw') return props.initialTab;
    if (remembered) return remembered;
    return !props.autoDailyDraw && mode === 'external' ? 'real' : props.initialTab ?? 'draw';
  });
  const switchTab = (v: StoreTab) => {
    setTab(v);
    writeStoreTab(window.sessionStorage, v);
  };
  const { toasts, push, dismiss } = useToasts();

  const balances = me?.balances;
  const tier = balances?.tier ?? 'bronze';
  // Internal-only child: no Real-Life tab at all (no locked door, no empty state, no "$").
  const realLife = showsRealLife(balances);
  const activeTab: StoreTab = !realLife && tab === 'real' ? 'shop' : tab;

  return (
    <div ref={screenRef} class={cn('kc-screen', v2 && 'wc2-shop-screen', props.class)}>
      <div class="kc-screen__inner">
        <header ref={headerRef} class="kc-topbar">
          {props.onBack && (
            <button type="button" class="kc-icon-btn" aria-label="Back" onClick={props.onBack}>
              <Glyph name="back" />
            </button>
          )}
          <div class="kc-topbar__title">
            <h1>Shop</h1>
            <p>{storeSubtitle(mode)}</p>
          </div>
          <div class="kc-topbar__right">
            <OfflineChip online={online} />
            <TierBadge tier={tier} size="sm" />
            <span class="kc-stat kc-stat--sc" aria-label={`${balances?.scBalance ?? 0} store coins`}>
              <span class="kc-stat__emoji" aria-hidden="true">🪙</span>
              <span class="kc-num">{formatNumber(balances?.scBalance ?? 0)}</span>
            </span>
          </div>
        </header>

        <div class="kc-content">
          <Segmented<StoreTab>
            class="kc-store-tabs"
            value={activeTab}
            onChange={(v) => {
              primeAudio();
              playSound('tap');
              switchTab(v);
            }}
            options={[
              { value: 'draw', label: 'Card Machine', emoji: '🎴' },
              { value: 'shop', label: 'Items', emoji: '🛍️' },
              ...(realLife ? [{ value: 'real' as StoreTab, label: 'Real-Life', emoji: '🎁' }] : [])
            ]}
          />

          {activeTab === 'draw' && (
            <DrawTab
              me={me}
              onBalance={(sc) => hook.patch((m) => ({ ...m, balances: { ...m.balances, scBalance: sc } }))}
              push={push}
              autoDaily={Boolean(props.autoDailyDraw)}
              onAutoDailyStarted={props.onAutoDailyDrawStarted}
            />
          )}
          {activeTab === 'shop' && (
            <ShopTab
              v2={v2}
              me={me}
              push={push}
              onRefresh={() => void hook.refresh()}
              onOpenDraw={() => switchTab('draw')}
            />
          )}
          {activeTab === 'real' && realLife && <RealTab me={me} push={push} onRefresh={() => void hook.refresh()} />}
        </div>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

/* ================================================================= draw tab */

/** What a draw hands over — one source of truth so the egg and the card agree. */
function resultEmoji(result: DrawResult): string {
  const species = result.result.species;
  const outfit = result.result.outfit;
  return species ? speciesEmoji(species.slug) : outfit ? (outfit as { emoji?: string }).emoji ?? '🎩' : '✨';
}

function resultName(result: DrawResult): string {
  const species = result.result.species;
  const outfit = result.result.outfit;
  return species?.name ?? outfit?.name ?? (result.result.kind === 'currency' ? 'Coin drop' : 'Bonus');
}

function DrawTab(props: {
  me: MePayload | null;
  onBalance: (sc: number) => void;
  push: (m: string, tone?: 'success' | 'info' | 'warn') => void;
  autoDaily?: boolean;
  onAutoDailyStarted?: () => void;
}) {
  const online = useOnline();
  const [state, setState] = useState<DrawState | null>(null);
  const [odds, setOdds] = useState<DrawOdds>(DEFAULT_ODDS);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'dealing' | 'hatching' | 'revealed'>('idle');
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = { id: 0 };
  const hatching = phase === 'hatching' && Boolean(result?.egg);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [s, o] = await Promise.all([api.drawState(), api.drawOdds()]);
        if (!cancelled) {
          setState(s);
          setOdds(o);
        }
      } catch {
        /* machine still renders with published odds */
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timer.id);
    };
  }, []);

  const pity = state?.pity;
  const pityPct = pity ? ((pity.threshold - pity.guaranteedRareIn) / Math.max(1, pity.threshold)) * 100 : 0;
  const pet = props.me?.activePet ?? null;
  const sc = props.me?.balances.scBalance ?? 0;

  const doDraw = async (use: 'daily' | 'purchased' | 'ticket') => {
    if (busy) return;
    primeAudio();
    if (!online) {
      props.push('Card draws need to be online — the machine rolls on the family server.', 'warn');
      return;
    }
    setBusy(true);
    setError(null);
    setSkipped(false);
    setResult(null);
    setPhase('dealing');
    playSound('whoosh');
    try {
      const res = await api.draw(use);
      /* The server ships the egg inside the roll (`draw.egg`); older payloads put it at the
         top level. Normalise both so the hatch the server rolled is the one the kid sees. */
      const egg = res.egg ?? res.draw.egg;
      setResult(egg ? { ...res, egg } : res);
      if (res.balances?.scBalance != null) props.onBalance(res.balances.scBalance);
      if (egg) {
        /* The roll is already decided; the egg is the same draw. No reveal sound here —
           EggHatch plays the tier-scaled bite when the shell opens. */
        setPhase('hatching');
      } else {
        window.setTimeout(() => {
          setPhase('revealed');
          playSound(res.draw.rarity === 'purple' || res.draw.rarity === 'gold' ? 'rare' : 'coin');
          if (res.draw.rarity === 'purple' || res.draw.rarity === 'gold') playSound('approve');
        }, 1100);
      }
      // refresh counters best-effort
      void api.drawState().then(setState).catch(() => undefined);
    } catch (err) {
      setPhase('idle');
      if (err instanceof ApiError) {
        if (err.code === 'DRAW_DAILY_CAP') setError("Today's free draw is used. Come back tomorrow — it resets at midnight.");
        else if (err.code === 'DRAW_NO_TICKETS') setError('No bonus tickets left. Earn one from a big chore!');
        else if (err.code === 'INSUFFICIENT_SC') setError("Not enough coins for an extra draw. You need 25 🪙.");
        else setError(kidCopy(err.message, "The machine jammed. Try again!"));
      } else if (isOffline(err)) {
        setError('Card draws need to be online.');
      } else {
        setError(kidCopy(errorMessage(err)));
      }
      playSound('error');
    } finally {
      setBusy(false);
    }
  };

  /* Home -> "Draw now": run the free daily draw exactly once, then play the reveal here. */
  const autoRan = useRef(false);
  useEffect(() => {
    if (!props.autoDaily || autoRan.current) return;
    autoRan.current = true;
    props.onAutoDailyStarted?.();
    void doDraw('daily');
  }, [props.autoDaily]);

  const skip = () => {
    if (phase !== 'dealing') return;
    setSkipped(true);
    setPhase('revealed');
    if (result) playSound(result.draw.rarity === 'purple' ? 'rare' : 'coin');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div class="kc-gacha">
        <div class="kc-row" style={{ justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--kc-font-display)', fontSize: 'var(--kc-text-h2)' }}>Card Machine</h2>
            <p style={{ margin: '2px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
              One card. Character or pet. Server rolls it.
            </p>
          </div>
          {state && (
            <Pill tone={state.dailyFree.remaining > 0 ? 'mint' : 'pending'}>
              {state.dailyFree.remaining > 0 ? 'FREE DRAW READY' : 'FREE USED'}
            </Pill>
          )}
        </div>

        <div class="kc-gacha__machine">
          {hatching && result?.egg ? (
            /* §2.1 — the egg IS the draw. The deck is gone until the shell opens. */
            <EggHatch
              shell={result.egg.shell}
              seed={result.egg.seed}
              isNew={result.egg.isNew}
              rarity={result.draw.rarity}
              petEmoji={resultEmoji(result)}
              petName={resultName(result)}
              reducedMotion={prefersReducedMotion()}
              onRevealed={(wasSkipped) => {
                setSkipped(wasSkipped);
                setPhase('revealed');
              }}
            />
          ) : (
            <div class={cn('kc-gacha__deck', phase === 'dealing' && !skipped && 'is-dealing')} data-testid="card-deck" aria-hidden="true">
              <div class="kc-gacha__card kc-gacha__card--back3" />
              <div class="kc-gacha__card kc-gacha__card--back2" />
              <div class="kc-gacha__card kc-gacha__card--top">
                <span class="kc-gacha__cardface">{phase === 'dealing' ? '✨' : speciesEmoji(pet?.speciesSlug)}</span>
                <span class="kc-gacha__cardmark">?</span>
              </div>
            </div>
          )}
        </div>

        {phase === 'revealed' && result ? (
          <RevealCard
            result={result}
            onClose={() => {
              setPhase('idle');
              setResult(null);
            }}
            onAgain={
              state && (state.tickets > 0 || state.purchased.remaining > 0)
                ? () => void doDraw(state.tickets > 0 ? 'ticket' : 'purchased')
                : undefined
            }
            skipped={skipped}
            onSkip={skip}
          />
        ) : hatching ? null : (
          <>
            <div class="kc-gacha__actions">
              {/* The FREE daily draw starts from the Daily draw card on Home (it reveals here). */}
              <p style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-muted)' }} data-testid="store-free-draw-note">
                {state && state.dailyFree.remaining < 1 ? 'Today’s free draw is used.' : 'Your free daily draw is on the Home screen.'}
              </p>
              <div class="kc-row" style={{ gap: '8px' }}>
                <Button
                  full
                  size="md"
                  variant="secondary"
                  onClick={() => void doDraw('purchased')}
                  disabled={busy || !online || sc < (state?.purchased.priceSc ?? 25) || (state ? state.purchased.remaining < 1 : false)}
                >
                  DRAW · {state?.purchased.priceSc ?? 25} 🪙
                </Button>
                <Button
                  full
                  size="md"
                  variant="soft"
                  onClick={() => void doDraw('ticket')}
                  disabled={busy || !online || (state ? state.tickets < 1 : false)}
                >
                  🎟️ Ticket {state?.tickets ? `(${state.tickets})` : ''}
                </Button>
              </div>
              {phase === 'dealing' && (
                <Button full variant="ghost" size="sm" onClick={skip}>SKIP →</Button>
              )}
              <p style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>
                1 free draw a day · max 1 extra draw a day · bonus tickets stack
              </p>
            </div>

            {error && <div class="kc-login__error" role="alert">{error}</div>}
          </>
        )}
      </div>

      {/* Pity */}
      <div class="kc-pity">
        <div class="kc-pity__row">
          <span>🍀 Guaranteed Rare in <strong class="kc-num">{pity?.guaranteedRareIn ?? 10}</strong> draws</span>
          <span class="kc-num" style={{ opacity: 0.75 }}>{pity?.drawsSinceRare ?? 0} / {pity?.threshold ?? 10}</span>
        </div>
        <ProgressBar value={pityPct} max={100} tone="sky" height={8} label="Pity progress" />
        <span style={{ fontSize: 'var(--kc-text-micro)', opacity: 0.8 }}>{odds.pityRule}</span>
      </div>

      {/* Odds */}
      <Card>
        <div class="kc-row" style={{ justifyContent: 'space-between', marginBottom: '8px' }}>
          <h3 style={{ margin: 0, fontSize: 'var(--kc-text-h3)' }}>Exact odds</h3>
          <Pill tone="mint">Always shown</Pill>
        </div>
        <div class="kc-odds">
          {odds.rarities.map((r) => (
            <div key={r.key} class={cn('kc-odds__row', `kc-odds__row--${r.key}`)}>
              <span class="kc-odds__swatch" aria-hidden="true" />
              <span>{r.label}</span>
              <span class="kc-odds__pct">{r.oddsPct}%</span>
            </div>
          ))}
        </div>
        <p style={{ margin: '10px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
          {odds.disclosure}
        </p>
        <p style={{ margin: '6px 0 0', fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>
          No countdowns, no FOMO timers. The daily draw just resets at midnight in the family timezone.
        </p>
      </Card>
    </div>
  );
}

function RevealCard(props: { result: DrawResult; onClose: () => void; onAgain?: () => void; skipped: boolean; onSkip: () => void }) {
  const { result } = props;
  const rarity = result.draw.rarity;
  const species = result.result.species;
  const emoji = resultEmoji(result);
  const name = resultName(result);
  const power = species?.power?.description ?? null;
  const big = rarity === 'gold' || rarity === 'purple';

  return (
    <div class={cn('kc-reveal', `kc-reveal--${rarity}`)} role="dialog" aria-label={`You drew ${name}, ${RARITY_LABEL[rarity] ?? rarity}`}>
      {big && !props.skipped && <ConfettiBurst count={56} tone="rare" />}
      <div class="kc-reveal__card">
        <span class="kc-reveal__emoji" aria-hidden="true">{emoji}</span>
        <h3 class="kc-reveal__name">{name}</h3>
        <span class="kc-reveal__rarity">{RARITY_EMOJI[rarity]} {RARITY_LABEL[rarity] ?? rarity}</span>
      </div>
      {power && <p class="kc-reveal__power">✨ {power}</p>}
      {result.result.kind === 'duplicate_ep' && (
        <p class="kc-reveal__power">Already had this one → converted to +{formatNumber(result.result.amountEp ?? 40)} ✨</p>
      )}
      {result.result.kind === 'duplicate_sc' && (
        <p class="kc-reveal__power">Already had this one → converted to +{formatNumber(result.result.amountSc ?? 40)} 🪙</p>
      )}
      <div class="kc-row" style={{ gap: '8px', width: '100%' }}>
        {props.onAgain && <Button variant="secondary" size="md" full onClick={props.onAgain}>Draw again</Button>}
        <Button size="md" full onClick={props.onClose}>Keep it</Button>
      </div>
    </div>
  );
}

/* ================================================================== shop tab */

/** One shelf tile. Shared by every section so a locked price never renders two ways. */
function PrizeButton(props: {
  prize: Prize;
  tier?: string | null;
  balance: number;
  onPick: (p: Prize) => void;
  /** Locked taps land here (ShopLockFeedback) instead of vanishing into the onClick guard. */
  onLockedPick?: (p: Prize) => void;
}) {
  const { prize } = props;
  const locked = prize.locked || !tierAtLeast(props.tier, prize.minTier);
  const affordable = props.balance >= prize.priceSc;
  /**
   * Item 3: a cosmetic tile draws the item's real art. The category emoji is a
   * last resort (privileges, cash, or an art key the client does not have) — it
   * must never be the default, or 14 different hats all look like 🎩.
   */
  const art = prize.kind === 'cosmetic' && (prize.svgKey || prize.category) ? (
    <ShopItemArt
      svgKey={prize.svgKey}
      slug={prize.slug}
      category={prize.category}
      slot={prize.slot}
      colorHex={prize.colorHex}
      size={64}
    />
  ) : null;
  return (
    <button
      type="button"
      class={cn('kc-prize', 'kc-item-card', (locked || prize.owned) && 'is-locked')}
      onClick={() => {
        if (locked) props.onLockedPick?.(prize);
        else if (!prize.owned) props.onPick(prize);
      }}
      aria-label={`${prize.name}, ${prize.priceSc} coins${locked ? ', locked' : ''}`}
      data-testid={`shop-item-${prize.slug}`}
      data-art-key={prize.svgKey ?? ''}
    >
      <span class="kc-prize__art" aria-hidden="true">
        {art ?? <span class="kc-prize__emoji">{prize.emoji}</span>}
      </span>
      <span class="kc-prize__name">{prize.name}</span>
      <span class="kc-prize__desc">{prize.description}</span>
      {prize.owned ? (
        <span class="kc-prize__price">Owned ✓</span>
      ) : locked ? (
        /* Lock affordance: the badge is a real button so a locked tap has somewhere
           to go (the tier sheet) instead of vanishing into the tile's guard. */
        <button
          type="button"
          class="kc-prize__lock kc-prize__lock-hint"
          data-testid={`shop-lock-badge-${prize.slug}`}
          aria-label={`${prize.name} is locked — tap to see when it unlocks`}
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            props.onLockedPick?.(prize);
          }}
        >
          <Glyph name="lock" size={14} /> {prize.lockedReason === 'tier' ? `${tierLabel(prize.minTier ?? 'silver')}+` : 'Locked'} · tap to see when
        </button>
      ) : (
        <span class="kc-prize__price" style={{ opacity: affordable ? 1 : 0.6 }}>
          {prize.priceSc === 0 ? 'Free' : `${formatNumber(prize.priceSc)} 🪙`}
        </span>
      )}
    </button>
  );
}

function ShopTab(props: {
  v2?: boolean;
  me: MePayload | null;
  push: (m: string, tone?: 'success' | 'info' | 'warn') => void;
  onRefresh: () => void;
  onOpenDraw: () => void;
}) {
  // Only what the server returns. Never an invented catalogue: loading and failure are shown honestly.
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [drawState, setDrawState] = useState<DrawState | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [selected, setSelected] = useState<Prize | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Non-null while the "why is this locked?" sheet is up (ShopLockFeedback). */
  const [lockInfo, setLockInfo] = useState<{ minTier: TierKey; cpMonth: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const balances = props.me?.balances;

  useEffect(() => {
    let cancelled = false;
    // The shelf and the draw counters together: the Pets & Eggs section states
    // the real free-draw/ticket numbers, so it must not invent them.
    Promise.all([api.prizes('digital'), api.drawState().catch(() => null)])
      .then(([res, state]) => {
        if (cancelled) return;
        setPrizes(res.prizes);
        setDrawState(state);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const buy = async (prize: Prize) => {
    if (!online) {
      props.push('The Shop needs the internet — try again when you have signal.', 'warn');
      return;
    }
    setBusy(true);
    try {
      /**
       * Pets are the one shelf row that is not a redemption: the server inserts the pet and
       * debits the coins in one transaction, and hands the creature back. Everything else
       * goes through /store/redeem (a parent may have to fulfil it).
       */
      if (prize.kind === 'pet') {
        const res = await api.buyPet(prize.speciesId ?? prize.slug);
        props.push(`${prize.name} is yours! Look in the Closet to say hi.`, 'success');
        playSound((prize.rarity === 'gold' || prize.rarity === 'purple') ? 'rare' : 'coin');
        props.onRefresh();
        setReloadTick((n) => n + 1);
        setConfirmOpen(false);
        setSelected(null);
        void res;
        return;
      }
      const res = await api.redeemPrize(prize.id, `Bought ${prize.name}`);
      props.push(res.granted ? `${prize.name} is yours — go wear it!` : 'Request sent! A grown-up will hand it over.', 'success');
      playSound(res.granted ? 'coin' : 'approve');
      // A house is auto-worn server-side; Home plays the move-in vignette the moment the kid is
      // back on it. sessionStorage (not localStorage): it belongs to this visit, not this device.
      if (res.granted && prize.category === 'house' && prize.slug) {
        try {
          window.sessionStorage.setItem('kc.housePending', prize.slug);
        } catch {
          /* private mode: the room still changes, the vignette just waits for a re-equip */
        }
      }
      props.onRefresh();
      setReloadTick((n) => n + 1);
      setConfirmOpen(false);
      setSelected(null);
    } catch (err) {
      if (err instanceof ApiError && err.details?.code === 'ALREADY_OWNED') {
        props.push('You already own that one.', 'info');
        setReloadTick((n) => n + 1);
        setConfirmOpen(false);
        setSelected(null);
      } else if (err instanceof ApiError && err.code === 'INSUFFICIENT_SC') props.push("Not enough coins yet — the Job Board is that way!", 'warn');
      else if (err instanceof ApiError && err.code === 'TIER_REQUIRED') props.push(`That one needs ${tierLabel(String(err.details.required ?? 'silver'))}.`, 'warn');
      else props.push(kidCopy(errorMessage(err), "That didn't go through."), 'warn');
      playSound('error');
    } finally {
      setBusy(false);
    }
  };

  const choose = (prize: Prize) => {
    primeAudio();
    playSound('tap');
    setSelected(prize);
    if (prize.priceSc >= 100) setConfirmOpen(true);
    else void buy(prize);
  };

  /** A locked tile was tapped: explain the tier ladder instead of doing nothing. */
  const chooseLocked = (prize: Prize) => {
    primeAudio();
    playSound('tap');
    setLockInfo({ minTier: (prize.minTier ?? 'silver') as TierKey, cpMonth: balances?.cpMonth ?? 0 });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <Card tone="grape">
        <div class="kc-row" style={{ gap: '12px' }}>
          <span style={{ fontSize: '34px' }} aria-hidden="true">🎩</span>
          <div style={{ flex: 1 }}>
            <strong style={{ display: 'block', fontFamily: 'var(--kc-font-ui)', fontSize: 'var(--kc-text-body-l)' }}>
              Dress up your pet
            </strong>
            <p style={{ margin: '2px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-muted)' }}>
              Hats, houses, and the Wobbly Giant Starter Pack. Every item fits every creature.
            </p>
          </div>
        </div>
      </Card>

      {loadFailed && (
        <div class="kc-banner" data-testid="shop-load-error">
          <span class="kc-banner__emoji" aria-hidden="true">📡</span>
          <div>
            <strong>Couldn't load the shop</strong>
            <p>Check your signal, then try again.</p>
            <Button size="md" onClick={() => setReloadTick((n) => n + 1)}>Try again</Button>
          </div>
        </div>
      )}
      {prizes === null && !loadFailed && (props.v2
        ? <SkeletonList count={4} grid label="Loading the shop…" />
        : <p class="kc-prize__desc" style={{ textAlign: 'center' }}>Loading the shop…</p>)}
      {prizes && prizes.length > 0 && (
        <div class="kc-shop-sections" data-testid="shop-sections">
          {SHOP_SECTIONS.map((section) => {
            const items = prizes.filter((p) => sectionOf(p) === section.key);
            if (section.key === 'eggs') {
              const petsOwned = props.me?.pets?.length ?? null;
              return (
                <section class="kc-shop-section" data-testid="shop-section-eggs" key={section.key}>
                  <div class="kc-shop-section__head">
                    <h2 class="kc-shop-section__title">🥚 {section.label}</h2>
                    {/* Honest count: pets the server says this kid has, or nothing at all. */}
                    <span class="kc-shop-section__count" data-testid="shop-count-eggs">
                      {petsOwned === null ? 'from draws' : `${petsOwned} ${petsOwned === 1 ? 'pet' : 'pets'}`}
                    </span>
                  </div>
                  <p class="kc-shop-section__blurb">{section.blurb}</p>
                  <div class="kc-shop-eggs" data-testid="shop-eggs-state">
                    <p class="kc-shop-eggs__line">
                      {drawState
                        ? drawState.dailyFree.remaining > 0
                          ? 'Your free draw is ready today.'
                          : 'Free draw used today — it comes back at midnight.'
                        : "Draw status isn't loading right now."}
                    </p>
                    <p class="kc-shop-eggs__line">
                      {drawState
                        ? `${drawState.tickets} bonus ${drawState.tickets === 1 ? 'ticket' : 'tickets'} · guaranteed rare in ${drawState.pity.guaranteedRareIn} draws`
                        : 'Bonus tickets and pity show on the Card Machine.'}
                    </p>
                    <Button size="md" full variant="secondary" onClick={props.onOpenDraw}>
                      Open the Card Machine
                    </Button>
                  </div>

                  {/* Every species, buyable outright. An egg is a surprise; this is a choice. */}
                  {items.length > 0 && (
                    <>
                      <p class="kc-shop-section__sub" data-testid="shop-pet-blurb">
                        Rather pick your own? Every creature in the family is here. Tap one to buy it.
                      </p>
                      <div class="kc-prize-grid kc-pet-grid" data-testid="shop-pet-grid">
                        {items.map((p) => (
                          <PetShopCard key={p.id} prize={p} balance={balances?.scBalance ?? 0} onPick={choose} />
                        ))}
                      </div>
                    </>
                  )}
                </section>
              );
            }
            return (
              <section class="kc-shop-section" data-testid={`shop-section-${section.key}`} key={section.key}>
                <div class="kc-shop-section__head">
                  <h2 class="kc-shop-section__title">{section.label}</h2>
                  <span class="kc-shop-section__count" data-testid={`shop-count-${section.key}`}>
                    {countText(items.length)}
                  </span>
                </div>
                <p class="kc-shop-section__blurb">{section.blurb}</p>
                {items.length > 0 ? (
                  <div class="kc-prize-grid">
                    {items.map((prize) => (
                      <PrizeButton key={prize.id} prize={prize} tier={balances?.tier} balance={balances?.scBalance ?? 0} onPick={choose} onLockedPick={chooseLocked} />
                    ))}
                  </div>
                ) : (
                  <p class="kc-shop-section__empty" data-testid={`shop-empty-${section.key}`}>
                    Nothing here yet.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      )}

      <p style={{ margin: 0, fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)', textAlign: 'center' }}>
        Items under 100 🪙 buy in one tap. Bigger ones ask first.
      </p>

      <Sheet
        open={confirmOpen && Boolean(selected)}
        onClose={() => setConfirmOpen(false)}
        title={selected?.name}
        subtitle={selected?.description}
        footer={
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={() => setConfirmOpen(false)}>Not now</Button>
            <Button full size="md" onClick={() => selected && void buy(selected)} loading={busy}>
              Buy · {formatNumber(selected?.effectivePriceSc ?? selected?.priceSc ?? 0)} 🪙
            </Button>
          </div>
        }
      >
        <div class="kc-closet-preview">
          {selected?.kind === 'pet' ? (
            <PetStage speciesSlug={selected.speciesSlug ?? selected.slug} stage="baby" size={132} petId={`confirm-${selected.speciesSlug ?? selected.slug}`} />
          ) : selected?.kind === 'cosmetic' && (selected.svgKey || selected.category) ? (
            <ShopItemArt
              svgKey={selected.svgKey}
              slug={selected.slug}
              category={selected.category}
              slot={selected.slot}
              colorHex={selected.colorHex}
              size={96}
            />
          ) : (
            <span style={{ fontSize: '64px' }} aria-hidden="true">{selected?.emoji}</span>
          )}
          <p style={{ margin: 0, color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)' }}>
            {selected?.kind === 'pet' ? 'Take this one home? It moves in with your other pets.' : 'Ready to wear it?'}
          </p>
          <span class="kc-pill kc-pill--sc">You have {formatNumber(balances?.scBalance ?? 0)} 🪙</span>
        </div>
      </Sheet>

      {/* A locked tile explains itself — which tier, how far to go, where to earn it. */}
      <ShopLockFeedback
        locked={lockInfo}
        onClose={() => setLockInfo(null)}
        onOpenJobs={() => {
          try {
            window.location.hash = '#/jobs';
          } catch {
            /* no-op in tests / embedded contexts */
          }
        }}
      />
    </div>
  );
}

/* ================================================================= real tab */

function RealTab(props: { me: MePayload | null; push: (m: string, tone?: 'success' | 'info' | 'warn') => void; onRefresh: () => void }) {
  // Only what the server returns (never a client copy of the shelf): no duplicates, no stale prices.
  const [prizes, setPrizes] = useState<Prize[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [pointsPerDollar, setPointsPerDollar] = useState<number | null>(null);
  const [mode, setMode] = useState<'weekly' | 'daily'>(() => {
    try {
      return (window.localStorage.getItem('kc.cashoutMode') as 'weekly' | 'daily') ?? 'weekly';
    } catch {
      return 'weekly';
    }
  });
  const [confirm, setConfirm] = useState<Prize | null>(null);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const balances = props.me?.balances;
  const tier = balances?.tier ?? 'bronze';
  // Server-sent only: the client never computes eligibility (a stale bundle must not leak the cash shelf).
  const unlocked = balances?.allowsRealStore === true;
  const canDaily = balances?.allowsDailyCashout === true;
  const toSilver = balances?.cpToNextTier ?? 0;

  useEffect(() => {
    let cancelled = false;
    // Real-life prizes and the cash ladder live in two sections; one list, straight from the API.
    Promise.all([api.prizes('real_life'), api.prizes('cash')])
      .then(([real, cash]) => {
        if (cancelled) return;
        setPrizes([...real.prizes, ...cash.prizes]);
        setPointsPerDollar(real.pointsPerDollar ?? cash.pointsPerDollar);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  const setCashoutMode = (next: 'weekly' | 'daily') => {
    if (next === 'daily' && !canDaily) {
      props.push('Daily cashout unlocks at Silver. Weekly is always there.', 'warn');
      return;
    }
    setMode(next);
    try {
      window.localStorage.setItem('kc.cashoutMode', next);
    } catch {
      /* ignore */
    }
    playSound('tap');
  };

  const redeem = async (prize: Prize) => {
    if (!online) {
      props.push('Real-life rewards need the internet so a grown-up sees the request.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const res = await api.redeemPrize(prize.id, prize.kind === 'cash' ? `Cashout · ${mode}` : prize.name);
      props.push(
        prize.kind === 'cash'
          ? mode === 'daily'
            ? 'Cashout requested for today. Dad gets a ping!'
            : 'Cashout added to this week’s batch.'
          : 'Request sent! A grown-up will sort it out.',
        'success'
      );
      playSound('approve');
      props.onRefresh();
      setConfirm(null);
      void res;
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TIER_REQUIRED') props.push(`That shelf opens at ${tierLabel(String(err.details.required ?? 'silver'))}.`, 'warn');
      else if (err instanceof ApiError && err.code === 'INSUFFICIENT_SC') props.push('Not enough coins for that one yet.', 'warn');
      else props.push(kidCopy(errorMessage(err), "That didn't go through."), 'warn');
      playSound('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {!unlocked && (
        <div class="kc-banner">
          <span class="kc-banner__emoji" aria-hidden="true">🔒</span>
          <div>
            <strong>Silver unlocks this shelf</strong>
            <p>
              {toSilver > 0
                ? `${formatNumber(toSilver)} more points this month. Every account can redeem, grown-ups too.`
                : 'Finish a couple of jobs to hit Silver.'}
            </p>
          </div>
        </div>
      )}

      <div class="kc-cashout">
        <div class="kc-row" style={{ justifyContent: 'space-between' }}>
          <div>
            <strong style={{ fontFamily: 'var(--kc-font-ui)', fontSize: 'var(--kc-text-body-l)' }}>Cashout schedule</strong>
            <p class="kc-cashout__rate" style={{ margin: '2px 0 0' }} data-testid="cash-rate">
              {pointsPerDollar ? `${formatNumber(pointsPerDollar)} pts = $1 · ` : ''}paid by Dad, logged like a prize
            </p>
          </div>
          <TierBadge tier={tier} size="sm" />
        </div>
        <div class="kc-segmented" role="tablist" aria-label="Cashout schedule">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'weekly'}
            class={cn('kc-segmented__btn', mode === 'weekly' && 'is-active')}
            onClick={() => setCashoutMode('weekly')}
          >
            🗓️ Weekly
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'daily'}
            class={cn('kc-segmented__btn', mode === 'daily' && 'is-active')}
            onClick={() => setCashoutMode('daily')}
            disabled={!canDaily}
            style={{ opacity: canDaily ? 1 : 0.55 }}
          >
            {canDaily ? '⚡ Daily' : '🔒 Daily'} <span style={{ fontSize: '11px', opacity: 0.8 }}>Silver+</span>
          </button>
        </div>
        <p style={{ margin: 0, fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>
          Weekly batches settle once a week. Silver and above can request a payout the same day.
        </p>
      </div>

      {loadFailed && (
        <div class="kc-banner" data-testid="real-load-error">
          <span class="kc-banner__emoji" aria-hidden="true">📡</span>
          <div>
            <strong>Couldn't load the shelf</strong>
            <p>Check your signal, then try again.</p>
            <Button size="md" onClick={() => setReloadTick((n) => n + 1)}>Try again</Button>
          </div>
        </div>
      )}
      {prizes === null && !loadFailed && <p class="kc-prize__desc" style={{ textAlign: 'center' }}>Loading the shelf…</p>}
      <div class="kc-prize-grid">
        {(prizes ?? []).map((prize) => {
          const locked = !unlocked || prize.locked || !tierAtLeast(tier, prize.minTier);
          const affordable = (balances?.scBalance ?? 0) >= prize.priceSc;
          return (
            <button
              key={prize.id}
              type="button"
              class={cn('kc-prize', locked && 'is-locked')}
              onClick={() => !locked && setConfirm(prize)}
              aria-label={`${prize.name}, ${prize.priceSc} coins${locked ? ', locked' : ''}`}
            >
              <span class="kc-prize__emoji" aria-hidden="true">{prize.emoji}</span>
              <span class="kc-prize__name">{prize.name}</span>
              <span class="kc-prize__desc">{prize.description}</span>
              {locked ? (
                <span class="kc-prize__lock"><Glyph name="lock" size={14} /> {tierLabel(prize.minTier ?? 'silver')}+</span>
              ) : (
                <span class="kc-prize__price" style={{ opacity: affordable ? 1 : 0.6 }}>
                  {prize.kind === 'cash' && prize.cashCents
                    ? `$${(prize.cashCents / 100).toFixed(0)} · ${formatNumber(prize.priceSc)} 🪙`
                    : `${formatNumber(prize.priceSc)} 🪙`}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p style={{ margin: 0, fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)', textAlign: 'center' }}>
        Requests go to Joseph & Kimberly. Coins are spent when you ask; denied requests refund automatically.
      </p>

      <Sheet
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirm?.name}
        subtitle={confirm?.description}
        footer={
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={() => setConfirm(null)}>Not now</Button>
            <Button full size="md" onClick={() => confirm && void redeem(confirm)} loading={busy}>
              {confirm?.kind === 'cash' ? `Cashout ${mode === 'daily' ? 'today' : 'this week'}` : 'Request it'}
            </Button>
          </div>
        }
      >
        <div class="kc-closet-preview">
          <span style={{ fontSize: '64px' }} aria-hidden="true">{confirm?.emoji}</span>
          <p style={{ margin: 0, color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)', textAlign: 'center' }}>
            {confirm?.kind === 'cash'
              ? `That's about $${((confirm?.cashCents ?? 0) / 100).toFixed(0)} in real money. Dad hands it over — ${mode === 'daily' ? 'today if he approves' : 'with the weekly batch'}.`
              : 'A grown-up sees this request and sorts it out. Usually same day.'}
          </p>
          <span class="kc-pill kc-pill--sc">Costs {formatNumber(confirm?.priceSc ?? 0)} 🪙 · you have {formatNumber(balances?.scBalance ?? 0)}</span>
        </div>
      </Sheet>
    </div>
  );
}

export default StoreAndGachaScreen;
