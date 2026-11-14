import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { AlertTriangle, Lock, ShieldCheck, Smartphone } from 'lucide-preact';
import type { AdminApi } from './api';
import { ApiError, errorMessage } from './api';
import type { StepUpRequest } from './types';
import { Btn, Field, HoldButton, Sheet, Spinner } from './ui';
import { cls } from './utils';

type Phase = 'pin' | 'hold' | 'submitting' | 'waiting' | 'error';

export interface StepUpSheetProps {
  request: StepUpRequest | null;
  role: 'admin' | 'coadmin';
  api: AdminApi;
  demo: boolean;
  /** In-memory PIN from an earlier approval this session — skips the keypad. */
  cachedPin?: string | null;
  onCancel: () => void;
  onApproved: (token: string, pin: string) => void;
}

export function StepUpSheet({ request, role, api, demo, cachedPin, onCancel, onApproved }: StepUpSheetProps) {
  const [phase, setPhase] = useState<Phase>('pin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);
  const pollTimer = useRef(0);
  const tickTimer = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const resolved = useRef(false);

  const reset = useCallback(() => {
    window.clearInterval(pollTimer.current);
    window.clearInterval(tickTimer.current);
    resolved.current = false;
    setPhase('pin');
    setPin('');
    setError(null);
    setApprovalId(null);
    setWaited(0);
  }, []);

  useEffect(() => {
    if (!request) {
      reset();
      return;
    }
    setPhase(cachedPin ? 'hold' : 'pin');
    setPin(cachedPin ?? '');
    setError(null);
    setApprovalId(null);
    setWaited(0);
    resolved.current = false;
    if (!cachedPin) window.setTimeout(() => inputRef.current?.focus(), 120);
  }, [request, cachedPin, reset]);

  useEffect(() => () => {
    window.clearInterval(pollTimer.current);
    window.clearInterval(tickTimer.current);
  }, []);

  const submit = useCallback(async (chosenPin: string) => {
    if (!request) return;
    setPhase('submitting');
    setError(null);

    if (demo) {
      // Preview: co-admin approvals wait on Joseph for a beat, then land.
      window.setTimeout(() => {
        if (resolved.current) return;
        resolved.current = true;
        onApproved('demo-step-up', chosenPin);
      }, role === 'coadmin' ? 1500 : 500);
      return;
    }

    try {
      const result = await api.stepUp(request, chosenPin);
      if (result.status === 'approved' && result.stepUpToken) {
        resolved.current = true;
        onApproved(result.stepUpToken, chosenPin);
        return;
      }
      if (result.status === 'pending' && result.approvalId) {
        setPhase('waiting');
        setApprovalId(result.approvalId);
        setWaited(0);
        const started = Date.now();
        pollTimer.current = window.setInterval(async () => {
          try {
            const status = await api.approvalStatus(result.approvalId as string);
            if (status.status === 'approved' && status.stepUpToken) {
              window.clearInterval(pollTimer.current);
              if (resolved.current) return;
              resolved.current = true;
              onApproved(status.stepUpToken, chosenPin);
            }
          } catch {
            /* transient — keep polling until the 2 minute cap */
          }
          if (Date.now() - started > 120_000) {
            window.clearInterval(pollTimer.current);
            setPhase('error');
            setError('The approval window closed. Ask Joseph to approve it from his phone, then try again.');
          }
        }, 2500);
        tickTimer.current = window.setInterval(() => setWaited((value) => value + 1), 1000);
        return;
      }
      setPhase('hold');
      setError('The server did not return an approval. Try again.');
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS') {
        setPhase('pin');
        setPin('');
        setError('That PIN is not right. Try again.');
        window.setTimeout(() => inputRef.current?.focus(), 30);
        return;
      }
      if (caught instanceof ApiError && caught.status === 429) {
        setPhase('pin');
        setError('Too many attempts. Wait a minute, then try again.');
        return;
      }
      setPhase('hold');
      setError(errorMessage(caught));
    }
  }, [api, demo, onApproved, request, role]);

  const acceptPin = useCallback(() => {
    if (pin.trim().length < 4) {
      setError('Enter your PIN (at least 4 digits).');
      return;
    }
    setError(null);
    setPhase('hold');
  }, [pin]);

  if (!request) return null;

  const waitingCopy = role === 'coadmin'
    ? 'Sent to Joseph’s phone for a one-tap approval'
    : 'Confirming with the server';

  return (
    <Sheet
      open={Boolean(request)}
      onClose={onCancel}
      title="Confirm with your PIN"
      subtitle="This action moves points or changes the household. It is logged."
      width={452}
      side="center"
      footer={
        phase === 'waiting' ? (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={onCancel}>Cancel request</Btn>
          </div>
        ) : (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={onCancel}>Not now</Btn>
            {phase === 'pin' ? (
              <Btn variant="ink" onClick={acceptPin} disabled={pin.trim().length < 4}>Continue</Btn>
            ) : null}
          </div>
        )
      }
    >
      <div class={cls('wc-stepup', request.danger && 'is-danger')}>
        <div class="wc-stepup__summary">
          <span class="wc-stepup__icon" aria-hidden="true">
            {request.danger ? <AlertTriangle size={18} /> : <ShieldCheck size={18} />}
          </span>
          <div>
            <p class="wc-stepup__what">{request.summary}</p>
            {request.detail ? <p class="wc-stepup__detail">{request.detail}</p> : null}
            <p class="wc-stepup__meta wc-mono">{request.action}</p>
          </div>
        </div>

        {phase === 'pin' ? (
          <div class="wc-stepup__block">
            <Field label="Your PIN" hint={`Step-up is separate from signing in. ${role === 'coadmin' ? 'Joseph gets the final tap.' : 'Tokens expire after 15 minutes.'}`} error={error}>
              <input
                ref={inputRef}
                class="wc-input wc-pin"
                type="password"
                inputMode="numeric"
                autocomplete="current-password"
                maxLength={8}
                value={pin}
                placeholder="••••••"
                aria-label="Admin PIN"
                onInput={(event) => {
                  const next = (event.target as HTMLInputElement).value.replace(/[^\d]/g, '');
                  setPin(next);
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') acceptPin();
                }}
              />
            </Field>
            <p class="wc-stepup__note">
              <Lock size={13} aria-hidden="true" /> PIN alone never authorises anything — the hold below is the second factor.
            </p>
          </div>
        ) : null}

        {phase === 'hold' || phase === 'submitting' ? (
          <div class="wc-stepup__block">
            {role === 'coadmin' ? (
              <div class="wc-stepup__route">
                <Smartphone size={16} aria-hidden="true" />
                <div>
                  <strong>Co-admin route.</strong> Kimberly cannot self-approve. Holding sends a one-tap request to Joseph’s phone; nothing changes until he approves.
                </div>
              </div>
            ) : (
              <div class="wc-stepup__route">
                <ShieldCheck size={16} aria-hidden="true" />
                <div>
                  <strong>Primary admin.</strong> Hold to confirm and the change applies immediately. A row is written to the audit log with a before/after snapshot.
                </div>
              </div>
            )}
            <HoldButton
              label={role === 'coadmin' ? 'Hold to request approval' : 'Hold to confirm'}
              sublabel="1.5 seconds"
              variant={request.danger ? 'danger' : 'mint'}
              disabled={phase === 'submitting'}
              icon={phase === 'submitting' ? <Spinner size={16} /> : <ShieldCheck size={18} />}
              onComplete={() => submit(pin)}
            />
            {error ? <p class="wc-field__error">{error}</p> : null}
          </div>
        ) : null}

        {phase === 'waiting' ? (
          <div class="wc-stepup__block wc-stepup__waiting">
            <div class="wc-stepup__pulse" aria-hidden="true"><Spinner size={22} /></div>
            <div>
              <p class="wc-stepup__waiting-title">{waitingCopy}</p>
              <p class="wc-stepup__waiting-sub">
                {role === 'coadmin'
                  ? 'Keep this open — it applies the moment he taps approve.'
                  : 'Usually under a second.'}
                {waited > 0 ? ` · ${waited}s` : ''}
              </p>
            </div>
          </div>
        ) : null}

        {error && phase === 'error' ? <p class="wc-field__error">{error}</p> : null}

        <p class="wc-stepup__footer">
          Every approval writes an audit row: actor, device, before/after values and an approval id.
        </p>
      </div>
    </Sheet>
  );
}
