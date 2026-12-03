// K8 — "Found a Secret Code? 🎁"
// The paper slip in the dirty spot IS the proof. Codes are validated server-side
// (never cached), and a valid code credits instantly with a celebration burst.

import { useEffect, useRef, useState } from 'preact/hooks';
import './kid.css';
import { api, ApiError, errorMessage, isOffline, type CodeRedeemResult } from '../../lib/api';
import { codeIcon } from '../../lib/code-icons';
import { kidCopy, cn, formatNumber } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import { useOnline } from '../../lib/use-kid-data';
import { Button, ConfettiBurst, Glyph, Sheet } from './ui';

/**
 * Joe item 7: the slip decides the code. Any letters or numbers, 1–24 characters — "500" and "X"
 * are valid slips. The on-screen keypad carries the full A–Z + 0–9 set, and the field above it is a
 * real text input so a phone keyboard (or a real one) can type anything.
 */
const KEYPAD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
const MIN_LEN = 1;
const MAX_LEN = 24;

export interface SecretCodeModalProps {
  open: boolean;
  onClose: () => void;
  onRedeemed?: (result: CodeRedeemResult) => void;
}

export function SecretCodeModal(props: SecretCodeModalProps) {
  const { open, onClose, onRedeemed } = props;
  const online = useOnline();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<'info' | 'good' | 'warn'>('info');
  const [locked, setLocked] = useState<{ retryAfter: number } | null>(null);
  const [result, setResult] = useState<CodeRedeemResult | null>(null);
  const [skipped, setSkipped] = useState(false);
  const fired = useRef(false);

  useEffect(() => {
    if (!open) return;
    setCode('');
    setMessage(null);
    setTone('info');
    setShake(false);
    setResult(null);
    setSkipped(false);
    setLocked(null);
    fired.current = false;
  }, [open]);

  const canSubmit = !busy && online && !locked;

  /** Never validate per keystroke: strip junk, uppercase, cap at 24. That is all. */
  const setFromInput = (raw: string) => {
    setMessage(null);
    setTone('info');
    setCode(raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MAX_LEN));
  };

  const addChar = (ch: string) => {
    if (busy || locked) return;
    primeAudio();
    playSound('tap');
    setMessage(null);
    setTone('info');
    setCode((prev) => (prev.length >= MAX_LEN ? prev : prev + ch));
  };

  const backspace = () => {
    if (busy || locked) return;
    playSound('step');
    setMessage(null);
    setCode((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      /* The visible field is a real input: let it own every character, or the kid gets doubles. */
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (/^[a-zA-Z0-9]$/.test(e.key)) {
        const ch = e.key.toUpperCase();
        e.preventDefault();
        addChar(ch);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        void submit();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const submit = async () => {
    if (!canSubmit) {
      if (!online) setMessage('Codes need the internet — they check with the family server.');
      return;
    }
    if (code.trim().length < MIN_LEN) {
      setMessage('Type the letters from the slip first.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.redeemCode(code);
      setResult(res);
      playSound('rare');
      if (!fired.current) {
        fired.current = true;
        onRedeemed?.(res);
      }
    } catch (err) {
      playSound('error');
      setShake(true);
      window.setTimeout(() => setShake(false), 380);
      if (err instanceof ApiError) {
        switch (err.code) {
          case 'NOT_FOUND':
          case 'CODE_NOT_FOUND': {
            setTone('warn');
            const hint = typeof err.details?.hint === 'string' ? err.details.hint : '';
            setMessage(hint
              ? `Check the letters — some look alike. Hint: ${hint}`
              : "That code isn't active. Check the letters — some look alike!");
            break;
          }
          case 'CODE_EXPIRED':
            setTone('warn');
            setMessage('That treasure expired — nice try though!');
            break;
          case 'CODE_EXHAUSTED':
            setTone('warn');
            setMessage('Someone already found that one.');
            break;
          case 'CODE_ALREADY_REDEEMED':
            setTone('warn');
            setMessage('You already used this one! Find another 🕵️');
            break;
          case 'CODE_RATE_LIMITED': {
            const retry = err.retryAfterSeconds ?? 1800;
            setLocked({ retryAfter: retry });
            setTone('warn');
            setMessage(
              retry >= 60
                ? `Too many tries. Take a break and try again in about ${Math.ceil(retry / 60)} minutes.`
                : 'Too many tries. Take a breath and try again in a minute.'
            );
            break;
          }
          default:
            setTone('warn');
            setMessage(kidCopy(err.message, "That didn't work. Check the slip!"));
        }
      } else if (isOffline(err)) {
        setTone('warn');
        setMessage('Codes need the internet — try again when you have signal.');
      } else {
        setTone('warn');
        setMessage(kidCopy(errorMessage(err)));
      }
      /* NEVER clear the field on failure: a kid retyping a 20-char slip should fix one letter,
         not start over. Joe item 7. */
    } finally {
      setBusy(false);
    }
  };

  const win = Boolean(result);
  const awards = result?.awards;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={win ? 'You found it!' : 'Found a secret code?'}
      subtitle={win ? 'That spot is actually clean.' : 'Type the letters from the paper slip.'}
      hideClose={false}
      footer={
        win ? (
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={onClose}>Done</Button>
            <Button
              full
              size="lg"
              onClick={() => {
                setResult(null);
                setCode('');
                setMessage(null);
                setSkipped(false);
                fired.current = false;
              }}
            >
              Find another 🕵️
            </Button>
          </div>
        ) : (
          <Button full size="xl" onClick={() => void submit()} disabled={!canSubmit} loading={busy}>
            {busy ? 'Checking…' : 'Unlock'} <Glyph name="arrow-right" size={22} />
          </Button>
        )
      }
    >
      {win ? (
        <div class="kc-code__win">
          {!skipped && <ConfettiBurst count={70} tone="rare" />}
          <div class="kc-code__win-emoji" data-testid="redeem-icon" role="img" aria-label={codeIcon(result?.redemption?.iconKey).label}>{codeIcon(result?.redemption?.iconKey).emoji}</div>
          <h2 style={{ margin: 0, fontFamily: 'var(--kc-font-display)', fontSize: 'var(--kc-text-display-m)' }}>
            Treasure found!
          </h2>
          {result?.redemption?.codeLabel && (
            <p style={{ margin: 0, color: 'var(--kc-text-muted)' }}>{result.redemption.codeLabel}</p>
          )}
          <div class="kc-code__awards">
            {!!awards?.sc && <span class="kc-pill kc-pill--sc">+{formatNumber(awards.sc)} 🪙</span>}
            {!!awards?.ep && <span class="kc-pill kc-pill--ep">+{formatNumber(awards.ep)} ✨</span>}
            {!!awards?.cp && <span class="kc-pill kc-pill--brand">+{formatNumber(awards.cp)} pts</span>}
            {!!awards?.drawTickets && <span class="kc-pill kc-pill--mythic">🎟️ +{awards.drawTickets} draw</span>}
          </div>
          <p style={{ margin: 0, color: 'var(--kc-text-subtle)', fontSize: 'var(--kc-text-caption)' }}>
            Points landed instantly. No waiting for a grown-up.
          </p>
          {!skipped && (
            <button type="button" class="kc-chip" onClick={() => setSkipped(true)} style={{ height: '40px' }}>
              Skip the confetti
            </button>
          )}
        </div>
      ) : (
        <div class="kc-code">
          <div class="kc-code__gift" aria-hidden="true">🎁</div>
          <p style={{ margin: 0, color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)' }}>
            {online ? 'Type the code from the slip — letters or numbers, any length.' : 'Needs internet — codes check with the family server.'}
          </p>

          <input
            class={cn('kc-code__field', shake && 'is-shake', locked && 'is-locked')}
            data-testid="kid-code-input"
            value={code}
            maxLength={MAX_LEN}
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellcheck={'false' as unknown as boolean}
            placeholder="Type the code"
            aria-label={`Secret code, ${code.length} of up to ${MAX_LEN} characters`}
            disabled={busy || Boolean(locked)}
            onInput={(event) => setFromInput((event.target as HTMLInputElement).value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <span class="kc-code__count">
            {code.length ? `${code.length} / ${MAX_LEN}` : 'Any letters or numbers — “500” counts too.'}
          </span>

          {message && (
            <p class={cn('kc-code__msg', tone === 'good' && 'is-good', tone === 'warn' && 'is-warn')} role="status">
              {message}
            </p>
          )}

          <div class="kc-keypad" role="group" aria-label="Code letters">
            {KEYPAD.map((ch) => (
              <button
                key={ch}
                type="button"
                class="kc-keypad__key"
                onClick={() => addChar(ch)}
                disabled={busy || Boolean(locked) || code.length >= MAX_LEN}
                aria-label={ch}
              >
                {ch}
              </button>
            ))}
            <button type="button" class="kc-keypad__key kc-keypad__key--wide" onClick={backspace} disabled={busy || !code.length} aria-label="Delete last letter">
              ⌫ Delete
            </button>
          </div>

          <button
            type="button"
            class="kc-chip"
            style={{ height: '40px' }}
            onClick={() =>
              setMessage(
                'Grown-ups hide slips where a room needs a proper clean — under cushions, behind the TV, under a bed. Clean it properly and the slip is your proof.'
              )
            }
          >
            Where do I find one?
          </button>

          {!online && (
            <span class="kc-offline-chip is-offline">
              <Glyph name="cloud-off" size={16} /> Offline — codes can't be checked yet
            </span>
          )}
        </div>
      )}
    </Sheet>
  );
}

export default SecretCodeModal;
