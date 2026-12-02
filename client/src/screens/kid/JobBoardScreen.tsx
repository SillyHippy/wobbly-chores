// K3 — the shared household bounty board.
// Kids pick jobs (ownership by choice), not the other way round.

import { useEffect, useMemo, useState } from 'preact/hooks';
import './kid.css';
import type { Chore, ClaimResult } from '../../lib/api';
import { cn, formatNumber, minutesLabel } from '../../lib/format';
import { playSound, primeAudio } from '../../lib/sound';
import type { MePayload } from '../../lib/types';
import { useChores, useMe, useOutbox, useToasts } from '../../lib/use-kid-data';
import { Button, Chip, Glyph, OfflineChip, Pill, ProgressBar, Segmented, ToastStack } from './ui';
import { ChoreDetailModal } from './ChoreDetailModal';
import { useFlag } from '../../lib/flags';
import { filterJobs, JOB_FILTERS, type JobFilter } from '../../lib/job-filters';
import './lists-v2.css';
import { SkeletonList } from '../../ui/SkeletonList';

const ROOMS: { tag: string; label: string; emoji: string }[] = [
  { tag: 'all', label: 'All', emoji: '🏠' },
  { tag: 'living_room', label: 'Living Room', emoji: '🛋️' },
  { tag: 'kitchen', label: 'Kitchen', emoji: '🍽️' },
  { tag: 'bedroom', label: 'Bedroom', emoji: '🛏️' },
  { tag: 'bathroom', label: 'Bathroom', emoji: '🚿' },
  { tag: 'yard', label: 'Yard', emoji: '🌳' },
  { tag: 'laundry', label: 'Laundry', emoji: '🧺' }
];

const BONUS_TARGET = 5;

export interface JobBoardScreenProps {
  me?: MePayload | null;
  onBack?: () => void;
  onClaimed?: (chore: Chore, result: ClaimResult | null, queued: boolean) => void;
  onOpenSecretCode?: () => void;
  initialRoom?: string;
  class?: string;
}

export function JobBoardScreen(props: JobBoardScreenProps) {
  const v2 = useFlag('ui.v2');
  const [filter, setFilter] = useState<JobFilter>('all');
  const [due, setDue] = useState<'today' | 'all'>('today');
  const [room, setRoom] = useState(props.initialRoom ?? 'all');
  const [selected, setSelected] = useState<Chore | null>(null);
  const [queuedLocal, setQueuedLocal] = useState<Set<string>>(new Set());

  const board = useChores({ due, room: room === 'all' ? undefined : room });
  const meHook = useMe();
  const me = props.me ?? meHook.me;
  const outbox = useOutbox();
  const { toasts, push, dismiss } = useToasts();

  useEffect(() => {
    setQueuedLocal((prev) => new Set([...prev, ...outbox.queued]));
  }, [outbox.queued]);

  const rooms = useMemo(() => {
    const extra = board.chores
      .map((c) => c.roomTag)
      .filter((tag) => !ROOMS.some((r) => r.tag === tag));
    const uniqueExtra = Array.from(new Set(extra)).map((tag) => ({
      tag,
      label: tag.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase()),
      emoji: '🏠'
    }));
    return [...ROOMS, ...uniqueExtra];
  }, [board.chores]);

  const sorted = useMemo(() => {
    const weight = (c: Chore) => {
      if (c.myClaimStatus === 'sent_back') return 0;
      if (c.myClaimStatus === 'pending') return 1;
      if (c.myClaimStatus === 'approved') return 4;
      if (c.hasUnsettledPenalty) return 3;
      return c.bigChore ? 1.5 : 2;
    };
    return [...board.chores].sort((a, b) => {
      const w = weight(a) - weight(b);
      if (w !== 0) return w;
      return b.pointsBase - a.pointsBase;
    });
  }, [board.chores]);

  const visibleJobs = v2 ? filterJobs(sorted, filter) : sorted;
  const approvedToday = board.chores.filter((c) => c.myClaimStatus === 'approved' && !c.bigChore).length;
  const bonusPct = Math.min(100, (approvedToday / BONUS_TARGET) * 100);

  const onSubmitted = (chore: Chore, result: ClaimResult | null, queued: boolean) => {
    board.patchChore(chore.id, (c) => ({
      ...c,
      myClaimStatus: queued ? 'pending' : 'pending',
      myOpenClaimId: result?.claim?.id ?? c.myOpenClaimId
    }));
    if (queued) setQueuedLocal((prev) => new Set(prev).add(chore.id));
    push(
      queued
        ? "Saved! It'll send when you're back online."
        : `Sent! ${formatNumber(result?.claim?.pointsTotal ?? chore.pointsBase)} pts waiting inspection.`,
      queued ? 'info' : 'success'
    );
    playSound(queued ? 'step' : 'coin');
    props.onClaimed?.(chore, result, queued);
  };

  const openChore = (chore: Chore) => {
    primeAudio();
    playSound('tap');
    setSelected(chore);
  };

  return (
    <div class={cn('kc-screen', v2 && 'wc2-jobs-screen', props.class)}>
      <div class="kc-screen__inner">
        <header class="kc-topbar">
          {props.onBack ? (
            <button type="button" class="kc-icon-btn" aria-label="Back" onClick={props.onBack}>
              <Glyph name="back" />
            </button>
          ) : null}
          <div class="kc-topbar__title">
            <h1>Job Board</h1>
            <p>{due === 'today' ? "Today's open jobs" : 'Every job in the house'}</p>
          </div>
          <div class="kc-topbar__right">
            <OfflineChip online={outbox.online} pending={outbox.pending} stale={board.stale} />
            {props.onOpenSecretCode && (
              <button type="button" class="kc-icon-btn" aria-label="Found a secret code" onClick={props.onOpenSecretCode}>
                🎁
              </button>
            )}
            <span class="kc-stat kc-stat--sc" aria-label={`${me?.balances.scBalance ?? 0} store coins`}>
              <span class="kc-stat__emoji" aria-hidden="true">🪙</span>
              <span class="kc-num">{formatNumber(me?.balances.scBalance ?? 0)}</span>
            </span>
          </div>
        </header>

        <div class="kc-content">
          <div class="kc-board-toolbar">
            <Segmented
              options={[
                { value: 'today', label: 'Today', emoji: '☀️' },
                { value: 'all', label: 'All jobs', emoji: '🗂️' }
              ]}
              value={due}
              onChange={(v) => setDue(v)}
            />
            {v2 && (
              <div class="wc2-job-filters" role="group" aria-label="Job type">
                {JOB_FILTERS.map((option) => (
                  <button type="button" key={option.value}
                    class="wc2-job-filter" aria-pressed={filter === option.value}
                    onClick={() => setFilter(option.value)}>
                    <span aria-hidden="true">{option.emoji}</span> {option.label}
                  </button>
                ))}
              </div>
            )}
            <div class="kc-room-chips" role="tablist" aria-label="Filter by room">
              {rooms.map((r) => (
                <Chip key={r.tag} active={room === r.tag} onClick={() => setRoom(r.tag)} ariaLabel={`Filter ${r.label}`}>
                  <span aria-hidden="true">{r.emoji}</span> {r.label}
                </Chip>
              ))}
            </div>
          </div>

          {board.loading && !board.chores.length ? (
            v2 ? <SkeletonList label="Loading your jobs…" /> : <div class="kc-jobs">
              {[0, 1, 2].map((i) => <div key={i} class="kc-card" style={{ height: '108px', opacity: 0.45 }} />)}
            </div>
          ) : visibleJobs.length ? (
            <div class="kc-jobs" aria-label="Available jobs">
              {visibleJobs.map((chore) => (
                <JobTile key={chore.id} chore={chore} queued={queuedLocal.has(chore.id)} onClick={() => openChore(chore)} />
              ))}
            </div>
          ) : (
            <div class="kc-empty">
              <div class="kc-empty__emoji" aria-hidden="true">🧹</div>
              <h3>Board's clear</h3>
              <p>
                {v2 && filter !== 'all'
                  ? 'No jobs match this filter. Try All or another room.'
                  : room !== 'all'
                  ? `Nothing in ${rooms.find((r) => r.tag === room)?.label ?? 'this room'} right now. Try All.`
                  : v2 ? 'No open jobs right now. You can take a break and check again later.'
                  : 'Everyone is grinding 🔥 — new jobs drop tomorrow morning.'}
              </p>
              {v2 && filter !== 'all' && <Button variant="secondary" size="md" onClick={() => setFilter('all')}>Show all job types</Button>}
              {room !== 'all' && <Button variant="secondary" size="md" onClick={() => setRoom('all')}>Show all rooms</Button>}
            </div>
          )}

          <div class="kc-bonus-bar" aria-label="Bonus draw progress">
            <div class="kc-bonus-bar__row">
              <span>🃏 {BONUS_TARGET} small jobs today → bonus draw</span>
              <span class="kc-num">{approvedToday} / {BONUS_TARGET}</span>
            </div>
            <ProgressBar value={bonusPct} max={100} tone="mint" height={10} label="Small jobs completed today" />
            {outbox.pending > 0 && (
              <div class="kc-bonus-bar__row" style={{ color: 'var(--kc-accent-lemon-text)' }}>
                <span>📨 {outbox.pending} saved {outbox.pending === 1 ? 'job' : 'jobs'} waiting to send</span>
                <button type="button" class="kc-link" onClick={() => void outbox.flush()}>Send now</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ChoreDetailModal
        open={Boolean(selected)}
        chore={selected}
        onClose={() => setSelected(null)}
        onSubmitted={onSubmitted}
      />

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

/* -------------------------------------------------------------------- tile */

function JobTile(props: { chore: Chore; queued: boolean; onClick: () => void }) {
  const { chore, queued, onClick } = props;
  const bounty = chore.bigChore || chore.pointsBase >= 60;
  const done = chore.myClaimStatus === 'approved';
  const pending = chore.myClaimStatus === 'pending';
  const sentBack = chore.myClaimStatus === 'sent_back';

  return (
    <button
      type="button"
      class={cn('kc-job', bounty && 'is-bounty', done && 'is-done', queued && 'is-queued')}
      onClick={onClick}
      aria-label={`${chore.title}. ${chore.pointsBase} points. ${chore.roomName}. ${pending ? 'Waiting for a grown-up.' : sentBack ? 'Needs a fix.' : done ? 'Done today.' : 'Tap to claim.'}`}
    >
      <span class="kc-job__emoji" aria-hidden="true">{chore.emoji}</span>
      <span class="kc-job__body">
        <span class="kc-job__title">{chore.title}</span>
        <span class="kc-job__meta">
          <span>{chore.roomName}</span>
          {chore.estimatedMinutes ? <><span class="dot" /><span>{minutesLabel(chore.estimatedMinutes)}</span></> : null}
          {chore.isDaily ? <><span class="dot" /><span>daily</span></> : null}
          {!!chore.checklist.length && <><span class="dot" /><span>{chore.checklist.length} checks</span></>}
        </span>
        <span class="kc-job__badges">
          {bounty && <Pill tone="mythic">⚡ Bounty</Pill>}
          {chore.bigChore && <Pill tone="grape">🎟️ +1 Draw</Pill>}
          {pending && <Pill tone="pending">🕐 Waiting</Pill>}
          {done && <Pill tone="mint">✓ Done today</Pill>}
          {sentBack && <Pill tone="lemon">🧹 Needs fix</Pill>}
          {queued && <Pill tone="sky">📨 Saved</Pill>}
          {chore.hasUnsettledPenalty && <Pill tone="danger">Penalty to settle</Pill>}
          {chore.takenBy && <Pill tone="sky">{`${chore.takenBy.displayName} has this one`}</Pill>}
        </span>
        {sentBack && (chore.myReviewNote || chore.myReasonChips.length > 0) && (
          <span class="kc-job__sendback">
            {chore.myReviewNote ?? 'A grown-up spotted something.'}
            {!!chore.myReasonChips.length && (
              <span class="kc-reason-chips">
                {chore.myReasonChips.map((r) => <span key={r} class="kc-reason-chip">{r}</span>)}
              </span>
            )}
          </span>
        )}
      </span>
      <span class="kc-job__points">
        {done ? '✓' : `+${formatNumber(chore.pointsBase)}`}
        <small>{done ? 'paid' : '🪙'}</small>
      </span>
    </button>
  );
}

export default JobBoardScreen;
