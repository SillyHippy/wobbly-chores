import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  ChevronRight,
  Clock,
  Eye,
  Lock,
  ShieldCheck,
  Sparkles,
  Undo2,
  Users
} from 'lucide-preact';
import { errorMessage, PREVIEW_MODE } from './api';
import { useAdmin } from './context';
import { demoClaimDetails, demoQueue } from './demo';
import { useAsync, useNow } from './hooks';
import { PenaltiesCard } from './PenaltiesCard';
import type { ClaimDetail, QueueClaim } from './types';
import {
  Avatar,
  Badge,
  Btn,
  Chip,
  EmptyState,
  Field,
  KeyValue,
  SearchInput,
  SectionLabel,
  Sheet,
  Spinner,
  TextArea,
  useToast
} from './ui';
import { cls, uid, waitLabel } from './utils';

export const SEND_BACK_CHIPS = [
  '🧹 Floor missed',
  '🛋️ Under couch skipped',
  '🧺 corners dusty',
  '🍽️ Dishes still in sink',
  '✨ Almost there!'
];

/** H3: points the approve button will actually pay (deep-clean bonus only when ticked). */
export function approvePoints(claim: Pick<QueueClaim, 'claimId' | 'pointsTotal' | 'pointsDeepClean' | 'deepCleanClaimed'>, ok: Record<string, boolean>): number {
  if (!claim.deepCleanClaimed || !claim.pointsDeepClean) return claim.pointsTotal;
  return ok[claim.claimId] === true ? claim.pointsTotal : claim.pointsTotal - claim.pointsDeepClean;
}

/** H3: send deepCleanVerified only when the parent ticked it; omitting it pays base points only. */
export function deepCleanBody(claim: Pick<QueueClaim, 'claimId' | 'deepCleanClaimed'>, ok: Record<string, boolean>): Record<string, unknown> {
  return claim.deepCleanClaimed && ok[claim.claimId] === true ? { deepCleanVerified: true } : {};
}

export function ReviewQueueTab({ query }: { query: string }) {
  const { api, user, role, demo, settings, requestStepUp, refreshCounts } = useAdmin();
  const toast = useToast();
  const now = useNow(20_000);
  const loadedAt = useRef(Date.now());
  const waited = (minutes: number) => waitLabel(minutes + (now - loadedAt.current) / 60000);

  const { data, loading, error, demo: demoMode, reload, setData } = useAsync(
    () => api.queue(),
    [],
    demoQueue
  );

  const claims = data?.claims ?? [];
  const [kidFilter, setKidFilter] = useState<string>('all');
  const [sort, setSort] = useState<'oldest' | 'newest'>('oldest');
  const [localQuery, setLocalQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sendBackFor, setSendBackFor] = useState<QueueClaim | null>(null);
  const [detailFor, setDetailFor] = useState<QueueClaim | null>(null);
  const [detail, setDetail] = useState<ClaimDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [focusIndex, setFocusIndex] = useState(0);
  const [cancelFor, setCancelFor] = useState<QueueClaim | null>(null);
  // H3: the deep-clean bonus is opt-in. A parent ticks it after checking; untouched = base points only.
  const [deepOk, setDeepOk] = useState<Record<string, boolean>>({});

  const isDemo = demo || demoMode;

  const claimants = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; color?: string; count: number }>();
    claims.forEach((claim) => {
      const current = seen.get(claim.userId);
      if (current) current.count += 1;
      else seen.set(claim.userId, { id: claim.userId, name: claim.userName, color: claim.accentColor, count: 1 });
    });
    return Array.from(seen.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [claims]);

  const search = `${query} ${localQuery}`.trim().toLowerCase();

  const filtered = useMemo(() => {
    const list = claims.filter((claim) => {
      if (kidFilter !== 'all' && claim.userId !== kidFilter) return false;
      if (!search) return true;
      return [claim.userName, claim.choreTitle, claim.roomName ?? claim.roomTag, claim.emoji]
        .join(' ')
        .toLowerCase()
        .includes(search);
    });
    return list.sort((a, b) => (sort === 'oldest' ? b.waitingMinutes - a.waitingMinutes : a.waitingMinutes - b.waitingMinutes));
  }, [claims, kidFilter, search, sort]);

  const totalHeld = filtered.reduce((sum, claim) => sum + claim.pointsTotal, 0);
  const ownCount = filtered.filter((claim) => claim.userId === user.id).length;

  const isBlocked = useCallback(
    (claim: QueueClaim) => claim.userId === user.id,
    [user.id]
  );

  const removeClaim = useCallback((claimId: string) => {
    setData((current) =>
      current
        ? {
            ...current,
            claims: current.claims.filter((claim) => claim.claimId !== claimId),
            counts: { ...current.counts, claims: Math.max(0, current.counts.claims - 1) }
          }
        : current
    );
    refreshCounts();
  }, [setData, refreshCounts]);

  const approve = useCallback(async (claim: QueueClaim) => {
    if (isBlocked(claim) || busyId) return;
    setBusyId(claim.claimId);
    const stepUp = await requestStepUp({
      action: 'claim.approve',
      entityType: 'claim',
      entityId: claim.claimId,
      summary: `Approve ${claim.userName}’s “${claim.choreTitle}” → +${approvePoints(claim, deepOk)} points`,
      detail: `Points land instantly and ${claim.userName}’s pet celebrates. Held points become spendable.`,
      fast: true
    });
    if (!stepUp) {
      setBusyId(null);
      return;
    }
    try {
      if (!isDemo) {
        await api.post(
          `/claims/${claim.claimId}/approve`,
          deepCleanBody(claim, deepOk),
          { stepUp, idempotencyKey: uid() }
        );
      }
      removeClaim(claim.claimId);
      toast(`Approved · +${approvePoints(claim, deepOk)} pts`, {
        body: `${claim.userName} · ${claim.choreTitle} — pet celebration sent`,
        tone: 'success'
      });
    } catch (caught) {
      toast('Could not approve that claim', { body: errorMessage(caught), tone: 'error', duration: 6000 });
      reload();
    } finally {
      setBusyId(null);
    }
  }, [api, busyId, deepOk, isBlocked, isDemo, reload, removeClaim, requestStepUp, toast]);

  const openDetail = useCallback(async (claim: QueueClaim) => {
    setDetailFor(claim);
    setDetail(null);
    const fallback = (PREVIEW_MODE ? demoClaimDetails[claim.claimId] : undefined) ?? {
      ...claim,
      checklist: claim.checklist ?? [],
      reviews: [],
      penalty: { sendbackCount: claim.sendbackCount, accruedCp: 0, settled: true, blocksReclaim: false },
      canResubmit: false,
      canCancel: true
    };
    if (isDemo) {
      setDetail(fallback);
      return;
    }
    setDetailLoading(true);
    try {
      const payload = await api.get<ClaimDetail>(`/claims/${claim.claimId}`);
      setDetail(payload);
    } catch (caught) {
      // Real queue data only (no fixtures); say plainly that the full detail did not load.
      setDetail(fallback);
      toast('Could not load the full claim details', { body: errorMessage(caught), tone: 'error', duration: 6000 });
    } finally {
      setDetailLoading(false);
    }
  }, [api, isDemo, toast]);

  const sendBack = useCallback(async (claim: QueueClaim, chips: string[], note: string, absorbPenalty: boolean) => {
    const stepUp = await requestStepUp({
      action: 'claim.sendback',
      entityType: 'claim',
      entityId: claim.claimId,
      summary: `Send “${claim.choreTitle}” back to ${claim.userName}`,
      detail: `${chips.length || 1} reason${chips.length === 1 ? '' : 's'} shared with ${claim.userName}. ${
        claim.sendbackCount + 1 > settings.freeSendbacks
          ? `This is send-back #${claim.sendbackCount + 1}; ${settings.penaltyPct}% recheck penalty applies.`
          : `No penalty — still inside the ${settings.freeSendbacks} free send-back${settings.freeSendbacks === 1 ? '' : 's'}.`
      }`,
      fast: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) {
        await api.post(
          `/claims/${claim.claimId}/sendback`,
          { note, reasonChips: chips, absorbPenalty },
          { stepUp, idempotencyKey: uid() }
        );
      }
      removeClaim(claim.claimId);
      setSendBackFor(null);
      toast(`Sent back to ${claim.userName}`, {
        body: `${chips.join(' · ') || note}${claim.sendbackCount + 1 > settings.freeSendbacks ? ' · penalty applied' : ' · no penalty'}`,
        tone: 'info'
      });
    } catch (caught) {
      toast('Could not send that back', { body: errorMessage(caught), tone: 'error', duration: 6000 });
    }
  }, [api, isDemo, removeClaim, requestStepUp, settings.freeSendbacks, settings.penaltyPct, toast]);

  const cancelClaim = useCallback(async (claim: QueueClaim) => {
    const stepUp = await requestStepUp({
      action: 'claim.cancel',
      entityType: 'claim',
      entityId: claim.claimId,
      summary: `Cancel ${claim.userName}’s claim for “${claim.choreTitle}”`,
      detail: 'The hold is released. Any accrued recheck penalty still applies to the (child, chore, day) ledger.',
      danger: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) {
        await api.post(`/claims/${claim.claimId}/cancel`, { reason: 'cancelled by admin' }, { stepUp, idempotencyKey: uid() });
      }
      removeClaim(claim.claimId);
      setCancelFor(null);
      toast('Claim cancelled', { body: `${claim.userName} · ${claim.choreTitle}`, tone: 'info' });
    } catch (caught) {
      toast('Could not cancel', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, removeClaim, requestStepUp, toast]);

  /* keyboard: A approve · S send back · J/K move · Enter details */
  const filteredRef = useRef(filtered);
  filteredRef.current = filtered;
  const sheetOpen = Boolean(sendBackFor || detailFor || cancelFor);

  useEffect(() => {
    if (sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (target?.isContentEditable) return;
      const list = filteredRef.current;
      if (!list.length) return;
      const current = list[Math.min(focusIndex, list.length - 1)];
      if (event.key === 'j' || event.key === 'J' || event.key === 'ArrowDown') {
        event.preventDefault();
        setFocusIndex((index) => Math.min(list.length - 1, index + 1));
      } else if (event.key === 'k' || event.key === 'K' || event.key === 'ArrowUp') {
        event.preventDefault();
        setFocusIndex((index) => Math.max(0, index - 1));
      } else if ((event.key === 'a' || event.key === 'A') && current && !isBlocked(current)) {
        event.preventDefault();
        void approve(current);
      } else if ((event.key === 's' || event.key === 'S') && current) {
        event.preventDefault();
        setSendBackFor(current);
      } else if (event.key === 'Enter' && current) {
        event.preventDefault();
        void openDetail(current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [approve, focusIndex, isBlocked, openDetail, sheetOpen]);

  return (
    <div class="wc-page">
      <div class="wc-pagehead">
        <div class="wc-pagehead__text">
          <div class="wc-pagehead__eyebrow">
            <span class="wc-live"><i />Live queue</span>
            <span class="wc-pagehead__sep">·</span>
            <span>{role === 'coadmin' ? 'Shared with Joseph' : 'Shared with Kimberly'}</span>
          </div>
          <h1 class="wc-h1">Review</h1>
          <p class="wc-pagehead__sub">
            {filtered.length
              ? `${filtered.length} waiting · ${totalHeld} points held. Oldest first.`
              : 'Nothing waiting for a decision.'}
          </p>
        </div>
        <div class="wc-pagehead__stats">
          <div class="wc-mini">
            <span class="wc-mini__value wc-num">{filtered.length}</span>
            <span class="wc-mini__label">waiting</span>
          </div>
          <div class="wc-mini">
            <span class="wc-mini__value wc-num">{totalHeld}</span>
            <span class="wc-mini__label">pts held</span>
          </div>
          <div class="wc-mini">
            <span class="wc-mini__value wc-num">{ownCount}</span>
            <span class="wc-mini__label">yours</span>
          </div>
        </div>
      </div>

      <div class="wc-note wc-note--guard">
        <span class="wc-note__icon"><ShieldCheck size={17} /></span>
        <div>
          <strong>No self-approval, on purpose.</strong>
          <p>
            {user.displayName} cannot approve their own claims. Joseph’s claims route to Kimberly and hers route to Joseph —
            both admins clear all three kids. Every decision is logged with who approved what.
          </p>
        </div>
      </div>

      {isDemo ? (
        <div class="wc-note wc-note--preview">
          <span class="wc-note__icon"><Sparkles size={16} /></span>
          <p>
            <strong>Preview data.</strong> The review queue API is not answering, so this is the sample household. Decisions are
            simulated locally and nothing is written.
          </p>
        </div>
      ) : null}

      <div class="wc-toolbar">
        <div class="wc-filters" role="group" aria-label="Filter by child">
          <Chip selected={kidFilter === 'all'} onClick={() => setKidFilter('all')}>
            All <span class="wc-chip__count wc-num">{claims.length}</span>
          </Chip>
          {claimants.map((claimant) => (
            <Chip
              key={claimant.id}
              selected={kidFilter === claimant.id}
              onClick={() => setKidFilter(claimant.id)}
            >
              <span class="wc-chip__dot" style={{ background: claimant.color }} />
              {claimant.name.split(' ')[0]}
              <span class="wc-chip__count wc-num">{claimant.count}</span>
            </Chip>
          ))}
        </div>
        <div class="wc-toolbar__right">
          <SearchInput value={localQuery} onInput={setLocalQuery} placeholder="Chore, room, kid" />
          <Btn
            size="sm"
            variant="secondary"
            icon={<ArrowDownUp size={14} />}
            onClick={() => setSort((current) => (current === 'oldest' ? 'newest' : 'oldest'))}
            title="Change sort order"
          >
            {sort === 'oldest' ? 'Oldest' : 'Newest'}
          </Btn>
        </div>
      </div>

      {error ? (
        <div class="wc-note wc-note--error">
          <AlertTriangle size={16} />
          <p>{error}</p>
          <Btn size="sm" onClick={reload}>Retry</Btn>
        </div>
      ) : null}

      {loading && !claims.length ? (
        <div class="wc-stack">
          {[0, 1, 2].map((index) => <div class="wc-skeleton wc-skeleton--claim" key={index} />)}
        </div>
      ) : null}

      {!loading && !filtered.length ? (
        <EmptyState
          emoji="✓"
          title={claims.length ? 'No claims match that filter' : 'All clear'}
          body={
            claims.length
              ? 'Try All, or clear the search.'
              : 'Nothing is waiting for a decision. Approvals land on the kid’s device within two seconds.'
          }
          action={claims.length ? <Btn onClick={() => { setKidFilter('all'); setLocalQuery(''); }}>Clear filters</Btn> : <Btn onClick={reload} icon={<Undo2 size={15} />}>Refresh</Btn>}
        />
      ) : null}

      {!isDemo ? <PenaltiesCard /> : null}

      <div class="wc-claimlist">
        {filtered.map((claim, index) => {
          const blocked = isBlocked(claim);
          const nextSendBack = claim.sendbackCount + 1;
          const penaltyActive = nextSendBack > settings.freeSendbacks;
          return (
            <article
              class={cls('wc-claim', blocked && 'is-blocked', index === focusIndex && 'is-focused')}
              key={claim.claimId}
              tabIndex={0}
              onFocus={() => setFocusIndex(index)}
              onClick={() => setFocusIndex(index)}
            >
              <div class="wc-claim__who">
                <Avatar name={claim.userName} color={claim.accentColor} size={36} />
                <div class="wc-claim__whotext">
                  <span class="wc-claim__name">{claim.userName}</span>
                  <span class="wc-claim__meta">
                    {claim.userRole && claim.userRole !== 'member' ? (
                      <Badge tone="ink">adult</Badge>
                    ) : null}
                    <Clock size={12} aria-hidden="true" /> submitted {waited(claim.waitingMinutes)} ago
                  </span>
                </div>
                <span class="wc-claim__wait">
                  <strong class="wc-num">{waited(claim.waitingMinutes)}</strong>
                  <span>waiting</span>
                </span>
              </div>

              <div class="wc-claim__main">
                <div class="wc-claim__emoji" aria-hidden="true">{claim.emoji}</div>
                <div class="wc-claim__titlewrap">
                  <h3 class="wc-claim__title">{claim.choreTitle}</h3>
                  <p class="wc-claim__room">
                    {claim.roomName ?? claim.roomTag}
                    {claim.deepCleanClaimed ? ' · deep clean claimed' : ''}
                  </p>
                </div>
                <div class="wc-claim__points">
                  <strong class="wc-num">+{claim.pointsTotal}</strong>
                  <span>pts held</span>
                </div>
              </div>

              <div class="wc-claim__flags">
                {claim.deepCleanClaimed ? (
                  <Badge tone="violet" icon={<Sparkles size={12} />}>
                    Deep clean{claim.pointsDeepClean ? ` +${claim.pointsDeepClean}` : ''}
                  </Badge>
                ) : null}
                {claim.sendbackCount > 0 ? (
                  <Badge tone={penaltyActive ? 'amber' : 'neutral'}>
                    {claim.sendbackCount} send-back{claim.sendbackCount === 1 ? '' : 's'}
                    {penaltyActive ? ` · ${settings.penaltyPct}% recheck applied` : ' · no penalty yet'}
                  </Badge>
                ) : (
                  <Badge tone="neutral">First submission</Badge>
                )}
                {claim.duplicateOf ? (
                  <Badge tone="red" icon={<Users size={12} />}>Another kid already has this chore</Badge>
                ) : null}
                {claim.sendbackCount >= settings.maxSendbacks ? (
                  <Badge tone="red">at the send-back limit</Badge>
                ) : null}
                <button type="button" class="wc-linkbtn" onClick={() => void openDetail(claim)}>
                  <Eye size={13} /> Details
                </button>
              </div>

              {claim.deepCleanClaimed && claim.pointsDeepClean ? (
                <label class="wc-claim__deepok" style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', fontSize: '15px' }}>
                  <input
                    type="checkbox"
                    checked={deepOk[claim.claimId] === true}
                    onChange={(e) => {
                      const on = (e.target as HTMLInputElement).checked;
                      setDeepOk((cur) => ({ ...cur, [claim.claimId]: on }));
                    }}
                    style={{ width: '22px', height: '22px' }}
                  />
                  <span>I checked the deep clean (+{claim.pointsDeepClean})</span>
                </label>
              ) : null}

              {blocked ? (
                <div class="wc-claim__blocked">
                  <Lock size={14} aria-hidden="true" />
                  <span>
                    Your own claim. {role === 'admin' ? 'Kimberly' : 'Joseph'} reviews this one — the queue will keep it here until they do.
                  </span>
                </div>
              ) : null}

              <div class="wc-claim__actions">
                <Btn
                  variant={blocked ? 'secondary' : 'mint'}
                  size="lg"
                  block
                  icon={busyId === claim.claimId ? undefined : <Check size={18} />}
                  loading={busyId === claim.claimId}
                  disabled={blocked}
                  onClick={() => void approve(claim)}
                  title={blocked ? 'You cannot approve your own claim' : 'Approve and release the points'}
                >
                  {blocked ? 'Blocked · self-approval' : `Approve · +${approvePoints(claim, deepOk)}`}
                </Btn>
                {blocked ? null : <p class="wc-stepup-hint">You'll confirm with your PIN</p>}
                <div class="wc-claim__secondary">
                  <Btn variant="secondary" size="md" icon={<Undo2 size={16} />} disabled={blocked} onClick={() => setSendBackFor(claim)}>
                    Send back
                  </Btn>
                  <Btn variant="ghost" size="md" icon={<ChevronRight size={16} />} onClick={() => void openDetail(claim)}>
                    Inspect
                  </Btn>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {filtered.length ? (
        <p class="wc-keyhint">
          <kbd>A</kbd> approve · <kbd>S</kbd> send back · <kbd>J</kbd>/<kbd>K</kbd> move · <kbd>Enter</kbd> inspect
        </p>
      ) : null}

      {sendBackFor ? (
        <SendBackSheet
          claim={sendBackFor}
          settings={settings}
          onClose={() => setSendBackFor(null)}
          onSubmit={(chips, note, absorb) => void sendBack(sendBackFor, chips, note, absorb)}
          onCancelClaim={() => {
            setSendBackFor(null);
            setCancelFor(sendBackFor);
          }}
        />
      ) : null}

      <ClaimDetailSheet
        claim={detailFor}
        detail={detail}
        loading={detailLoading}
        settings={settings}
        onClose={() => { setDetailFor(null); setDetail(null); }}
        onApprove={(claim) => { setDetailFor(null); void approve(claim); }}
        onSendBack={(claim) => { setDetailFor(null); setSendBackFor(claim); }}
      />

      <Sheet
        open={Boolean(cancelFor)}
        onClose={() => setCancelFor(null)}
        title="Cancel this claim?"
        subtitle={cancelFor ? `${cancelFor.userName} · ${cancelFor.choreTitle}` : undefined}
        width={430}
        side="center"
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setCancelFor(null)}>Keep it</Btn>
            <Btn variant="danger" onClick={() => cancelFor && void cancelClaim(cancelFor)}>Cancel claim</Btn>
          </div>
        }
      >
        <p class="wc-prose">
          The held points are released. If a recheck penalty has accrued on this child + chore + day, it stays on the ledger and
          blocks re-claiming until it is settled or absorbed.
        </p>
      </Sheet>
    </div>
  );
}

/* ------------------------------------------------------------- send-back sheet */

function SendBackSheet({
  claim,
  settings,
  onClose,
  onSubmit,
  onCancelClaim
}: {
  claim: QueueClaim;
  settings: { freeSendbacks: number; maxSendbacks: number; penaltyPct: number };
  onClose: () => void;
  onSubmit: (chips: string[], note: string, absorbPenalty: boolean) => void;
  onCancelClaim: () => void;
}) {
  const [chips, setChips] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [absorb, setAbsorb] = useState(false);

  const next = claim.sendbackCount + 1;
  const isFree = next <= settings.freeSendbacks;
  const overLimit = next > settings.maxSendbacks;
  const penalty = Math.round((claim.pointsTotal * settings.penaltyPct) / 100);
  const canSubmit = (chips.length > 0 || note.trim().length > 0) && !overLimit;

  const toggle = (chip: string) => {
    setChips((current) => (current.includes(chip) ? current.filter((item) => item !== chip) : [...current, chip]));
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`Send back · ${claim.choreTitle}`}
      subtitle={`${claim.userName} gets the reasons and can fix it. This is send-back #${next}.`}
      width={520}
      footer={
        overLimit ? (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={onClose}>Close</Btn>
            <Btn variant="danger" onClick={onCancelClaim}>Cancel this claim</Btn>
          </div>
        ) : (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
            <Btn variant="ink" disabled={!canSubmit} onClick={() => onSubmit(chips, note.trim(), absorb)}>
              Send back
            </Btn>
          </div>
        )
      }
    >
      {overLimit ? (
        <div class="wc-note wc-note--error">
          <AlertTriangle size={16} />
          <p>
            This claim has hit {settings.maxSendbacks} send-backs. That is the point where the app stops asking the kid to try
            again — approve it or cancel it, and talk to {claim.userName} directly.
          </p>
        </div>
      ) : null}

      <SectionLabel>What was missed? <span class="wc-muted">tap all that apply</span></SectionLabel>
      <div class="wc-chipgrid">
        {SEND_BACK_CHIPS.map((chip) => (
          <Chip key={chip} selected={chips.includes(chip)} onClick={() => toggle(chip)} tone="amber">
            {chip}
          </Chip>
        ))}
      </div>

      <Field label="Add a note" hint="Optional — one clear sentence beats a paragraph.">
        <TextArea
          value={note}
          onInput={setNote}
          rows={2}
          maxLength={180}
          placeholder="Check under the couch cushions, the crumbs are still there."
        />
      </Field>

      <div class={cls('wc-penalty', isFree ? 'is-free' : 'is-charged')}>
        <div class="wc-penalty__head">
          <strong>
            {isFree ? `Free send-back #${next} of ${settings.freeSendbacks}` : `Send-back #${next} · ${settings.penaltyPct}% recheck`}
          </strong>
          {isFree ? <Badge tone="mint">no penalty</Badge> : <Badge tone="amber">−{penalty} pts</Badge>}
        </div>
        <p>
          {isFree
            ? `The first ${settings.freeSendbacks} send-backs are free. ${
                next === settings.freeSendbacks
                  ? `The next one would deduct ${penalty} pts (${settings.penaltyPct}% of ${claim.pointsTotal}).`
                  : 'Nothing is deducted from the held points.'
              }`
            : `${penalty} points (${settings.penaltyPct}% of ${claim.pointsTotal}) are deducted from the held total. The penalty is keyed to this child + chore + day, so cancelling and re-claiming will not reset it.`}
        </p>
      </div>

      <label class="wc-checkline">
        <input
          type="checkbox"
          checked={absorb}
          onChange={(event) => setAbsorb((event.target as HTMLInputElement).checked)}
        />
        <span>
          <strong>Absorb the penalty myself.</strong>
          <small>Use when the miss was our fault (bad instructions, wrong checklist). Logged as an admin waiver.</small>
        </span>
      </label>

      <p class="wc-fineprint">
        The kid sees these exact chips and the note. No red screen, no “failed” language — the claim just comes back with
        “Fix it &amp; resubmit”.
      </p>
    </Sheet>
  );
}

/* ------------------------------------------------------------ claim detail sheet */

function ClaimDetailSheet({
  claim,
  detail,
  loading,
  settings,
  onClose,
  onApprove,
  onSendBack
}: {
  claim: QueueClaim | null;
  detail: ClaimDetail | null;
  loading: boolean;
  settings: { penaltyPct: number };
  onClose: () => void;
  onApprove: (claim: QueueClaim) => void;
  onSendBack: (claim: QueueClaim) => void;
}) {
  if (!claim) return null;
  const full = detail ?? { ...claim, checklist: claim.checklist ?? [], reviews: [], penalty: null };
  return (
    <Sheet
      open
      onClose={onClose}
      title={claim.choreTitle}
      subtitle={`${claim.userName} · ${claim.roomName ?? claim.roomTag} · submitted ${waitLabel(claim.waitingMinutes)} ago`}
      width={560}
      footer={
        <>
          <div class="wc-sheet__actions">
            <Btn variant="secondary" onClick={() => onSendBack(claim)}>Send back</Btn>
            <Btn variant="mint" onClick={() => onApprove(claim)}>Approve · +{claim.pointsTotal}</Btn>
          </div>
          <p class="wc-stepup-hint">You'll confirm with your PIN</p>
        </>
      }
    >
      {loading ? <div class="wc-inline-loading"><Spinner /> Loading the claim…</div> : null}

      <KeyValue
        rows={[
          { key: 'Held points', value: <span class="wc-num">{claim.pointsTotal} pts</span> },
          { key: 'Base / deep clean', value: <span class="wc-num">{claim.pointsBase ?? '—'} + {claim.pointsDeepClean ?? 0}</span> },
          { key: 'Send-backs', value: <span class="wc-num">{full.penalty?.sendbackCount ?? claim.sendbackCount}</span> },
          { key: 'Room', value: claim.roomName ?? claim.roomTag },
          { key: 'Claim id', value: <span class="wc-mono wc-small">{claim.claimId}</span> }
        ]}
        dense
      />

      <SectionLabel right={<span class="wc-muted wc-small">what the kid ticked</span>}>Checklist</SectionLabel>
      <ul class="wc-checklist">
        {(full.checklist ?? []).map((line) => (
          <li key={line.id} class={line.acknowledged ? 'is-done' : 'is-open'}>
            <span class="wc-checklist__box">{line.acknowledged ? <Check size={13} /> : null}</span>
            <span>{line.text}</span>
          </li>
        ))}
        {full.checklist?.length ? null : <li class="is-open">No checklist snapshot on this claim.</li>}
      </ul>

      {full.penalty && full.penalty.accruedCp > 0 ? (
        <div class="wc-note wc-note--warn">
          <AlertTriangle size={15} />
          <p>
            {full.penalty.accruedCp} pts accrued in recheck penalties ({settings.penaltyPct}% rule){' '}
            {full.penalty.settled ? 'and settled.' : '— not settled yet, so re-claiming is blocked.'}
          </p>
        </div>
      ) : null}

      <SectionLabel>History</SectionLabel>
      {full.reviews?.length ? (
        <ol class="wc-timeline">
          {full.reviews.map((review, index) => (
            <li key={`${review.createdAt}_${index}`} class={`wc-timeline__item is-${review.decision}`}>
              <span class="wc-timeline__dot" />
              <div>
                <p class="wc-timeline__title">
                  {review.decision === 'approved' ? 'Approved' : review.decision === 'sent_back' ? 'Sent back' : 'Cancelled'}
                  <span class="wc-muted"> · {review.reviewer}</span>
                </p>
                {review.reasonChips.length ? (
                  <div class="wc-timeline__chips">
                    {review.reasonChips.map((chip) => <Badge key={chip} tone="neutral">{chip}</Badge>)}
                  </div>
                ) : null}
                {review.note ? <p class="wc-timeline__note">{review.note}</p> : null}
                <p class="wc-timeline__time">{new Date(review.createdAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p class="wc-muted wc-small">First submission — no review history yet.</p>
      )}

      <div class="wc-inspect-foot">
        <Users size={14} />
        <span>Both admins see this claim. The first decision wins; the other queue drops it in real time.</span>
      </div>
    </Sheet>
  );
}
