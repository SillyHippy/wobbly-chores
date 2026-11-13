// Parent People screen (login-simplification.md §6.2 / §8): who has joined, who is
// waiting, invites (show-once code + link), device sessions with revoke, lost device
// (revoke everything + replacement invite) and, for the owner, fresh recovery codes.
// Every mutation asks for fresh parent auth through the existing step-up sheet.

import { useState } from 'preact/hooks';
import { useAdmin } from './context';
import { useAsync } from './hooks';
import { Badge, Btn, Card, CopyButton, EmptyState, LoadError, Spinner } from './ui';

interface PeopleSession {
  id: string;
  deviceLabel: string | null;
  userAgent: string | null;
  issuedAt: string;
  lastSeenAt: string;
  expiresAt: string;
  current: boolean;
}

interface PeopleUser {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'coadmin' | 'member';
  avatarKey: string | null;
  accentColor: string;
  isActive: boolean;
  loginState: 'active' | 'pending' | 'invite_only';
  isOwner: boolean;
  lastLoginAt: string | null;
  sessions: PeopleSession[];
  /** Dual reward: what this child's shop shows. Never changes prices or points. */
  rewardMode?: RewardMode;
}

interface RewardsView {
  cashMonthlyCapCents: number | null;
  effectiveCashCapCents: number;
  cashThisMonth: { promisedCents: number; fulfilledCents: number };
}

/** "$15" -> 1500 cents; blank -> null (use the household default). */
export function parseCapDollars(raw: string): number | null | 'invalid' {
  const t = raw.trim().replace(/^\$/, '');
  if (t === '') return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return 'invalid';
  return Math.round(Number(t) * 100);
}

export type RewardMode = 'internal' | 'both' | 'external';

/** One setting, three cards (blue-team §2.8). Visibility only: one currency, two shelves. */
export const REWARD_MODE_CARDS: Array<{ mode: RewardMode; emoji: string; title: string; body: string }> = [
  { mode: 'internal', emoji: '✨', title: 'In-app only', body: 'Pet stuff, outfits, in-app privileges' },
  { mode: 'both', emoji: '✨💵', title: 'Both', body: 'Shop + real-life rewards' },
  { mode: 'external', emoji: '💵', title: 'Real-life focus', body: 'Money and privileges first' }
];

export function rewardSeesLine(mode: RewardMode): string {
  if (mode === 'internal') return 'Sees: Shop only. No real-life tab, no dollar amounts.';
  if (mode === 'external') return 'Sees: Real Life first (Silver+), Shop one tap away.';
  return 'Sees: Shop · Real Life (Silver+).';
}

interface PeopleInvite {
  id: string;
  role: 'member' | 'coadmin';
  purpose: 'join' | 'replace';
  userId: string | null;
  boundDisplayName: string | null;
  suggestedName: string | null;
  createdAt: string;
  expiresAt: string;
}

interface PeoplePayload {
  household: { claimed: boolean; ownerUserId: string | null; recoveryCodesLeft: number | null };
  me: { id: string; role: string; isOwner: boolean; sessionId: string };
  users: PeopleUser[];
  invites: PeopleInvite[];
}

interface ShownSecret {
  title: string;
  code?: string;
  link?: string;
  codes?: string[];
}

function when(iso: string | null | undefined): string {
  if (!iso) return 'never';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function stateBadge(u: PeopleUser) {
  if (!u.isActive) return <Badge tone="neutral">Turned off</Badge>;
  if (u.loginState === 'pending') return <Badge tone="amber">Waiting to join</Badge>;
  if (u.loginState === 'invite_only') return <Badge tone="red">Needs new-device invite</Badge>;
  return <Badge tone="mint">Joined</Badge>;
}

export function PeopleTab() {
  const admin = useAdmin();
  const { data, loading, error, reload } = useAsync<PeoplePayload>(() => admin.api.get<PeoplePayload>('/admin/people'), [admin.api]);
  const [busy, setBusy] = useState<string | null>(null);
  const [shown, setShown] = useState<ShownSecret | null>(null);

  const act = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
      reload();
    } catch (err) {
      admin.toast('That did not work', { tone: 'error', body: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(null);
    }
  };

  const linkFor = (path: string) => `${window.location.origin}${path}`;

  const invite = (role: 'member' | 'coadmin', user?: PeopleUser) =>
    act(`invite:${user?.id ?? role}`, async () => {
      const token = await admin.requestStepUp({
        action: 'people.invite',
        entityType: 'invite',
        entityId: user?.id ?? null,
        summary: user ? `Make a one-use invite for ${user.displayName}` : role === 'coadmin' ? 'Invite another grown-up' : 'Invite a kid'
      });
      if (!token) return;
      const res = await admin.api.post<{ code: string; joinPath: string }>(
        '/admin/invites',
        { role, ...(user ? { userId: user.id } : {}) },
        { stepUp: token }
      );
      setShown({ title: user ? `Invite for ${user.displayName}` : role === 'coadmin' ? 'Grown-up invite' : 'Kid invite', code: res.code, link: linkFor(res.joinPath) });
    });

  const cancelInvite = (inv: PeopleInvite) =>
    act(`cancel:${inv.id}`, async () => {
      const token = await admin.requestStepUp({ action: 'people.invite_cancel', entityType: 'invite', entityId: inv.id, summary: 'Cancel this unused invite' });
      if (!token) return;
      await admin.api.post(`/admin/invites/${inv.id}/cancel`, {}, { stepUp: token });
      admin.toast('Invite canceled', { tone: 'success' });
    });

  const revoke = (u: PeopleUser, s: PeopleSession) =>
    act(`revoke:${s.id}`, async () => {
      const token = await admin.requestStepUp({
        action: 'people.revoke',
        entityType: 'session',
        entityId: s.id,
        summary: `Sign ${u.displayName} out of ${s.deviceLabel || 'that device'}`,
        danger: true
      });
      if (!token) return;
      await admin.api.post(`/admin/sessions/${s.id}/revoke`, {}, { stepUp: token });
      admin.toast(`${u.displayName} was signed out of that device`, { tone: 'success' });
    });

  const lostDevice = (u: PeopleUser) =>
    act(`lost:${u.id}`, async () => {
      const token = await admin.requestStepUp({
        action: 'people.lost_device',
        entityType: 'user',
        entityId: u.id,
        summary: `${u.displayName} lost a device: sign out everywhere and make a new-device invite`,
        detail: 'Points, pets and cards stay exactly where they are.',
        danger: true
      });
      if (!token) return;
      const res = await admin.api.post<{ code: string; joinPath: string; sessionsRevoked: number }>(`/admin/users/${u.id}/lost-device`, {}, { stepUp: token });
      setShown({ title: `New-device invite for ${u.displayName} (${res.sessionsRevoked} device(s) signed out)`, code: res.code, link: linkFor(res.joinPath) });
    });

  const setRewardMode = (u: PeopleUser, mode: RewardMode) =>
    act(`reward:${u.id}`, async () => {
      if ((u.rewardMode ?? 'both') === mode) return;
      const card = REWARD_MODE_CARDS.find((c) => c.mode === mode)!;
      const token = await admin.requestStepUp({
        action: 'people.rewards',
        entityType: 'user',
        entityId: u.id,
        summary: `Set ${u.displayName}'s rewards to “${card.title}”`,
        detail: 'Prices and points stay the same. Only what the shop shows changes.'
      });
      if (!token) return;
      const res = await admin.api.patch<{ warning: string | null }>(`/admin/users/${u.id}/rewards`, { rewardMode: mode }, { stepUp: token });
      admin.toast(`${u.displayName}: ${card.title}`, { tone: 'success', ...(res?.warning ? { body: res.warning } : {}) });
    });

  const setCashCap = (u: PeopleUser, raw: string) =>
    act(`cap:${u.id}`, async () => {
      const cents = parseCapDollars(raw);
      if (cents === 'invalid') {
        admin.toast('Type a dollar amount like 15 or 7.50', { tone: 'error' });
        return;
      }
      const token = await admin.requestStepUp({
        action: 'people.rewards',
        entityType: 'user',
        entityId: u.id,
        summary: cents === null ? `Use the household money cap for ${u.displayName}` : `Cap ${u.displayName}'s real money at $${(cents / 100).toFixed(2)} a month`
      });
      if (!token) return;
      await admin.api.patch(`/admin/users/${u.id}/rewards`, { cashMonthlyCapCents: cents }, { stepUp: token });
      admin.toast('Money cap saved', { tone: 'success' });
    });

  const rotateCodes = () =>
    act('codes', async () => {
      const token = await admin.requestStepUp({ action: 'people.recovery_codes', entityType: 'household', summary: 'Make new owner recovery codes (old ones stop working)', danger: true });
      if (!token) return;
      const res = await admin.api.post<{ recoveryCodes: string[] }>('/admin/recovery-codes', {}, { stepUp: token });
      setShown({ title: 'New recovery codes', codes: res.recoveryCodes });
    });

  if (error && !data) return <LoadError what="people" message={error} onRetry={reload} />;
  if (!data) return <div style={{ padding: '24px' }}><Spinner /> Loading people…</div>;

  const isOwner = data.me.isOwner;
  const grownups = data.users.filter((u) => u.role !== 'member');
  const kids = data.users.filter((u) => u.role === 'member');
  // B3: adding, replacing and locking out people is owner-only; co-admins only see the list.
  const canManage = (u: PeopleUser) => !u.isOwner && u.role !== 'admin' && isOwner;

  const personCard = (u: PeopleUser) => (
    <Card key={u.id} class="wc-people__person">
      <div class="wc-people__row" data-testid={`person-${u.id}`}>
        <div>
          <strong>{u.displayName}</strong>{' '}
          <span class="wc-people__muted">@{u.username}{u.isOwner ? ' · owner' : u.role === 'coadmin' ? ' · grown-up' : ''}</span>
          <div class="wc-people__badges">{stateBadge(u)}</div>
        </div>
        <div class="wc-people__actions">
          {canManage(u) && u.loginState !== 'active' ? (
            <Btn size="sm" variant="primary" loading={busy === `invite:${u.id}`} onClick={() => void invite(u.role === 'coadmin' ? 'coadmin' : 'member', u)}>
              Invite to join
            </Btn>
          ) : null}
          {canManage(u) && u.loginState === 'active' ? (
            <Btn size="sm" variant="danger" loading={busy === `lost:${u.id}`} onClick={() => void lostDevice(u)}>
              Lost device
            </Btn>
          ) : null}
        </div>
      </div>
      {u.role === 'member' ? (
        <div class="wc-people__rewards" data-testid={`rewards-${u.id}`}>
          <strong>How does {u.displayName} like to be rewarded?</strong>
          <div class="wc-people__modes" role="radiogroup" aria-label={`${u.displayName}'s rewards`}>
            {REWARD_MODE_CARDS.map((c) => {
              const on = (u.rewardMode ?? 'both') === c.mode;
              return (
                <button
                  key={c.mode}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  data-mode={c.mode}
                  class={`wc-people__mode${on ? ' is-on' : ''}`}
                  disabled={!isOwner || busy === `reward:${u.id}`}
                  onClick={() => void setRewardMode(u, c.mode)}
                >
                  <span aria-hidden="true">{c.emoji}</span>
                  <b>{c.title}</b>
                  <small>{c.body}</small>
                </button>
              );
            })}
          </div>
          <p class="wc-people__muted" data-testid={`rewards-sees-${u.id}`}>{rewardSeesLine(u.rewardMode ?? 'both')}</p>
          {(u.rewardMode ?? 'both') === 'internal' ? (
            <p class="wc-people__muted">{u.displayName}'s rewards are set to in-app only. You can change this any time here.</p>
          ) : null}
          {(u.rewardMode ?? 'both') !== 'internal' ? <CashCap user={u} isOwner={isOwner} busy={busy === `cap:${u.id}`} onSave={(raw) => void setCashCap(u, raw)} /> : null}
          {!isOwner ? <p class="wc-people__muted">Only the household owner can change this.</p> : null}
        </div>
      ) : null}
      {u.sessions.length ? (
        <ul class="wc-people__sessions" aria-label={`${u.displayName}'s signed-in devices`}>
          {u.sessions.map((s) => (
            <li key={s.id}>
              <span>
                {s.deviceLabel || 'Device'} · last seen {when(s.lastSeenAt)}
                {s.current ? ' · this device' : ''}
              </span>
              {!s.current && (canManage(u) || u.id === data.me.id) ? (
                <Btn size="sm" variant="ghost" loading={busy === `revoke:${s.id}`} onClick={() => void revoke(u, s)}>
                  Sign out
                </Btn>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p class="wc-people__muted">No signed-in devices.</p>
      )}
    </Card>
  );

  return (
    <div class="wc-people" data-testid="people-tab">
      <style>{`
        .wc-people { display: grid; gap: 14px; padding-bottom: 24px; }
        .wc-people__top { display: flex; flex-wrap: wrap; gap: 8px; }
        .wc-people__row { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
        .wc-people__actions { display: flex; gap: 6px; flex-wrap: wrap; }
        .wc-people__badges { margin-top: 4px; }
        .wc-people__muted { color: var(--wc-text-muted, #6b6880); font-size: 14px; }
        .wc-people__sessions { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 6px; }
        .wc-people__sessions li { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 14px; min-height: 44px; }
        .wc-people__secret code { display: block; font: 700 22px/1.3 ui-monospace, Menlo, monospace; letter-spacing: .06em; margin: 8px 0; word-break: break-all; }
        .wc-people__codes { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; list-style: none; padding: 0; }
        .wc-people__codes li { font: 700 14px ui-monospace, Menlo, monospace; padding: 8px; background: var(--wc-surface-sunk, #f3f1fa); border-radius: 8px; text-align: center; }
        .wc-people h3 { margin: 6px 0 0; font-size: 16px; }
        .wc-people__rewards { margin-top: 12px; display: grid; gap: 8px; }
        .wc-people__modes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
        .wc-people__mode { display: grid; gap: 2px; justify-items: center; text-align: center; min-height: 88px; padding: 8px 4px; border-radius: 12px; border: 2px solid var(--wc-border, #e4e1f0); background: var(--wc-surface, #fff); font: inherit; font-size: 14px; color: inherit; cursor: pointer; }
        .wc-people__mode small { font-size: 12px; color: var(--wc-text-muted, #6b6880); }
        .wc-people__mode.is-on { border-color: var(--wc-primary, #6c5ce7); background: var(--wc-primary-soft, #efeaff); }
        .wc-people__mode:disabled { cursor: default; }
        .wc-people__mode:disabled:not(.is-on) { opacity: .6; }
      `}</style>

      <div class="wc-people__top">
        {isOwner ? <Btn variant="primary" loading={busy === 'invite:member'} onClick={() => void invite('member')}>Invite a kid</Btn> : <p class="wc-people__muted" data-testid="people-owner-only">Only the household owner can add or replace people.</p>}
        {isOwner ? <Btn loading={busy === 'invite:coadmin'} onClick={() => void invite('coadmin')}>Invite a grown-up</Btn> : null}
        {isOwner ? (
          <Btn variant="ghost" loading={busy === 'codes'} onClick={() => void rotateCodes()}>
            New recovery codes{data.household.recoveryCodesLeft !== null ? ` (${data.household.recoveryCodesLeft} left)` : ''}
          </Btn>
        ) : null}
      </div>

      {shown ? (
        <Card class="wc-people__secret">
          <div role="status" aria-live="polite" data-testid="shown-secret">
            <strong>{shown.title}</strong>
            {shown.code ? (
              <>
                <p class="wc-people__muted">Show this once on the child's own phone. It works one time and expires in 3 days. It is not shown again.</p>
                <code data-testid="invite-code">{shown.code}</code>
                <div class="wc-people__actions">
                  <CopyButton text={shown.code} label="Copy code" />
                  {shown.link ? <CopyButton text={shown.link} label="Copy link" /> : null}
                </div>
              </>
            ) : null}
            {shown.codes ? (
              <>
                <p class="wc-people__muted">Write these down now. Each works once. They are not shown again.</p>
                <ul class="wc-people__codes">{shown.codes.map((c) => <li key={c}>{c}</li>)}</ul>
              </>
            ) : null}
            <Btn size="sm" onClick={() => setShown(null)}>Done</Btn>
          </div>
        </Card>
      ) : null}

      <h3>Grown-ups</h3>
      {grownups.map(personCard)}
      <h3>Kids</h3>
      {kids.length ? kids.map(personCard) : <EmptyState title="No kids yet" body="Tap “Invite a kid” and show the code on their phone." />}

      <h3>Unused invites</h3>
      {data.invites.length ? (
        data.invites.map((inv) => (
          <Card key={inv.id}>
            <div class="wc-people__row">
              <span>
                {inv.boundDisplayName ? `For ${inv.boundDisplayName}` : inv.role === 'coadmin' ? 'Grown-up invite' : 'Kid invite'}
                {inv.purpose === 'replace' ? ' (new device)' : ''} · expires {when(inv.expiresAt)}
              </span>
              {isOwner ? (
                <Btn size="sm" variant="ghost" loading={busy === `cancel:${inv.id}`} onClick={() => void cancelInvite(inv)}>Cancel</Btn>
              ) : null}
            </div>
          </Card>
        ))
      ) : (
        <p class="wc-people__muted">None.</p>
      )}
      {loading ? <span class="wc-people__muted"><Spinner size={14} /> Refreshing…</span> : null}
    </div>
  );
}

function CashCap(props: { user: PeopleUser; isOwner: boolean; busy: boolean; onSave: (raw: string) => void }) {
  const admin = useAdmin();
  const view = useAsync<RewardsView>(() => admin.api.get<RewardsView>(`/admin/users/${props.user.id}/rewards`), [admin.api, props.user.id, props.busy]);
  const [draft, setDraft] = useState('');
  const v = view.data;
  if (!v) return null;
  const dollars = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <div class="wc-people__cap" data-testid={`cash-cap-${props.user.id}`}>
      <span class="wc-people__muted">
        Real money this month: {dollars(v.cashThisMonth.promisedCents + v.cashThisMonth.fulfilledCents)} of {dollars(v.effectiveCashCapCents)} cap
        {v.cashMonthlyCapCents === null ? ' (household default)' : ''}
      </span>
      {props.isOwner ? (
        <form
          class="wc-people__actions"
          onSubmit={(e) => {
            e.preventDefault();
            props.onSave(draft);
          }}
        >
          <input
            aria-label={`${props.user.displayName}'s monthly money cap in dollars`}
            inputMode="decimal"
            placeholder={`${(v.effectiveCashCapCents / 100).toFixed(0)}`}
            value={draft}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            style={{ width: '88px', minHeight: '44px', fontSize: '16px', padding: '0 8px', borderRadius: '10px', border: '1px solid var(--wc-border, #e4e1f0)' }}
          />
          <Btn size="sm" type="submit" loading={props.busy}>Set cap</Btn>
        </form>
      ) : null}
    </div>
  );
}

export default PeopleTab;
