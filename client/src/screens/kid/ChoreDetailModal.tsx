// K4 + K5 — Chore detail, observable checklist, and Focus Mode (Tristan's one-step view).

import { useEffect, useMemo, useState } from 'preact/hooks';
import './kid.css';
import { api, errorMessage, isOffline, type Chore, type ClaimResult, type ClaimSubmission } from '../../lib/api';
import { queueClaim } from '../../lib/db-offline';
import { cn, formatNumber, kidCopy, minutesLabel } from '../../lib/format';
import { playSound, primeAudio, speakStep, stopSpeaking } from '../../lib/sound';
import { useOnline } from '../../lib/use-kid-data';
import { Button, Card, Celebration, Glyph, Pill, Sheet } from './ui';

export interface ChoreDetailModalProps {
  open: boolean;
  chore: Chore | null;
  onClose: () => void;
  onSubmitted?: (chore: Chore, result: ClaimResult | null, queued: boolean) => void;
  /** Open directly in Focus Mode (used by "Focus" shortcuts). */
  startInFocus?: boolean;
}

export function ChoreDetailModal(props: ChoreDetailModalProps) {
  const { open, chore, onClose, onSubmitted } = props;
  const online = useOnline();
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [deepClean, setDeepClean] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [focusOpen, setFocusOpen] = useState(Boolean(props.startInFocus));
  const [focusIndex, setFocusIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<'queued' | 'pending' | null>(null);
  // Check-off celebration beat (skippable, auto-advances). Fires for queued offline claims too.
  const [celebrating, setCelebrating] = useState<'queued' | 'pending' | null>(null);

  useEffect(() => {
    if (!open) return;
    setChecked(new Set());
    setDeepClean(false);
    setShowInstructions(false);
    setFocusOpen(Boolean(props.startInFocus));
    const saved = Number(localStorage.getItem(`kc.focus.${chore?.id ?? ''}`) || '0');
    setFocusIndex(Number.isFinite(saved) && saved > 0 ? saved : 0);
    setError(null);
    setSubmitted(null);
    setCelebrating(null);
  }, [open, chore?.id, props.startInFocus]);

  const required = useMemo(() => (chore?.checklist ?? []).filter((c) => c.isRequired), [chore]);
  const allChecked = required.every((c) => checked.has(c.id));
  const canClaim = Boolean(chore) && allChecked && !busy && !submitted;

  if (!chore) {
    return <Sheet open={open} onClose={onClose} title="Job" children={null} />;
  }

  const locked = chore.myClaimStatus === 'pending' || chore.myClaimStatus === 'approved';
  const sentBack = chore.myClaimStatus === 'sent_back';
  const points = chore.pointsBase + (deepClean ? chore.deepCleanBonus : 0);

  const toggle = (id: string) => {
    if (locked) return;
    primeAudio();
    playSound('tap');
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const buildPayload = (): ClaimSubmission => ({
    choreId: chore.id,
    deepClean,
    checklist: chore.checklist.map((c) => ({ itemId: c.id, acknowledged: checked.has(c.id) })),
    stepsSeen: chore.steps.length,
    clientRequestId: cryptoId(),
    clientCreatedAt: new Date().toISOString()
  });

  const submit = async () => {
    if (!canClaim) return;
    primeAudio();
    setBusy(true);
    setError(null);
    const payload = buildPayload();
    try {
      if (!online) {
        await queueClaim(chore.title, { ...payload, createdOffline: true });
        setSubmitted('queued');
        setCelebrating('queued');
        playSound('step');
        onSubmitted?.(chore, null, true);
        return;
      }
      const res = sentBack && chore.myOpenClaimId
        ? await api.resubmitClaim(chore.myOpenClaimId, {
          deepClean: payload.deepClean,
          checklist: payload.checklist,
          stepsSeen: payload.stepsSeen,
          clientRequestId: payload.clientRequestId,
          clientCreatedAt: payload.clientCreatedAt
        })
        : await api.submitClaim(payload);
      setSubmitted('pending');
      setCelebrating('pending');
      playSound('whoosh');
      onSubmitted?.(chore, res, false);
    } catch (err) {
      if (isOffline(err)) {
        await queueClaim(chore.title, { ...payload, createdOffline: true });
        setSubmitted('queued');
        setCelebrating('queued');
        onSubmitted?.(chore, null, true);
      } else {
        setError(kidCopy(errorMessage(err), "That didn't send. Try again in a sec."));
        playSound('error');
      }
    } finally {
      setBusy(false);
    }
  };

  const finishFocus = () => {
    setFocusOpen(false);
    // Finishing the walkthrough pre-ticks the observable checklist (K4).
    setChecked(new Set(chore.checklist.map((c) => c.id)));
    playSound('approve');
  };

  return (
    <>
      <Sheet
        open={open && !focusOpen}
        onClose={onClose}
        title={chore.title}
        subtitle={`${chore.roomName}${chore.isDaily ? ' · daily' : ''}${chore.estimatedMinutes ? ` · ${minutesLabel(chore.estimatedMinutes)}` : ''}`}
        footer={
          locked || submitted ? (
            <Button full size="lg" variant="secondary" onClick={onClose}>
              {chore.myClaimStatus === 'approved' ? '✓ Already paid' : '🕐 Waiting for a grown-up'}
            </Button>
          ) : (
            <div class="kc-detail__actions">
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  primeAudio();
                  playSound('step');
                  setFocusOpen(true);
                }}
                ariaLabel="Open Focus Mode, one step at a time"
              >
                🌙 Focus
              </Button>
              <Button full size="lg" onClick={() => void submit()} disabled={!canClaim} loading={busy}>
                {busy ? 'Sending…' : sentBack ? `Send again · +${formatNumber(points)} 🪙` : `Claim · +${formatNumber(points)} 🪙`}
              </Button>
            </div>
          )
        }
      >
        {submitted ? (
          <div class="kc-code__win" style={{ paddingTop: '8px' }}>
            <div class="kc-code__win-emoji" aria-hidden="true">{submitted === 'queued' ? '📨' : '🕐'}</div>
            <h2 style={{ margin: 0, fontFamily: 'var(--kc-font-display)' }}>
              {submitted === 'queued' ? 'Saved!' : 'Waiting for a grown-up'}
            </h2>
            <p style={{ margin: 0, color: 'var(--kc-text-muted)', maxWidth: '34ch' }}>
              {submitted === 'queued'
                ? "It'll send when you're back online. Your points are held until it's checked."
                : `Your ${formatNumber(points)} 🪙 are on hold until it's checked. Most jobs get checked in about 2 hours.`}
            </p>
            <div class="kc-row" style={{ gap: '8px', marginTop: '8px' }}>
              <Button variant="secondary" size="md" onClick={onClose}>Back to the board</Button>
            </div>
          </div>
        ) : (
          <div>
            <div class="kc-detail__meta">
              <Pill tone="grape">{chore.emoji} {chore.roomName}</Pill>
              {chore.isDaily && <Pill>Daily</Pill>}
              {chore.bigChore && <Pill tone="mythic">🎟️ +1 Draw</Pill>}
              {chore.hasUnsettledPenalty && <Pill tone="danger">Penalty to settle</Pill>}
              {chore.takenBy && <Pill tone="sky">{`${chore.takenBy.displayName} has this one today`}</Pill>}
            </div>

            <div class="kc-detail__hero">
              <span class="kc-detail__hero-emoji" aria-hidden="true">{chore.emoji}</span>
              <div style={{ flex: 1 }}>
                <div class="kc-detail__rewards">
                  <Pill tone="sc">+{formatNumber(chore.pointsBase)} 🪙</Pill>
                  <Pill tone="ep">+{formatNumber(chore.pointsBase)} ✨</Pill>
                  {chore.deepCleanBonus > 0 && <Pill tone="bubble">+{formatNumber(chore.deepCleanBonus)} deep clean</Pill>}
                </div>
                {chore.focusHint && (
                  <p style={{ margin: '8px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
                    💡 {chore.focusHint}
                  </p>
                )}
              </div>
            </div>

            {sentBack && (
              <Card tone="lemon" class="kc-job__sendback">
                <strong style={{ display: 'block', marginBottom: '4px' }}>🧹 Needs a quick fix</strong>
                {chore.myReviewNote && <p style={{ margin: '0 0 6px' }}>{chore.myReviewNote}</p>}
                {!!chore.myReasonChips.length && (
                  <div class="kc-reason-chips">
                    {chore.myReasonChips.map((r) => <span key={r} class="kc-reason-chip">{r}</span>)}
                  </div>
                )}
                {chore.mySendbackCount >= 3 && (
                  <p style={{ margin: '8px 0 0', fontSize: 'var(--kc-text-caption)' }}>
                    This one's been sent back {chore.mySendbackCount} times. Ask a grown-up to check it with you.
                  </p>
                )}
              </Card>
            )}

            <h3 class="kc-detail__h">What done looks like</h3>
            <div class="kc-check-list">
              {(chore.checklist.length ? chore.checklist : chore.steps.map((s, i) => ({ id: `step-${i}`, position: i + 1, text: s, isRequired: true }))).map((item, i) => {
                const isChecked = checked.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    class={cn('kc-check-row', isChecked && 'is-checked', locked && 'is-disabled')}
                    onClick={() => toggle(item.id)}
                    role="checkbox"
                    aria-checked={isChecked}
                    disabled={locked}
                  >
                    <span class="kc-check-num">{i + 1}</span>
                    <span class="kc-check-box" aria-hidden="true">
                      {isChecked && <Glyph name="check" size={16} strokeWidth={3} />}
                    </span>
                    <span class="kc-check-text">{item.text}</span>
                  </button>
                );
              })}
            </div>
            {!locked && (
              <p style={{ margin: '8px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-text-subtle)' }}>
                Tap each one you actually did. A grown-up checks the same list.
              </p>
            )}

            {!!chore.steps.length && (
              <>
                <h3 class="kc-detail__h">Three-step version</h3>
                <div class="kc-steps-view">
                  {chore.steps.slice(0, 3).map((s, i) => (
                    <div key={i} class="kc-step-row">
                      <span class="kc-step-badge">{i + 1}</span>
                      <span style={{ fontSize: 'var(--kc-text-label)', color: 'var(--kc-text-muted)' }}>{s}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {!!chore.detailedInstructions && (
              <div class={`kc-disclosure ${showInstructions ? 'is-open' : ''}`} style={{ marginTop: '16px' }}>
                <button
                  type="button"
                  class="kc-disclosure__head"
                  aria-expanded={showInstructions}
                  onClick={() => setShowInstructions((v) => !v)}
                >
                  <span>How to do it perfectly</span>
                  <Glyph name="chevron" size={18} />
                </button>
                {showInstructions && <div class="kc-disclosure__body">{chore.detailedInstructions}</div>}
              </div>
            )}

            {chore.deepCleanEnabled && !!chore.deepCleanTasks.length && (
              <div class="kc-deep-clean" style={{ marginTop: '16px' }}>
                <span aria-hidden="true">🧼</span>
                <div style={{ flex: 1 }}>
                  <strong style={{ display: 'block' }}>Extras this week (+{formatNumber(chore.deepCleanBonus)} 🪙)</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
                    {chore.deepCleanTasks.map((t) => <li key={t}>{t}</li>)}
                  </ul>
                  {!locked && (
                    <label class="kc-row" style={{ marginTop: '8px', gap: '8px', cursor: 'pointer' }}>
                      {/* L2: its own role so tests / screen readers never confuse it with the checklist rows (role=checkbox). */}
                      <input
                        type="checkbox"
                        role="switch"
                        aria-checked={deepClean}
                        aria-label="I did the deep-clean extras too"
                        data-testid="deep-clean-toggle"
                        checked={deepClean}
                        onChange={(e) => setDeepClean((e.target as HTMLInputElement).checked)}
                        style={{ width: '22px', height: '22px', accentColor: 'var(--kc-accent-bubble)' }}
                      />
                      <span style={{ fontSize: 'var(--kc-text-caption)' }}>I did the extras too</span>
                    </label>
                  )}
                </div>
              </div>
            )}

            {error && <div class="kc-login__error" role="alert" style={{ marginTop: '14px' }}>{error}</div>}
            {!online && (
              <p style={{ margin: '12px 0 0', fontSize: 'var(--kc-text-caption)', color: 'var(--kc-accent-lemon-text)', textAlign: 'center' }}>
                Saved offline — this claim will send when you're back online.
              </p>
            )}
          </div>
        )}
      </Sheet>

      {focusOpen && (
        <FocusMode
          chore={chore}
          index={focusIndex}
          onIndex={(index) => {
            setFocusIndex(index);
            if (chore) {
              try { localStorage.setItem(`kc.focus.${chore.id}`, String(index)); } catch { /* private browsing */ }
            }
          }}
          onExit={() => setFocusOpen(false)}
          onFinish={finishFocus}
        />
      )}

      {/* Check-off beat: the claim is sent (or safely queued on this phone), not yet paid,
          so no coins are shown here. Skippable and it auto-advances. */}
      <Celebration
        show={Boolean(celebrating)}
        kind="claim"
        emoji="✅"
        title="Checked off!"
        subtitle={
          celebrating === 'queued'
            ? "Saved on this phone. It sends by itself when you're back online, then a grown-up checks it."
            : 'Sent to a grown-up to check. Your points land when it is approved.'
        }
        onDone={() => setCelebrating(null)}
      />
    </>
  );
}

/* -------------------------------------------------------------- focus mode */

function FocusMode(props: { chore: Chore; index: number; onIndex: (index: number) => void; onExit: () => void; onFinish: () => void }) {
  const { chore } = props;
  const steps = useMemo(
    () => (chore.steps.length ? chore.steps : chore.checklist.map((c) => c.text)),
    [chore.id, chore.steps, chore.checklist]
  );
  const index = Math.min(props.index, Math.max(0, steps.length - 1));
  const setIndex = (next: number | ((current: number) => number)) => {
    props.onIndex(typeof next === 'function' ? next(index) : next);
  };
  const [confirmExit, setConfirmExit] = useState(false);

  useEffect(() => {
    playSound('step');
    return () => stopSpeaking();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmExit(true);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const total = Math.max(1, steps.length);
  const isLast = index >= total - 1;
  const stepText = steps[index] ?? 'Take a breath. You did it.';

  const next = () => {
    primeAudio();
    if (isLast) {
      playSound('approve');
      props.onFinish();
    } else {
      playSound('step');
      setIndex((i) => Math.min(total - 1, i + 1));
    }
  };

  return (
    <div class="kc-focus" role="dialog" aria-modal="true" aria-label="Focus mode">
      <div class="kc-focus__top">
        <button type="button" class="kc-focus__exit" onClick={() => setConfirmExit(true)} aria-label="Exit focus mode">
          <Glyph name="close" size={18} /> Exit focus
        </button>
        <span class="kc-chip" style={{ height: '36px', cursor: 'default' }}>{chore.emoji} {chore.roomName}</span>
      </div>

      <div class="kc-focus__progress">
        <span class="kc-focus__progress-label">Step {index + 1} of {total}</span>
        <div
          class="kc-progress__track"
          style={{ height: '8px', background: 'var(--kc-surface-3)' }}
          role="progressbar"
          aria-valuenow={index + 1}
          aria-valuemin={1}
          aria-valuemax={total}
          aria-label={`Step ${index + 1} of ${total}`}
        >
          <span
            class="kc-progress__fill"
            style={{ width: `${((index + 1) / total) * 100}%`, background: 'var(--kc-accent-mint)', transition: 'width 267ms cubic-bezier(0.25, 1.08, 0.4, 1)' }}
          />
        </div>
      </div>

      <div class="kc-focus__stage">
        <div class="kc-focus__ico" aria-hidden="true">{chore.emoji}</div>
        <h1 class="kc-focus__title">{stepText}</h1>
        <button type="button" class="kc-focus__hear" onClick={() => speakStep(stepText)}>Hear it</button>
        <p class="kc-focus__hint">
          {isLast ? 'Last one. Then we check the list together.' : 'Just this. Nothing else yet.'}
        </p>
      </div>

      <div class="kc-focus__bottom">
        <Button full size="xl" variant="mint" onClick={next}>
          {isLast ? 'Done — check the list' : 'Done → next step'}
        </Button>
        {index > 0 && (
          <button
            type="button"
            class="kc-focus__back"
            onClick={() => {
              playSound('step');
              setIndex((i) => Math.max(0, i - 1));
            }}
          >
            ← Back a step
          </button>
        )}
      </div>

      {confirmExit && (
        <div class="kc-celebration-fallback" style={{ background: 'var(--kc-scrim)' }}>
          <div class="kc-celebration-fallback__card">
            <h2 style={{ marginBottom: '6px' }}>Leave focus?</h2>
            <p style={{ color: 'var(--kc-text-muted)' }}>You'll keep your place. Nothing is lost.</p>
            <div class="kc-row" style={{ gap: '8px' }}>
              <Button full variant="secondary" size="md" onClick={() => setConfirmExit(false)}>Stay</Button>
              <Button full size="md" onClick={props.onExit}>Leave</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function cryptoId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default ChoreDetailModal;