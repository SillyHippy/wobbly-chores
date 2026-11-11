// K1 — Login: pick your face, then a 6-digit PIN.
// Doubles as the "welcome back" unlock screen after the 90s background grace.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './kid.css';
import {
  api,
  errorMessage,
  getCachedUser,
  isOffline,
  type LoginResult,
  type RosterUser
} from '../../lib/api';
import { kidCopy, cn } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import {
  PIN_LENGTH,
  clearSession,
  hydrateSession,
  installSessionGuards,
  setSession,
  unlockSession
} from '../../lib/session';
import { useSession } from '../../lib/use-kid-data';
import { HOUSEHOLD_FALLBACK } from '../../lib/household';
import { Avatar, Button, Glyph, MuteButton, Sheet } from './ui';

const ROSTER_CACHE = 'kc.roster';


export interface LoginScreenProps {
  /** Fresh sign-in completed. Parent routes to onboarding when requiresPetSetup. */
  onSuccess?: (result: LoginResult) => void;
  /** Returned from background and the session is locked. */
  onUnlocked?: () => void;
  /** Force the unlock card even if local state says otherwise. */
  forceUnlock?: boolean;
  class?: string;
}

export function LoginScreen(props: LoginScreenProps) {
  const session = useSession();
  const [roster, setRoster] = useState<RosterUser[]>(() => readRosterCache() ?? HOUSEHOLD_FALLBACK);
  const [selected, setSelected] = useState<RosterUser | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [rosterStale, setRosterStale] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const submitting = useRef(false);

  const unlockMode = Boolean(props.forceUnlock) || (Boolean(session.token) && session.locked);
  const lockedUser = getCachedUser();

  useEffect(() => {
    hydrateSession();
    installSessionGuards();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const people = await api.roster();
        if (cancelled || !people.length) return;
        setRoster(people);
        writeRosterCache(people);
        setRosterStale(false);
      } catch {
        if (!cancelled) setRosterStale(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const shakeNow = () => {
    setShake(true);
    playSound('error');
    window.setTimeout(() => setShake(false), 380);
  };

  const doLogin = async (person: RosterUser, entered: string) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await api.login(person.username, entered);
      setSession(result);
      installSessionGuards();
      playSound('approve');
      setPin('');
      props.onSuccess?.(result);
    } catch (err) {
      setPin('');
      setError(kidCopy(errorMessage(err), "That PIN didn't work. Try again!"));
      shakeNow();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const doUnlock = async (entered: string) => {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      await unlockSession(entered);
      playSound('approve');
      setPin('');
      props.onUnlocked?.();
    } catch (err) {
      setPin('');
      setError(kidCopy(errorMessage(err), "That PIN didn't work. Try again!"));
      shakeNow();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const onDigit = (d: string) => {
    if (busy) return;
    primeAudio();
    playSound('tap');
    setError(null);
    setPin((prev) => {
      const next = (prev + d).slice(0, PIN_LENGTH);
      return next;
    });
  };

  const onBackspace = () => {
    if (busy) return;
    playSound('step');
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  // Auto-submit the moment the 6th digit lands — one less tap for a kid.
  useEffect(() => {
    if (pin.length !== PIN_LENGTH || busy || submitting.current) return;
    if (unlockMode) void doUnlock(pin);
    else if (selected) void doLogin(selected, pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, unlockMode, selected?.id]);

  const signOut = () => {
    clearSession({ revoke: true });
    setPin('');
    setError(null);
    setSelected(null);
  };

  if (unlockMode) {
    const who = lockedUser ?? session.user;
    return (
      <div class={cn('kc-login', props.class)}>
        <div class="kc-unlock">
          <div class="kc-unlock__card">
            <div class="kc-pin-card__who">
              <Avatar name={who?.displayName ?? 'You'} accentColor={who?.accentColor} size={52} ring="brand" />
              <div>
                <h2 style={{ margin: 0 }}>Welcome back{who?.displayName ? `, ${who.displayName}` : ''}</h2>
                <p>Pop in your PIN to keep going.</p>
              </div>
            </div>
            <PinPad
              value={pin}
              onDigit={onDigit}
              onBackspace={onBackspace}
              onSubmit={() => (pin.length === PIN_LENGTH ? (unlockMode ? doUnlock(pin) : undefined) : shakeNow())}
              busy={busy}
              shake={shake}
              submitLabel="Unlock"
            />
            {error && <div class="kc-login__error" role="alert">{error}</div>}
            <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center' }}>
              <Button variant="ghost" size="sm" onClick={signOut}>
                Not {who?.displayName ?? 'me'}? Switch person
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class={cn('kc-login', props.class)}>
      <div class="kc-login__inner">
        <header class="kc-login__brand">
          <div class="kc-login__mark" aria-hidden="true">🐾</div>
          <h1>Wobbly Chores</h1>
          <p>Pick your face, then type your PIN.</p>
        </header>

        <div class="kc-family-grid" role="list" aria-label="Family members">
          {roster.map((person) => (
            <button
              key={person.id}
              type="button"
              role="listitem"
              class={cn('kc-family-card', selected?.id === person.id && 'is-selected')}
              onClick={() => {
                primeAudio();
                playSound('tap');
                setSelected(person);
                setPin('');
                setError(null);
              }}
            >
              <Avatar name={person.displayName} accentColor={person.accentColor} emoji={person.emoji} size={54} ring={selected?.id === person.id ? 'brand' : 'none'} />
              <span class="kc-family-card__name">{person.displayName}</span>
              <span class="kc-family-card__role">{roleLabel(person.role)}</span>
            </button>
          ))}
        </div>

        <div class="kc-pin-card">
          {selected ? (
            <>
              <div class="kc-pin-card__who">
                <Avatar name={selected.displayName} accentColor={selected.accentColor} emoji={selected.emoji} size={48} />
                <div>
                  <h2>Hi, {selected.displayName}!</h2>
                  <p>{PIN_LENGTH} digits. Nobody else can see it.</p>
                </div>
              </div>
              <PinPad
                value={pin}
                onDigit={onDigit}
                onBackspace={onBackspace}
                onSubmit={() => {
                  if (pin.length === PIN_LENGTH) void doLogin(selected, pin);
                  else shakeNow();
                }}
                busy={busy}
                shake={shake}
                submitLabel="Go"
              />
              {error && <div class="kc-login__error" role="alert">{error}</div>}
              <div style={{ marginTop: '12px', display: 'flex', justifyContent: 'center' }}>
                <Button variant="ghost" size="sm" onClick={() => { setSelected(null); setPin(''); setError(null); }}>
                  <Glyph name="back" size={18} /> Pick someone else
                </Button>
              </div>
            </>
          ) : (
            <div class="kc-empty" style={{ border: 'none', background: 'transparent' }}>
              <div class="kc-empty__emoji" aria-hidden="true">👆</div>
              <h3>Who's this?</h3>
              <p>Tap your face up top and your PIN pad shows up here.</p>
            </div>
          )}
        </div>

        <div class="kc-login__meta">
          <MuteButton />
          <span>{rosterStale ? 'Family list saved on this phone' : 'Family-only app'}</span>
          <button type="button" class="kc-chip" style={{ height: '36px' }} onClick={() => setShowHelp(true)}>
            Need help?
          </button>
        </div>

        <Sheet open={showHelp} onClose={() => setShowHelp(false)} title="Forgot your PIN?" subtitle="A grown-up can reset it without losing your pet.">
          <p style={{ margin: '0 0 12px', color: 'var(--kc-text-muted)' }}>
            Ask Joseph or Kimberly. They can set a new PIN in the grown-ups area — your points, pet, and cards all stay exactly where they are.
          </p>
          <p style={{ margin: 0, color: 'var(--kc-text-subtle)', fontSize: 'var(--kc-text-caption)' }}>
            Your PIN is private. Don't share it, even with a sibling. The app locks itself after {session.idleLockSeconds || 90} seconds in the background.
          </p>
        </Sheet>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- pin pad */

export interface PinPadProps {
  value: string;
  onDigit: (d: string) => void;
  onBackspace: () => void;
  onSubmit: () => void;
  busy?: boolean;
  shake?: boolean;
  submitLabel?: string;
  length?: number;
}

export function PinPad(props: PinPadProps) {
  const { value, onDigit, onBackspace, onSubmit, busy, shake, submitLabel = 'Go', length = PIN_LENGTH } = props;
  const keys = useMemo(() => ['1', '2', '3', '4', '5', '6', '7', '8', '9'], []);

  return (
    <div class="kc-pinpad">
      <div class={cn('kc-pinpad__dots', shake && 'is-shake')} aria-label={`${value.length} of ${length} digits entered`}>
        {Array.from({ length }, (_, i) => (
          <span key={i} class={cn('kc-pinpad__dot', i < value.length && 'is-filled')} />
        ))}
      </div>
      <div class="kc-pinpad__keys" role="group" aria-label="PIN keypad">
        {keys.map((k) => (
          <button key={k} type="button" class="kc-key" onClick={() => onDigit(k)} disabled={busy} aria-label={k}>
            {k}
          </button>
        ))}
        <button type="button" class="kc-key kc-key--ghost" onClick={onBackspace} disabled={busy || !value.length} aria-label="Delete last digit">
          ⌫
        </button>
        <button type="button" class="kc-key" onClick={() => onDigit('0')} disabled={busy} aria-label="0">
          0
        </button>
        <button
          type="button"
          class="kc-key kc-key--action"
          onClick={onSubmit}
          disabled={busy || value.length !== length}
          aria-label={submitLabel}
        >
          {busy ? '···' : '✓'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- helpers */

function roleLabel(role: string): string {
  if (role === 'admin') return 'Grown-up';
  if (role === 'coadmin') return 'Grown-up';
  return 'Kid';
}

function readRosterCache(): RosterUser[] | null {
  try {
    const raw = window.localStorage.getItem(ROSTER_CACHE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RosterUser[];
    return Array.isArray(parsed) && parsed.length ? parsed : null;
  } catch {
    return null;
  }
}

function writeRosterCache(roster: RosterUser[]): void {
  try {
    window.localStorage.setItem(ROSTER_CACHE, JSON.stringify(roster));
  } catch {
    /* ignore */
  }
}

export { isOffline };
export default LoginScreen;