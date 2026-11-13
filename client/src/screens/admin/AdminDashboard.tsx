import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import {
  ClipboardCheck,
  Gift,
  ListChecks,
  Lock,
  LogOut,
  Moon,
  Search,
  Settings,
  Store,
  Sun,
  WifiOff,
  Users
} from 'lucide-preact';
import { adminApi } from './api';
import type { AdminApi } from './api';
import { AdminContext, type AdminRuntime } from './context';
import { demoConfig, demoQueue, demoSettings, demoUsers } from './demo';
import { PREVIEW_MODE } from './api';
import { ChoreManagerTab } from './ChoreManagerTab';
import { PrizesAndNudgesTab } from './PrizesAndNudgesTab';
import { ReviewQueueTab } from './ReviewQueueTab';
import { SecretCodesTab } from './SecretCodesTab';
import { SettingsAndAuditTab } from './SettingsAndAuditTab';
import { PeopleTab } from './PeopleTab';
import { StepUpSheet } from './StepUpSheet';
import type {
  AdminConfig,
  AdminTabKey,
  AdminUser,
  QueuePayload,
  RuntimeSettings,
  StepUpRequest
} from './types';
import { LoadError, Avatar, Badge, Btn, IconBtn, SearchInput, ToastProvider, useToast } from './ui';
import { accentFor, cls } from './utils';
import './admin.css';

export interface AdminDashboardProps {
  /** Defaults to the module-level client that reads `wc_token`. */
  api?: AdminApi;
  /** Defaults to `wc_user` in localStorage, then Joseph/admin. */
  user?: AdminUser;
  initialTab?: AdminTabKey;
  /** Leave the admin area (back to the kid app). */
  onExit?: () => void;
  /** Seed for the Review badge before the first poll. */
  pendingCount?: number;
}

const TABS: Array<{ key: AdminTabKey; label: string; short: string; icon: ComponentChildren }> = [
  { key: 'review', label: 'Review', short: 'Review', icon: <ClipboardCheck size={19} /> },
  { key: 'chores', label: 'Chores', short: 'Chores', icon: <ListChecks size={19} /> },
  { key: 'codes', label: 'Secret codes', short: 'Codes', icon: <Gift size={19} /> },
  { key: 'prizes', label: 'Prizes & nudges', short: 'Prizes', icon: <Store size={19} /> },
  { key: 'people', label: 'People & devices', short: 'People', icon: <Users size={19} /> },
  { key: 'settings', label: 'Settings & audit', short: 'Settings', icon: <Settings size={19} /> }
];

function readStoredUser(): AdminUser {
  try {
    const raw = localStorage.getItem('wc_user');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AdminUser>;
      if (parsed && parsed.id && parsed.displayName && parsed.role) {
        return {
          id: parsed.id,
          username: parsed.username,
          displayName: parsed.displayName,
          role: parsed.role,
          accentColor: parsed.accentColor ?? accentFor(parsed.displayName),
          avatarKey: parsed.avatarKey ?? null,
          tier: parsed.tier,
          scBalance: parsed.scBalance,
          cpMonth: parsed.cpMonth,
          streak: parsed.streak,
          chatOptIn: parsed.chatOptIn
        };
      }
    }
  } catch {
    /* localStorage can be unavailable in private modes */
  }
  return {
    id: 'u_joseph',
    username: 'joseph',
    displayName: 'Joseph',
    role: 'admin',
    accentColor: '#6C5CE7'
  };
}

function toConfig(payload: unknown): AdminConfig {
  if (!payload) return {};
  if (Array.isArray(payload)) {
    const map: AdminConfig = {};
    (payload as Array<{ key?: string; value?: string | number | boolean }>).forEach((row) => {
      if (row.key) map[row.key] = row.value as string | number | boolean;
    });
    return map;
  }
  if (typeof payload === 'object' && 'config' in (payload as Record<string, unknown>)) {
    return toConfig((payload as { config: unknown }).config);
  }
  return payload as AdminConfig;
}

function settingsFrom(config: AdminConfig): RuntimeSettings {
  return {
    pointsPerDollar: Number(config['economy.points_per_dollar'] ?? demoSettings.pointsPerDollar),
    timezone: String(config['family.timezone'] ?? demoSettings.timezone),
    quietStart: String(config['quiet_hours.start'] ?? demoSettings.quietStart),
    quietEnd: String(config['quiet_hours.end'] ?? demoSettings.quietEnd),
    penaltyPct: Number(config['penalty.recheck_pct'] ?? demoSettings.penaltyPct),
    freeSendbacks: Number(config['penalty.free_sendbacks'] ?? demoSettings.freeSendbacks),
    maxSendbacks: Number(config['penalty.max_sendbacks'] ?? demoSettings.maxSendbacks),
    familyName: String(config['family.name'] ?? demoSettings.familyName)
  };
}

function AdminShell(props: AdminDashboardProps) {
  const api = props.api ?? adminApi;
  const initialUser = useMemo(() => props.user ?? readStoredUser(), [props.user]);
  const toast = useToast();

  const [tab, setTab] = useState<AdminTabKey>(props.initialTab ?? 'review');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return (localStorage.getItem('wc_admin_theme') as 'light' | 'dark') ?? 'light';
    } catch {
      return 'light';
    }
  });
  const [demo, setDemo] = useState(false);
  const [probing, setProbing] = useState(true);
  const [counts, setCounts] = useState<QueuePayload['counts']>({
    claims: props.pendingCount ?? (PREVIEW_MODE ? demoQueue.counts.claims : 0),
    storeRequests: PREVIEW_MODE ? demoQueue.counts.storeRequests : 0
  });
  const [refreshKey, setRefreshKey] = useState(0);

  const [roster, setRoster] = useState<AdminUser[]>(props.user ? [props.user] : PREVIEW_MODE ? demoUsers : []);
  const [config, setConfig] = useState<AdminConfig>(PREVIEW_MODE ? demoConfig : {});
  const [unreachable, setUnreachable] = useState(false);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [stepRequest, setStepRequest] = useState<{ request: StepUpRequest; resolve: (token: string | null) => void } | null>(null);
  const cachedPin = useRef<string | null>(null);
  const stepUpUntil = useRef(0);

  const role = initialUser.role === 'coadmin' ? 'coadmin' : 'admin';
  const settings = useMemo(() => settingsFrom(config), [config]);

  /* theme is local to the admin shell; the kid app keeps its own */
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.getAttribute('data-theme');
    root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('wc_admin_theme', theme);
    } catch {
      /* ignore */
    }
    return () => {
      if (previous) root.setAttribute('data-theme', previous);
    };
  }, [theme]);

  /* one health probe decides whether we are live or in preview */
  useEffect(() => {
    let cancelled = false;
    api.probe().then((ok) => {
      if (cancelled) return;
      setDemo(PREVIEW_MODE && !ok);
      setUnreachable(!PREVIEW_MODE && !ok);
      setProbing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [api]);

  /* roster + config */
  useEffect(() => {
    let cancelled = false;
    api
      .get<AdminUser[]>('/admin/users')
      .then((users) => {
        if (!cancelled && users.length) setRoster(users);
      })
      .catch((error: unknown) => {
        if (!cancelled && !PREVIEW_MODE) setLoadErrors((prev) => [...prev, `Family roster: ${error instanceof Error ? error.message : 'request failed'}`]);
      });
    api
      .get<unknown>('/admin/config')
      .then((payload) => {
        const parsed = toConfig(payload);
        if (!cancelled && Object.keys(parsed).length) setConfig({ ...(PREVIEW_MODE ? demoConfig : {}), ...parsed });
      })
      .catch((error: unknown) => {
        if (!cancelled && !PREVIEW_MODE) setLoadErrors((prev) => [...prev, `Settings: ${error instanceof Error ? error.message : 'request failed'}`]);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  /* queue count poll — 30s while visible (wireframe §1) */
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const payload = await api.queue();
        if (!cancelled) setCounts(payload.counts);
      } catch {
        /* keep the last known badge */
      }
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [api, refreshKey]);

  const refreshCounts = useCallback(() => setRefreshKey((value) => value + 1), []);

  const requestStepUp = useCallback(async (request: StepUpRequest): Promise<string | null> => {
    const windowOpen = Date.now() < stepUpUntil.current && cachedPin.current;
    if (request.fast && windowOpen) {
      if (demo) return 'demo-step-up';
      try {
        const result = await api.stepUp(request, cachedPin.current as string);
        if (result.status === 'approved' && result.stepUpToken) return result.stepUpToken;
      } catch {
        /* fall through to the visible gate */
      }
    }
    return new Promise<string | null>((resolve) => {
      setStepRequest({ request, resolve });
    });
  }, [api, demo]);

  const runtime: AdminRuntime = {
    api,
    user: initialUser,
    role,
    demo,
    settings,
    users: roster.length || !PREVIEW_MODE ? roster : demoUsers,
    counts,
    requestStepUp,
    toast,
    refreshCounts,
    setDemo
  };

  const badgeFor = (key: AdminTabKey): number => {
    if (key === 'review') return counts.claims;
    if (key === 'prizes') return counts.storeRequests;
    return 0;
  };

  if (initialUser.role === 'member') {
    return (
      <div class="wc-admin wc-admin--blocked">
        <div class="wc-blocked">
          <span class="wc-blocked__icon"><Lock size={26} /></span>
          <h1>Grown-ups only</h1>
          <p>This area reviews chores, moves points and changes the household. Ask a parent if you need something changed.</p>
          {props.onExit ? <Btn variant="ink" onClick={props.onExit}>Back to my chores</Btn> : null}
        </div>
      </div>
    );
  }

  return (
    <AdminContext.Provider value={runtime}>
      <div class={cls('wc-admin', demo && 'is-preview')}>
        <div class="wc-shell">
        <aside class="wc-rail" aria-label="Admin sections">
          <div class="wc-rail__brand">
            <span class="wc-rail__mark" aria-hidden="true">◕</span>
            <div>
              <span class="wc-rail__word">Wobbly Chores</span>{' '}
              <span class="wc-rail__sub">- Parent Admin</span>
            </div>
          </div>

          <nav class="wc-nav">
            {TABS.map((item) => {
              const badge = badgeFor(item.key);
              return (
                <button
                  type="button"
                  class={cls('wc-nav__item', tab === item.key && 'is-active')}
                  aria-current={tab === item.key ? 'page' : undefined}
                  onClick={() => setTab(item.key)}
                >
                  <span class="wc-nav__icon">{item.icon}</span>
                  <span class="wc-nav__label">{item.label}</span>
                  {badge ? <span class="wc-nav__badge wc-num">{badge > 9 ? '9+' : badge}</span> : null}
                </button>
              );
            })}
          </nav>

          <div class="wc-rail__foot">
            <div class="wc-rail__user">
              <Avatar name={initialUser.displayName} color={initialUser.accentColor} size={32} />
              <div>
                <strong>{initialUser.displayName}</strong>
                <span>{role === 'admin' ? 'Primary admin' : 'Co-admin'}</span>
              </div>
            </div>
            {props.onExit ? (
              <button type="button" class="wc-rail__exit" onClick={props.onExit}>
                <LogOut size={15} /> Leave admin
              </button>
            ) : null}
          </div>
        </aside>

        <div class="wc-main">
          <header class="wc-topbar">
            <div class="wc-topbar__left">
              <span class="wc-topbar__brand">Wobbly Chores <b>- Parent Admin</b></span>
              <Badge tone={role === 'admin' ? 'ink' : 'violet'}>{role === 'admin' ? 'Joseph' : 'Kimberly'} · {role}</Badge>
              {demo ? (
                <Badge tone="amber" icon={<WifiOff size={12} />}>preview</Badge>
              ) : probing ? (
                <Badge tone="neutral">connecting…</Badge>
              ) : unreachable ? (
                <Badge tone="red" icon={<WifiOff size={12} />}>server unreachable</Badge>
              ) : (
                <Badge tone="mint" dot>live</Badge>
              )}
            </div>

            <div class="wc-topbar__right">
              {props.onExit ? (
                <button type="button" class="wc-topbar__exit" data-testid="admin-exit" onClick={props.onExit}>
                  <LogOut size={16} />
                  <span>Leave admin</span>
                </button>
              ) : null}
              <div class={cls('wc-topbar__search', searchOpen && 'is-open')}>
                <SearchInput
                  value={query}
                  onInput={setQuery}
                  placeholder={`Search ${TABS.find((item) => item.key === tab)?.label.toLowerCase() ?? ''}`}
                />
              </div>
              <IconBtn label="Search" class="wc-topbar__searchbtn" active={searchOpen} onClick={() => setSearchOpen((open) => !open)}>
                <Search size={18} />
              </IconBtn>
              <IconBtn label="Toggle dark mode" onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}>
                {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
              </IconBtn>
              <span class="wc-topbar__avatar">
                <Avatar name={initialUser.displayName} color={initialUser.accentColor} size={30} />
              </span>
            </div>
          </header>

          <main class="wc-content">
            {unreachable ? (
              <LoadError what="the server" message="The admin cannot reach the API, so nothing below is live. Check the connection and reload." onRetry={() => window.location.reload()} />
            ) : null}
            {loadErrors.map((message) => (
              <LoadError key={message} what="part of the admin" message={message} />
            ))}
            {tab === 'review' ? <ReviewQueueTab query={query} /> : null}
            {tab === 'chores' ? <ChoreManagerTab query={query} /> : null}
            {tab === 'codes' ? <SecretCodesTab query={query} /> : null}
            {tab === 'prizes' ? <PrizesAndNudgesTab query={query} /> : null}
            {tab === 'settings' ? <SettingsAndAuditTab query={query} /> : null}
            {tab === 'people' ? <PeopleTab /> : null}
          </main>
        </div>
      </div>

      <nav class="wc-botnav" aria-label="Admin sections">
        {TABS.map((item) => {
          const badge = badgeFor(item.key);
          return (
            <button
              type="button"
              class={cls('wc-botnav__item', tab === item.key && 'is-active')}
              aria-current={tab === item.key ? 'page' : undefined}
              onClick={() => setTab(item.key)}
            >
              <span class="wc-botnav__icon">
                {item.icon}
                {badge ? <span class="wc-botnav__badge wc-num">{badge > 9 ? '9+' : badge}</span> : null}
              </span>
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>

      <StepUpSheet
        request={stepRequest?.request ?? null}
        role={role}
        api={api}
        demo={demo}
        cachedPin={cachedPin.current}
        onCancel={() => {
          const pending = stepRequest;
          setStepRequest(null);
          pending?.resolve(null);
        }}
        onApproved={(token, pin) => {
          cachedPin.current = pin;
          stepUpUntil.current = Date.now() + 15 * 60_000;
          const pending = stepRequest;
          setStepRequest(null);
          pending?.resolve(token);
        }}
      />
      </div>
    </AdminContext.Provider>
  );
}

export function AdminDashboard(props: AdminDashboardProps) {
  return (
    <ToastProvider>
      <AdminShell {...props} />
    </ToastProvider>
  );
}

export default AdminDashboard;
