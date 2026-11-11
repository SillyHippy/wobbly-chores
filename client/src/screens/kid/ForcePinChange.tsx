// First-run gate: seeded accounts carry a random one-time PIN and must pick their
// own before anything else loads (server enforces it too: PIN_CHANGE_REQUIRED).
import { useState } from 'preact/hooks';
import { api, errorMessage } from '../../lib/api';
import { clearSession, updateSessionUser } from '../../lib/session';
import type { UserSummary } from '../../lib/types';

const FIELD =
  'width:100%;box-sizing:border-box;font-size:20px;letter-spacing:6px;text-align:center;padding:14px;border-radius:14px;border:2px solid rgba(0,0,0,.18);min-height:48px;';

export function ForcePinChange({ user }: { user: UserSummary }) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = /^\d{6,12}$/.test(newPin) && newPin === confirmPin && currentPin.length >= 4 && newPin !== currentPin;

  async function submit(event: Event) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.changePin(currentPin, newPin);
      updateSessionUser({ ...user, mustChangePin: false });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main class="kc-login" data-testid="force-pin-change" style="padding:24px;max-width:420px;margin:0 auto;">
      <h1 style="font-size:26px;margin:8px 0;">Pick your own PIN, {user.displayName}</h1>
      <p style="margin:0 0 16px;">Your starter PIN was only for the first sign-in. Choose 6 to 12 numbers only you know.</p>
      <form onSubmit={submit} style="display:grid;gap:12px;">
        <label>
          Starter PIN
          <input style={FIELD} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={currentPin} onInput={(e) => setCurrentPin((e.target as HTMLInputElement).value.replace(/\D/g, ''))} aria-label="Starter PIN" />
        </label>
        <label>
          New PIN
          <input style={FIELD} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={newPin} onInput={(e) => setNewPin((e.target as HTMLInputElement).value.replace(/\D/g, ''))} aria-label="New PIN" />
        </label>
        <label>
          Type it again
          <input style={FIELD} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={confirmPin} onInput={(e) => setConfirmPin((e.target as HTMLInputElement).value.replace(/\D/g, ''))} aria-label="Confirm new PIN" />
        </label>
        {newPin && confirmPin && newPin !== confirmPin ? <p role="alert">Those two PINs are different.</p> : null}
        {error ? <p role="alert" data-testid="pin-error">{error}</p> : null}
        <button type="submit" class="kc-btn kc-btn--primary kc-btn--lg kc-btn--full" disabled={!valid || busy}>
          {busy ? 'Saving…' : 'Save my PIN'}
        </button>
        <button type="button" class="kc-btn kc-btn--ghost kc-btn--md" onClick={() => clearSession({ revoke: true })}>
          Sign out
        </button>
      </form>
    </main>
  );
}
