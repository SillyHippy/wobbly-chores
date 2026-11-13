// First run — 4 quick panels, then pick 1 of the 12 starters and name it.
// Kids name their own pets (SPEC §5: no name approval).

import { useEffect, useMemo, useState } from 'preact/hooks';
import './kid.css';
import { api, errorMessage, isOffline, type RosterUser } from '../../lib/api';
import { kidCopy, cn } from '../../lib/format';
import { STARTERS, STARTER_COUNT, type SpeciesInfo } from '../../lib/species';
import { playSound, primeAudio } from '../../lib/sound';
import type { PetSummary } from '../../lib/types';
import { markPetSetup } from '../../lib/session';
import { Button, ConfettiBurst, Glyph, PetThumb, Sheet } from './ui';

const PANELS = [
  {
    emoji: '🧹',
    title: 'Do a job, get points',
    body: 'Pick any job on the board. Finish it, tick the list, and a grown-up checks it.'
  },
  {
    emoji: '🐣',
    title: 'Points feed your pet',
    body: 'Every approved job grows your creature. Feed it, play with it, watch it evolve.'
  },
  {
    emoji: '🎁',
    title: 'Find secret codes',
    body: 'Grown-ups hide paper slips in dirty spots. Clean it properly, type the code, get a burst of points.'
  },
  {
    emoji: '🏆',
    title: 'Climb the tiers',
    // Neutral for every child: the starter tour never promises money (an internal-only child sees it too).
    body: 'Bronze → Silver → Gold. Every tier unlocks new outfits, bonuses and rewards.'
  }
];

export interface StarterPickerModalProps {
  open: boolean;
  onClose?: () => void;
  onAdopted?: (pet: PetSummary) => void;
  /** Skip straight to the grid (used by the closet "adopt another" flow). */
  initialStep?: 0 | 1 | 2;
  user?: RosterUser | null;
  class?: string;
}

export function StarterPickerModal(props: StarterPickerModalProps) {
  const { open, onClose, onAdopted, user } = props;
  const [step, setStep] = useState<0 | 1 | 2>(props.initialStep ?? 0);
  const [panel, setPanel] = useState(0);
  const [selected, setSelected] = useState<SpeciesInfo | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adopted, setAdopted] = useState<PetSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(props.initialStep ?? 0);
    setPanel(0);
    setSelected(null);
    setName('');
    setError(null);
    setAdopted(null);
  }, [open, props.initialStep]);

  const cleanName = name.trim().slice(0, 24);
  const canAdopt = Boolean(selected) && cleanName.length > 0 && !busy;

  const pick = (s: SpeciesInfo) => {
    primeAudio();
    playSound('step');
    setSelected(s);
    setName((prev) => (prev.trim() ? prev : s.name));
    setStep(2);
    setError(null);
  };

  const adopt = async () => {
    if (!selected || !canAdopt) return;
    setBusy(true);
    setError(null);
    try {
      const pet = await api.adoptPet({ speciesId: selected.id, name: cleanName, source: 'starter' });
      markPetSetup(true);
      playSound('evolve');
      setAdopted(pet);
      onAdopted?.(pet);
    } catch (err) {
      if (isOffline(err)) {
        setError("This one needs the internet — adopting a pet can't be saved for later.");
      } else {
        setError(kidCopy(errorMessage(err), "Couldn't hatch that one. Try again!"));
      }
      playSound('error');
    } finally {
      setBusy(false);
    }
  };

  const goBack = () => {
    if (step === 2) {
      setStep(1);
      setError(null);
    } else if (step === 1) {
      setStep(0);
    } else if (panel > 0) {
      setPanel((p) => p - 1);
    } else {
      onClose?.();
    }
  };

  const title = adopted ? 'Welcome home!' : step === 0 ? 'How this works' : step === 1 ? 'Pick your creature' : `Name your ${selected?.name ?? 'pet'}`;

  return (
    <Sheet
      open={open}
      onClose={onClose ?? (() => undefined)}
      title={title}
      subtitle={
        adopted
          ? 'Your pet is officially part of the family.'
          : step === 0
            ? `${panel + 1} of ${PANELS.length} · 20 seconds`
            : step === 1
              ? `${STARTER_COUNT} starters — each one has its own power`
              : 'Any name you like. It stays yours.'
      }
      full={step === 1}
      class={props.class}
      footer={
        adopted ? (
          <Button full size="lg" onClick={() => onClose?.()}>Let's go see {adopted.name}</Button>
        ) : step === 0 ? (
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={() => { setStep(1); setPanel(0); }}>Skip</Button>
            <Button
              full
              size="lg"
              onClick={() => {
                primeAudio();
                playSound('tap');
                if (panel < PANELS.length - 1) setPanel((p) => p + 1);
                else setStep(1);
              }}
            >
              {panel < PANELS.length - 1 ? 'Next' : 'Pick my pet'} <Glyph name="arrow-right" size={20} />
            </Button>
          </div>
        ) : step === 1 ? (
          <Button full variant="secondary" size="md" onClick={goBack}>
            <Glyph name="back" size={18} /> Back
          </Button>
        ) : (
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="secondary" size="md" onClick={goBack} ariaLabel="Back to starters">
              <Glyph name="back" size={18} />
            </Button>
            <Button full size="lg" onClick={adopt} loading={busy} disabled={!canAdopt}>
              {busy ? 'Hatching…' : `Adopt ${cleanName || 'your pet'}!`}
            </Button>
          </div>
        )
      }
    >
      {adopted ? (
        <div class="kc-code__win">
          <ConfettiBurst count={48} tone="mint" />
          <div class="kc-code__win-emoji" aria-hidden="true">🎉</div>
          <PetThumb pet={adopted} size={120} />
          <h2 style={{ margin: 0, fontFamily: 'var(--kc-font-display)', fontSize: 'var(--kc-text-display-m)' }}>{adopted.name}</h2>
          <p style={{ margin: 0, color: 'var(--kc-text-muted)' }}>
            {selected?.name ?? adopted.speciesName} · Baby stage. Do jobs to help it grow.
          </p>
          {selected?.power && <span class="kc-pill kc-pill--grape">✨ {selected.power}</span>}
        </div>
      ) : step === 0 ? (
        <div class="kc-onboard">
          <div class="kc-onboard__panels">
            {PANELS.map((p, i) => (
              <div
                key={p.title}
                class="kc-onboard__panel"
                style={{ opacity: i === panel ? 1 : 0.45, transform: i === panel ? 'none' : 'scale(0.98)' }}
              >
                <span class="kc-onboard__panel-emoji" aria-hidden="true">{p.emoji}</span>
                <div>
                  <strong>{p.title}</strong>
                  <span>{p.body}</span>
                </div>
              </div>
            ))}
          </div>
          <div class="kc-login__dots" aria-hidden="true">
            {PANELS.map((_, i) => <span key={i} class={i === panel ? 'is-on' : ''} />)}
          </div>
          <p style={{ margin: 0, textAlign: 'center', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
            You can change all of this later. Your pet never disappears.
          </p>
        </div>
      ) : step === 1 ? (
        <div class="kc-stack">
          <p style={{ margin: '0 0 12px', color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)' }}>
            Tap one to see its power. You only get one for now — it grows into a whole collection later.
          </p>
          <div class="kc-start-grid">
            {STARTERS.map((s) => (
              <button
                key={s.id}
                type="button"
                class={cn('kc-start', selected?.id === s.id && 'is-selected')}
                onClick={() => pick(s)}
              >
                <PetThumb speciesSlug={s.slug} size={64} />
                <span class="kc-start__emoji" aria-hidden="true">{s.emoji}</span>
                <span class="kc-start__name">{s.name}</span>
                <span class="kc-start__power">{s.power ?? 'No power — pure vibes'}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div class="kc-onboard">
          <div class="kc-closet-preview" style={{ padding: '20px' }}>
            <PetThumb speciesSlug={selected?.slug ?? null} size={150} />
            <h3 style={{ margin: 0, fontFamily: 'var(--kc-font-display)' }}>{selected?.name}</h3>
            <p style={{ margin: 0, color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-caption)' }}>{selected?.blurb}</p>
            {selected?.power && <span class="kc-pill kc-pill--grape">✨ {selected.power}</span>}
          </div>
          <label style={{ display: 'block', marginTop: '16px' }}>
            <span style={{ display: 'block', marginBottom: '6px', fontSize: 'var(--kc-text-label)', fontWeight: 700, color: 'var(--kc-text-muted)' }}>
              What's its name?
            </span>
            <input
              class="kc-name-input"
              value={name}
              maxLength={24}
              autofocus
              placeholder="Type a name…"
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void adopt();
              }}
            />
          </label>
          <div class="kc-row" style={{ justifyContent: 'space-between', marginTop: '6px' }}>
            <span style={{ fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>Up to 24 letters</span>
            <button type="button" class="kc-chip" style={{ height: '34px' }} onClick={() => setName(selected?.name ?? '')}>
              Use "{selected?.name}"
            </button>
          </div>
          {error && <div class="kc-login__error" role="alert" style={{ marginTop: '12px' }}>{error}</div>}
        </div>
      )}
    </Sheet>
  );
}

/** Headless helper for `requiresPetSetup` from /auth/login. */
export function needsOnboarding(login: { requiresPetSetup?: boolean; user?: { multiPetUnlocked?: boolean } } | null): boolean {
  if (!login) return false;
  return Boolean(login.requiresPetSetup);
}

export default StarterPickerModal;
