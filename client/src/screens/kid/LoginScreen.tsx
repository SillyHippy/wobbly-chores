// Manual-unlock card. Shown ONLY after the person pressed the lock button ("hide my
// screen") or the server answered 423. There is no face picker and no routine
// background lock any more (login-simplification.md §6.3/§6.4): signing in happens once,
// on the signed-out screen (screens/auth/SignedOutScreen.tsx).

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './kid.css';
import { errorMessage, getCachedUser, isOffline } from '../../lib/api';
import { kidCopy, cn } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import { PIN_LENGTH, clearSession, getPinLength, unlockSession } from '../../lib/session';
import { useSession } from '../../lib/use-kid-data';
import { Avatar, Button } from './ui';

export interface LoginScreenProps {
  /** Unlocked again after a manual lock. */
  onUnlocked?: () => void;
  /** Kept for compatibility; the card is always the unlock card now. */
  forceUnlock?: boolean;
  class?: string;
}

export function LoginScreen(props: LoginScreenProps) {
  const session = useSession();
  const length = getPinLength();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const submitting = useRef(false);
  const who = getCachedUser() ?? session.user;

  const shakeNow = () => {
    setShake(true);
    playSound('error');
    window.setTimeout(() => setShake(false), 380);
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
    setPin((prev) => (prev + d).slice(0, length));
  };

  const onBackspace = () => {
    if (busy) return;
    playSound('step');
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    if (pin.length !== length || busy || submitting.current) return;
    void doUnlock(pin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin]);

  return (
    <div class={cn('kc-login', props.class)}>
      <div class="kc-unlock">
        <div class="kc-unlock__card">
          <div class="kc-pin-card__who">
            <Avatar name={who?.displayName ?? 'You'} accentColor={who?.accentColor} size={52} ring="brand" />
            <div>
              <h2 style={{ margin: 0 }}>Locked{who?.displayName ? `, ${who.displayName}` : ''}</h2>
              <p>You locked the screen. Type your PIN to open it.</p>
            </div>
          </div>
          <PinPad
            value={pin}
            length={length}
            onDigit={onDigit}
            onBackspace={onBackspace}
            onSubmit={() => (pin.length === length ? doUnlock(pin) : shakeNow())}
            busy={busy}
            shake={shake}
            submitLabel="Unlock"
          />
          {error && <div class="kc-login__error" role="alert">{error}</div>}
          <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'center' }}>
            <Button variant="ghost" size="sm" onClick={() => clearSession({ revoke: true })}>
              Sign out of this device
            </Button>
          </div>
        </div>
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

export { isOffline, PIN_LENGTH };
export default LoginScreen;
