import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import {
  CalendarClock,
  Check,
  Copy,
  Gift,
  MapPin,
  Printer,
  RefreshCw,
  Sparkles,
  Ticket,
  Trash2,
  Wand2
} from 'lucide-preact';
import { errorMessage } from './api';
import { useAdmin } from './context';
import { demoCodes } from './demo';
import { useAsync, useRooms } from './hooks';
import type { CodeMode, CodeStatus, RoomOption, SecretCode } from './types';
import {
  Badge,
  Btn,
  Card,
  Chip,
  CopyButton,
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
  LoadError,
  RoomsStatus
} from './ui';
import { CODE_ICONS, codeIcon } from '../../lib/code-icons';
import {
  ambiguousChars,
  cls,
  dayAndTime,
  generateSecretCode,
  isValidCode,
  moneyFromPoints,
  printableCode,
  shortDate,
  to12h
} from './utils';

const HIDING_SPOTS = [
  { emoji: '🛋️', label: 'Behind couch', note: 'Behind living room couch' },
  { emoji: '🚿', label: 'Under sink', note: 'Under the bathroom sink' },
  { emoji: '🛏️', label: 'Under bed', note: 'Under the bed' },
  { emoji: '🧺', label: 'Behind hamper', note: 'Behind the laundry hamper' },
  { emoji: '🧽', label: 'Inside cabinet', note: 'Inside the kitchen cabinet' }
];

const STATUS_TONE: Record<CodeStatus, 'mint' | 'neutral' | 'amber' | 'ink'> = {
  redeemable: 'mint',
  exhausted: 'ink',
  expired: 'amber',
  inactive: 'neutral'
};

interface CodeDraft {
  code: string;
  generate: boolean;
  label: string;
  locationNote: string;
  hint: string;
  iconKey: string;
  roomTag: string;
  cp: number;
  ep: number;
  sc: number;
  tickets: number;
  mode: CodeMode;
  expires: 'never' | '30' | '60' | '90';
}

function newDraft(): CodeDraft {
  return {
    code: generateSecretCode(),
    generate: true,
    label: '',
    locationNote: '',
    hint: '',
    iconKey: 'cushion',
    roomTag: 'living_room',
    cp: 30,
    ep: 30,
    sc: 30,
    tickets: 0,
    mode: 'single_use',
    expires: '30'
  };
}

function expiryIso(draft: CodeDraft): string | null {
  if (draft.expires === 'never') return null;
  const days = Number(draft.expires);
  return new Date(Date.now() + days * 86_400_000).toISOString();
}

function modeCopy(mode: CodeMode): string {
  return mode === 'single_use' ? 'One-time, forever. After it is found it never works again.' : 'Every kid can redeem it once';
}

export function SecretCodesTab({ query }: { query: string }) {
  const { api, demo, requestStepUp, settings } = useAdmin();
  const toast = useToast();
  const roomsState = useRooms(api);

  const { data, loading, error: loadError, demo: demoMode, reload, setData } = useAsync(
    () => api.get<SecretCode[]>('/admin/codes', { limit: 100 }),
    [],
    demoCodes
  );

  const [statusFilter, setStatusFilter] = useState<'all' | CodeStatus>('all');
  const [localQuery, setLocalQuery] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [detailFor, setDetailFor] = useState<SecretCode | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [batch, setBatch] = useState<Array<{ code: string; sc: number; iconKey: string }> | null>(null);
  const [revokeFor, setRevokeFor] = useState<SecretCode | null>(null);

  const isDemo = demo || demoMode;
  const codes = data ?? [];
  const search = `${query} ${localQuery}`.trim().toLowerCase();

  const filtered = useMemo(
    () =>
      codes.filter((code) => {
        if (statusFilter !== 'all' && code.status !== statusFilter) return false;
        if (!search) return true;
        return `${code.code} ${code.label} ${code.locationNote}`.toLowerCase().includes(search);
      }),
    [codes, search, statusFilter]
  );

  const stats = useMemo(() => {
    const live = codes.filter((code) => code.status === 'redeemable');
    const found = codes.filter((code) => code.redemptionCount > 0);
    const stale = live.filter((code) => Date.now() - Date.parse(code.createdAt) > 21 * 86_400_000);
    const totalRedemptions = codes.reduce((sum, code) => sum + code.redemptionCount, 0);
    return { live: live.length, found: found.length, stale: stale.length, totalRedemptions };
  }, [codes]);

  const createCode = useCallback(async (draft: CodeDraft) => {
    const code = draft.code.trim().toUpperCase();
    if (!isValidCode(code)) {
      toast('That code is not printable', { body: 'Use 1–24 letters or numbers. “500” is fine.', tone: 'error' });
      return null;
    }
    if (!draft.cp && !draft.ep && !draft.sc && !draft.tickets) {
      toast('Add a reward first', { body: 'A treasure with no reward is just litter.', tone: 'error' });
      return null;
    }
    const stepUp = await requestStepUp({
      action: 'code.create',
      entityType: 'code',
      entityId: null,
      summary: `Create secret code ${code}${draft.locationNote ? ` · ${draft.locationNote}` : ''}`,
      detail: `Rewards ${draft.cp} CP / ${draft.ep} EP / ${draft.sc} SC${draft.tickets ? ` / ${draft.tickets} draw ticket` : ''}. ${modeCopy(draft.mode)}.`,
      fast: false
    });
    if (!stepUp) return null;

    try {
      if (!isDemo) {
        await api.post(
          '/admin/codes',
          {
            code,
            generate: false,
            iconKey: draft.iconKey,
            label: draft.label || draft.locationNote || 'Secret treasure',
            locationNote: draft.locationNote,
            hint: draft.hint,
            roomTag: draft.roomTag,
            awards: { cp: draft.cp, ep: draft.ep, sc: draft.sc, drawTickets: draft.tickets },
            redemptionMode: draft.mode,
            perUserLimit: 1,
            maxRedemptions: draft.mode === 'single_use' ? 1 : 5,
            expiresAt: expiryIso(draft)
          },
          { stepUp }
        );
      }
      const created: SecretCode = {
        id: `sc_${Date.now().toString(36)}`,
        code,
        printable: printableCode(code),
        label: draft.label || draft.locationNote || 'Secret treasure',
        locationNote: draft.locationNote,
        hint: draft.hint,
        iconKey: draft.iconKey,
        roomTag: draft.roomTag,
        awards: { cp: draft.cp, ep: draft.ep, sc: draft.sc, drawTickets: draft.tickets },
        redemptionMode: draft.mode,
        perUserLimit: 1,
        maxRedemptions: draft.mode === 'single_use' ? 1 : 5,
        redemptionCount: 0,
        distinctUsers: 0,
        status: 'redeemable',
        expiresAt: expiryIso(draft),
        createdAt: new Date().toISOString(),
        lastRedeemedAt: null,
        redemptions: []
      };
      setData((current) => [created, ...(current ?? [])]);
      toast('Secret code created', { body: `${printableCode(code)} · add it to the print queue`, tone: 'success' });
      return created;
    } catch (caught) {
      toast('Could not create the code', { body: errorMessage(caught), tone: 'error', duration: 6000 });
      return null;
    }
  }, [api, isDemo, requestStepUp, setData, toast]);

  const revokeCode = useCallback(async (code: SecretCode) => {
    const stepUp = await requestStepUp({
      action: 'code.revoke',
      entityType: 'code',
      entityId: code.id,
      summary: `Revoke code ${code.code}`,
      detail: 'Already-redeemed rewards are untouched. The slip stops working immediately.',
      danger: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) await api.post(`/admin/codes/${code.id}/deactivate`, {}, { stepUp });
      setData((current) => current?.map((item) => (item.id === code.id ? { ...item, status: 'inactive' } : item)));
      setRevokeFor(null);
      setDetailFor(null);
      toast('Code revoked', { body: code.code, tone: 'info' });
    } catch (caught) {
      toast('Could not revoke', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, requestStepUp, setData, toast]);

  const extendCode = useCallback(async (code: SecretCode) => {
    const next = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const stepUp = await requestStepUp({
      action: 'code.update',
      entityType: 'code',
      entityId: code.id,
      summary: `Extend ${code.code} by 30 days`,
      detail: `New expiry ${shortDate(next)}. The hidden slip stays exactly where it is.`,
      fast: true
    });
    if (!stepUp) return;
    try {
      if (!isDemo) await api.patch(`/admin/codes/${code.id}`, { expiresAt: next }, { stepUp });
      setData((current) =>
        current?.map((item) => (item.id === code.id ? { ...item, expiresAt: next, status: item.status === 'expired' ? 'redeemable' : item.status } : item))
      );
      toast('Expiry extended', { body: `${code.code} now good until ${shortDate(next)}`, tone: 'success' });
    } catch (caught) {
      toast('Could not extend', { body: errorMessage(caught), tone: 'error' });
    }
  }, [api, isDemo, requestStepUp, setData, toast]);

  const saveBatch = async () => {
    if (!batch) return;
    const stepUp = await requestStepUp({
      action: 'code.batch',
      entityType: 'code',
      entityId: null,
      summary: `Print ${batch.length} one-time slips`,
      detail: 'Each code can be found once, then it is used forever. There is no QR code.',
      fast: false,
    });
    if (!stepUp) return;
    try {
      await api.post('/admin/codes/batch', {
        codes: batch.map((row) => ({
          code: row.code,
          iconKey: row.iconKey,
          label: 'Paper slip',
          awards: { cp: 0, ep: 0, sc: row.sc, drawTickets: 0 },
          redemptionMode: 'single_use',
        })),
      }, { stepUp });
      toast(`${batch.length} slips are ready to print`, { tone: 'success' });
      setBatch(null);
      setPrintOpen(true);
      reload();
    } catch (caught) {
      toast('Those slips were not saved', { body: errorMessage(caught), tone: 'error' });
    }
  };

  return (
    <div class="wc-page">
      <div class="wc-pagehead">
        <div class="wc-pagehead__text">
          <div class="wc-pagehead__eyebrow">Treasure hunt · physical proof, instant reward</div>
          <h1 class="wc-h1">Secret codes</h1>
          <p class="wc-pagehead__sub">
            {stats.found} of {codes.length} found · {stats.live} still hidden
            {stats.stale ? ` · ${stats.stale} hidden 3+ weeks (maybe too hard)` : ''}
          </p>
        </div>
        <div class="wc-pagehead__actions">
          <Btn variant="secondary" icon={<Printer size={16} />} onClick={() => setPrintOpen(true)} disabled={!codes.length}>
            Print slips
          </Btn>
          <Btn variant="secondary" onClick={() => setBatch(Array.from({ length: 8 }, (_, index) => ({
            code: generateSecretCode(),
            sc: 10,
            iconKey: CODE_ICONS[index % CODE_ICONS.length]!.key,
          })))}>
            Print a batch
          </Btn>
          <Btn variant="ink" icon={<Gift size={16} />} onClick={() => setComposerOpen(true)}>
            New code
          </Btn>
        </div>
      </div>

      {isDemo ? (
        <div class="wc-note wc-note--preview">
          <Sparkles size={16} />
          <p><strong>Preview data.</strong> Codes are generated locally; nothing is written to the database.</p>
        </div>
      ) : null}

      <div class="wc-codehero">
        <div class="wc-codehero__copy">
          <h2>Write it. Hide it. Let them find it.</h2>
          <p>
            A code on a slip of paper <em>is</em> the proof of cleaning — no review queue. Hide it wherever the deep clean needs to
            happen, and the reward lands the second a kid types it in.
          </p>
          <div class="wc-codehero__facts">
            <span><strong>{stats.totalRedemptions}</strong> finds so far</span>
            <span><strong>{settings.pointsPerDollar}</strong> pts = $1</span>
            <span><strong>5</strong> tries / 30 min per kid</span>
          </div>
        </div>
        <div class="wc-codehero__slip wc-slip" aria-hidden="true">
          <span class="wc-slip__brand">WOBBLY CHORES</span>
          <span class="wc-slip__label">SECRET CODE</span>
          <span class="wc-slip__code">SPAR K9K</span>
          <span class="wc-slip__reward">+50 🪙 · +50 ✨</span>
          <span class="wc-slip__line">hide: ______________</span>
        </div>
      </div>

      <div class="wc-toolbar">
        <div class="wc-filters">
          {(['all', 'redeemable', 'exhausted', 'expired', 'inactive'] as const).map((status) => {
            const count = status === 'all' ? codes.length : codes.filter((code) => code.status === status).length;
            return (
              <Chip key={status} selected={statusFilter === status} onClick={() => setStatusFilter(status)}>
                {status === 'all' ? 'All' : status} <span class="wc-chip__count wc-num">{count}</span>
              </Chip>
            );
          })}
        </div>
        <SearchInput value={localQuery} onInput={setLocalQuery} placeholder="Code or hiding spot" />
      </div>

      {loadError ? <LoadError what="secret codes" message={loadError} onRetry={reload} /> : null}

      {loading && !codes.length ? <div class="wc-skeleton wc-skeleton--list" /> : null}

      {!loading && !filtered.length ? (
        <EmptyState
          emoji="🎁"
          title={codes.length ? 'No codes match that filter' : 'No secret codes yet'}
          body="Hide the first one under the couch cushions and watch a kid lose their mind over a slip of paper."
          action={<Btn variant="ink" icon={<Gift size={16} />} onClick={() => setComposerOpen(true)}>Create a code</Btn>}
        />
      ) : null}

      <div class="wc-codelist">
        {filtered.map((code) => {
          const finder = code.redemptions?.[code.redemptions.length - 1];
          const stale = code.status === 'redeemable' && Date.now() - Date.parse(code.createdAt) > 21 * 86_400_000;
          return (
            <Card key={code.id} class={cls('wc-codecard', code.status !== 'redeemable' && 'is-muted')}>
              <div class="wc-codecard__top">
                <button type="button" class="wc-codecard__codebtn" onClick={() => setDetailFor(code)} title="Open code details">
                  <span class="wc-codecard__mark" aria-hidden="true">{codeIcon(code.iconKey).emoji}</span>
                  <span class="wc-codecard__code wc-mono">{printableCode(code.code)}</span>
                  <span class="wc-codecard__label">{code.label}</span>
                </button>
                <div class="wc-codecard__status">
                  <Badge tone={STATUS_TONE[code.status]} dot>{code.status}</Badge>
                  {stale ? <Badge tone="amber">3+ weeks hidden</Badge> : null}
                </div>
              </div>

              <div class="wc-codecard__body">
                <div class="wc-codecard__rewards">
                  {code.awards.sc ? <span class="wc-reward wc-reward--sc">🪙 {code.awards.sc} SC</span> : null}
                  {code.awards.ep ? <span class="wc-reward wc-reward--ep">✨ {code.awards.ep} EP</span> : null}
                  {code.awards.cp ? <span class="wc-reward">📈 {code.awards.cp} CP</span> : null}
                  {code.awards.drawTickets ? <span class="wc-reward"><Ticket size={13} /> {code.awards.drawTickets} draw</span> : null}
                </div>
                <div class="wc-codecard__where">
                  <MapPin size={14} aria-hidden="true" />
                  <span>{code.locationNote || 'No hiding spot noted'}</span>
                  <Badge tone="neutral">parents only</Badge>
                </div>
                <div class="wc-codecard__meta">
                  <span>{modeCopy(code.redemptionMode)}</span>
                  <span>
                    {code.redemptionCount}/{code.maxRedemptions} found
                    {code.expiresAt ? ` · exp ${shortDate(code.expiresAt)}` : ' · never expires'}
                  </span>
                </div>
                {finder ? (
                  <div class="wc-codecard__found">
                    <Check size={13} aria-hidden="true" />
                    <strong>{finder.userName}</strong> found it {dayAndTime(finder.redeemedAt)}
                  </div>
                ) : null}
              </div>

              <div class="wc-codecard__actions">
                <CopyButton text={code.code} label="Copy code" size="sm" />
                <Btn size="sm" variant="ghost" icon={<Printer size={14} />} onClick={() => setPrintOpen(true)}>Slip</Btn>
                {code.expiresAt ? (
                  <Btn size="sm" variant="ghost" icon={<RefreshCw size={14} />} onClick={() => void extendCode(code)}>+30 days</Btn>
                ) : null}
                {code.status === 'redeemable' ? (
                  <Btn size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setRevokeFor(code)}>Revoke</Btn>
                ) : null}
              </div>
            </Card>
          );
        })}
      </div>

      <p class="wc-fineprint">
        Rate limit is a safety property, not a setting: 5 failed attempts per 30 minutes per child, then a cooling-off message.
        Hiding spots are never returned to a kid-facing endpoint, never appear in push copy.
      </p>

      <Sheet
        open={batch !== null}
        onClose={() => setBatch(null)}
        title="Print a batch"
        subtitle="Random words you can edit. Set the coins, then print. Each slip works once."
        width={640}
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setBatch(null)}>Cancel</Btn>
            <Btn variant="ink" onClick={() => void saveBatch()}>Save and print</Btn>
          </div>
        }
      >
        <div class="wc-codelist">
          {(batch ?? []).map((row, index) => (
            <div key={index} class="wc-grid wc-grid--3">
              <TextField
                label="Code"
                value={row.code}
                onInput={(value) => setBatch((current) => current?.map((item, itemIndex) => itemIndex === index ? { ...item, code: value.toUpperCase().replace(/[^A-Z0-9]/g, '') } : item) ?? null)}
              />
              <Stepper label="Coins" value={row.sc} min={5} max={200} step={5} onChange={(value) => setBatch((current) => current?.map((item, itemIndex) => itemIndex === index ? { ...item, sc: value } : item) ?? null)} />
              <Select
                label="Picture"
                value={row.iconKey}
                onChange={(value) => setBatch((current) => current?.map((item, itemIndex) => itemIndex === index ? { ...item, iconKey: value } : item) ?? null)}
                options={CODE_ICONS.map((icon) => ({ value: icon.key, label: `${icon.emoji} ${icon.label}` }))}
              />
            </div>
          ))}
        </div>
      </Sheet>
      <CodeComposerSheet
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreate={createCode}
        onPrint={(code) => { setComposerOpen(false); setPrintOpen(true); }}
        pointsPerDollar={settings.pointsPerDollar}
        rooms={roomsState.rooms}
        roomsFallback={roomsState.fallback}
        roomsError={roomsState.error}
        onRetryRooms={roomsState.reload}
      />

      <PrintSheet
        open={printOpen}
        codes={codes}
        onClose={() => setPrintOpen(false)}
        timeZone={settings.timezone}
      />

      <Sheet
        open={Boolean(detailFor)}
        onClose={() => setDetailFor(null)}
        title={detailFor ? printableCode(detailFor.code) : ''}
        subtitle={detailFor?.label}
        width={520}
        footer={
          detailFor ? (
            <div class="wc-sheet__actions wc-sheet__actions--split">
              <Btn variant="ghost" icon={<Trash2 size={14} />} onClick={() => setRevokeFor(detailFor)}>Revoke</Btn>
              <Btn variant="secondary" icon={<Printer size={15} />} onClick={() => { setDetailFor(null); setPrintOpen(true); }}>Print slip</Btn>
            </div>
          ) : null
        }
      >
        {detailFor ? (
          <>
            <div class="wc-slipdetail">
              <span class="wc-slipdetail__code wc-mono">{printableCode(detailFor.code)}</span>
              <Badge tone={STATUS_TONE[detailFor.status]} dot>{detailFor.status}</Badge>
            </div>
            <KeyValue
              rows={[
                { key: 'Rewards', value: `${detailFor.awards.sc} SC · ${detailFor.awards.ep} EP · ${detailFor.awards.cp} CP${detailFor.awards.drawTickets ? ` · ${detailFor.awards.drawTickets} ticket` : ''}` },
                { key: 'Hiding spot', value: detailFor.locationNote || '—' },
                { key: 'Scope', value: modeCopy(detailFor.redemptionMode) },
                { key: 'Found', value: `${detailFor.redemptionCount} of ${detailFor.maxRedemptions}` },
                { key: 'Expires', value: detailFor.expiresAt ? shortDate(detailFor.expiresAt) : 'Never' },
                { key: 'Created', value: dayAndTime(detailFor.createdAt) }
              ]}
              dense
            />
            <SectionLabel>Who found it</SectionLabel>
            {detailFor.redemptions?.length ? (
              <ul class="wc-finderlist">
                {detailFor.redemptions.map((redemption) => (
                  <li key={`${redemption.userId}_${redemption.redeemedAt}`}>
                    <span class="wc-finderlist__name">{redemption.userName}</span>
                    <span class="wc-muted wc-small">{dayAndTime(redemption.redeemedAt)}</span>
                    <span class="wc-num wc-small">+{redemption.awards.sc} 🪙</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p class="wc-muted wc-small">Still hidden. No redemptions yet.</p>
            )}
            {detailFor.hint ? (
              <div class="wc-note">
                <MapPin size={15} />
                <p><strong>Hint shown to the kid:</strong> {detailFor.hint}</p>
              </div>
            ) : null}
          </>
        ) : null}
      </Sheet>

      <Sheet
        open={Boolean(revokeFor)}
        onClose={() => setRevokeFor(null)}
        title="Revoke this code?"
        subtitle={revokeFor?.code}
        width={420}
        side="center"
        footer={
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => setRevokeFor(null)}>Keep it</Btn>
            <Btn variant="danger" onClick={() => revokeFor && void revokeCode(revokeFor)}>Revoke code</Btn>
          </div>
        }
      >
        <p class="wc-prose">
          The slip stops working immediately. Rewards already found are not clawed back. If the paper is still hidden, take it out
          of the house so a kid does not find a dead code and feel cheated.
        </p>
      </Sheet>
    </div>
  );
}

/* ----------------------------------------------------------------- composer */

export function CodeComposerSheet({
  open,
  onClose,
  onCreate,
  onPrint,
  pointsPerDollar,
  rooms,
  roomsFallback,
  roomsError,
  onRetryRooms
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (draft: CodeDraft) => Promise<SecretCode | null>;
  onPrint: (code: SecretCode) => void;
  pointsPerDollar: number;
  rooms: RoomOption[];
  roomsFallback: boolean;
  roomsError: string | null;
  onRetryRooms: () => void;
}) {
  const [draft, setDraft] = useState<CodeDraft>(newDraft);
  /* The draft's room must be one of the household's real rooms (from GET /api/v1/rooms). */
  useEffect(() => {
    if (rooms.length && !rooms.some((room) => room.roomTag === draft.roomTag)) {
      setDraft((current) => ({ ...current, roomTag: rooms[0].roomTag }));
    }
  }, [rooms, draft.roomTag]);
  const [created, setCreated] = useState<SecretCode | null>(null);
  const [saving, setSaving] = useState(false);
  /* Validate on SUBMIT only: the length rule is helper text while typing, errors appear after a failed submit
     and the typed code is never cleared. Joe item 7: any length 1–24, letters or numbers. */
  const [submitted, setSubmitted] = useState(false);

  const update = <K extends keyof CodeDraft>(key: K, value: CodeDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const ambiguous = ambiguousChars(draft.code);
  const codeInvalid = !isValidCode(draft.code);
  const codeError = submitted && codeInvalid
    ? 'Use 1–24 letters or numbers.'
    : null;
  const value = draft.cp + draft.ep + draft.sc;
  const canCreate = Boolean(draft.locationNote.trim() || draft.label.trim());

  const reset = () => {
    setDraft(newDraft());
    setCreated(null);
    setSaving(false);
    setSubmitted(false);
  };

  return (
    <Sheet
      open={open}
      onClose={() => { onClose(); window.setTimeout(reset, 200); }}
      title={created ? 'Code created' : 'New secret code'}
      subtitle={created ? 'Write it on a slip and hide it in the dirty spot.' : 'The slip is the proof. Rewards land instantly.'}
      width={560}
      footer={
        created ? (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => { onClose(); window.setTimeout(reset, 200); }}>Done</Btn>
            <Btn variant="ink" icon={<Printer size={16} />} onClick={() => onPrint(created)}>Print this slip</Btn>
          </div>
        ) : (
          <div class="wc-sheet__actions">
            <Btn variant="ghost" onClick={() => { onClose(); window.setTimeout(reset, 200); }}>Cancel</Btn>
            <Btn
              variant="ink"
              icon={<Gift size={15} />}
              loading={saving}
              disabled={!canCreate}
              onClick={async () => {
                setSubmitted(true);
                if (codeInvalid) return;
                setSaving(true);
                const result = await onCreate(draft);
                setSaving(false);
                if (result) setCreated(result);
              }}
            >
              Create + add to print queue
            </Btn>
          </div>
        )
      }
    >
      {created ? (
        <div class="wc-created">
          <div class="wc-created__slip">
            <span class="wc-slip__brand">WOBBLY CHORES</span>
            <span class="wc-slip__icon" data-testid="slip-icon" role="img" aria-label={codeIcon(created.iconKey).label}>{codeIcon(created.iconKey).emoji}</span>
            <span class="wc-slip__label">SECRET CODE</span>
            <span class="wc-slip__code">{printableCode(created.code)}</span>
            <span class="wc-slip__reward">
              {created.awards.sc ? `+${created.awards.sc} 🪙 ` : ''}
              {created.awards.ep ? `+${created.awards.ep} ✨` : ''}
            </span>
            <span class="wc-slip__line">hide: {created.locationNote.slice(0, 22) || '____________'}</span>
          </div>
          <div class="wc-created__meta">
            <p><strong>Write it exactly like this.</strong> The kid retypes it holding the slip at an angle — capitals don't matter, but the letters do.</p>
            <KeyValue
              rows={[
                { key: 'Hiding spot', value: created.locationNote || '—' },
                { key: 'Scope', value: modeCopy(created.redemptionMode) },
                { key: 'Value', value: `${created.awards.sc} SC · ${created.awards.ep} EP · ${created.awards.cp} CP ≈ ${moneyFromPoints(created.awards.cp + created.awards.ep + created.awards.sc, pointsPerDollar)}` }
              ]}
              dense
            />
            <CopyButton text={created.code} label="Copy code" />
          </div>
        </div>
      ) : (
        <>
          <div class="wc-codegen">
            <Field label="Code" hint="Any length up to 24 — letters or numbers. “500” or “UNDER THE COUCH 7” both work." error={codeError}>
              <input
                class="wc-input wc-codeinput wc-mono"
                data-testid="code-input"
                value={draft.code}
                maxLength={24}
                inputMode="text"
                autoCapitalize="characters"
                autoCorrect="off"
                autoComplete="off"
                spellcheck={'false' as unknown as boolean}
                onInput={(event) => {
                  const next = (event.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
                  setDraft((current) => ({ ...current, code: next, generate: false }));
                }}
              />
            </Field>
            <Btn
              variant="secondary"
              icon={<Wand2 size={15} />}
              onClick={() => setDraft((current) => ({ ...current, code: generateSecretCode(), generate: true }))}
            >
              Shuffle
            </Btn>
          </div>
            <p class="wc-fineprint">
            Type any word you want, such as CUSHION7. Capitals and spaces do not matter, so CUSH ION7 and cushion7 are the same code. 1–24 letters or numbers.
            {draft.generate ? ' Shuffle is only a suggestion — change it before you save.' : ''}
            {ambiguous.length > 0 && <> Heads up: <span class="wc-mono">{ambiguous.join(', ')}</span> can be misread by a kid at an angle — still allowed.</>}
          </p>

          <SectionLabel>Reward</SectionLabel>
          <div class="wc-grid wc-grid--3">
            <Stepper label="Store Coins" value={draft.sc} onChange={(value) => update('sc', value)} min={0} max={500} step={10} suffix="SC" />
            <Stepper label="Evolution" value={draft.ep} onChange={(value) => update('ep', value)} min={0} max={500} step={10} suffix="EP" />
            <Stepper label="Chore points" value={draft.cp} onChange={(value) => update('cp', value)} min={0} max={500} step={10} suffix="CP" />
          </div>
          <div class="wc-grid wc-grid--2">
            <Stepper label="Card draw tickets" value={draft.tickets} onChange={(value) => update('tickets', value)} min={0} max={5} suffix="🃏" />
            <div class="wc-valuehint">
              <span class="wc-valuehint__big wc-num">{value} pts</span>
              <span>≈ {moneyFromPoints(value, pointsPerDollar)} at {pointsPerDollar} pts = $1</span>
              <small>So a parent does not mint $5 for wiping a counter.</small>
            </div>
          </div>

          <SectionLabel>Picture on the slip</SectionLabel>
          <div class="wc-chipgrid" role="group" aria-label="Slip picture">
            {CODE_ICONS.map((icon) => (
              <Chip
                key={icon.key}
                selected={draft.iconKey === icon.key}
                onClick={() => update('iconKey', icon.key)}
                title={icon.label}
              >
                <span aria-hidden="true">{icon.emoji}</span> {icon.label}
              </Chip>
            ))}
          </div>
          <SectionLabel>Where did you hide it? <span class="wc-muted">parents only</span></SectionLabel>
          <TextField
            value={draft.locationNote}
            onInput={(value) => update('locationNote', value)}
            placeholder="Behind living room couch, taped to the frame"
            maxLength={90}
            required
          />
          <div class="wc-chipgrid">
            {HIDING_SPOTS.map((spot) => (
              <Chip key={spot.label} selected={draft.locationNote === spot.note} onClick={() => update('locationNote', spot.note)}>
                {spot.emoji} {spot.label}
              </Chip>
            ))}
          </div>
          <RoomsStatus fallback={roomsFallback} error={roomsError} onRetry={onRetryRooms} />
          <div class="wc-grid wc-grid--2">
            <Select
              label="Room"
              value={draft.roomTag}
              onChange={(value) => update('roomTag', value)}
              options={rooms.map((room) => ({ value: room.roomTag, label: `${room.emoji} ${room.name}` }))}
            />
            <TextField
              label="Label (parent shorthand)"
              value={draft.label}
              onInput={(value) => update('label', value)}
              placeholder="Under the couch cushions"
              maxLength={60}
            />
          </div>
          <TextField
            label="Hint (optional). A kid who is one letter off sees this. The hiding spot stays private."
            value={draft.hint}
            onInput={(value) => update('hint', value)}
            placeholder="Look where the remote always falls."
            maxLength={90}
          />

          <SectionLabel>Who can find it?</SectionLabel>
          <Segmented
            value={draft.mode}
            onChange={(value) => update('mode', value)}
            options={[
              { value: 'single_use', label: 'Single-use · first finder' },
              { value: 'per_child', label: 'Per-child · everyone once' }
            ]}
            block
          />
          <p class="wc-fineprint">
            {draft.mode === 'single_use'
              ? 'One slip, one winner. Best for a high-value reward hidden in one spot.'
              : 'Each of the 5 kids can redeem it once — best for “everybody clean your room” hunts.'}
          </p>

          <div class="wc-grid wc-grid--2">
            <Select
              label="Expires"
              value={draft.expires}
              onChange={(value) => update('expires', value)}
              options={[
                { value: 'never', label: 'Never' },
                { value: '30', label: 'In 30 days' },
                { value: '60', label: 'In 60 days' },
                { value: '90', label: 'In 90 days' }
              ]}
            />
            <div class="wc-expiryhint">
              <CalendarClock size={16} />
              <div>
                <strong>{draft.expires === 'never' ? 'No expiry' : `Expires ${shortDate(expiryIso(draft) ?? '')}`}</strong>
                <span>Expired codes stay listed, greyed out, and can be extended by 30 days.</span>
              </div>
            </div>
          </div>
        </>
      )}
    </Sheet>
  );
}

/* -------------------------------------------------------------------- print */

function PrintSheet({
  open,
  codes,
  onClose,
  timeZone
}: {
  open: boolean;
  codes: SecretCode[];
  onClose: () => void;
  timeZone: string;
}) {
  const [selected, setSelected] = useState<string[] | null>(null);
  const [showRewards, setShowRewards] = useState(false);

  const defaultSelection = useMemo(
    () => codes.filter((code) => code.status === 'redeemable').map((code) => code.id),
    [codes]
  );
  const active = selected ?? defaultSelection;
  const chosen = codes.filter((code) => active.includes(code.id));
  const pages = Math.ceil(chosen.length / 6);

  if (!open) return null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Print slips"
      subtitle={`${chosen.length} selected · 6 per page · black on white, dashed cut lines`}
      width={720}
      footer={
        <div class="wc-sheet__actions wc-sheet__actions--split">
          <Toggle checked={showRewards} onChange={setShowRewards} label="Show rewards on slips" compact />
          <div class="wc-row-actions">
            <Btn variant="ghost" onClick={onClose}>Close</Btn>
            <Btn variant="ink" icon={<Printer size={16} />} onClick={() => window.print()} disabled={!chosen.length}>
              Print {chosen.length} slip{chosen.length === 1 ? '' : 's'}
            </Btn>
          </div>
        </div>
      }
    >
      <div class="wc-printcontrols">
        <p class="wc-fineprint">
          Rewards are hidden by default: a slip that says “+50” tells the kid the value before they clean. The code is 28pt so it
          can be retyped while held at an angle.
        </p>
        <div class="wc-printcontrols__list">
          {codes.map((code) => (
            <Chip
              key={code.id}
              selected={active.includes(code.id)}
              onClick={() => {
                const next = active.includes(code.id) ? active.filter((id) => id !== code.id) : [...active, code.id];
                setSelected(next);
              }}
            >
              <span class="wc-mono">{printableCode(code.code)}</span>
              {code.status !== 'redeemable' ? <span class="wc-muted">· {code.status}</span> : null}
            </Chip>
          ))}
        </div>
        <p class="wc-small wc-muted">Clock: {timeZone} · {pages} page{pages === 1 ? '' : 's'}</p>
      </div>

      <div class="wc-printsheet">
        <div class="wc-printsheet__head">
          <strong>Wobbly Chores</strong>
          <span>Secret code slips · cut on the dashed lines</span>
        </div>
        <div class="wc-printgrid">
          {chosen.map((code) => (
            <div class="wc-slip" key={code.id}>
              <span class="wc-slip__brand">WOBBLY CHORES</span>
              <span class="wc-slip__label">SECRET CODE</span>
              <span class="wc-slip__code">{printableCode(code.code)}</span>
              {showRewards ? (
                <span class="wc-slip__reward">
                  {code.awards.sc ? `+${code.awards.sc} coins ` : ''}
                  {code.awards.ep ? `+${code.awards.ep} glow ` : ''}
                  {code.awards.drawTickets ? `+${code.awards.drawTickets} card` : ''}
                </span>
              ) : null}
              <span class="wc-slip__line">hide: ________________________</span>
              <span class="wc-slip__foot">Found it? Tap 🎁 in the app and type the code.</span>
            </div>
          ))}
          {Array.from({ length: Math.max(0, pages * 6 - chosen.length) }).map((_, index) => (
            <div class="wc-slip wc-slip--blank" key={`blank_${index}`} />
          ))}
        </div>
        <p class="wc-printsheet__foot">Hiding-spot notes never appear on the slip and are never sent to a kid device.</p>
      </div>
    </Sheet>
  );
}
