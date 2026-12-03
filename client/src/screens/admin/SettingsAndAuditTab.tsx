import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import {
  AlertTriangle,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  Filter,
  KeyRound,
  Lock,
  MessageSquare,
  Save,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Users,
  X
} from 'lucide-preact';
import { errorMessage, PREVIEW_MODE } from './api';
import { kidsOf, useAdmin } from './context';
import {
  demoAiConfig,
  demoApprovals,
  demoAudit,
  demoChatLogs,
  demoConfig,
  demoModels,
  demoSettings,
  IANA_TIMEZONES
} from './demo';
import { useAsync } from './hooks';
import type {
  AdminApproval,
  AdminConfig,
  AiConfig,
  AiTestResult,
  AuditEntry,
  ChatLogEntry,
  TierKey
} from './types';
import {
  Avatar,
  Badge,
  Btn,
  Card,
  CardHead,
  Chip,
  CopyButton,
  EmptyState,
  Field,
  HoldButton,
  KeyValue,
  SearchInput,
  SectionLabel,
  Segmented,
  Select,
  Sheet,
  Spinner,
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
  downloadCsv,
  inQuietHours,
  moneyFromPoints,
  nowLabel,
  shortDate,
  shortTime,
  signed,
  timeAgo,
  to12h
} from './utils';

type SettingsSection = 'security' | 'points' | 'economy' | 'labs' | 'ai' | 'chat' | 'audit';

const SECTION_OPTIONS: Array<{ value: SettingsSection; label: string; icon: ComponentChildren }> = [
  { value: 'security', label: 'Security', icon: <ShieldCheck size={15} /> },
  { value: 'points', label: 'Points', icon: <Sparkles size={15} /> },
  { value: 'economy', label: 'Economy', icon: <Lock size={15} /> },
  { value: 'labs', label: 'Labs', icon: <Sparkles size={15} /> },
  { value: 'ai', label: 'AI chat', icon: <Bot size={15} /> },
  { value: 'chat', label: 'Chat logs', icon: <MessageSquare size={15} /> },
  { value: 'audit', label: 'Audit log', icon: <ScrollText size={15} /> }
];

/* `preact.ComponentChildren` above resolves through the JSX namespace at build
   time; the alias keeps the option table readable. */

function normalizeConfig(payload: unknown): AdminConfig {
  if (!payload) return {};
  if (Array.isArray(payload)) {
    const map: AdminConfig = {};
    (payload as Array<{ key?: string; value?: string | number | boolean }>).forEach((row) => {
      if (row.key) map[row.key] = row.value as string | number | boolean;
    });
    return map;
  }
  if (typeof payload === 'object' && 'config' in (payload as Record<string, unknown>)) {
    return normalizeConfig((payload as { config: unknown }).config);
  }
  return payload as AdminConfig;
}

const CONFIG_KEYS = {
  pointsPerDollar: 'economy.points_per_dollar',
  resetMode: 'tier.reset_mode',
  penaltyPct: 'penalty.recheck_pct',
  freeSendbacks: 'penalty.free_sendbacks',
  timezone: 'family.timezone',
  quietStart: 'quiet_hours.start',
  quietEnd: 'quiet_hours.end'
} as const;

const EMPTY_AI_CONFIG: AiConfig = {
  enabled: false,
  baseUrl: '',
  apiKey: '',
  model: '',
  maxReplyChars: 280,
  logRetentionDays: 30
};

export function SettingsAndAuditTab({ query }: { query: string }) {
  const { api, user, role, demo, settings, users, requestStepUp, toast } = useAdmin();
  const [section, setSection] = useState<SettingsSection>('security');

  const configState = useAsync(
    async () => normalizeConfig(await api.get<unknown>('/admin/config')),
    [],
    demoConfig
  );
  const aiState = useAsync(() => api.get<AiConfig>('/admin/ai/config'), [], demoAiConfig);
  const chatState = useAsync(() => api.get<ChatLogEntry[]>('/admin/chat-logs', { limit: 100 }), [], demoChatLogs);
  const auditState = useAsync(() => api.get<AuditEntry[]>('/admin/audit', { limit: 100 }), [], demoAudit);
  const approvalsState = useAsync(
    () => api.get<AdminApproval[]>('/admin/approvals', { status: 'pending' }),
    [],
    demoApprovals
  );

  const isDemo = demo || configState.demo || auditState.demo;
  const config = configState.data ?? (PREVIEW_MODE ? demoConfig : {});
  const aiConfig = aiState.data ?? (PREVIEW_MODE ? demoAiConfig : EMPTY_AI_CONFIG);
  const loadFailures: Array<[string, string | null, () => void]> = [
    ['settings', configState.error, configState.reload],
    ['AI settings', aiState.error, aiState.reload],
    ['chat logs', chatState.error, chatState.reload],
    ['the audit trail', auditState.error, auditState.reload],
    ['pending approvals', approvalsState.error, approvalsState.reload]
  ];

  return (
    <div class="wc-page">
      <div class="wc-pagehead">
        <div class="wc-pagehead__text">
          <div class="wc-pagehead__eyebrow">Control centre · {user.displayName} · {role === 'admin' ? 'primary admin' : 'co-admin'}</div>
          <h1 class="wc-h1">Settings</h1>
          <p class="wc-pagehead__sub">
            Family time {nowLabel(settings.timezone)} · every change here writes an audit row with before/after values.
          </p>
        </div>
        <div class="wc-pagehead__actions">
          <Badge tone={role === 'admin' ? 'ink' : 'violet'} icon={<ShieldCheck size={12} />}>
            {role === 'admin' ? 'Primary admin · self-approves' : 'Co-admin · Joseph approves'}
          </Badge>
        </div>
      </div>

      {loadFailures.map(([what, error, retry]) => (error ? <LoadError key={what} what={what} message={error} onRetry={retry} /> : null))}

      {isDemo ? (
        <div class="wc-note wc-note--preview">
          <Sparkles size={16} />
          <p><strong>Preview data.</strong> Config edits are applied locally; no server is reachable.</p>
        </div>
      ) : null}

      <div class="wc-settingsnav">
        <Segmented value={section} onChange={setSection} options={SECTION_OPTIONS} size="sm" ariaLabel="Settings sections" />
      </div>

      {section === 'security' ? (
        <SecuritySection
          role={role}
          approvals={approvalsState.data ?? []}
          approvalsDemo={approvalsState.demo}
          onDecide={async (approval, decision) => {
            try {
              if (!isDemo) {
                await api.post(`/admin/approvals/${approval.id}/decide`, { decision });
              }
              approvalsState.setData((current) => current?.filter((item) => item.id !== approval.id));
              toast(decision === 'approve' ? 'Approval granted' : 'Approval denied', {
                body: `${approval.initiatorName} · ${approval.action}`,
                tone: decision === 'approve' ? 'success' : 'info'
              });
            } catch (caught) {
              toast('Could not record that decision', { body: errorMessage(caught), tone: 'error' });
            }
          }}
          onChangePin={async (currentPin, newPin) => {
            try {
              if (!isDemo) await api.post('/auth/pin', { currentPin, newPin });
              toast('PIN changed', { body: 'Other sessions for this account were signed out.', tone: 'success' });
              return true;
            } catch (caught) {
              toast('PIN not changed', { body: errorMessage(caught), tone: 'error' });
              return false;
            }
          }}
          toast={toast}
        />
      ) : null}

      {section === 'points' && role !== 'admin' ? (
        <p class="wc-fineprint" data-testid="owner-only-points">Points adjustments are owner-only. Ask Joseph to change them.</p>
      ) : null}

      {section === 'points' && role === 'admin' ? (
        <PointsSection
          kids={kidsOf(users)}
          demo={isDemo}
          onSubmit={async (payload) => {
            const target = users.find((candidate) => candidate.id === payload.userId);
            const stepUp = await requestStepUp({
              action: 'points.adjust',
              entityType: 'user',
              entityId: payload.userId,
              summary: `Adjust ${target?.displayName ?? 'a kid'} by ${signed(payload.cp)} CP / ${signed(payload.ep)} EP / ${signed(payload.sc)} SC`,
              detail: `Reason: “${payload.reason}”${payload.countsTowardTier ? ' · counts toward tier' : ' · does not count toward tier'}. This writes a ledger row and an audit row.`,
              danger: payload.cp < 0 || payload.ep < 0 || payload.sc < 0
            });
            if (!stepUp) return false;
            try {
              if (!isDemo) await api.post('/admin/points-adjust', payload, { stepUp });
              toast('Points adjusted', {
                body: `${target?.displayName ?? 'Kid'} · ${signed(payload.cp)} CP · ${signed(payload.ep)} EP · ${signed(payload.sc)} SC`,
                tone: 'success'
              });
              return true;
            } catch (caught) {
              toast('Adjustment failed', { body: errorMessage(caught), tone: 'error' });
              return false;
            }
          }}
        />
      ) : null}

      {section === 'economy' && role !== 'admin' ? (
        <p class="wc-fineprint" data-testid="owner-only-economy">Economy settings are owner-only. Ask Joseph to change them.</p>
      ) : null}

      {section === 'economy' && role === 'admin' ? (
        <EconomySection
          config={config}
          timezone={settings.timezone}
          onSave={async (patch) => {
            const changed = Object.keys(patch);
            const risky = changed.includes(CONFIG_KEYS.resetMode);
            const stepUp = await requestStepUp({
              action: 'config.update',
              entityType: 'config',
              entityId: changed.join(','),
              summary: `Update ${changed.length} household setting${changed.length === 1 ? '' : 's'}`,
              detail: changed.map((key) => `${key} → ${String((patch as Record<string, unknown>)[key])}`).join(' · '),
              danger: risky,
              fast: !risky
            });
            if (!stepUp) return false;
            try {
              if (!isDemo) await api.put('/admin/config', patch, { stepUp });
              configState.setData((current) => ({ ...(current ?? {}), ...patch }));
              toast('Settings saved', { body: risky ? 'Tier reset mode changed — it applies at the next monthly reset.' : 'New values apply immediately.', tone: 'success' });
              return true;
            } catch (caught) {
              toast('Could not save settings', { body: errorMessage(caught), tone: 'error' });
              return false;
            }
          }}
        />
      ) : null}

      {section === 'labs' && role !== 'admin' ? (
        <p class="wc-fineprint" data-testid="owner-only-labs">Experimental feature switches are owner-only. Ask Joseph to change them.</p>
      ) : null}

      {section === 'labs' && role === 'admin' ? (
        <LabsSection
          api={api}
          config={config}
          demo={isDemo}
          requestStepUp={requestStepUp}
          onSaved={(patch) => configState.setData((current) => ({ ...(current ?? {}), ...patch }))}
          toast={toast}
        />
      ) : null}

      {section === 'ai' && role !== 'admin' ? (
        <p class="wc-fineprint" data-testid="owner-only-ai">AI pet chat settings are owner-only. Ask Joseph to change them.</p>
      ) : null}

      {section === 'ai' && role === 'admin' ? (
        <AiSection
          config={aiConfig}
          kids={kidsOf(users)}
          modelsAvailable={PREVIEW_MODE ? demoModels : []}
          loading={aiState.loading}
          demo={isDemo}
          onFetchModels={async (baseUrl) => {
            try {
              if (isDemo) return demoModels;
              return await api.listModels(baseUrl);
            } catch (caught) {
              toast('Could not reach that provider', { body: errorMessage(caught), tone: 'error', duration: 6000 });
              return [];
            }
          }}
          onTest={async () => {
            if (isDemo) return { ok: true, stage: 'ok', message: 'Preview: connection test is simulated.', latencyMs: 240, model: 'demo' } as AiTestResult;
            try {
              return await api.post<AiTestResult>('/admin/ai/test', {});
            } catch (caught) {
              return { ok: false, stage: 'network', message: errorMessage(caught) } as AiTestResult;
            }
          }}
          onSave={async (draft, optIn) => {
            const stepUp = await requestStepUp({
              action: 'ai.config',
              entityType: 'config',
              entityId: 'ai',
              summary: `${draft.enabled ? 'Enable' : 'Disable'} AI pet chat${draft.model ? ` · ${draft.model}` : ''}`,
              detail: `${draft.baseUrl || 'no provider'} · retention ${draft.logRetentionDays} days · parent-visible logs stay on.`,
              danger: false,
              fast: false
            });
            if (!stepUp) return false;
            try {
              let saved: AiConfig | null = null;
              if (!isDemo) {
                saved = await api.put<AiConfig>('/admin/ai/config', {
                  enabled: draft.enabled,
                  baseUrl: draft.baseUrl,
                  apiKey: draft.apiKey,
                  model: draft.model,
                  maxReplyChars: draft.maxReplyChars,
                  logRetentionDays: draft.logRetentionDays,
                  // Opt-ins ride along with the config write: one step-up token,
                  // one audit event, no half-saved child list.
                  perChildOptIn: optIn
                }, { stepUp });
              }
              // Show what the server stored (key masked / env ref), never the raw key that was typed.
              aiState.setData(saved ?? { ...draft });
              toast('AI settings saved', {
                body: draft.enabled ? 'Chat is live for opted-in kids.' : 'Chat is dormant — no calls leave the server.',
                tone: 'success'
              });
              return true;
            } catch (caught) {
              toast('Could not save AI settings', { body: errorMessage(caught), tone: 'error', duration: 6000 });
              return false;
            }
          }}
        />
      ) : null}

      {section === 'chat' ? (
        <ChatLogsSection
          logs={chatState.data ?? []}
          loading={chatState.loading}
          timezone={settings.timezone}
          retentionDays={aiConfig.logRetentionDays}
          aiEnabled={aiConfig.enabled}
        />
      ) : null}

      {section === 'audit' ? (
        <AuditSection
          entries={auditState.data ?? []}
          loading={auditState.loading}
          timezone={settings.timezone}
          query={query}
          onExport={(rows) => {
            downloadCsv(
              `wobbly-audit-${new Date().toISOString().slice(0, 10)}.csv`,
              rows.map((entry) => ({
                time: entry.createdAt,
                actor: entry.actorName,
                role: entry.actorRole,
                action: entry.action,
                entity: entry.entityType,
                entityId: entry.entityId,
                delta: entry.pointDelta ?? '',
                stepUp: entry.stepUp,
                localDay: entry.localDay,
                requestId: entry.requestId
              }))
            );
            toast('Audit CSV exported', { body: 'The export mirrors the current filter exactly and writes its own audit row.', tone: 'success' });
          }}
        />
      ) : null}
    </div>
  );
}

const LAB_FLAGS = [
  { key: 'ui.v2', title: 'Refreshed family UI', hint: 'Enable the new screen layout and component styles.' },
  { key: 'ui.gallery', title: 'Component gallery', hint: 'Allow grown-ups to inspect /#/dev/gallery.' },
  { key: 'engine3d.enabled', title: '3D pet renderer', hint: 'Enable Three.js pets for the species allowlist below.' },
  { key: 'house.v2', title: 'Multi-room house', hint: 'Enable the expandable house experience.' },
  { key: 'chores.steps_v2', title: 'Step-by-step chores', hint: 'Enable the new ADHD-friendly chore flow.' },
  { key: 'push.enabled', title: 'Web push notifications', hint: 'Allow opted-in devices to receive push notifications.' },
  { key: 'pets.social', title: 'Pet social interactions', hint: 'Enable pet-to-pet play and companionship.' },
  { key: 'avatar.ragdoll', title: 'Ragdoll avatar', hint: 'Enable the 3D Wobbly-style family avatar.' },
] as const;

function LabsSection({
  api,
  config,
  demo,
  requestStepUp,
  onSaved,
  toast
}: {
  api: ReturnType<typeof useAdmin>['api'];
  config: AdminConfig;
  demo: boolean;
  requestStepUp: ReturnType<typeof useAdmin>['requestStepUp'];
  onSaved: (patch: AdminConfig) => void;
  toast: ReturnType<typeof useAdmin>['toast'];
}) {
  const [saving, setSaving] = useState<string | null>(null);
  const [speciesDraft, setSpeciesDraft] = useState(String(config['engine3d.species'] ?? ''));

  useEffect(() => {
    setSpeciesDraft(String(config['engine3d.species'] ?? ''));
  }, [config['engine3d.species']]);

  const save = async (key: string, value: boolean | string) => {
    setSaving(key);
    try {
      const stepUp = await requestStepUp({
        action: 'config.update',
        entityType: 'config',
        summary: `Change experimental feature: ${key}`,
        detail: `${key} → ${String(value)}`,
        danger: value === true,
        fast: false
      });
      if (!stepUp) return;
      const patch = { [key]: value } as AdminConfig;
      if (!demo) await api.put('/admin/config', patch, { stepUp });
      onSaved(patch);
      toast('Feature setting saved', { body: `${key} is now ${String(value)}.`, tone: 'success' });
    } catch (caught) {
      toast('Could not save feature setting', { body: errorMessage(caught), tone: 'error' });
    } finally {
      setSaving(null);
    }
  };

  return (
    <div class="wc-stack">
      <Card>
        <CardHead title="Labs" subtitle="New features stay off until you turn them on. Each change is step-up protected and audited." />
        <div class="wc-stack">
          {LAB_FLAGS.map(({ key, title, hint }) => (
            <Toggle
              key={key}
              label={title}
              hint={hint}
              checked={config[key] === true || config[key] === '1'}
              disabled={saving !== null}
              onChange={(checked) => void save(key, checked)}
            />
          ))}
        </div>
      </Card>
      <Card>
        <CardHead title="3D species allowlist" subtitle="Comma-separated species IDs. Only allow a species after its model is tested." />
        <TextField
          label="Enabled species IDs"
          hint="Leave blank until the first 3D pet model is ready."
          value={speciesDraft}
          onInput={setSpeciesDraft}
          placeholder="capybara,axolotl"
          disabled={saving !== null}
        />
        <Btn
          variant="primary"
          disabled={saving !== null || speciesDraft === String(config['engine3d.species'] ?? '')}
          loading={saving === 'engine3d.species'}
          onClick={() => void save('engine3d.species', speciesDraft.split(',').map((item) => item.trim()).filter(Boolean).join(','))}
        >
          Save allowlist
        </Btn>
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ security */

function SecuritySection({
  role,
  approvals,
  approvalsDemo,
  onDecide,
  onChangePin,
  toast
}: {
  role: 'admin' | 'coadmin';
  approvals: AdminApproval[];
  approvalsDemo: boolean;
  onDecide: (approval: AdminApproval, decision: 'approve' | 'deny') => Promise<void>;
  onChangePin: (currentPin: string, newPin: string) => Promise<boolean>;
  toast: (message: string, options?: { body?: string; tone?: 'success' | 'error' | 'info' }) => void;
}) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [tested, setTested] = useState(false);

  const pinTooShort = newPin.length > 0 && newPin.length < 6;
  const mismatch = confirmPin.length > 0 && confirmPin !== newPin;
  const canSave = currentPin.length >= 4 && newPin.length >= 6 && !mismatch;

  return (
    <div class="wc-settingsgrid">
      <div class="wc-settingsgrid__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><ShieldCheck size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Parental gate</h2>
              <p class="wc-card__sub">PIN + hold-to-confirm · step-up tokens are single-use and expire in 15 minutes.</p>
            </div>
            <Badge tone="mint" dot>active</Badge>
          </div>

          <div class="wc-gate">
            <div class="wc-gate__copy">
              <p>
                Opening this area already required a 1.2s hold and a math question. Each sensitive action then needs its own
                confirmation:
              </p>
              <ol class="wc-steps">
                <li><strong>PIN</strong> — never enough on its own.</li>
                <li><strong>Hold 1.5s</strong> on the ring, showing exactly what will change.</li>
                <li>{role === 'admin' ? 'The token is minted and the change commits.' : 'Joseph gets a one-tap push; nothing commits until he approves.'}</li>
              </ol>
            </div>
            <HoldButton
              label={tested ? 'Gate confirmed' : 'Hold to test the gate'}
              sublabel={tested ? 'Ready' : '1.5 seconds'}
              icon={tested ? <Check size={18} /> : <ShieldCheck size={18} />}
              onComplete={() => {
                setTested(true);
                toast('Gate works', { body: 'That is the same hold used for every admin mutation.', tone: 'success' });
                window.setTimeout(() => setTested(false), 2400);
              }}
            />
          </div>

          <div class="wc-gate__note">
            <Lock size={14} />
            <p>
              A kid cannot approve a claim by guessing a PIN: without the hold there is no token, and every token is bound to one
              session, one action and one entity.
            </p>
          </div>
        </Card>

        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><KeyRound size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Change your PIN</h2>
              <p class="wc-card__sub">6 digits minimum. Other sessions for this account are signed out.</p>
            </div>
          </div>
          <div class="wc-grid wc-grid--3">
            <TextField label="Current PIN" type="password" inputMode="numeric" value={currentPin} onInput={(value) => setCurrentPin(value.replace(/\D/g, '').slice(0, 8))} maxLength={8} />
            <TextField label="New PIN" type="password" inputMode="numeric" value={newPin} onInput={(value) => setNewPin(value.replace(/\D/g, '').slice(0, 8))} maxLength={8} error={pinTooShort ? 'At least 6 digits.' : null} />
            <TextField label="Confirm new PIN" type="password" inputMode="numeric" value={confirmPin} onInput={(value) => setConfirmPin(value.replace(/\D/g, '').slice(0, 8))} maxLength={8} error={mismatch ? 'The two PINs do not match.' : null} />
          </div>
          <div class="wc-row-actions wc-row-actions--end">
            <Btn
              variant="ink"
              icon={<Save size={15} />}
              loading={saving}
              disabled={!canSave}
              onClick={async () => {
                setSaving(true);
                const ok = await onChangePin(currentPin, newPin);
                setSaving(false);
                if (ok) {
                  setCurrentPin('');
                  setNewPin('');
                  setConfirmPin('');
                }
              }}
            >
              Update PIN
            </Btn>
          </div>
        </Card>

        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><Users size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Co-admin approvals</h2>
              <p class="wc-card__sub">
                {role === 'admin'
                  ? 'Kimberly’s admin actions wait here for your one tap.'
                  : 'Your admin actions route to Joseph’s phone. You can still review the queue.'}
              </p>
            </div>
            {approvals.length ? <Badge tone="amber">{approvals.length} waiting</Badge> : <Badge tone="mint">clear</Badge>}
          </div>

          {approvals.length ? (
            <ul class="wc-approvals">
              {approvals.map((approval) => (
                <li key={approval.id}>
                  <div class="wc-approvals__main">
                    <p class="wc-approvals__who">{approval.initiatorName} <span class="wc-muted">· {approval.action}</span></p>
                    <p class="wc-approvals__what">{approval.summary}</p>
                    <p class="wc-approvals__meta">
                      requested {timeAgo(approval.requestedAt)} ago · expires {shortTime(approval.expiresAt)}
                    </p>
                  </div>
                  <div class="wc-row-actions">
                    <Btn size="sm" variant="ghost" icon={<X size={14} />} onClick={() => void onDecide(approval, 'deny')}>Deny</Btn>
                    <Btn size="sm" variant="mint" icon={<Check size={14} />} onClick={() => void onDecide(approval, 'approve')} disabled={role !== 'admin'}>
                      Approve
                    </Btn>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p class="wc-muted wc-small">
              Nothing waiting. {role === 'coadmin' ? 'Your next sensitive change will appear on Joseph’s phone.' : ''}
              {approvalsDemo ? ' (Preview data.)' : ''}
            </p>
          )}
        </Card>
      </div>

      <aside class="wc-settingsgrid__side">
        <Card class="wc-factcard">
          <SectionLabel>Session</SectionLabel>
          <KeyValue
            rows={[
              { key: 'Signed in as', value: `${role === 'admin' ? 'Joseph (admin)' : 'Kimberly (co-admin)'}` },
              { key: 'Step-up TTL', value: '15 minutes' },
              { key: 'Background lock', value: 'none — stays signed in; manual lock button only' },
              { key: 'Audit', value: 'append-only' },
              { key: 'Lost device', value: 'People tab → Lost device (revoke + replacement invite)' }
            ]}
            dense
          />
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>What needs a step-up</SectionLabel>
          <ul class="wc-bullets">
            <li>Approving or sending back claims</li>
            <li>Adjusting any balance</li>
            <li>Publishing, editing or archiving chores</li>
            <li>Creating or revoking secret codes</li>
            <li>Fulfilling or declining redemptions</li>
            <li>Changing config, roles or AI provider</li>
          </ul>
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>Never in the audit log</SectionLabel>
          <p class="wc-small wc-muted">
            PINs, API keys and session tokens. The AI key is write-only — reads return the last four characters only.
          </p>
        </Card>
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------- points */

function PointsSection({
  kids,
  demo,
  onSubmit
}: {
  kids: ReturnType<typeof kidsOf>;
  demo: boolean;
  onSubmit: (payload: { userId: string; cp: number; ep: number; sc: number; reason: string; countsTowardTier: boolean }) => Promise<boolean>;
}) {
  const toast = useToast();
  const [userId, setUserId] = useState(kids[0]?.id ?? '');
  const [cp, setCp] = useState(0);
  const [ep, setEp] = useState(0);
  const [sc, setSc] = useState(0);
  const [linked, setLinked] = useState(true);
  const [reason, setReason] = useState('');
  const [counts, setCounts] = useState(true);
  const [saving, setSaving] = useState(false);

  const kid = kids.find((candidate) => candidate.id === userId) ?? kids[0];

  const setLinkedValue = (value: number) => {
    setCp(value);
    if (linked) {
      setEp(value);
      setSc(value);
    }
  };

  const allZero = cp === 0 && ep === 0 && sc === 0;
  const canSubmit = Boolean(kid) && !allZero && reason.trim().length >= 3;

  return (
    <div class="wc-settingsgrid">
      <div class="wc-settingsgrid__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><Sparkles size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Adjust points</h2>
              <p class="wc-card__sub">The only manual way to move a balance. Reason is mandatory — it is the one thing the log cannot reconstruct.</p>
            </div>
          </div>

          <SectionLabel>Who</SectionLabel>
          <div class="wc-chipgrid">
            {kids.map((candidate) => (
              <Chip key={candidate.id} selected={userId === candidate.id} onClick={() => setUserId(candidate.id)}>
                <Avatar name={candidate.displayName} color={candidate.accentColor} size={18} />
                {candidate.displayName}
              </Chip>
            ))}
          </div>

          <div class="wc-grid wc-grid--3">
            <Stepper label="Chore points (CP)" value={cp} onChange={setLinkedValue} min={-500} max={500} step={5} allowNegative suffix="CP" />
            <Stepper label="Evolution (EP)" value={ep} onChange={(value) => { setEp(value); if (linked) setLinked(false); }} min={-500} max={500} step={5} allowNegative suffix="EP" />
            <Stepper label="Store coins (SC)" value={sc} onChange={(value) => { setSc(value); if (linked) setLinked(false); }} min={-500} max={500} step={5} allowNegative suffix="SC" />
          </div>

          <div class="wc-points__link">
            <Toggle checked={linked} onChange={setLinked} label="Move all three together" hint="Most adjustments are +N to every currency. Unlink for corrections that only touch SC." />
          </div>

          <div class={cls('wc-pointspreview', allZero && 'is-zero')}>
            <span class="wc-pointspreview__name">{kid?.displayName ?? 'Pick a kid'}</span>
            <div class="wc-pointspreview__row">
              <span>CP</span>
              <strong class="wc-num">{kid?.cpMonth ?? 0}</strong>
              <span class="wc-pointspreview__arrow">→</span>
              <strong class={cls('wc-num', cp >= 0 ? 'is-up' : 'is-down')}>{Math.max(0, (kid?.cpMonth ?? 0) + cp)}</strong>
              <Badge tone={cp >= 0 ? 'mint' : 'red'}>{signed(cp)}</Badge>
            </div>
            <div class="wc-pointspreview__row">
              <span>SC</span>
              <strong class="wc-num">{kid?.scBalance ?? 0}</strong>
              <span class="wc-pointspreview__arrow">→</span>
              <strong class={cls('wc-num', sc >= 0 ? 'is-up' : 'is-down')}>{Math.max(0, (kid?.scBalance ?? 0) + sc)}</strong>
              <Badge tone={sc >= 0 ? 'mint' : 'red'}>{signed(sc)}</Badge>
            </div>
            <p class="wc-fineprint">EP can never go negative and SC cannot overdraft — the server rejects it with a 409.</p>
          </div>

          <SectionLabel>Reason (required)</SectionLabel>
          <div class="wc-chipgrid">
            {['Helped out unprompted', 'Correction — missed chore', 'Bonus for extra effort', 'Penalty absorbed'].map((preset) => (
              <Chip key={preset} selected={reason === preset} onClick={() => setReason(preset)}>{preset}</Chip>
            ))}
          </div>
          <TextArea
            value={reason}
            onInput={(value) => setReason(value.slice(0, 160))}
            rows={2}
            placeholder="Helped carry groceries in without being asked."
            hint={`${reason.length}/160 · the kid can see this in their points history.`}
          />

          <Toggle checked={counts} onChange={setCounts} label="Counts toward this month’s tier" hint="Turn off for corrections that should not inflate tier progress." />

          <div class="wc-row-actions wc-row-actions--end">
            <Btn
              variant="ink"
              icon={<Save size={15} />}
              loading={saving}
              disabled={!canSubmit}
              onClick={async () => {
                setSaving(true);
                const ok = await onSubmit({ userId, cp, ep, sc, reason: reason.trim(), countsTowardTier: counts });
                setSaving(false);
                if (ok) {
                  setCp(0); setEp(0); setSc(0); setReason('');
                } else {
                  toast('Nothing was changed', { tone: 'info' });
                }
              }}
            >
              Apply adjustment
            </Btn>
          </div>
        </Card>
      </div>

      <aside class="wc-settingsgrid__side">
        <Card class="wc-factcard">
          <SectionLabel>Current balances</SectionLabel>
          <ul class="wc-kidbalances">
            {kids.map((candidate) => (
              <li key={candidate.id}>
                <Avatar name={candidate.displayName} color={candidate.accentColor} size={28} />
                <div>
                  <strong>{candidate.displayName}</strong>
                  <span class="wc-muted wc-small">{candidate.tier ?? 'bronze'} · {candidate.streak ?? 0} day streak</span>
                </div>
                <span class="wc-num wc-small">{candidate.scBalance ?? 0} SC</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>Why this is audited</SectionLabel>
          <p class="wc-small wc-muted">
            A balance is never stored — it is the sum of the ledger. A manual adjustment is just another ledger row with an actor,
            reason and step-up id, so “where did those points come from?” always has an answer.
          </p>
          {demo ? <Badge tone="neutral">preview mode</Badge> : null}
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------- economy */

function timeOptions(): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = [];
  for (let hour = 0; hour < 24; hour += 1) {
    for (const minute of [0, 30]) {
      const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
      options.push({ value, label: to12h(value) });
    }
  }
  return options;
}

function EconomySection({
  config,
  timezone,
  onSave
}: {
  config: AdminConfig;
  timezone: string;
  onSave: (patch: Partial<AdminConfig>) => Promise<boolean>;
}) {
  const initial = useMemo(
    () => ({
      pointsPerDollar: Number(config[CONFIG_KEYS.pointsPerDollar] ?? 100),
      resetMode: (config[CONFIG_KEYS.resetMode] as 'soft' | 'hard') ?? 'soft',
      penaltyPct: Number(config[CONFIG_KEYS.penaltyPct] ?? 10),
      freeSendbacks: Number(config[CONFIG_KEYS.freeSendbacks] ?? 2),
      timezone: String(config[CONFIG_KEYS.timezone] ?? timezone),
      quietStart: String(config[CONFIG_KEYS.quietStart] ?? '20:00'),
      quietEnd: String(config[CONFIG_KEYS.quietEnd] ?? '08:00')
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(config)]
  );

  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(initial), [initial]);

  const dirty =
    draft.pointsPerDollar !== initial.pointsPerDollar ||
    draft.resetMode !== initial.resetMode ||
    draft.penaltyPct !== initial.penaltyPct ||
    draft.freeSendbacks !== initial.freeSendbacks ||
    draft.timezone !== initial.timezone ||
    draft.quietStart !== initial.quietStart ||
    draft.quietEnd !== initial.quietEnd;

  const quietNow = inQuietHours(draft.timezone, draft.quietStart, draft.quietEnd);

  const save = async () => {
    const patch: Partial<AdminConfig> = {};
    if (draft.pointsPerDollar !== initial.pointsPerDollar) patch[CONFIG_KEYS.pointsPerDollar] = draft.pointsPerDollar;
    if (draft.resetMode !== initial.resetMode) patch[CONFIG_KEYS.resetMode] = draft.resetMode;
    if (draft.penaltyPct !== initial.penaltyPct) patch[CONFIG_KEYS.penaltyPct] = draft.penaltyPct;
    if (draft.freeSendbacks !== initial.freeSendbacks) patch[CONFIG_KEYS.freeSendbacks] = draft.freeSendbacks;
    if (draft.timezone !== initial.timezone) patch[CONFIG_KEYS.timezone] = draft.timezone;
    if (draft.quietStart !== initial.quietStart) patch[CONFIG_KEYS.quietStart] = draft.quietStart;
    if (draft.quietEnd !== initial.quietEnd) patch[CONFIG_KEYS.quietEnd] = draft.quietEnd;
    if (!Object.keys(patch).length) return;
    setSaving(true);
    await onSave(patch);
    setSaving(false);
  };

  return (
    <div class="wc-settingsgrid">
      <div class="wc-settingsgrid__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><Lock size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Economy</h2>
              <p class="wc-card__sub">The numbers that decide what a chore is worth and when the ladder resets.</p>
            </div>
            {dirty ? <Badge tone="amber">unsaved</Badge> : <Badge tone="mint">saved</Badge>}
          </div>

          <div class="wc-grid wc-grid--2">
            <Stepper
              label="Points per dollar"
              value={draft.pointsPerDollar}
              onChange={(value) => setDraft((current) => ({ ...current, pointsPerDollar: value }))}
              min={10}
              max={1000}
              step={10}
              suffix="pts = $1"
            />
            <div class="wc-valuehint">
              <span class="wc-valuehint__big wc-num">{moneyFromPoints(1000, draft.pointsPerDollar)}</span>
              <span>for 1,000 points</span>
              <small>A 2,000-point YouTube month is {moneyFromPoints(2000, draft.pointsPerDollar)} of real value.</small>
            </div>
          </div>

          <SectionLabel>Monthly tier reset</SectionLabel>
          <div class="wc-choices">
            <button
              type="button"
              class={cls('wc-choice', draft.resetMode === 'soft' && 'is-active')}
              onClick={() => setDraft((current) => ({ ...current, resetMode: 'soft' }))}
            >
              <strong>Soft reset <Badge tone="mint">recommended</Badge></strong>
              <span>Drops at most one tier, never straight to Bronze. Gold+ store access is grandfathered one extra month.</span>
            </button>
            <button
              type="button"
              class={cls('wc-choice', draft.resetMode === 'hard' && 'is-active')}
              onClick={() => setDraft((current) => ({ ...current, resetMode: 'hard' }))}
            >
              <strong>Hard reset <Badge tone="amber">motivation cliff</Badge></strong>
              <span>Everyone returns to Bronze on the 1st. Pets and store coins are still never reset.</span>
            </button>
          </div>
          {draft.resetMode !== initial.resetMode ? (
            <div class="wc-note wc-note--warn">
              <AlertTriangle size={15} />
              <p>This changes how the next monthly reset treats every account. It applies at the next run, not retroactively.</p>
            </div>
          ) : null}

          <div class="wc-grid wc-grid--2">
            <Stepper
              label="Recheck penalty"
              value={draft.penaltyPct}
              onChange={(value) => setDraft((current) => ({ ...current, penaltyPct: value }))}
              min={0}
              max={50}
              step={5}
              suffix="%"
              hint="Deducted per send-back after the free ones. Keyed to child + chore + day."
            />
            <Stepper
              label="Free send-backs"
              value={draft.freeSendbacks}
              onChange={(value) => setDraft((current) => ({ ...current, freeSendbacks: value }))}
              min={1}
              max={4}
              suffix="free"
              hint={`The first ${draft.freeSendbacks} inspection${draft.freeSendbacks === 1 ? '' : 's'} with issues ${draft.freeSendbacks === 1 ? 'is' : 'are'} free. The next one can deduct ${draft.penaltyPct}%.`}
            />
          </div>

          <div class="wc-grid wc-grid--2">
            <Select
              label="Family timezone"
              value={draft.timezone}
              onChange={(value) => setDraft((current) => ({ ...current, timezone: value }))}
              options={IANA_TIMEZONES.map((zone) => ({ value: zone, label: zone.replace('_', ' ') }))}
              hint="All day, streak and monthly boundaries derive from this — never UTC, never the device."
            />
            <div class="wc-quiet">
              <span class="wc-field__label">Quiet hours {quietNow ? <Badge tone="violet">active now</Badge> : null}</span>
              <div class="wc-quiet__row">
                <Select value={draft.quietStart} onChange={(value) => setDraft((current) => ({ ...current, quietStart: value }))} options={timeOptions()} />
                <span class="wc-muted">to</span>
                <Select value={draft.quietEnd} onChange={(value) => setDraft((current) => ({ ...current, quietEnd: value }))} options={timeOptions()} />
              </div>
              <p class="wc-field__hint">No push during this window. One-off overrides exist for a reason but are audited.</p>
            </div>
          </div>

          <div class="wc-settingfoot">
            <span class="wc-muted wc-small">{dirty ? 'Changes not saved yet' : 'All changes saved'}</span>
            <div class="wc-row-actions">
              <Btn variant="ghost" disabled={!dirty} onClick={() => setDraft(initial)}>Discard</Btn>
              <Btn variant="ink" icon={<Save size={15} />} loading={saving} disabled={!dirty} onClick={() => void save()}>Save settings</Btn>
            </div>
          </div>
        </Card>
      </div>

      <aside class="wc-settingsgrid__side">
        <Card class="wc-factcard">
          <SectionLabel>How the reset works</SectionLabel>
          <ul class="wc-bullets">
            <li>Tier = cumulative chore points this month.</li>
            <li>Soft reset drops at most one tier, once.</li>
            <li>Pets and store coins never reset.</li>
            <li>Gold+ real-store access is grandfathered a month.</li>
          </ul>
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>Penalty ledger</SectionLabel>
          <p class="wc-small wc-muted">
            Penalties live on (child, chore, day) — not on the claim. Cancelling and re-claiming cannot reset the counter; that is
            the point.
          </p>
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------------ AI */

function AiSection({
  config,
  kids,
  modelsAvailable,
  loading,
  demo,
  onFetchModels,
  onTest,
  onSave
}: {
  config: AiConfig;
  kids: ReturnType<typeof kidsOf>;
  modelsAvailable: string[];
  loading: boolean;
  demo: boolean;
  onFetchModels: (baseUrl: string) => Promise<string[]>;
  onTest: () => Promise<AiTestResult>;
  onSave: (draft: AiConfig, optIn: Record<string, boolean>) => Promise<boolean>;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<AiConfig>(config);
  const [optIn, setOptIn] = useState<Record<string, boolean>>(
    Object.fromEntries(kids.map((kid) => [kid.id, config.perChildOptIn?.[kid.id] ?? Boolean(kid.chatOptIn)]))
  );
  const [models, setModels] = useState<string[]>(modelsAvailable);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiTestResult | null>(null);

  useEffect(() => setDraft(config), [config]);

  /* SETUP NEEDED: derived from what the server stored (never from what is typed but unsaved). */
  const missing: string[] =
    config.missing ?? [
      ...(config.baseUrl.trim() ? [] : ['base_url']),
      ...(config.model.trim() ? [] : ['model']),
      ...(config.hasKey || config.apiKey ? [] : ['api_key'])
    ];
  const setupNeeded = config.setupNeeded ?? missing.length > 0;
  const MISSING_LABEL: Record<string, string> = { base_url: 'Base URL', model: 'Model', api_key: 'API key' };
  const unsaved =
    draft.baseUrl.trim() !== config.baseUrl.trim() ||
    draft.model.trim() !== config.model.trim() ||
    (draft.apiKey.trim() !== '' && draft.apiKey !== config.apiKey);

  const runTest = async () => {
    if (unsaved) {
      setTestResult({ ok: false, stage: 'setup', message: 'You changed something. Tap "Save AI settings" first, then test.' });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const result = await onTest();
    setTesting(false);
    setTestResult(result);
  };

  const update = <K extends keyof AiConfig>(key: K, value: AiConfig[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const fetchModels = async () => {
    if (!draft.baseUrl.trim()) {
      toast('Enter a base URL first', { body: 'Usually ends in /v1 — e.g. https://dialagram.me/router/v1', tone: 'error' });
      return;
    }
    setFetching(true);
    const list = await onFetchModels(draft.baseUrl.trim());
    setFetching(false);
    if (list.length) {
      setModels(list);
      if (!list.includes(draft.model)) update('model', list[0]);
      toast(`${list.length} models found`, { body: 'The key stayed on the server for that lookup.', tone: 'success' });
    } else {
      toast('No models returned', { body: 'Check the base URL and the key.', tone: 'error' });
    }
  };

  return (
    <div class="wc-settingsgrid">
      <div class="wc-settingsgrid__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><Bot size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">AI pet chat</h2>
              <p class="wc-card__sub">Bring your own OpenAI-compatible provider. Nothing is hard-coded, nothing leaves the server.</p>
            </div>
            {setupNeeded ? <Badge tone="amber" dot>SETUP NEEDED</Badge> : draft.enabled ? <Badge tone="mint" dot>enabled</Badge> : <Badge tone="neutral">dormant</Badge>}
          </div>

          {setupNeeded ? (
            <div class="wc-banner wc-banner--warn" role="status" data-testid="ai-setup-needed">
              <strong>SETUP NEEDED.</strong> Pet chat is off and kids see a sleeping pet. Still missing:{' '}
              {missing.map((m) => MISSING_LABEL[m] ?? m).join(', ')}. Add them below, save, then tap Test connection.
            </div>
          ) : null}

          <Toggle
            checked={draft.enabled}
            onChange={(value) => update('enabled', value)}
            label="Enable pet chat"
            hint="When off, the chat button disappears for everyone and no provider calls are made."
          />

          <div class="wc-grid wc-grid--2">
            <TextField
              label="Base URL"
              value={draft.baseUrl}
              onInput={(value) => update('baseUrl', value)}
              placeholder="https://dialagram.me/router/v1"
              hint="OpenAI-compatible router. Must expose /models."
            />
            <TextField
              label="API key"
              type="password"
              value={draft.apiKey}
              onInput={(value) => update('apiKey', value)}
              placeholder={config.hasKey ? `Saved (ends ${config.keyLast4 || '••••'}). Type to replace` : 'sk-…'}
              hint="Write-only. It is stored on the server and never shown again (only the last four characters)."
            />
          </div>

          <div class="wc-modelrow">
            {models.length ? (
              <Select
                label="Model"
                value={draft.model}
                onChange={(value) => update('model', value)}
                options={models.map((model) => ({ value: model, label: model }))}
                hint="Loaded from the provider's /models."
                class="wc-grow"
              />
            ) : (
              <TextField
                label="Model"
                value={draft.model}
                onInput={(value) => update('model', value)}
                placeholder="model name from your provider"
                hint="Type the model name, or tap Fetch models to pick from a list."
                class="wc-grow"
              />
            )}
            <Btn variant="secondary" icon={<ExternalLink size={15} />} loading={fetching} onClick={() => void fetchModels()}>
              Fetch models
            </Btn>
          </div>

          <div class="wc-grid wc-grid--2">
            <Stepper
              label="Max reply length"
              value={draft.maxReplyChars}
              onChange={(value) => update('maxReplyChars', value)}
              min={100}
              max={1200}
              step={50}
              suffix="chars"
            />
            <Stepper
              label="Log retention"
              value={draft.logRetentionDays}
              onChange={(value) => update('logRetentionDays', value)}
              min={7}
              max={365}
              step={7}
              suffix="days"
            />
          </div>

          <p class="wc-fineprint">
            Saving validates the provider by calling /v1/models first. If that fails, nothing is stored — a half-configured
            provider is worse than a dormant one.
          </p>

          {testResult ? (
            <div
              class={testResult.ok ? 'wc-banner wc-banner--ok' : 'wc-banner wc-banner--warn'}
              role="status"
              data-testid="ai-test-result"
              data-ok={testResult.ok ? '1' : '0'}
            >
              <strong>{testResult.ok ? 'Connected.' : 'Not connected.'}</strong> {testResult.message}
              {testResult.ok && testResult.latencyMs != null ? ` (${testResult.latencyMs} ms)` : ''}
            </div>
          ) : null}

          <div class="wc-row-actions wc-row-actions--end">
            <Btn variant="secondary" icon={<ShieldCheck size={15} />} loading={testing} onClick={() => void runTest()} data-testid="ai-test-btn">
              Test connection
            </Btn>
            <Btn
              variant="ink"
              icon={<Save size={15} />}
              loading={saving}
              disabled={!draft.baseUrl.trim() && draft.enabled}
              onClick={async () => {
                setSaving(true);
                await onSave(draft, optIn);
                setSaving(false);
              }}
            >
              Save AI settings
            </Btn>
          </div>
        </Card>

        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><Users size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Per-child opt-in</h2>
              <p class="wc-card__sub">Joseph approves enabling. A child without opt-in sees no chat button at all.</p>
            </div>
          </div>
          <ul class="wc-optin">
            {kids.map((kid) => (
              <li key={kid.id}>
                <Avatar name={kid.displayName} color={kid.accentColor} size={32} />
                <div class="wc-optin__text">
                  <strong>{kid.displayName}</strong>
                  <span class="wc-muted wc-small">Parent-visible logs are always on · profile uses a pet-side nickname, never the real age</span>
                </div>
                <Toggle
                  checked={Boolean(optIn[kid.id])}
                  onChange={(value) => setOptIn((current) => ({ ...current, [kid.id]: value }))}
                  compact
                  label={`${kid.displayName} chat opt-in`}
                />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <aside class="wc-settingsgrid__side">
        <Card class="wc-guardrails">
          <SectionLabel><ShieldCheck size={14} /> Guardrails</SectionLabel>
          <ul class="wc-bullets">
            <li>The pet always says it is an AI — enforced server-side, not just in the prompt.</li>
            <li>Task-scoped: pets, chores, check-ins, encouragement.</li>
            <li>No links, no personal-info requests, no purchases.</li>
            <li>Reply length capped and logged.</li>
            <li>Parents can read every message; retention is a setting.</li>
          </ul>
          <p class="wc-small wc-muted">Router data policy is documented before enabling. {loading ? 'Loading config…' : ''}</p>
        </Card>
        {demo ? (
          <Card class="wc-factcard">
            <SectionLabel>Preview</SectionLabel>
            <p class="wc-small wc-muted">Model list is a fixture. “Fetch models” calls the server proxy in live mode so the key never touches the browser.</p>
          </Card>
        ) : null}
      </aside>
    </div>
  );
}

/* -------------------------------------------------------------------- chat */

function ChatLogsSection({
  logs,
  loading,
  timezone,
  retentionDays,
  aiEnabled
}: {
  logs: ChatLogEntry[];
  loading: boolean;
  timezone: string;
  retentionDays: number;
  aiEnabled: boolean;
}) {
  const [kidFilter, setKidFilter] = useState('all');
  const kids = useMemo(() => {
    const seen = new Map<string, string>();
    logs.forEach((log) => seen.set(log.userId, log.userName));
    return Array.from(seen.entries());
  }, [logs]);

  const filtered = logs.filter((log) => (kidFilter === 'all' ? true : log.userId === kidFilter));
  const flagged = filtered.filter((log) => log.flagged).length;

  return (
    <div class="wc-settingsgrid">
      <div class="wc-settingsgrid__main">
        <Card>
          <div class="wc-card__head">
            <span class="wc-card__icon"><MessageSquare size={17} /></span>
            <div class="wc-card__titles">
              <h2 class="wc-card__title">Parent-visible chat logs</h2>
              <p class="wc-card__sub">
                {aiEnabled ? `Retained ${retentionDays} days · every reply includes the AI disclosure` : 'AI chat is dormant — no messages are being written'}
              </p>
            </div>
            {flagged ? <Badge tone="amber">{flagged} flagged</Badge> : <Badge tone="mint">nothing flagged</Badge>}
          </div>

          <div class="wc-chipgrid">
            <Chip selected={kidFilter === 'all'} onClick={() => setKidFilter('all')}>All kids</Chip>
            {kids.map(([id, name]) => (
              <Chip key={id} selected={kidFilter === id} onClick={() => setKidFilter(id)}>{name}</Chip>
            ))}
          </div>

          {loading && !logs.length ? <div class="wc-inline-loading"><Spinner /> Loading messages…</div> : null}

          {!loading && !filtered.length ? (
            <EmptyState emoji="💬" title="No messages yet" body="Chat logs appear here the moment a kid talks to their pet." />
          ) : null}

          <div class="wc-chatlog">
            {filtered.map((log) => (
              <div key={log.id} class={cls('wc-chatmsg', log.role === 'child' ? 'is-child' : 'is-pet', log.flagged && 'is-flagged')}>
                <div class="wc-chatmsg__meta">
                  <span>{log.role === 'child' ? log.userName : `${log.userName}’s pet`}</span>
                  <span>{dayAndTime(log.createdAt, timezone)}</span>
                  {log.flagged ? <Badge tone="amber">flagged for review</Badge> : null}
                </div>
                <p class="wc-chatmsg__text">{log.text}</p>
                {log.flagged ? (
                  <p class="wc-chatmsg__why">
                    “Buy me YouTube” was refused and redirected to the prize shelf. No link, no purchase, disclosure intact.
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </Card>
      </div>

      <aside class="wc-settingsgrid__side">
        <Card class="wc-factcard">
          <SectionLabel>Retention</SectionLabel>
          <p class="wc-small wc-muted">
            Messages older than {retentionDays} days are deleted by a nightly job. Changing retention does not resurrect old
            messages.
          </p>
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>What the profile sends</SectionLabel>
          <KeyValue
            rows={[
              { key: 'Pet name', value: 'yes' },
              { key: 'Real age', value: 'never' },
              { key: 'Recent chores', value: 'yes' },
              { key: 'Full name', value: 'nickname only' },
              { key: 'Device info', value: 'never' }
            ]}
            dense
          />
        </Card>
        <Card class="wc-factcard">
          <SectionLabel>Export</SectionLabel>
          <p class="wc-small wc-muted">
            Logs are readable here, not downloadable. If you need them for a conversation with a kid, read from the screen — bulk
            export of a child’s chat is not a feature on purpose.
          </p>
        </Card>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------------- audit */

const ACTION_GROUPS: Array<{ value: string; label: string; prefix: string[] }> = [
  { value: 'all', label: 'All actions', prefix: [] },
  { value: 'claims', label: 'Claims', prefix: ['claim.'] },
  { value: 'points', label: 'Points', prefix: ['points.'] },
  { value: 'chores', label: 'Chores', prefix: ['chore.'] },
  { value: 'codes', label: 'Codes', prefix: ['code.'] },
  { value: 'store', label: 'Shop', prefix: ['prize.'] },
  { value: 'people', label: 'People', prefix: ['user.'] },
  { value: 'system', label: 'System', prefix: ['config.', 'session.', 'auth.', 'export.'] }
];

const RANGE_OPTIONS = [
  { value: '1', label: 'Last 24 hours' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All time' }
];

function AuditSection({
  entries,
  loading,
  timezone,
  query,
  onExport
}: {
  entries: AuditEntry[];
  loading: boolean;
  timezone: string;
  query: string;
  onExport: (rows: AuditEntry[]) => void;
}) {
  const [actor, setActor] = useState('all');
  const [group, setGroup] = useState('all');
  const [range, setRange] = useState('7');
  const [localQuery, setLocalQuery] = useState('');
  const [detail, setDetail] = useState<AuditEntry | null>(null);
  const [limit, setLimit] = useState(12);

  const actors = useMemo(() => {
    const seen = new Map<string, string>();
    entries.forEach((entry) => seen.set(entry.actorId, entry.actorName));
    return Array.from(seen.entries());
  }, [entries]);

  const search = `${query} ${localQuery}`.trim().toLowerCase();

  const filtered = useMemo(() => {
    const cutoff = range === 'all' ? 0 : Date.now() - Number(range) * 86_400_000;
    const prefixes = ACTION_GROUPS.find((candidate) => candidate.value === group)?.prefix ?? [];
    return entries.filter((entry) => {
      if (actor !== 'all' && entry.actorId !== actor) return false;
      if (prefixes.length && !prefixes.some((prefix) => entry.action.startsWith(prefix))) return false;
      if (cutoff && Date.parse(entry.createdAt) < cutoff) return false;
      if (!search) return true;
      return [entry.actorName, entry.action, entry.entityType, entry.entityId, entry.localDay]
        .join(' ')
        .toLowerCase()
        .includes(search);
    });
  }, [actor, entries, group, range, search]);

  const visible = filtered.slice(0, limit);

  return (
    <div class="wc-audit">
      <Card flush>
        <div class="wc-audit__head">
          <div>
            <h2 class="wc-card__title">Family audit log</h2>
            <p class="wc-card__sub">
              {filtered.length} events · append-only · every admin mutation carries a step-up id and before/after values
            </p>
          </div>
          <Btn variant="secondary" icon={<Download size={15} />} onClick={() => onExport(filtered)} disabled={!filtered.length}>
            Export CSV
          </Btn>
        </div>

        <div class="wc-audit__filters">
          <Select
            value={actor}
            onChange={setActor}
            options={[{ value: 'all', label: 'All actors' }, ...actors.map(([id, name]) => ({ value: id, label: name }))]}
          />
          <Select value={group} onChange={setGroup} options={ACTION_GROUPS.map((option) => ({ value: option.value, label: option.label }))} />
          <Select value={range} onChange={setRange} options={RANGE_OPTIONS} />
          <SearchInput value={localQuery} onInput={setLocalQuery} placeholder="Actor, action, target" />
        </div>

        {loading && !entries.length ? <div class="wc-skeleton wc-skeleton--list" /> : null}

        {!loading && !filtered.length ? (
          <EmptyState emoji="🔍" title="No events in that window" body="Try a wider range or clear the actor filter." />
        ) : null}

        <div class="wc-audittable" role="table" aria-label="Audit log">
          <div class="wc-audittable__head" role="row">
            <span role="columnheader">Time</span>
            <span role="columnheader">Actor</span>
            <span role="columnheader">Action</span>
            <span role="columnheader">Target</span>
            <span role="columnheader" class="wc-audittable__delta">Δ</span>
            <span />
          </div>
          {visible.map((entry) => (
            <button
              type="button"
              role="row"
              class="wc-audittable__row"
              key={entry.id}
              onClick={() => setDetail(entry)}
            >
              <span role="cell" class="wc-audittable__time">
                <strong>{shortTime(entry.createdAt, timezone)}</strong>
                <small>{shortDate(entry.createdAt, timezone)}</small>
              </span>
              <span role="cell" class="wc-audittable__actor">
                {entry.actorName}
                {entry.actorRole !== 'member' ? <Badge tone="neutral">{entry.actorRole}</Badge> : null}
              </span>
              <span role="cell" class="wc-audittable__action wc-mono">{entry.action}</span>
              <span role="cell" class="wc-audittable__target">
                {entry.entityId}
                <small>{entry.entityType}</small>
              </span>
              <span role="cell" class={cls('wc-audittable__delta wc-num', (entry.pointDelta ?? 0) > 0 ? 'is-up' : (entry.pointDelta ?? 0) < 0 ? 'is-down' : '')}>
                {entry.pointDelta == null ? '—' : signed(entry.pointDelta)}
              </span>
              <span role="cell" class="wc-audittable__chev"><ChevronDown size={14} /></span>
            </button>
          ))}
        </div>

        {visible.length < filtered.length ? (
          <div class="wc-audit__more">
            <Btn variant="secondary" onClick={() => setLimit((current) => current + 20)}>
              Load {Math.min(20, filtered.length - visible.length)} more
            </Btn>
          </div>
        ) : null}

        <div class="wc-audit__foot">
          <Lock size={13} />
          <span>
            Rows are never edited or deleted. Retention is a config, not a button. Exports mirror the current filter and write their
            own <span class="wc-mono">export.csv</span> row.
          </span>
        </div>
      </Card>

      <Sheet
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.action} · ${detail.entityId}` : ''}
        subtitle={detail ? `${detail.actorName} (${detail.actorRole}) · ${dayAndTime(detail.createdAt, timezone)}` : undefined}
        width={540}
        footer={detail ? <div class="wc-row-actions wc-row-actions--end"><CopyButton text={JSON.stringify(detail, null, 2)} label="Copy event JSON" /></div> : null}
      >
        {detail ? (
          <>
            <KeyValue
              rows={[
                { key: 'Actor', value: `${detail.actorName} (${detail.actorRole})` },
                { key: 'When', value: `${dayAndTime(detail.createdAt, timezone)} · ${timezone}` },
                { key: 'Step-up', value: detail.stepUp ? 'yes — verified' : 'not required' },
                { key: 'Approval', value: detail.approvalId ?? '—' },
                { key: 'Request', value: <span class="wc-mono wc-small">{detail.requestId}</span> },
                { key: 'Device', value: detail.device ?? '—' },
                { key: 'Day', value: <span class="wc-mono">{detail.localDay}</span> }
              ]}
              dense
            />

            <div class="wc-diff">
              <div class="wc-diff__col">
                <SectionLabel>Before</SectionLabel>
                <pre class="wc-codeblock">{detail.before ? JSON.stringify(detail.before, null, 2) : 'null'}</pre>
              </div>
              <div class="wc-diff__col">
                <SectionLabel>After</SectionLabel>
                <pre class="wc-codeblock">{detail.after ? JSON.stringify(detail.after, null, 2) : 'null'}</pre>
              </div>
            </div>
            {detail.pointDelta != null ? (
              <div class="wc-note">
                <Sparkles size={15} />
                <p>This event moved <strong>{signed(detail.pointDelta)} points</strong>. The ledger row is the source of truth; the audit entry only explains it.</p>
              </div>
            ) : null}
          </>
        ) : null}
      </Sheet>
    </div>
  );
}
