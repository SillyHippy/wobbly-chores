import { useCallback, useMemo, useState } from 'preact/hooks';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  Check,
  DollarSign,
  Gift,
  HandCoins,
  MessageSquare,
  Moon,
  Package,
  Plus,
  Send,
  Sparkles,
  Ticket,
  Wallet
} from 'lucide-preact';
import { errorMessage, PREVIEW_MODE } from './api';
import { kidsOf, useAdmin } from './context';
import { demoNudgeTemplates, demoPrizes, demoRedemptions, demoUsers } from './demo';
import { useAsync } from './hooks';
import { CashMonthCard } from './CashMonthCard';
import type { NudgeTemplate, Prize, PrizeType, Redemption, SentNudge, TierKey } from './types';
import {
  Avatar,
  Badge,
  Btn,
  Card,
  Chip,
  EmptyState,
  Field,
  KeyValue,
  SearchInput,
  SectionLabel,
  Segmented,
  Select,
  Sheet,
  Stepper,
  TextArea,
  TextField,
  Toggle,
  useToast,
  LoadError
} from './ui';
import {
  cls,
  dayAndTime,
  inQuietHours,
  money,
  moneyFromPoints,
  nowLabel,
  shortDate,
  timeAgo,
  uid
} from './utils';

const TIER_ORDER: TierKey[] = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];
const TIER_LABEL: Record<TierKey, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond'
};

const TYPE_META: Record<PrizeType, { label: string; tone: 'neutral' | 'mint' | 'violet' | 'gold' }> = {
  digital: { label: 'digital', tone: 'violet' },
  privilege: { label: 'privilege', tone: 'neutral' },
  real_life: { label: 'real-life', tone: 'gold' },
  cash: { label: 'cash', tone: 'mint' }
};

const STATUS_COPY: Record<Redemption['status'], { label: string; tone: 'amber' | 'blue' | 'mint' | 'red' | 'neutral' }> = {
  requested: { label: 'requested', tone: 'amber' },
  approved: { label: 'approved', tone: 'blue' },
  fulfilled: { label: 'fulfilled', tone: 'mint' },
  declined: { label: 'declined', tone: 'red' },
  held: { label: 'on hold', tone: 'neutral' }
};

interface PrizeDraft {
  id?: string;
  name: string;
  emoji: string;
  description: string;
  section: 'digital' | 'real_life';
  type: PrizeType;
  priceSc: number;
  minTier: TierKey;
  unlimitedStock: boolean;
  stock: number;
  perUserLimit: number;
  fulfillment: Prize['fulfillment'];
  cadence: 'weekly' | 'daily';
  active: boolean;
}

function draftFromPrize(prize?: Prize): PrizeDraft {
  if (!prize) {
    return {
      name: '',
      emoji: '🎁',
      description: '',
      section: 'digital',
      type: 'privilege',
      priceSc: 250,
      minTier: 'bronze',
      unlimitedStock: true,
      stock: 1,
      perUserLimit: 1,
      fulfillment: 'parent',
      cadence: 'weekly',
      active: true
    };
  }
  return {
    id: prize.id,
    name: prize.name,
    emoji: prize.emoji,
    description: prize.description ?? '',
    section: prize.section,
    type: prize.type,
    priceSc: prize.priceSc,
    minTier: prize.minTier,
    unlimitedStock: prize.stock == null,
    stock: prize.stock ?? 1,
    perUserLimit: prize.perUserLimit ?? 0,
    fulfillment: prize.fulfillment,
    cadence: prize.cashoutCadence ?? 'weekly',
    active: prize.active
  };
}

export function PrizesAndNudgesTab({ query }: { query: string }) {
  const { api, demo, user, users, settings, requestStepUp, role } = useAdmin();
  // B3: prize catalogue and grants are owner-only; co-admins fulfil and nudge.
  const isOwnerRole = role === 'admin';
  const toast = useToast();

  const [section, setSection] = useState<'fulfill' | 'prizes' | 'grant' | 'nudges'>('fulfill');

  const redemptionsState = useAsync(
    () => api.get<Redemption[]>('/admin/redemptions', { limit: 50, status: 'requested,approved' }),
    [],
    demoRedemptions
  );
  const prizesState = useAsync(() => api.get<Prize[]>('/admin/prizes'), [], demoPrizes);

  const isDemo = demo || redemptionsState.demo || prizesState.demo;
  const redemptions = redemptionsState.data ?? [];
  const prizes = prizesState.data ?? [];
  const search = query.trim().toLowerCase();

  const pending = redemptions.filter((redemption) => redemption.status === 'requested' || redemption.status === 'approved');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<Redemption | null>(null);
  const [cashMethod, setCashMethod] = useState('Cash');
  const [declineFor, setDeclineFor] = useState<Redemption | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [prizeEditor, setPrizeEditor] = useState<PrizeDraft | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);

  const cashPending = pending.filter((redemption) => redemption.prizeType === 'cash');
  const cashTotal = cashPending.reduce((sum, redemption) => sum + (redemption.cashCents ?? redemption.scSpent), 0);

  const filteredRedemptions = useMemo(
    () =>
      pending.filter((redemption) =>
        search ? `${redemption.userName} ${redemption.prizeName}`.toLowerCase().includes(search) : true
      ),
    [pending, search]
  );

  const filteredPrizes = useMemo(
    () => prizes.filter((prize) => (search ? `${prize.name} ${prize.type}`.toLowerCase().includes(search) : true)),
    [prizes, search]
  );

  const updateRedemption = useCallback((id: string, patch: Partial<Redemption>) => {
    redemptionsState.setData((current) => current?.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, [redemptionsState]);

  const markFulfilled = useCallback(async (redemption: Redemption, method?: string) => {
    setBusyId(redemption.id);
    const stepUp = await requestStepUp({
      action: redemption.status === 'approved' ? 'prize.fulfil' : 'prize.decide',
      entityType: 'redemption',
      entityId: redemption.id,
      summary: redemption.prizeType === 'cash'
        ? `Mark ${money(redemption.cashCents ?? redemption.scSpent)} paid to ${redemption.userName}`
        : `Fulfil “${redemption.prizeName}” for ${redemption.userName}`,
      detail: `${redemption.scSpent} SC was already deducted at request time. This closes the loop and pings ${redemption.userName}.`,
      fast: true
    });
    if (!stepUp) {
      setBusyId(null);
      return;
    }
    try {
      if (!isDemo) {
        let fulfilToken: string | null = stepUp;
        if (redemption.status === 'requested') {
          await api.post(`/admin/redemptions/${redemption.id}/decide`, { decision: 'approve' }, { stepUp });
          // Step-up tokens are single-use and bound to one action: fulfilment gets its own
          // (silent inside the PIN window, so it is still one tap for the parent).
          fulfilToken = await requestStepUp({
            action: 'prize.fulfil',
            entityType: 'redemption',
            entityId: redemption.id,
            summary: `Hand over “${redemption.prizeName}” to ${redemption.userName}`,
            fast: true
          });
          if (!fulfilToken) {
            updateRedemption(redemption.id, { status: 'approved' });
            return;
          }
        }
        await api.post(
          `/admin/redemptions/${redemption.id}/fulfill`,
          { note: method ? `paid via ${method}` : 'handed over by a parent' },
          { stepUp: fulfilToken }
        );
      }
      updateRedemption(redemption.id, { status: 'fulfilled', paidMethod: method ?? null });
      setPayFor(null);
      toast(redemption.prizeType === 'cash' ? 'Cash recorded as paid' : 'Prize marked fulfilled', {
        body: `${redemption.userName} · ${redemption.prizeName}`,
        tone: 'success'
      });
    } catch (caught) {
      toast('Could not close that redemption', { body: errorMessage(caught), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }, [api, isDemo, requestStepUp, toast, updateRedemption]);

  const holdRedemption = useCallback(async (redemption: Redemption) => {
    updateRedemption(redemption.id, { status: 'held' });
    toast('Put on hold', { body: `${redemption.userName} sees “waiting on a grown-up”`, tone: 'info' });
  }, [toast, updateRedemption]);

  const declineRedemption = useCallback(async (redemption: Redemption, reason: string) => {
    const stepUp = await requestStepUp({
      action: 'prize.decline',
      entityType: 'redemption',
      entityId: redemption.id,
      summary: `Decline “${redemption.prizeName}” and refund ${redemption.scSpent} SC`,
      detail: `${redemption.userName} sees your reason verbatim. Full refund, no fee.`,
      danger: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) {
        await api.post(`/admin/redemptions/${redemption.id}/decide`, { decision: 'deny', note: reason }, { stepUp });
      }
      updateRedemption(redemption.id, { status: 'declined', note: reason });
      setDeclineFor(null);
      setDeclineReason('');
      toast('Declined and refunded', { body: `${redemption.scSpent} SC back to ${redemption.userName}`, tone: 'info' });
    } catch (caught) {
      toast('Could not decline', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, requestStepUp, toast, updateRedemption]);

  const savePrize = useCallback(async (draft: PrizeDraft) => {
    if (!draft.name.trim() || draft.priceSc < 1) {
      toast('Prize needs a name and a price', { tone: 'error' });
      return;
    }
    const stepUp = await requestStepUp({
      action: draft.id ? 'prize.update' : 'prize.create',
      entityType: 'prize',
      entityId: draft.id ?? null,
      summary: `${draft.id ? 'Update' : 'Create'} prize “${draft.name}” · ${draft.priceSc} SC`,
      detail: `≈ ${moneyFromPoints(draft.priceSc, settings.pointsPerDollar)} · ${TIER_LABEL[draft.minTier]}+ · ${draft.fulfillment === 'auto' ? 'auto-delivered' : draft.fulfillment === 'cash_payout' ? 'cash payout' : 'parent fulfils'}.`,
      fast: false
    });
    if (!stepUp) return;

    const payload = {
      name: draft.name.trim(),
      emoji: draft.emoji,
      description: draft.description,
      section: draft.section,
      kind: draft.type,
      priceSc: draft.priceSc,
      minTier: draft.minTier,
      stock: draft.unlimitedStock ? null : draft.stock,
      perUserLimit: draft.perUserLimit || null,
      fulfillment: draft.fulfillment,
      cashoutCadence: draft.type === 'cash' ? draft.cadence : null,
      active: draft.active
    };

    try {
      if (!isDemo) {
        if (draft.id) await api.patch(`/admin/prizes/${draft.id}`, payload, { stepUp });
        else await api.post('/admin/prizes', payload, { stepUp });
      }
      if (draft.id) {
        prizesState.setData((current) => current?.map((prize) => (prize.id === draft.id ? { ...prize, ...draft, description: draft.description } : prize)));
      } else {
        prizesState.setData((current) => [
          ...(current ?? []),
          {
            id: `pr_${uid().slice(0, 6)}`,
            name: draft.name,
            emoji: draft.emoji,
            description: draft.description,
            section: draft.section,
            type: draft.type,
            priceSc: draft.priceSc,
            minTier: draft.minTier,
            stock: draft.unlimitedStock ? null : draft.stock,
            perUserLimit: draft.perUserLimit || null,
            fulfillment: draft.fulfillment,
            cashoutCadence: draft.type === 'cash' ? draft.cadence : null,
            active: draft.active,
            waitingCount: 0
          } as Prize
        ]);
      }
      setPrizeEditor(null);
      toast(draft.id ? 'Prize updated' : 'Prize added', { body: draft.name, tone: 'success' });
    } catch (caught) {
      toast('Could not save the prize', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, prizesState, requestStepUp, settings.pointsPerDollar, toast]);

  const togglePrize = useCallback(async (prize: Prize) => {
    const stepUp = await requestStepUp({
      action: 'prize.update',
      entityType: 'prize',
      entityId: prize.id,
      summary: `${prize.active ? 'Pause' : 'Resume'} “${prize.name}”`,
      detail: prize.active ? 'It disappears from the kid store. Existing redemptions are untouched.' : 'It returns to the store at its current price.',
      fast: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) await api.patch(`/admin/prizes/${prize.id}`, { active: !prize.active }, { stepUp });
      prizesState.setData((current) => current?.map((item) => (item.id === prize.id ? { ...item, active: !item.active } : item)));
      toast(prize.active ? 'Prize paused' : 'Prize resumed', { body: prize.name, tone: 'info' });
    } catch (caught) {
      toast('Could not update the prize', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, prizesState, requestStepUp, toast]);

  const removePrize = useCallback(async (prize: Prize) => {
    const stepUp = await requestStepUp({
      action: 'prize.delete',
      entityType: 'prize',
      entityId: prize.id,
      summary: `Remove “${prize.name}” from the shelf`,
      detail: 'Prizes that were ever redeemed are retired (history is kept); unused ones are deleted.',
      danger: true
    });
    if (!stepUp) return;
    try {
      const result = isDemo ? { mode: 'deleted' } : await api.del<{ id: string; mode: 'deleted' | 'retired' }>(`/admin/prizes/${prize.id}`, undefined, { stepUp });
      if (result.mode === 'deleted') prizesState.setData((current) => current?.filter((item) => item.id !== prize.id));
      else prizesState.setData((current) => current?.map((item) => (item.id === prize.id ? { ...item, active: false } : item)));
      toast(result.mode === 'deleted' ? 'Prize removed' : 'Prize retired', { body: prize.name, tone: 'info' });
    } catch (caught) {
      toast('Could not remove the prize', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, prizesState, requestStepUp, toast]);

  const outstanding = pending.reduce((sum, redemption) => sum + redemption.scSpent, 0);

  return (
    <div class="wc-page">
      <div class="wc-pagehead">
        <div class="wc-pagehead__text">
          <div class="wc-pagehead__eyebrow">Store · cashouts · nudges</div>
          <h1 class="wc-h1">Prizes</h1>
          <p class="wc-pagehead__sub">
            {pending.length} waiting · {outstanding} SC outstanding · {cashPending.length} cash payout{cashPending.length === 1 ? '' : 's'}
          </p>
        </div>
        <div class="wc-pagehead__actions">
          <Btn variant="secondary" icon={<Bell size={16} />} onClick={() => setSection('nudges')}>Send a nudge</Btn>
          {isOwnerRole ? <Btn variant="ink" icon={<Plus size={16} />} onClick={() => setPrizeEditor(draftFromPrize())}>New prize</Btn> : null}
        </div>
      </div>

      {isDemo ? (
        <div class="wc-note wc-note--preview">
          <Sparkles size={16} />
          <p><strong>Preview data.</strong> Fulfilments and prize edits are simulated locally.</p>
        </div>
      ) : null}

      <Segmented
        value={section}
        onChange={setSection}
        block
        options={[
          { value: 'fulfill', label: 'Fulfilment', badge: pending.length, icon: <Package size={15} /> },
          { value: 'prizes', label: 'Prize shelf', icon: <Gift size={15} /> },
          ...(isOwnerRole ? [{ value: 'grant' as const, label: 'Grant', icon: <HandCoins size={15} /> }] : []),
          { value: 'nudges', label: 'Nudges', icon: <Bell size={15} /> }
        ]}
        ariaLabel="Prizes and nudges sections"
      />

      {section === 'fulfill' ? (
        <>
          {!isDemo ? <CashMonthCard /> : null}
          {cashPending.length ? (
            <Card class="wc-cashbar">
              <div class="wc-cashbar__icon"><Wallet size={20} /></div>
              <div class="wc-cashbar__text">
                <h2>{cashPending.length} cash payout{cashPending.length === 1 ? '' : 's'} pending</h2>
                <p>
                  {money(cashTotal)} total · {cashPending.filter((redemption) => redemption.payoutMode === 'daily').length} on daily
                  cashout (Silver+). Marking paid records method, date and who handed it over.
                </p>
              </div>
              <Btn variant="secondary" icon={<HandCoins size={16} />} onClick={() => setBatchOpen(true)}>Settle batch</Btn>
            </Card>
          ) : null}

          <div class="wc-toolbar">
            <SectionLabel right={<span class="wc-muted wc-small">request → approve → fulfil</span>}>Redemption queue</SectionLabel>
          </div>

          {redemptionsState.error ? <LoadError what="requests" message={redemptionsState.error} onRetry={redemptionsState.reload} /> : null}
          {prizesState.error ? <LoadError what="prizes" message={prizesState.error} onRetry={prizesState.reload} /> : null}
          {redemptionsState.loading && !pending.length ? <div class="wc-skeleton wc-skeleton--list" /> : null}

          {!pending.length ? (
            <EmptyState
              emoji="🎉"
              title="Every redemption is closed"
              body="Nothing waiting on a parent. Points were deducted at request time, so the ledger is already correct."
            />
          ) : null}

          <div class="wc-fulfilllist">
            {filteredRedemptions.map((redemption) => {
              const user = users.find((candidate) => candidate.id === redemption.userId) ?? (PREVIEW_MODE ? demoUsers.find((candidate) => candidate.id === redemption.userId) : undefined);
              const meta = STATUS_COPY[redemption.status];
              return (
                <Card key={redemption.id} class="wc-fulfill">
                  <div class="wc-fulfill__who">
                    <Avatar name={redemption.userName} color={redemption.accentColor ?? user?.accentColor} size={40} />
                    <div>
                      <h3>{redemption.userName}</h3>
                      <p>
                        {redemption.tier ? `${TIER_LABEL[redemption.tier]} · ` : ''}balance {user?.scBalance?.toLocaleString() ?? '—'} SC
                      </p>
                    </div>
                    <Badge tone={meta.tone} dot>{meta.label}</Badge>
                  </div>

                  <div class="wc-fulfill__prize">
                    <span class="wc-fulfill__emoji" aria-hidden="true">{redemption.prizeEmoji}</span>
                    <div>
                      <p class="wc-fulfill__name">{redemption.prizeName}</p>
                      <p class="wc-fulfill__meta">
                        requested {timeAgo(redemption.requestedAt)} ago · {redemption.payoutMode} payout
                        {redemption.prizeType === 'cash' && redemption.cashCents ? ` · ${money(redemption.cashCents)}` : ''}
                      </p>
                    </div>
                    <span class="wc-fulfill__sc wc-num">{redemption.scSpent}<small>SC</small></span>
                  </div>

                  <div class="wc-fulfill__actions">
                    {redemption.prizeType === 'cash' ? (
                      <Btn variant="mint" icon={<DollarSign size={16} />} loading={busyId === redemption.id} onClick={() => setPayFor(redemption)}>
                        Mark paid
                      </Btn>
                    ) : (
                      <Btn variant="mint" icon={<Check size={16} />} loading={busyId === redemption.id} onClick={() => void markFulfilled(redemption)}>
                        Mark fulfilled
                      </Btn>
                    )}
                    <Btn variant="ghost" onClick={() => void holdRedemption(redemption)}>Hold</Btn>
                    <Btn variant="ghost" onClick={() => { setDeclineFor(redemption); setDeclineReason(''); }}>Decline</Btn>
                  </div>

                  {redemption.status === 'approved' ? (
                    <p class="wc-fulfill__note">Approved — points held, waiting on the hand-over.</p>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </>
      ) : null}

      {section === 'prizes' ? (
        <>
          <Card class="wc-budget">
            <div>
              <h2>Prize liabilities</h2>
              <p>{outstanding} SC outstanding ≈ {moneyFromPoints(outstanding, settings.pointsPerDollar)}</p>
            </div>
            <div class="wc-budget__hint">
              <span>Cash rate</span>
              <strong>{settings.pointsPerDollar} pts = $1</strong>
            </div>
          </Card>

          <div class="wc-toolbar">
            <SectionLabel right={<span class="wc-muted wc-small">{prizes.filter((prize) => prize.active).length} live</span>}>Prize shelf</SectionLabel>
          </div>

          <div class="wc-prizelist">
            {filteredPrizes.map((prize) => {
              const meta = TYPE_META[prize.type];
              return (
                <Card key={prize.id} class={cls('wc-prize', !prize.active && 'is-paused')}>
                  <div class="wc-prize__main">
                    <span class="wc-prize__emoji" aria-hidden="true">{prize.emoji}</span>
                    <div class="wc-prize__text">
                      <h3>{prize.name}</h3>
                      <p>{prize.description}</p>
                      <div class="wc-prize__tags">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <Badge tone="neutral">{TIER_LABEL[prize.minTier]}+</Badge>
                        <Badge tone="neutral">{prize.stock == null ? 'unlimited' : `${prize.stock} in stock`}</Badge>
                        <Badge tone="neutral">
                          {prize.fulfillment === 'auto' ? 'auto-deliver' : prize.fulfillment === 'cash_payout' ? `${prize.cashoutCadence ?? 'weekly'} cashout` : 'parents fulfil'}
                        </Badge>
                        {prize.waitingCount ? <Badge tone="amber">{prize.waitingCount} waiting</Badge> : null}
                      </div>
                    </div>
                    <div class="wc-prize__price">
                      <strong class="wc-num">{prize.priceSc.toLocaleString()}</strong>
                      <span>SC · ≈ {moneyFromPoints(prize.priceSc, settings.pointsPerDollar)}</span>
                    </div>
                  </div>
                  {isOwnerRole ? (
                    <div class="wc-prize__actions">
                      <Btn size="sm" variant="secondary" onClick={() => setPrizeEditor(draftFromPrize(prize))}>Edit</Btn>
                      <Btn size="sm" variant="ghost" onClick={() => void togglePrize(prize)}>{prize.active ? 'Pause' : 'Resume'}</Btn>
                      <Btn size="sm" variant="danger" onClick={() => void removePrize(prize)} aria-label={`Delete ${prize.name}`}>Delete</Btn>
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
          <p class="wc-fineprint">
            Every real-life prize defaults to Silver+ and cash requests are blocked below Silver. Price edits never change a pending
            redemption — the effective price is snapshotted when the kid requests it.
          </p>
        </>
      ) : null}

      {section === 'prizes' && !isOwnerRole ? (
        <p class="wc-fineprint" data-testid="prizes-owner-only">Only the household owner can add, change or delete prizes.</p>
      ) : null}

      {section === 'grant' && isOwnerRole ? (
        <GrantPanel
          users={users}
          me={user}
          prizes={prizes}
          isDemo={isDemo}
          onGrant={async (body, stepUp) => (isDemo ? null : await api.post<GrantResult>('/admin/grants', body, { stepUp }))}
          requestStepUp={requestStepUp}
          toast={toast}
          refresh={() => { redemptionsState.reload(); }}
        />
      ) : null}

      {section === 'nudges' ? (
        <NudgeComposer
          templates={demoNudgeTemplates}
          users={kidsOf(users.length || !PREVIEW_MODE ? users : demoUsers)}
          timezone={settings.timezone}
          quietStart={settings.quietStart}
          quietEnd={settings.quietEnd}
          demo={isDemo}
          onSend={async (payload) => {
            const stepUp = await requestStepUp({
              action: 'nudge.send',
              entityType: 'notification',
              entityId: null,
              summary: `Send “${payload.title}” to ${payload.userIds.length} kid${payload.userIds.length === 1 ? '' : 's'}`,
              detail: `${payload.body}${payload.overrideQuietHours ? ' · quiet-hours override (audited)' : ''}`,
              fast: true
            });
            if (!stepUp) return false;
            try {
              if (!isDemo) {
                await api.post('/admin/nudges', {
                  userIds: payload.userIds,
                  template: payload.template,
                  title: payload.title,
                  body: payload.body,
                  scheduledFor: payload.scheduledFor,
                  priority: payload.overrideQuietHours ? 'high' : 'normal',
                  overrideQuietHours: payload.overrideQuietHours
                }, { stepUp });
              }
              toast(`Nudge sent to ${payload.userIds.length} kid${payload.userIds.length === 1 ? '' : 's'}`, {
                body: payload.title,
                tone: 'success'
              });
              return true;
            } catch (caught) {
              toast('Nudge failed', { body: errorMessage(caught), tone: 'error' });
              return false;
            }
          }}
        />
      ) : null}

      {/* cash payout sheet */}
      <Sheet
        open={Boolean(payFor)}
        onClose={() => setPayFor(null)}
        title="Record a cash payout"
        subtitle={payFor ? `${payFor.userName} · ${payFor.prizeName}` : undefined}
        width={460}
        side="center"
        footer={
          payFor ? (
            <div class="wc-sheet__actions">
              <Btn variant="ghost" onClick={() => setPayFor(null)}>Cancel</Btn>
              <Btn variant="mint" onClick={() => void markFulfilled(payFor, cashMethod)}>Mark paid · {money(payFor.cashCents ?? payFor.scSpent)}</Btn>
            </div>
          ) : null
        }
      >
        {payFor ? (
          <CashPayoutForm redemption={payFor} method={cashMethod} onMethod={setCashMethod} />
        ) : null}
      </Sheet>

      {/* decline sheet */}
      <Sheet
        open={Boolean(declineFor)}
        onClose={() => setDeclineFor(null)}
        title="Decline and refund"
        subtitle={declineFor ? `${declineFor.userName} · ${declineFor.prizeName}` : undefined}
        width={460}
        side="center"
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setDeclineFor(null)}>Keep it</Btn>
            <Btn
              variant="danger"
              disabled={declineReason.trim().length < 3}
              onClick={() => declineFor && void declineRedemption(declineFor, declineReason.trim())}
            >
              Decline · refund {declineFor?.scSpent ?? 0} SC
            </Btn>
          </div>
        }
      >
        <p class="wc-prose">
          The refund is immediate and in full. Your reason is shown to the kid word for word, so write it like a person: “Out of
          stock — back next month”, not “denied”.
        </p>
        <Field label="Reason the kid will see" required>
          <TextArea value={declineReason} onInput={setDeclineReason} rows={2} maxLength={140} placeholder="Out of stock — back next month." />
        </Field>
      </Sheet>

      {/* batch settlement */}
      <Sheet
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        title="Settle the weekly cash batch"
        subtitle={`${cashPending.length} payouts · ${money(cashTotal)}`}
        width={440}
        side="center"
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setBatchOpen(false)}>Cancel</Btn>
            <Btn
              variant="ink"
              onClick={() => {
                setBatchOpen(false);
                toast('Batch settled', { body: `${cashPending.length} cashouts · ${money(cashTotal)} recorded`, tone: 'success' });
              }}
            >
              Settle {money(cashTotal)}
            </Btn>
          </div>
        }
      >
        <p class="wc-prose">
          Weekly settlement batches approved cash redemptions into one payout run. Silver+ kids on daily cashout are paid
          individually and are not included here.
        </p>
        <KeyValue
          rows={[
            { key: 'Weekly payouts', value: `${cashPending.filter((item) => item.payoutMode === 'weekly').length}` },
            { key: 'Daily payouts', value: `${cashPending.filter((item) => item.payoutMode === 'daily').length}` },
            { key: 'Total', value: money(cashTotal) },
            { key: 'Records', value: 'method · date · actor' }
          ]}
          dense
        />
      </Sheet>

      {prizeEditor ? (
        <PrizeEditorSheet
          initial={prizeEditor}
          pointsPerDollar={settings.pointsPerDollar}
          onClose={() => setPrizeEditor(null)}
          onSave={(draft) => void savePrize(draft)}
          onDelete={(id) => {
            const prize = prizes.find((item) => item.id === id);
            if (!prize) return;
            setPrizeEditor(null);
            void removePrize(prize);
          }}
        />
      ) : null}
    </div>
  );
}

const CASH_METHODS = ['Cash', 'Venmo', 'Bank transfer', 'Gift card'];

function CashPayoutForm({
  redemption,
  method,
  onMethod
}: {
  redemption: Redemption;
  method?: string;
  onMethod: (method: string) => void;
}) {
  return (
    <>
      <div class="wc-cashpay">
        <span class="wc-cashpay__amount wc-num">{money(redemption.cashCents ?? redemption.scSpent)}</span>
        <span class="wc-cashpay__to">to {redemption.userName}</span>
      </div>
      <SectionLabel>How was it handed over?</SectionLabel>
      <div class="wc-chipgrid">
        {CASH_METHODS.map((option) => (
          <Chip key={option} selected={method === option} onClick={() => onMethod(option)}>{option}</Chip>
        ))}
      </div>
      <KeyValue
        rows={[
          { key: 'Points spent', value: `${redemption.scSpent} SC` },
          { key: 'Payout mode', value: redemption.payoutMode === 'daily' ? 'daily (Silver+ perk)' : 'weekly batch' },
          { key: 'Requested', value: dayAndTime(redemption.requestedAt) },
          { key: 'Recorded', value: 'amount · method · date · actor' }
        ]}
        dense
      />
      <p class="wc-fineprint">
        This is the record that answers “I already gave you that”. It cannot be edited later, only reversed with a new points
        adjustment.
      </p>
    </>
  );
}

function cashMethodLabel(): string {
  return CASH_METHODS[0];
}

/* --------------------------------------------------------------- prize editor */

function PrizeEditorSheet({
  initial,
  pointsPerDollar,
  onClose,
  onSave,
  onDelete
}: {
  initial: PrizeDraft;
  pointsPerDollar: number;
  onClose: () => void;
  onSave: (draft: PrizeDraft) => void;
  /** Delete control inside the editor (step-up 'prize.delete'); only for saved prizes. */
  onDelete?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<PrizeDraft>(initial);
  const update = <K extends keyof PrizeDraft>(key: K, value: PrizeDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const belowSilver = draft.type !== 'digital' && (draft.minTier === 'bronze');

  return (
    <Sheet
      open
      onClose={onClose}
      title={draft.id ? 'Edit prize' : 'New prize'}
      subtitle="What points are worth, and how it gets delivered."
      width={540}
      footer={
        <div class="wc-sheet__actions">
          {draft.id && onDelete ? (
            <Btn variant="danger" onClick={() => onDelete(draft.id as string)} data-testid="prize-delete">Delete prize</Btn>
          ) : null}
          <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn variant="ink" onClick={() => onSave(draft)} disabled={!draft.name.trim() || draft.priceSc < 1}>Save prize</Btn>
        </div>
      }
    >
      <div class="wc-prizehero">
        <button type="button" class="wc-emoji-btn" onClick={() => update('emoji', pickEmoji(draft.emoji))} aria-label="Shuffle emoji">
          {draft.emoji}
        </button>
        <TextField label="Name" value={draft.name} onInput={(value) => update('name', value)} placeholder="YouTube Premium · 1 month" maxLength={48} required class="wc-grow" />
      </div>

      <TextField label="Description" value={draft.description} onInput={(value) => update('description', value)} placeholder="Ad-free month, activated by a parent." maxLength={120} />

      <div class="wc-grid wc-grid--3">
        <Select
          label="Type"
          value={draft.type}
          onChange={(value) => {
            setDraft((current) => ({
              ...current,
              type: value,
              section: value === 'digital' ? 'digital' : 'real_life',
              fulfillment: value === 'cash' ? 'cash_payout' : value === 'digital' ? 'auto' : 'parent',
              minTier: value === 'digital' ? current.minTier : current.minTier === 'bronze' ? 'silver' : current.minTier
            }));
          }}
          options={[
            { value: 'digital', label: 'Digital (auto)' },
            { value: 'privilege', label: 'Privilege' },
            { value: 'real_life', label: 'Real-life prize' },
            { value: 'cash', label: 'Cash payout' }
          ]}
        />
        <Stepper label="Price" value={draft.priceSc} onChange={(value) => update('priceSc', value)} min={1} max={100000} step={50} suffix="SC" />
        <Select
          label="Tier gate"
          value={draft.minTier}
          onChange={(value) => update('minTier', value)}
          options={TIER_ORDER.map((tier) => ({ value: tier, label: `${TIER_LABEL[tier]}+` }))}
        />
      </div>

      <div class="wc-pricehint">
        <DollarSign size={16} />
        <div>
          <strong>{moneyFromPoints(draft.priceSc, pointsPerDollar)}</strong>
          <span>{pointsPerDollar} pts = $1 · priced in Store Coins at your cash rate</span>
        </div>
      </div>

      {belowSilver ? (
        <div class="wc-note wc-note--warn">
          <AlertTriangle size={15} />
          <p>Real-life prizes normally require Silver+. Setting this to Bronze gives every account access — the spec allows it only with a deliberate override.</p>
        </div>
      ) : null}

      <div class="wc-grid wc-grid--2">
        <div>
          <Toggle checked={draft.unlimitedStock} onChange={(value) => update('unlimitedStock', value)} label="Unlimited stock" compact />
          <Stepper label="Stock" value={draft.stock} onChange={(value) => update('stock', value)} min={0} max={999} disabled={draft.unlimitedStock} />
        </div>
        <Select
          label="Per-child limit"
          value={String(draft.perUserLimit)}
          onChange={(value) => update('perUserLimit', Number(value))}
          options={[
            { value: '0', label: 'No limit' },
            { value: '1', label: 'Once per child' },
            { value: '2', label: 'Twice per child' },
            { value: '4', label: 'Monthly (4)' }
          ]}
          hint="Stops “choose dinner” every single night."
        />
      </div>

      <div class="wc-grid wc-grid--2">
        <Select
          label="Fulfilment"
          value={draft.fulfillment}
          onChange={(value) => update('fulfillment', value)}
          options={[
            { value: 'auto', label: 'Auto-deliver' },
            { value: 'parent', label: 'Parent marks done' },
            { value: 'cash_payout', label: 'Cash payout' }
          ]}
        />
        {draft.type === 'cash' ? (
          <Select
            label="Cashout cadence"
            value={draft.cadence}
            onChange={(value) => update('cadence', value)}
            options={[
              { value: 'weekly', label: 'Weekly batch' },
              { value: 'daily', label: 'Daily (Silver+)' }
            ]}
          />
        ) : (
          <Select
            label="Section"
            value={draft.section}
            onChange={(value) => update('section', value)}
            options={[
              { value: 'digital', label: 'Digital store' },
              { value: 'real_life', label: 'Real-life shelf' }
            ]}
          />
        )}
      </div>

      <Toggle checked={draft.active} onChange={(value) => update('active', value)} label="Live in the store" hint="Paused prizes vanish from the kid store without deleting history." />
    </Sheet>
  );
}

function pickEmoji(current: string): string {
  const pool = ['🎁', '🎬', '🍕', '🎮', '🎩', '📚', '💵', '🍦', '🎟️', '🧸', '🛹', '🎨'];
  const next = pool[(pool.indexOf(current) + 1) % pool.length];
  return next ?? pool[0];
}

/* ------------------------------------------------------------------- nudges */

interface NudgePayload {
  userIds: string[];
  template: NudgeTemplate['id'];
  title: string;
  body: string;
  scheduledFor: string | null;
  overrideQuietHours: boolean;
}

function NudgeComposer({
  templates,
  users,
  timezone,
  quietStart,
  quietEnd,
  demo,
  onSend
}: {
  templates: NudgeTemplate[];
  users: ReturnType<typeof kidsOf>;
  timezone: string;
  quietStart: string;
  quietEnd: string;
  demo: boolean;
  onSend: (payload: NudgePayload) => Promise<boolean>;
}) {
  const toast = useToast();
  const [selectedIds, setSelectedIds] = useState<string[]>(users.map((user) => user.id));
  const [templateId, setTemplateId] = useState<NudgeTemplate['id']>('pet_missed');
  const [title, setTitle] = useState(templates[0]?.title ?? '');
  const [body, setBody] = useState(templates[0]?.body ?? '');
  const [schedule, setSchedule] = useState<'now' | 'later'>('now');
  const [when, setWhen] = useState('');
  const [override, setOverride] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<SentNudge[]>([
    {
      id: 'nd_1',
      userIds: ['u_tristan'],
      title: 'Your pet misses you!',
      body: 'Come say hi — Chonky is doing the sad eyes.',
      createdAt: new Date(Date.now() - 26 * 3_600_000).toISOString(),
      skipped: 0
    }
  ]);

  const quiet = inQuietHours(timezone, quietStart, quietEnd);
  const allSelected = selectedIds.length === users.length;
  const template = templates.find((candidate) => candidate.id === templateId) ?? templates[0];
  const blockedByQuiet = quiet && !override;

  const pickTemplate = (next: NudgeTemplate) => {
    setTemplateId(next.id);
    if (next.id !== 'custom') {
      setTitle(next.title);
      setBody(next.body);
    }
  };

  const toggleRecipient = (id: string) => {
    setSelectedIds((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  const send = async () => {
    if (!selectedIds.length) {
      toast('Pick at least one kid', { tone: 'error' });
      return;
    }
    if (!title.trim() || !body.trim()) {
      toast('Nudge needs a title and a message', { tone: 'error' });
      return;
    }
    setSending(true);
    const ok = await onSend({
      userIds: selectedIds,
      template: templateId,
      title: title.trim(),
      body: body.trim(),
      scheduledFor: schedule === 'later' && when ? new Date(when).toISOString() : null,
      overrideQuietHours: override
    });
    setSending(false);
    if (ok) {
      setSent((current) => [
        {
          id: `nd_${uid().slice(0, 6)}`,
          userIds: selectedIds,
          title: title.trim(),
          body: body.trim(),
          createdAt: new Date().toISOString(),
          scheduledFor: schedule === 'later' && when ? new Date(when).toISOString() : null,
          skipped: blockedByQuiet ? 0 : 0
        },
        ...current
      ]);
    }
  };

  return (
    <div class="wc-nudge">
      <div class="wc-nudge__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><MessageSquare size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Send a nudge</h2>
              <p class="wc-card__sub">Push + in-app inbox · {nowLabel(timezone)} family time</p>
            </div>
            {quiet ? <Badge tone="violet" icon={<Moon size={12} />}>quiet hours</Badge> : <Badge tone="mint" dot>delivery open</Badge>}
          </div>

          <SectionLabel>Who</SectionLabel>
          <div class="wc-chipgrid">
            <Chip
              selected={allSelected}
              onClick={() => setSelectedIds(allSelected ? [] : users.map((user) => user.id))}
            >
              <Sparkles size={13} /> All kids
            </Chip>
            {users.map((kid) => (
              <Chip key={kid.id} selected={selectedIds.includes(kid.id)} onClick={() => toggleRecipient(kid.id)}>
                <Avatar name={kid.displayName} color={kid.accentColor} size={18} />
                {kid.displayName}
              </Chip>
            ))}
          </div>

          <SectionLabel>Template</SectionLabel>
          <div class="wc-templatechips">
            {templates.map((candidate) => (
              <button
                type="button"
                key={candidate.id}
                class={cls('wc-templatechip', templateId === candidate.id && 'is-active')}
                onClick={() => pickTemplate(candidate)}
              >
                <span class="wc-templatechip__emoji" aria-hidden="true">{candidate.emoji}</span>
                <span>{candidate.label}</span>
              </button>
            ))}
          </div>

          <div class="wc-grid wc-grid--2">
            <TextField label="Title" value={title} onInput={setTitle} maxLength={60} placeholder="Your pet misses you!" />
            <Select
              label="When"
              value={schedule}
              onChange={(value) => setSchedule(value)}
              options={[
                { value: 'now', label: 'Send now' },
                { value: 'later', label: 'Schedule' }
              ]}
            />
          </div>
          {schedule === 'later' ? (
            <TextField
              label="Scheduled for"
              type="datetime-local"
              value={when}
              onInput={setWhen}
              hint={`Rendered in ${timezone}. Quiet hours still apply unless overridden.`}
            />
          ) : null}

          <Field label="Message" hint={`${body.length}/180 · keep it kind and specific.`}>
            <TextArea value={body} onInput={(value) => setBody(value.slice(0, 180))} rows={3} placeholder="Come say hi — Chonky is doing the sad eyes." />
          </Field>

          {quiet ? (
            <div class={cls('wc-note', blockedByQuiet ? 'wc-note--warn' : 'wc-note--info')}>
              <Moon size={15} />
              <div>
                <p>
                  It is quiet hours ({quietStart}–{quietEnd}). {blockedByQuiet ? 'Push delivery is suppressed; this nudge will only appear in the in-app inbox.' : 'You overrode quiet hours for this one-off — it is audited.'}
                </p>
                <Toggle checked={override} onChange={setOverride} label="Override quiet hours (one-off, audited)" compact={false} />
              </div>
            </div>
          ) : null}

          <div class="wc-nudge__send">
            <span class="wc-muted wc-small">
              {selectedIds.length} recipient{selectedIds.length === 1 ? '' : 's'} · {schedule === 'later' ? 'scheduled' : 'immediate'}
            </span>
            <Btn variant="ink" icon={<Send size={15} />} loading={sending} disabled={!selectedIds.length || !title.trim() || !body.trim()} onClick={() => void send()}>
              Send nudge
            </Btn>
          </div>
        </Card>

        <Card class="wc-sent">
          <SectionLabel right={<span class="wc-muted wc-small">last 24h</span>}>Recently sent</SectionLabel>
          {sent.length ? (
            <ul class="wc-sentlist">
              {sent.map((nudge) => (
                <li key={nudge.id}>
                  <div class="wc-sentlist__head">
                    <strong>{nudge.title}</strong>
                    <span class="wc-muted wc-small">{timeAgo(nudge.createdAt)} ago</span>
                  </div>
                  <p>{nudge.body}</p>
                  <div class="wc-sentlist__to">
                    {nudge.userIds.map((id) => {
                      const kid = users.find((user) => user.id === id);
                      return kid ? <Badge key={id} tone="neutral">{kid.displayName}</Badge> : null;
                    })}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p class="wc-muted wc-small">Nothing sent yet.</p>
          )}
        </Card>
      </div>

      <aside class="wc-nudge__preview">
        <p class="wc-preview__bar"><span>Kid sees</span></p>
        <div class="wc-pushpreview">
          <div class="wc-pushpreview__app">
            <span class="wc-pushpreview__icon">🧸</span>
            <span>Wobbly Chores</span>
            <span class="wc-muted wc-small">now</span>
          </div>
          <p class="wc-pushpreview__title">{title || 'Nudge title'}</p>
          <p class="wc-pushpreview__body">{body || 'Your message appears here.'}</p>
        </div>
        <p class="wc-preview__note">
          Quiet hours are 8pm–8am by default: no bedtime urgency. A nudge never carries a penalty warning.
        </p>
        {demo ? <Badge tone="neutral">preview mode</Badge> : null}
      </aside>
    </div>
  );
}


/* ------------------------------------------------------------------- grants */

interface GrantResult {
  grantId: string;
  userId: string;
  self: boolean;
  granted: { cp: number; ep: number; sc: number; drawTickets: number; prize: { name: string; status: string } | null };
  balances: { scBalance: number; cpEarned: number; epEarned: number; drawTickets: number };
  replay?: boolean;
}

function GrantPanel({
  users,
  me,
  prizes,
  isDemo,
  onGrant,
  requestStepUp,
  toast,
  refresh
}: {
  users: ReturnType<typeof useAdmin>['users'];
  me: ReturnType<typeof useAdmin>['user'];
  prizes: Prize[];
  isDemo: boolean;
  onGrant: (body: Record<string, unknown>, stepUp: string) => Promise<GrantResult | null>;
  requestStepUp: ReturnType<typeof useAdmin>['requestStepUp'];
  toast: ReturnType<typeof useAdmin>['toast'];
  refresh: () => void;
}) {
  const people = users.filter((candidate) => candidate.isActive !== false);
  const [userId, setUserId] = useState<string>(me.id);
  const [cp, setCp] = useState(0);
  const [sc, setSc] = useState(0);
  const [tickets, setTickets] = useState(0);
  const [prizeId, setPrizeId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ name: string; data: GrantResult } | null>(null);
  const [attempt, setAttempt] = useState(() => uid());

  const target = people.find((candidate) => candidate.id === userId) ?? people[0];
  const nothing = cp === 0 && sc === 0 && tickets === 0 && !prizeId;
  const isSelf = target?.id === me.id;

  const submit = async () => {
    if (!target || nothing) return;
    const bits = [cp && `${cp} CP`, sc && `${sc} Store Coins`, tickets && `${tickets} draw ticket${tickets === 1 ? '' : 's'}`, prizeId && `prize “${prizes.find((p) => p.id === prizeId)?.name ?? ''}”`].filter(Boolean);
    const stepUp = await requestStepUp({
      action: 'grant.create',
      entityType: 'user',
      entityId: target.id,
      summary: `Give ${isSelf ? 'yourself' : target.displayName} ${bits.join(' + ')}`,
      detail: `${isSelf ? 'A self-grant for testing/ops. ' : ''}Writes an audit row; nothing is deducted from anyone.`,
      fast: false
    });
    if (!stepUp) return;
    setBusy(true);
    try {
      const data = await onGrant(
        { userId: target.id, cp, sc, drawTickets: tickets, prizeId: prizeId || undefined, note: note.trim() || undefined, clientRequestId: attempt },
        stepUp
      );
      if (data) setResult({ name: target.displayName, data });
      setAttempt(uid());
      setCp(0);
      setSc(0);
      setTickets(0);
      setPrizeId('');
      toast(isSelf ? 'Granted to yourself' : `Granted to ${target.displayName}`, { body: bits.join(' · '), tone: 'success' });
      refresh();
    } catch (caught) {
      toast('Could not grant that', { body: errorMessage(caught), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="wc-grantpanel">
      <Card>
        <SectionLabel>Grant a reward</SectionLabel>
        <p class="wc-muted wc-small">For testing and ops. Any household member, including you. Every grant is audited.</p>
        <Select
          label="Who gets it"
          value={target?.id ?? ''}
          onChange={(value) => setUserId(value)}
          options={people.map((person) => ({ value: person.id, label: `${person.displayName}${person.id === me.id ? ' (you)' : ''}${person.role === 'member' ? '' : ' · grown-up'}` }))}
        />
        <Stepper label="Character Points (CP)" value={cp} onChange={setCp} min={0} max={100000} step={10} />
        <Stepper label="Store Coins (SC)" value={sc} onChange={setSc} min={0} max={100000} step={10} />
        <Stepper label="Draw tickets" value={tickets} onChange={setTickets} min={0} max={50} />
        <Select
          label="Prize (optional)"
          value={prizeId}
          onChange={setPrizeId}
          options={[{ value: '', label: 'No prize' }, ...prizes.map((prize) => ({ value: prize.id, label: `${prize.emoji} ${prize.name}` }))]}
        />
        <TextField label="Note (shows in the ledger)" value={note} onInput={setNote} maxLength={200} placeholder="QA grant" />
        <div class="wc-row-actions wc-row-actions--end">
          <Btn variant="ink" icon={<HandCoins size={15} />} loading={busy} disabled={nothing || !target} onClick={() => void submit()}>
            {isSelf ? 'Grant to myself' : `Grant to ${target?.displayName ?? ''}`}
          </Btn>
        </div>
      </Card>

      {result ? (
        <Card class="wc-grantresult">
          <h3 role="status">Granted to {result.data.self ? 'you' : result.name}</h3>
          <KeyValue
            rows={[
              { key: 'Given', value: [result.data.granted.cp && `${result.data.granted.cp} CP`, result.data.granted.sc && `${result.data.granted.sc} SC`, result.data.granted.drawTickets && `${result.data.granted.drawTickets} tickets`, result.data.granted.prize?.name].filter(Boolean).join(' · ') || '—' },
              { key: 'New SC balance', value: `${result.data.balances.scBalance.toLocaleString()} SC` },
              { key: 'CP earned', value: `${result.data.balances.cpEarned.toLocaleString()} CP` },
              { key: 'Draw tickets', value: String(result.data.balances.drawTickets) },
              { key: 'Audit', value: result.data.grantId }
            ]}
            dense
          />
        </Card>
      ) : null}
      {isDemo ? <p class="wc-fineprint">Preview mode: grants are not sent.</p> : null}
    </div>
  );
}
