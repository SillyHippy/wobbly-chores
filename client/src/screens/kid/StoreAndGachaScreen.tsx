// Store — Card Machine, Digital Closet & Houses, Real-Life + Cashout.
// The gacha is quarantined from chore pay: odds always visible, pity always visible,
// SKIP always available, and nothing here costs real money.

import { useEffect, useMemo, useState } from 'preact/hooks';
import './kid.css';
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
import { playSound, primeAudio } from '../../lib/sound';
import type { MePayload, Rarity } from '../../lib/types';
import { useMe, useOnline, useToasts } from '../../lib/use-kid-data';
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

type StoreTab = 'draw' | 'closet' | 'real';

const RARITY_LABEL: Record<string, string> = { white: 'Common', blue: 'Rare', gold: 'Epic', purple: 'Mythic' };
const RARITY_EMOJI: Record<string, string> = { white: '⚪', blue: '🔵', gold: '🟡', purple: '🟣' };

export interface StoreAndGachaScreenProps {
  me?: MePayload | null;
  initialTab?: StoreTab;
  onBack?: () => void;
  onOpenCloset?: () => void;
  class?: string;
}

export function StoreAndGachaScreen(props: StoreAndGachaScreenProps) {
  const hook = useMe();
  const me = props.me ?? hook.me;
  const online = useOnline();
  const [tab, setTab] = useState<StoreTab>(props.initialTab ?? 'draw');
  const { toasts, push, dismiss } = useToasts();

  const balances = me?.balances;
  const tier = balances?.tier ?? 'bronze';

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
            <h1>Store</h1>
            <p>Spend coins. Nothing here costs real money.</p>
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
            value={tab}
            onChange={(v) => {
              primeAudio();
              playSound('tap');
              setTab(v);
            }}
            options={[
              { value: 'draw', label: 'Card Machine', emoji: '🎴' },
              { value: 'closet', label: 'Closet', emoji: '🎩' },
              { value: 'real', label: 'Real-Life', emoji: '🎁' }
            ]}
          />

          {tab === 'draw' && <DrawTab me={me} onBalance={(sc) => hook.patch((m) => ({ ...m, balances: { ...m.balances, scBalance: sc } }))} push={push} />}
          {tab === 'closet' && <ClosetTab me={me} push={push} onRefresh={() => void hook.refresh()} />}
          {tab === 'real' && <RealTab me={me} push={push} onRefresh={() => void hook.refresh()} />}
        </div>
      </div>

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

/* ================================================================= draw tab */

function DrawTab(props: { me: MePayload | null; onBalance: (sc: number) => void; push: (m: string, tone?: 'success' | 'info' | 'warn') => void }) {
  const online = useOnline();
  const [state, setState] = useState<DrawState | null>(null);
  const [odds, setOdds] = useState<DrawOdds>(DEFAULT_ODDS);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = { id: 0 };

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
    setPhase('spinning');
    playSound('whoosh');
    try {
      const res = await api.draw(use);
      setResult(res);
      if (res.balances?.scBalance != null) props.onBalance(res.balances.scBalance);
      window.setTimeout(() => {
        setPhase('revealed');
        playSound(res.draw.rarity === 'purple' || res.draw.rarity === 'gold' ? 'rare' : 'coin');
        if (res.draw.rarity === 'purple' || res.draw.rarity === 'gold') playSound('approve');
      }, 1100);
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

  const skip = () => {
    if (phase !== 'spinning') return;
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
          <div class={cn('kc-gacha__wheel', phase === 'spinning' && !skipped && 'is-spinning')}>
            <div class="kc-gacha__pointer" aria-hidden="true" />
            <div class="kc-gacha__hub" aria-hidden="true">{speciesEmoji(pet?.speciesSlug)}</div>
          </div>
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
        ) : (
          <>
            <div class="kc-gacha__actions">
              <Button
                full
                size="xl"
                onClick={() => void doDraw('daily')}
                disabled={busy || !online || (state ? state.dailyFree.remaining < 1 : false)}
                loading={busy && phase === 'spinning'}
              >
                {state && state.dailyFree.remaining < 1 ? 'Free draw used today' : 'SPIN · FREE'}
              </Button>
              <div class="kc-row" style={{ gap: '8px' }}>
                <Button
                  full
                  size="md"
                  variant="secondary"
                  onClick={() => void doDraw('purchased')}
                  disabled={busy || !online || sc < (state?.purchased.priceSc ?? 25) || (state ? state.purchased.remaining < 1 : false)}
                >
                  SPIN · {state?.purchased.priceSc ?? 25} 🪙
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
              {phase === 'spinning' && (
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
  const outfit = result.result.outfit;
  const emoji = species ? speciesEmoji(species.slug) : outfit ? (outfit as { emoji?: string }).emoji ?? '🎩' : '✨';
  const name = species?.name ?? outfit?.name ?? (result.result.kind === 'currency' ? 'Coin drop' : 'Bonus');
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

/* ================================================================ closet tab */

function mkPrize(p: Partial<Prize> & { name: string; slug: string }): Prize {
  return {
    id: p.id ?? p.slug,
    slug: p.slug,
    name: p.name,
    emoji: p.emoji ?? '🎁',
    description: p.description ?? '',
    section: p.section ?? 'digital',
    kind: p.kind ?? 'cosmetic',
    priceSc: p.priceSc ?? 0,
    minTier: p.minTier ?? null,
    stock: p.stock ?? null,
    perUserLimit: p.perUserLimit ?? null,
    locked: p.locked ?? false,
    lockedReason: p.lockedReason ?? null,
    affordable: p.affordable ?? false,
    outfitId: p.outfitId ?? null,
    seasonTag: p.seasonTag ?? null,
    cashCents: p.cashCents ?? null
  };
}

const DIGITAL_FALLBACK: Prize[] = [
  mkPrize({
    slug: 'wobbly-giant-starter-pack', name: 'Wobbly Giant Starter Pack', emoji: '🚀', priceSc: 2500,
    description: 'Jetpack, Moon Boots, Cheese Hat, Disco Hat, Jelly Hat, Chef Hat, Miner Hat. The flex.',
    kind: 'cosmetic', section: 'digital'
  }),
  mkPrize({ slug: 'castle-house', name: 'Castle Pet House', emoji: '🏰', priceSc: 600, description: 'A tiny castle for your creature.', kind: 'cosmetic' }),
  mkPrize({ slug: 'spaceship-house', name: 'Spaceship Pet House', emoji: '🛸', priceSc: 600, description: 'Orbits your bedroom. Quietly.', kind: 'cosmetic' }),
  mkPrize({ slug: 'treehouse-house', name: 'Treehouse Pet House', emoji: '🌳', priceSc: 450, description: 'Leafy. Cozy. Slightly wobbly.', kind: 'cosmetic' }),
  mkPrize({ slug: 'gamer-house', name: 'Gamer Room', emoji: '🎮', priceSc: 450, description: 'Tiny RGB desk. Tiny headset.', kind: 'cosmetic' }),
  mkPrize({ slug: 'moon-boots', name: 'Moon Boots', emoji: '🥾', priceSc: 180, description: 'Worn boots change how your pet moves.', kind: 'cosmetic' }),
  mkPrize({ slug: 'cheese-hat', name: 'Cheese Hat', emoji: '🧀', priceSc: 90, description: 'Exactly what it sounds like.', kind: 'cosmetic' }),
  mkPrize({ slug: 'disco-hat', name: 'Disco Hat', emoji: '🪩', priceSc: 140, description: 'Spins when your pet is happy.', kind: 'cosmetic' }),
  mkPrize({ slug: 'jetpack', name: 'Jetpack', emoji: '🚀', priceSc: 900, description: 'Flight effect when worn. Pure flex.', kind: 'cosmetic' })
];

function ClosetTab(props: { me: MePayload | null; push: (m: string, tone?: 'success' | 'info' | 'warn') => void; onRefresh: () => void }) {
  const [prizes, setPrizes] = useState<Prize[]>(DIGITAL_FALLBACK);
  const [selected, setSelected] = useState<Prize | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const online = useOnline();
  const balances = props.me?.balances;

  useEffect(() => {
    let cancelled = false;
    api.prizes('digital')
      .then((res) => {
        if (cancelled) return;
        if (res.prizes.length) setPrizes(res.prizes);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const buy = async (prize: Prize) => {
    if (!online) {
      props.push('The store needs the internet — try again when you have signal.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const res = await api.redeemPrize(prize.id, `Bought ${prize.name}`);
      props.push(res.granted ? `${prize.name} is yours — go wear it!` : 'Request sent! A grown-up will hand it over.', 'success');
      playSound(res.granted ? 'coin' : 'approve');
      props.onRefresh();
      setConfirmOpen(false);
      setSelected(null);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'INSUFFICIENT_SC') props.push("Not enough coins yet — the Job Board is that way!", 'warn');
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

      <div class="kc-prize-grid">
        {prizes.map((prize) => {
          const locked = prize.locked || !tierAtLeast(balances?.tier, prize.minTier);
          const affordable = (balances?.scBalance ?? 0) >= prize.priceSc;
          return (
            <button
              key={prize.id}
              type="button"
              class={cn('kc-prize', locked && 'is-locked')}
              onClick={() => !locked && choose(prize)}
              aria-label={`${prize.name}, ${prize.priceSc} coins${locked ? ', locked' : ''}`}
            >
              <span class="kc-prize__emoji" aria-hidden="true">{prize.emoji}</span>
              <span class="kc-prize__name">{prize.name}</span>
              <span class="kc-prize__desc">{prize.description}</span>
              {locked ? (
                <span class="kc-prize__lock"><Glyph name="lock" size={14} /> {prize.lockedReason === 'tier' ? `${tierLabel(prize.minTier ?? 'silver')}+` : 'Locked'}</span>
              ) : (
                <span class="kc-prize__price" style={{ opacity: affordable ? 1 : 0.6 }}>
                  {prize.priceSc === 0 ? 'Free' : `${formatNumber(prize.priceSc)} 🪙`}
                </span>
              )}
            </button>
          );
        })}
      </div>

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
              Buy · {formatNumber(selected?.priceSc ?? 0)} 🪙
            </Button>
          </div>
        }
      >
        <div class="kc-closet-preview">
          <span style={{ fontSize: '64px' }} aria-hidden="true">{selected?.emoji}</span>
          <p style={{ margin: 0, color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)' }}>
            That's about {Math.max(1, Math.round((selected?.priceSc ?? 0) / 40))} good weeks of chores. Wear it?
          </p>
          <span class="kc-pill kc-pill--sc">You have {formatNumber(balances?.scBalance ?? 0)} 🪙</span>
        </div>
      </Sheet>
    </div>
  );
}

/* ================================================================= real tab */

const REAL_FALLBACK: Prize[] = [
  mkPrize({
    slug: 'jackson-youtube-month', name: 'YouTube Premium — 1 month', emoji: '📺', priceSc: 900, section: 'real_life',
    kind: 'subscription', minTier: 'silver', description: 'Ad-free for a whole month. Jackson’s milestone prize.'
  }),
  mkPrize({
    slug: 'tristan-book-credit', name: 'Book store credit — $10', emoji: '📚', priceSc: 1000, section: 'real_life',
    kind: 'voucher', minTier: 'silver', description: 'Books or art supplies. Your pick.'
  }),
  mkPrize({
    slug: 'cash-5', name: '$5 cashout', emoji: '💵', priceSc: 500, section: 'cash', kind: 'cash',
    minTier: 'silver', description: 'Real money from Dad. 100 pts = $1.', cashCents: 500
  }),
  mkPrize({
    slug: 'cash-10', name: '$10 cashout', emoji: '💵', priceSc: 1000, section: 'cash', kind: 'cash',
    minTier: 'silver', description: 'The big one. Weekly batch, or daily at Silver+.', cashCents: 1000
  })
];

function RealTab(props: { me: MePayload | null; push: (m: string, tone?: 'success' | 'info' | 'warn') => void; onRefresh: () => void }) {
  const [prizes, setPrizes] = useState<Prize[]>(REAL_FALLBACK);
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
  const unlocked = balances?.allowsRealStore ?? tierAtLeast(tier, 'silver');
  const canDaily = balances?.allowsDailyCashout ?? tierAtLeast(tier, 'silver');
  const toSilver = balances?.cpToNextTier ?? 0;

  useEffect(() => {
    let cancelled = false;
    api.prizes('real_life')
      .then((res) => {
        if (cancelled || !res.prizes.length) return;
        const merged = [...res.prizes];
        for (const f of REAL_FALLBACK) {
          if (!merged.some((p) => p.slug === f.slug || p.kind === f.kind && p.priceSc === f.priceSc)) merged.push(f);
        }
        setPrizes(merged);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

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
            <p class="kc-cashout__rate" style={{ margin: '2px 0 0' }}>100 pts = $1 · paid by Dad, logged like a prize</p>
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

      <div class="kc-prize-grid">
        {prizes.map((prize) => {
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
