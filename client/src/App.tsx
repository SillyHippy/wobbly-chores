// App shell: splash → signed-out (invite / owner / login) or manual unlock → first-run pet picker → kid tabs / admin.
//
// The kid screens are self-contained; this file owns only what spans them:
// route selection (hash-synced), the bottom tab bar, the admin hand-off, and
// the session lifecycle (hydrate, persistent session, manual lock / sign-out). There is no
// routine background lock: a valid session opens the person's own dashboard on return.

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { LoginResult } from './lib/api';
import { getToken } from './lib/api';
import { refreshFeatureFlags, useFlag } from './lib/flags';
import { TabBar } from './ui/TabBar';
import { installPressFeedback } from './ui/press';
import './ui/feedback.css';
import { PreferencesScreen, type ThemeChoice } from './screens/kid/PreferencesScreen';
import { hydrateSession, installSessionGuards, lockSession, markPetSetup } from './lib/session';
import { flushOutbox, startOfflineSync } from './lib/db-offline';
import { useMe, useSession } from './lib/use-kid-data';
import { HomeScreen } from './screens/kid/HomeScreen';
import { JobBoardScreen } from './screens/kid/JobBoardScreen';
import { LoginScreen } from './screens/kid/LoginScreen';
import { StarterPickerModal } from './screens/kid/StarterPickerModal';
import { RemindersScreen } from './screens/kid/RemindersScreen';
import { SignedOutScreen } from './screens/auth/SignedOutScreen';
import { canSeeAdmin, isJoinHash, resolveTab, visibleTabs } from './lib/roles';
import { wantsDailyDraw } from './lib/deeplink';
import { ForcePinChange } from './screens/kid/ForcePinChange';
import type { AdminUser } from './screens/admin/types';

type Tab = 'home' | 'jobs' | 'store' | 'closet' | 'reminders' | 'world' | 'admin' | 'house' | 'collection' | 'settings';

interface TabDef {
  key: Tab;
  label: string;
  emoji: string;
  /** Only admins / co-admins see this tab. */
  adminOnly?: boolean;
}

const TABS: TabDef[] = [
  { key: 'home', label: 'Home', emoji: '🏠' },
  { key: 'jobs', label: 'Jobs', emoji: '🧹' },
  { key: 'world', label: 'World', emoji: '🌍' },
  { key: 'store', label: 'Shop', emoji: '🛍️' },
  { key: 'closet', label: 'Closet', emoji: '👕' },
  { key: 'reminders', label: 'Reminders', emoji: '⏰' },
  { key: 'admin', label: 'Grown-ups', emoji: '🛠️', adminOnly: true }
];

const HASH_TO_TAB: Record<string, Tab> = {
  '': 'home',
  home: 'home',
  jobs: 'jobs',
  store: 'store',
  shop: 'store',
  closet: 'closet',
  reminders: 'reminders',
  world: 'world',
  admin: 'admin',
  house: 'house',
  collection: 'collection',
  settings: 'settings'
};

function tabFromHash(): Tab {
  const raw = (window.location.hash || '').replace(/^#\/?/, '').split('?')[0].toLowerCase();
  return HASH_TO_TAB[raw] ?? 'home';
}

function writeHash(tab: Tab): void {
  const next = `#/${tab}`;
  if (window.location.hash !== next) window.history.replaceState(null, '', next);
}

const SHELL_CSS = `
.kc-app { min-height: 100dvh; background: var(--kc-bg); }
.kc-app .kc-screen { padding-bottom: calc(var(--kc-nav-height) + var(--kc-safe-bottom) + var(--kc-space-6)); }
.kc-appnav {
  position: fixed;
  left: 50%;
  bottom: calc(var(--kc-safe-bottom) + 10px);
  transform: translateX(-50%);
  z-index: var(--kc-z-header);
  display: flex;
  align-items: stretch;
  gap: 2px;
  width: min(calc(100vw - 20px), 460px);
  padding: 6px;
  border-radius: var(--kc-radius-pill);
  border: 1px solid var(--kc-border);
  background: var(--kc-surface-glass);
  -webkit-backdrop-filter: blur(18px) saturate(1.35);
  backdrop-filter: blur(18px) saturate(1.35);
  box-shadow: var(--kc-shadow-3);
}
.kc-appnav__btn {
  flex: 1 1 0;
  min-width: 0;
  min-height: 50px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 6px 1px;
  border: 0;
  border-radius: var(--kc-radius-pill);
  background: transparent;
  color: var(--kc-text);
  font: 700 10px/1.1 var(--kc-font-body, system-ui, sans-serif);
  opacity: 0.55;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: opacity 140ms ease, background 140ms ease;
}
.kc-appnav__btn:hover { opacity: 0.85; }
.kc-appnav__btn[aria-current='page'] { opacity: 1; background: var(--kc-brand-soft); }
.kc-appnav__emoji { font-size: 19px; line-height: 1; }
.kc-appnav__label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; letter-spacing: -0.2px; }
/* The bottom bar must never sit on top of an open sheet / dialog (it used to cover Buy and Not now). */
.kc-app:has([role='dialog']) .kc-appnav { display: none; }
.kc-appnav__lock {
  flex: 0 0 42px;
  min-height: 50px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--kc-radius-pill);
  background: transparent;
  font-size: 17px;
  cursor: pointer;
  opacity: 0.6;
}
.kc-appnav__lock:hover { opacity: 1; background: var(--kc-surface-sunk, rgba(0, 0, 0, 0.05)); }
.kc-splash {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  gap: var(--kc-space-3);
  text-align: center;
  background: radial-gradient(120% 60% at 50% -10%, var(--kc-brand-soft) 0%, transparent 62%), var(--kc-bg);
  color: var(--kc-text);
  font: 700 15px/1.4 var(--kc-font-body, system-ui, sans-serif);
}
.kc-splash__emoji { font-size: 56px; animation: kc-bob 1.4s ease-in-out infinite; }
@keyframes kc-bob { 0%, 100% { transform: translateY(0) rotate(-4deg); } 50% { transform: translateY(-10px) rotate(4deg); } }
@media (prefers-reduced-motion: reduce) { .kc-splash__emoji { animation: none; } }
`;

function Splash() {
  return (
    <div class="kc-splash" role="status" aria-live="polite">
      <div>
        <div class="kc-splash__emoji" aria-hidden="true">🐣</div>
        <p>Waking up your creatures…</p>
      </div>
    </div>
  );
}

export default function App() {
  const session = useSession();
  const signedIn = Boolean(session.token) && Boolean(session.user);
  const uiV2 = useFlag('ui.v2');
  useEffect(() => {
    if (uiV2) return installPressFeedback(document);
  }, [uiV2]);
  const [tab, setTab] = useState<Tab>(tabFromHash);
  const [autoDailyDraw, setAutoDailyDraw] = useState<boolean>(() => wantsDailyDraw(window.location.hash));
  const [onboarding, setOnboarding] = useState(false);
  const [booted, setBooted] = useState(false);
  const [galleryRequested, setGalleryRequested] = useState(() => window.location.hash === '#/dev/gallery');
  const [theme, setTheme] = useState<ThemeChoice>(() => {
    try {
      const saved = localStorage.getItem('kc.theme');
      return saved === 'light' || saved === 'dark' ? saved : 'system';
    } catch { return 'system'; }
  });
  useEffect(() => {
    if (!signedIn || !uiV2 || tab === 'admin') return;
    const previous = document.documentElement.getAttribute('data-theme');
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    };
    apply();
    media.addEventListener?.('change', apply);
    return () => {
      media.removeEventListener?.('change', apply);
      if (previous) document.documentElement.setAttribute('data-theme', previous);
      else document.documentElement.removeAttribute('data-theme');
    };
  }, [theme, tab, signedIn, uiV2]);
  const chooseTheme = (next: ThemeChoice) => {
    setTheme(next);
    try { localStorage.setItem('kc.theme', next); } catch { /* private browsing */ }
  };

  const me = useMe({ enabled: signedIn && !session.locked });
  const uiGallery = useFlag('ui.gallery');
  const [adminMod, setAdminMod] = useState<typeof import('./screens/admin') | null>(null);
  const [storeMod, setStoreMod] = useState<typeof import('./screens/kid/StoreAndGachaScreen') | null>(null);
  const [closetMod, setClosetMod] = useState<typeof import('./screens/kid/ClosetAndPetsScreen') | null>(null);
  const [worldMod, setWorldMod] = useState<typeof import('./screens/kid/world/WorldScreen') | null>(null);
  const [houseMod, setHouseMod] = useState<typeof import('./screens/kid/HouseScreen') | null>(null);
  const [collectionMod, setCollectionMod] = useState<typeof import('./screens/kid/CollectionScreen') | null>(null);
  const [galleryMod, setGalleryMod] = useState<typeof import('./screens/dev/Gallery') | null>(null);
  useEffect(() => {
    if (tab !== 'admin') return;
    let cancel = false;
    void import('./screens/admin').then((mod) => { if (!cancel) setAdminMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'store') return;
    let cancel = false;
    void import('./screens/kid/StoreAndGachaScreen').then((mod) => { if (!cancel) setStoreMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'closet') return;
    let cancel = false;
    void import('./screens/kid/ClosetAndPetsScreen').then((mod) => { if (!cancel) setClosetMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'world') return;
    let cancel = false;
    void import('./screens/kid/world/WorldScreen').then((mod) => { if (!cancel) setWorldMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'house') return;
    let cancel = false;
    void import('./screens/kid/HouseScreen').then((mod) => { if (!cancel) setHouseMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (tab !== 'collection') return;
    let cancel = false;
    void import('./screens/kid/CollectionScreen').then((mod) => { if (!cancel) setCollectionMod(mod); });
    return () => { cancel = true; };
  }, [tab]);
  useEffect(() => {
    if (!galleryRequested) return;
    let cancel = false;
    void import('./screens/dev/Gallery').then((mod) => { if (!cancel) setGalleryMod(mod); });
    return () => { cancel = true; };
  }, [galleryRequested]);
  const adminApi = useMemo(
    () => (adminMod ? adminMod.createAdminApi({ token: () => getToken() }) : null),
    [adminMod],
  );
  useEffect(() => {
    document.documentElement.dataset.ui = signedIn && uiV2 ? 'v2' : 'v1';
  }, [signedIn, uiV2]);
  useEffect(() => {
    if (signedIn && !session.locked) void refreshFeatureFlags();
  }, [signedIn, session.locked, me.me?.syncedAt]);

  /* session hydrate + guards (once). Guards adopt a server 423 / clear a revoked session; they never auto-lock. */
  useEffect(() => {
    hydrateSession();
    installSessionGuards();
    setBooted(true);
  }, []);

  /* Offline outbox replay was defined but never started. Run it whenever someone is
     signed in, unlocked and past the first-run PIN gate; replays are owner-scoped. */
  const outboxReady = signedIn && !session.locked && !session.user?.mustChangePin;
  const outboxUser = session.user?.id ?? null;
  useEffect(() => {
    if (!outboxReady) return;
    startOfflineSync();
    void flushOutbox();
  }, [outboxReady, outboxUser]);

  /* keep the URL hash and the visible tab in step */
  useEffect(() => {
    // A signed-out join link (#/join?code=...) belongs to SignedOutScreen; never overwrite it.
    if (window.location.hash === '#/dev/gallery' && canSeeAdmin(session.user?.role)) return;
    if (!session.user && isJoinHash(window.location.hash)) return;
    writeHash(tab);
  }, [tab, session.user]);

  useEffect(() => {
    const onHash = () => {
      setGalleryRequested(window.location.hash === '#/dev/gallery');
      setTab(tabFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const isAdmin = canSeeAdmin(session.user?.role);

  /* An admin hash without the role (or after signing out) falls back home. */
  useEffect(() => {
    if (resolveTab(tab, session.user?.role) !== tab) setTab('home');
  }, [tab, session.user?.role]);

  const navigate = useCallback((next: Tab) => {
    setGalleryRequested(false);
    setTab(next);
    writeHash(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleLogin = useCallback((result: LoginResult) => {
    const parent = canSeeAdmin(result.user.role);
    // Kids pick a starter pet on first sign-in; parents land on their own (grown-up) home.
    setOnboarding(!parent && Boolean(result.requiresPetSetup));
    navigate(parent ? 'admin' : 'home');
  }, [navigate]);

  const handleUnlocked = useCallback(() => {
    void me.refresh();
  }, [me]);

  // L1: keep the modal open after adoption so its "Welcome home!" panel actually shows; the kid
  // closes it with "Let's go see ..." (onClose). Closing here made the success panel dead code.
  const handleAdopted = useCallback(() => {
    markPetSetup(true);
    void me.refresh();
  }, [me]);

  const handleLock = useCallback(() => {
    lockSession('manual');
  }, []);

  /* ------------------------------------------------------------- gates */

  if (!booted || !session.ready) return <Splash />;

  if (!signedIn) {
    return (
      <>
        <style>{SHELL_CSS}</style>
        <SignedOutScreen onSuccess={handleLogin} />
      </>
    );
  }

  if (session.locked) {
    return (
      <>
        <style>{SHELL_CSS}</style>
        <LoginScreen onUnlocked={handleUnlocked} forceUnlock />
      </>
    );
  }

  if (session.user?.mustChangePin) {
    return (
      <>
        <style>{SHELL_CSS}</style>
        <ForcePinChange user={session.user} />
      </>
    );
  }

  const adminUser: AdminUser = {
    id: session.user!.id,
    username: session.user!.username,
    displayName: session.user!.displayName,
    role: session.user!.role,
    accentColor: session.user!.accentColor,
    avatarKey: session.user!.avatarKey
  };

  /* ------------------------------------------------------------- screens */

  let screen: ComponentChildren = null;
  // Children never get admin screens: the server refuses every parent route, and the
  // client never even mounts the dashboard for a non-parent role.
  if (tab === 'admin' && isAdmin) {
    const AdminDashboard = adminMod?.AdminDashboard;
    screen = AdminDashboard && adminApi ? (
      <AdminDashboard
        api={adminApi}
        user={adminUser}
        onExit={() => navigate('home')}
        pendingCount={me.me?.pendingReviewCount}
      />
    ) : <Splash />;
  } else if (tab === 'house') {
    const House = houseMod?.HouseScreen;
    screen = House ? <House me={me.me} onOpenStore={() => navigate('store')} /> : <Splash />;
  } else if (tab === 'collection') {
    const Collection = collectionMod?.CollectionScreen;
    screen = Collection
      ? <Collection me={me.me} onMeChange={me.setMe} onAdopt={() => setOnboarding(true)} />
      : <Splash />;
  } else if (tab === 'settings') {
    screen = <PreferencesScreen me={me.me} theme={theme} onThemeChange={chooseTheme} />;
  } else if (tab === 'jobs') {
    screen = (
      <JobBoardScreen
        me={me.me}
        onBack={() => navigate('home')}
        onClaimed={() => {
          void me.refresh();
        }}
      />
    );
  } else if (tab === 'store') {
    const Store = storeMod?.StoreAndGachaScreen;
    screen = Store ? (
      <Store
        me={me.me}
        initialTab="draw"
        autoDailyDraw={autoDailyDraw}
        onAutoDailyDrawStarted={() => setAutoDailyDraw(false)}
        onBack={() => navigate('home')}
        onOpenCloset={() => navigate('closet')}
      />
    ) : <Splash />;
  } else if (tab === 'world') {
    const World = worldMod?.WorldScreen;
    screen = World ? <World me={me.me} onBack={() => navigate('home')} /> : <Splash />;
  } else if (tab === 'reminders') {
    screen = (
      <RemindersScreen
        me={me.me}
        isParent={isAdmin}
        onBack={() => navigate('home')}
      />
    );
  } else if (tab === 'closet') {
    const Closet = closetMod?.ClosetAndPetsScreen;
    screen = Closet ? (
      <Closet
        me={me.me}
        onBack={() => navigate('home')}
        onOpenStore={() => navigate('store')}
        onAdopt={() => setOnboarding(true)}
      />
    ) : <Splash />;
  } else {
    screen = (
      <HomeScreen
        me={me.me}
        onMeChange={me.setMe}
        onOpenJobBoard={() => navigate('jobs')}
        onOpenChores={() => navigate('jobs')}
        onOpenStore={() => navigate('store')}
        onOpenDailyDraw={() => {
          setAutoDailyDraw(true);
          navigate('store');
        }}
        onOpenCloset={() => navigate('closet')}
        onOpenReminders={() => navigate('reminders')}
        onNeedsOnboarding={() => setOnboarding(true)}
        onLock={handleLock}
      />
    );
  }

  const GalleryView = galleryMod?.Gallery;

  return (
    <>
      <style>{SHELL_CSS}</style>
      <div class="kc-app">
        <main>{galleryRequested && canSeeAdmin(session.user?.role) && uiGallery
          ? (GalleryView ? <GalleryView /> : <Splash />)
          : screen}</main>

        {tab !== 'admin' && uiV2 && <TabBar active={tab} role={session.user?.role} onNavigate={navigate} onLock={handleLock} />}
        {tab !== 'admin' && !uiV2 && (
          <nav class="kc-appnav" aria-label="Main">
            {TABS.filter((t) => visibleTabs(session.user?.role).includes(t.key)).map((t) => (
              <button
                key={t.key}
                type="button"
                class="kc-appnav__btn"
                aria-current={tab === t.key ? 'page' : undefined}
                onClick={() => navigate(t.key)}
              >
                <span class="kc-appnav__emoji" aria-hidden="true">{t.emoji}</span>
                <span class="kc-appnav__label">{t.label}</span>
              </button>
            ))}
            <button type="button" class="kc-appnav__lock" aria-label="Lock the screen" title="Lock the screen (hide it from others)" onClick={handleLock}>
              🔒
            </button>
          </nav>
        )}

        <StarterPickerModal
          open={onboarding}
          onClose={() => setOnboarding(false)}
          onAdopted={handleAdopted}
          user={session.user}
        />
      </div>
    </>
  );
}
