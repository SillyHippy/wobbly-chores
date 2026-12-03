// K2 — HOME: the pet is the reason to open the app.
// Pet first, next action second, numbers third.

import { useEffect, useMemo, useState, useRef } from 'preact/hooks';
import './kid.css';
import { PetInteract, type PetReactionTrigger } from './PetInteract';
import {
  api,
  errorMessage,
  isOffline,
  type Chore,
  type AppNotification,
  type CareResult,
  type CheckInResult
} from '../../lib/api';
import { cacheMe, queueCare, queueCheckIn } from '../../lib/db-offline';
import {
  clamp,
  cn,
  formatNumber,
  kidCopy,
  minutesLabel,
  tierLabel,
  TIER_MIN_CP
} from '../../lib/format';
import { HOUSEHOLD_FALLBACK } from '../../lib/household';
import { speciesEmoji, speciesName } from '../../lib/species';
import { newestMe } from './home-me';
import { perkLine, rewardModeOf } from '../../lib/rewardCopy';
import { playSound, primeAudio } from '../../lib/sound';
import type { MePayload, ParadePet, PetMood, PetSummary } from '../../lib/types';
import { useChores, useMe, useOutbox, useToasts } from '../../lib/use-kid-data';
import { useFlag } from '../../lib/flags';
import { HomeBlock, HomeStatus, HomeV2, LegacyHomeContent, NextStepCard } from './home/HomeV2';
import { nextChore } from './home/next-chore';
import { ChoreDetailModal } from './ChoreDetailModal';
import {
  Button,
  Card,
  Celebration,
  Glyph,
  MuteButton,
  OfflineChip,
  PetThumb,
  PetView,
  ProgressBar,
  SectionTitle,
  Sheet,
  TierBadge,
  ToastStack
} from './ui';
import { SecretCodeModal } from './SecretCodeModal';
import { PetChatModal } from './PetChatModal';
import { RemindersCard } from './RemindersScreen';
import { DailyDrawCard } from './DailyDrawCard';
import { HousePicker, type HouseOption } from './HousePicker';
import { HouseMoveIn } from './HouseMoveIn';
import { BallIcon } from './BallIcon';
import { getHouse } from '../../pet/outfits';
import { prefersReducedMotion } from '../../pet/interaction';
import type { InventoryItem, OutfitItem } from '../../lib/api';

const STAGE_LABEL: Record<string, string> = { baby: 'Baby', teen: 'Teen', adult: 'Adult', elite: 'Elite' };

const MOOD_LINE: Record<string, string[]> = {
  happy: ['Best day ever!', 'You came back!', 'I did a little spin. Did you see it?'],
  idle: ['Just vibing.', 'I counted the ceiling dots. There are 47.', 'Got any jobs for me?'],
  hungry: ['Any snacks? 🍖', 'My tummy is doing a rumbly solo.', 'I could eat a whole sock. Kidding. Mostly.'],
  sleeping: ['Zzz… five more minutes.', 'Dreaming about vacuum cleaners.'],
  celebrating: ['WE DID IT!', 'That was a big one!', 'I am SO proud of us.'],
  skeleton: ["I'm all bones! Got a chore for me? 💀", 'Not scary. Just crunchy. 🦴', 'Feed me points, please!']
};

export interface HomeScreenProps {
  /** Optional controlled /me (parent router may already have it). */
  me?: MePayload | null;
  onMeChange?: (me: MePayload) => void;
  onOpenJobBoard?: () => void;
  onOpenChores?: () => void;
  onOpenStore?: () => void;
  /** Free daily draw: opens the Card Machine and runs the draw there (reveal lives in the store). */
  onOpenDailyDraw?: () => void;
  onOpenCloset?: () => void;
  onOpenReminders?: () => void;
  onOpenChat?: () => void;
  onOpenSecretCode?: () => void;
  onOpenInbox?: () => void;
  onVisitPet?: (userId: string, name: string) => void;
  onNeedsOnboarding?: () => void;
  onLock?: () => void;
  class?: string;
}

export function HomeScreen(props: HomeScreenProps) {
  const uiV2 = useFlag('ui.v2');
  const Content = uiV2 ? HomeV2 : LegacyHomeContent;
  const hook = useMe();
  const outbox = useOutbox();
  const { toasts, push, dismiss } = useToasts();
  const [localMe, setLocalMe] = useState<MePayload | null>(null);
  const [selectedChore, setSelectedChore] = useState<Chore | null>(null);
  const [submittedJobs, setSubmittedJobs] = useState<ReadonlySet<string>>(new Set());
  /* Item 13 (equip→render sync): props.me is only a hand-me-down snapshot from App
     (stamped when App last refreshed); it can predate a wear that happened in the
     Closet. A candidate with a strictly newer `syncedAt` wins regardless of which
     channel it arrived on, so a fresh hook payload (Dexie cache or /me refetch)
     always beats a stale prop, while App's own optimistic bumps still flow in. */
  const me = useMemo(() => newestMe(localMe, props.me, hook.me), [localMe, props.me, hook.me]);

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState<{
    kind: 'checkin' | 'code' | 'evolve';
    title: string;
    subtitle?: string;
    emoji?: string;
    coins?: number;
    ep?: number;
  } | null>(null);
  const [reaction, setReaction] = useState<PetReactionTrigger | null>(null);
  const [reactionLine, setReactionLine] = useState<string | null>(null);
  const reactionTimer = useRef(0);
  const [bubbleOpen, setBubbleOpen] = useState(true);
  const [secretOpen, setSecretOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [nudge, setNudge] = useState<AppNotification | null>(null);
  const [waved, setWaved] = useState<string | null>(null);
  /* Houses (item 12d): the picker sheet, the kid's room rows, and the one-shot move-in vignette. */
  const [houseOpen, setHouseOpen] = useState(false);
  const [houseRooms, setHouseRooms] = useState<OutfitItem[]>([]);
  const [houseInv, setHouseInv] = useState<InventoryItem[]>([]);
  const [houseBusy, setHouseBusy] = useState<string | null>(null);
  const [movingIn, setMovingIn] = useState<string | null>(null);
  const [moveInStill, setMoveInStill] = useState(false);
  const [moveInName, setMoveInName] = useState('');

  const pet = me?.activePet ?? null;
  const balances = me?.balances;
  const streak = me?.streak;

  const today = useChores({ due: 'today', enabled: Boolean(me) });
  const todayChores = today.chores.slice(0, 6);
  const suggestedChore = nextChore(today.chores, me?.user.id ?? '', new Set([...outbox.queued, ...submittedJobs]));

  const commit = (next: MePayload) => {
    // syncedAt is set here (not by callers): this snapshot is newer than the
    // stale prop App is still holding until onMeChange lands.
    setLocalMe({ ...next, syncedAt: Date.now() });
    void cacheMe(next);
    props.onMeChange?.(next);
  };

  const updateMe = (updater: (prev: MePayload) => MePayload) => {
    if (!me) return;
    commit(updater(me));
  };

  const updatePet = (patch: Partial<PetSummary>) => {
    updateMe((prev) => ({
      ...prev,
      activePet: prev.activePet ? { ...prev.activePet, ...patch } : prev.activePet,
      pets: prev.pets.map((p) => (p.id === prev.activePet?.id ? { ...p, ...patch } : p))
    }));
  };

  /* ---------------------------------------------------------------- houses
     Item 12d. The house art and the equip path already existed; what was missing was a surface a
     kid would find and a reason to believe the purchase landed. Three things live here:
       - the catalogue comes from the server (`/outfits` + `/inventory`), never a client copy;
       - one tap on a room wears it (`/inventory/:id/equip`, optimistic `houseSlug`);
       - the 1600ms move-in vignette plays ONCE per house per device (`kc.houseSeen.<slug>`).
     A house bought in the Shop is auto-equipped server-side and leaves `kc.housePending` in
     sessionStorage, so Home plays the vignette when the kid lands back on it. */

  const houseDefault = getHouse(null);

  const loadRooms = async () => {
    try {
      const [catalogue, inv] = await Promise.all([api.outfits(), api.inventory()]);
      setHouseRooms(catalogue.filter((o) => o.category === 'house'));
      setHouseInv(inv.filter((i) => i.slot === 'room' || i.category === 'house'));
    } catch {
      /* The sheet falls back to the rooms it has + the Shop link. It never invents a row. */
    }
  };

  useEffect(() => {
    if (me) void loadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.user.id]);

  const houseOptions = useMemo<HouseOption[]>(() => {
    const worn = pet?.houseSlug ?? null;
    const rows: HouseOption[] = [
      {
        slug: houseDefault.slug,
        name: houseDefault.name,
        priceSc: 0,
        owned: true,
        wearing: !worn || worn === houseDefault.slug,
        inventoryId: null
      }
    ];
    for (const room of houseRooms) {
      const inv = houseInv.find((i) => i.outfitId === room.id || i.name === room.name);
      rows.push({
        slug: room.slug,
        name: room.name,
        priceSc: room.priceSc ?? 0,
        owned: Boolean(room.owned || inv),
        wearing: worn === room.slug,
        inventoryId: inv?.id ?? null
      });
    }
    return rows;
  }, [houseRooms, houseInv, pet?.houseSlug, houseDefault.slug, houseDefault.name]);

  const currentHouseName = useMemo(() => {
    const equipped = houseOptions.find((h) => h.wearing && h.slug !== houseDefault.slug);
    return equipped?.name ?? houseDefault.name;
  }, [houseOptions, houseDefault.slug, houseDefault.name]);

  const startMoveIn = (slug: string, name: string) => {
    if (!slug || slug === houseDefault.slug) return;
    let seen = false;
    try {
      seen = window.localStorage.getItem(`kc.houseSeen.${slug}`) === '1';
    } catch {
      /* private mode: it may replay, which is the harmless direction to fail in */
    }
    if (seen) return;
    setMoveInName(name);
    setMoveInStill(prefersReducedMotion());
    setMovingIn(slug);
  };

  const endMoveIn = () => {
    if (movingIn) {
      try {
        window.localStorage.setItem(`kc.houseSeen.${movingIn}`, '1');
      } catch {
        /* ignore */
      }
    }
    setMovingIn(null);
  };

  const pickHouse = async (house: HouseOption) => {
    if (!pet || houseBusy || house.wearing) {
      if (house.wearing) setHouseOpen(false);
      return;
    }
    primeAudio();
    const previous = pet.houseSlug ?? null;
    setHouseBusy(house.slug);
    updatePet({ houseSlug: house.slug === houseDefault.slug ? null : house.slug });

    try {
      if (house.slug === houseDefault.slug) {
        const wearing = houseInv.find((i) => i.equipped && i.targetId === pet.id);
        if (wearing) await api.unequip(wearing.id);
      } else if (house.inventoryId) {
        await api.equip(house.inventoryId, 'pet', pet.id);
      } else {
        throw new Error('That room is not in your inventory yet.');
      }
      playSound('approve');
      setHouseOpen(false);
      startMoveIn(house.slug, house.name);
      void hook.refresh();
      void loadRooms();
    } catch (err) {
      // Never leave the kid looking at a room the server rejected.
      updatePet({ houseSlug: previous });
      push(kidCopy(errorMessage(err), "That room didn't stick. Try again?"), 'warn');
      playSound('error');
    } finally {
      setHouseBusy(null);
    }
  };

  // A house bought in the Shop: the server already wore it, so Home only has to show it off.
  useEffect(() => {
    if (!me || !pet) return;
    let pending: string | null = null;
    try {
      pending = window.sessionStorage.getItem('kc.housePending');
      if (pending) window.sessionStorage.removeItem('kc.housePending');
    } catch {
      /* ignore */
    }
    if (!pending) return;
    updatePet({ houseSlug: pending });
    const name = houseRooms.find((h) => h.slug === pending)?.name ?? getHouse(pending).name;
    void hook.refresh();
    startMoveIn(pending, name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.user.id, pet?.id]);

  useEffect(() => {
    if (!me || me.unreadNotifications < 1) return;
    let cancelled = false;
    (async () => {
      try {
        const items = await api.notifications(true);
        if (cancelled) return;
        setNotifications(items);
        setNudge(items[0] ?? null);
      } catch {
        /* nudge banner is a nice-to-have */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [me?.unreadNotifications]);

  const nextTier = balances?.nextTier ?? null;
  const tierProgress = useMemo(() => {
    if (!balances) return { value: 0, max: 100 };
    const currentMin = TIER_MIN_CP[balances.tier] ?? 0;
    const nextMin = nextTier ? TIER_MIN_CP[nextTier] ?? currentMin + 100 : currentMin + 100;
    return { value: Math.max(0, balances.cpMonth - currentMin), max: Math.max(1, nextMin - currentMin) };
  }, [balances, nextTier]);

  // Mode-aware perk line: an internal-only child is never promised money (blue-team §2.7b).
  const rewardMode = rewardModeOf(balances?.rewardMode);
  const tierHint = nextTier
    ? rewardMode === 'internal'
      ? `${formatNumber(balances?.cpToNextTier ?? 0)} pts to ${tierLabel(nextTier)} — ${perkLine('internal', nextTier) ?? 'new outfits and bonuses'}!`
      : `${formatNumber(balances?.cpToNextTier ?? 0)} pts to ${tierLabel(nextTier)} — unlocks real-life store & daily cashout!`
    : 'Top of the ladder. Diamond for the rest of the month.';

  const happiness = pet ? Math.round(clamp(20, 100, pet.hunger * 0.68 + (pet.mood === 'happy' || pet.mood === 'celebrating' ? 32 : 16))) : 0;
  /** FULL is a server-derived state (hunger >= 100); never a locally invented round number. */
  const isFull = Boolean(pet && (pet.full || pet.hunger >= 100));

  const speech = useMemo(() => {
    if (!pet) return '';
    if (reactionLine) return reactionLine;
    if (pet.speechLine) return pet.speechLine;
    const lines = MOOD_LINE[pet.mood] ?? MOOD_LINE.idle;
    const idx = Math.abs(hashCode(pet.id + pet.mood)) % lines.length;
    return lines[idx];
  }, [pet?.id, pet?.mood, pet?.speechLine, reactionLine]);

  const parade = useMemo(() => mergeParade(me), [me]);

  const readyToEvolve = Boolean(
    pet && pet.epToNextStage != null && pet.epToNextStage <= 0 && pet.stage !== 'elite'
  );

  /* --------------------------------------------------------------- actions */

  const onCheckIn = async () => {
    if (!me || me.streak.checkedInToday || busy) return;
    primeAudio();
    setBusy('checkin');
    setError(null);

    const optimistic = (current: MePayload): MePayload => ({
      ...current,
      streak: { ...current.streak, currentLen: current.streak.currentLen + 1, checkedInToday: true },
      balances: {
        ...current.balances,
        cpEarned: current.balances.cpEarned + 5,
        epEarned: current.balances.epEarned + 5,
        cpMonth: current.balances.cpMonth + 5,
        cpToNextTier: Math.max(0, current.balances.cpToNextTier - 5)
      },
      activePet: current.activePet
        ? { ...current.activePet, hunger: clamp(0, 100, current.activePet.hunger + 25), mood: 'celebrating' as PetMood }
        : null
    });

    try {
      if (!outbox.online) {
        await queueCheckIn();
        updateMe(optimistic);
        playSound('checkin');
        push("Saved! It'll send when you're back online.", 'info');
        setCelebrate({ kind: 'checkin', title: "Checked in!", subtitle: 'Saved for later — your streak is safe.', emoji: '🔥', coins: 5, ep: 5 });
        return;
      }

      const res: CheckInResult = await api.checkIn();
      updateMe((prev) => {
        const next = optimistic(prev);
        if (res.alreadyCheckedIn) {
          return {
            ...prev,
            streak: { ...prev.streak, checkedInToday: true },
            balances: { ...prev.balances, ...pickNumbers(res.balances) }
          };
        }
        return {
          ...next,
          streak: {
            ...next.streak,
            currentLen: res.streak?.currentLen ?? res.streak?.after ?? next.streak.currentLen,
            longestLen: res.streak?.longestLen ?? next.streak.longestLen
          },
          balances: { ...next.balances, ...pickNumbers(res.balances) },
          activePet: prev.activePet && res.pet
            ? { ...prev.activePet, ...pickPetCare(res.pet) }
            : next.activePet
        };
      });
      playSound('approve');
      if (!res.alreadyCheckedIn) {
        setCelebrate({
          kind: 'checkin',
          title: 'Checked in!',
          subtitle: `${res.streak?.currentLen ?? me.streak.currentLen + 1} day streak. Your pet got a snack.`,
          emoji: '🔥',
          coins: res.awards?.cp ?? 5,
          ep: res.awards?.ep ?? 5
        });
      } else {
        push('Already checked in today — come back tomorrow!', 'info');
      }
    } catch (err) {
      if (isOffline(err)) {
        await queueCheckIn();
        updateMe(optimistic);
        push("Saved! It'll send when you're back online.", 'info');
      } else {
        setError(kidCopy(errorMessage(err), "Couldn't check in. Try again in a sec."));
        playSound('error');
      }
    } finally {
      setBusy(null);
    }
  };

  const onCare = async (kind: 'pet' | 'play' | 'snack' | 'feed' | 'rest') => {
    if (!pet || busy) return;
    primeAudio();

    if (kind === 'snack' && !pet.freeSnackLeftToday) {
      push('Free snack is already used today — kibble still works!', 'info');
      return;
    }

    // sound + the mood reaction (chomp / purr / ball throw) come from PetInteract, instantly and locally
    setReaction((r) => ({ kind: kind === 'play' ? 'ball' : kind, n: (r?.n ?? 0) + 1 }));

    const optimisticPet: Partial<PetSummary> =
      kind === 'snack'
        ? { hunger: clamp(0, 100, pet.hunger + 10), full: pet.hunger + 10 >= 100, mood: 'happy', freeSnackLeftToday: false }
        : kind === 'feed'
          ? { hunger: clamp(0, 100, pet.hunger + 100), full: true, mood: 'happy' }
          : kind === 'rest'
            ? { mood: 'sleeping' }
            : { mood: 'happy' };
    updatePet(optimisticPet);

    setBusy(`care:${kind}`);
    try {
      if (!outbox.online) {
        await queueCare(pet.id, kind, kind === 'snack' ? 'Free daily snack' : 'Feed kibble');
        push("Saved! Your pet will eat when you're back online.", 'info');
        return;
      }
      const res: CareResult = await api.care(pet.id, kind);
      // One snapshot: a second balance-only write used the pre-feed closure and
      // could overwrite the server-confirmed FULL state from the first write.
      const carePatch = { ...pickPetCare(res.pet), freeSnackLeftToday: kind === 'snack' ? false : pet.freeSnackLeftToday };
      updateMe((prev) => ({
        ...prev,
        activePet: prev.activePet?.id === pet.id ? { ...prev.activePet, ...carePatch } : prev.activePet,
        pets: prev.pets.map((p) => p.id === pet.id ? { ...p, ...carePatch } : p),
        balances: res.balances?.scBalance != null
          ? { ...prev.balances, scBalance: res.balances.scBalance } : prev.balances
      }));
      playSound(kind === 'feed' ? 'coin' : 'step');
    } catch (err) {
      if (isOffline(err)) {
        await queueCare(pet.id, kind, kind === 'snack' ? 'Free daily snack' : 'Feed kibble');
        push("Saved! It'll send when you're back online.", 'info');
      } else {
        updatePet({ hunger: pet.hunger, mood: pet.mood, freeSnackLeftToday: pet.freeSnackLeftToday });
        push(kidCopy(errorMessage(err), "That didn't go through."), 'warn');
      }
    } finally {
      setBusy(null);
    }
  };

  const onEvolve = async () => {
    if (!pet || busy) return;
    primeAudio();
    if (!readyToEvolve) {
      push(`Keep earning EP — ${formatNumber(pet.epToNextStage ?? 0)} to go!`, 'info');
      return;
    }
    setBusy('evolve');
    try {
      const res = await api.evolvePet(pet.id);
      updatePet(pickPetCare(res.pet));
      playSound('evolve');
      setCelebrate({
        kind: 'evolve',
        title: 'EVOLVED!',
        subtitle: `${pet.name} grew into a ${STAGE_LABEL[res.pet?.stage ?? 'teen'] ?? 'new stage'}.`,
        emoji: '✨'
      });
      void hook.refresh();
    } catch (err) {
      // Older server: evolution happens on the next approval instead.
      playSound('step');
      setCelebrate({
        kind: 'evolve',
        title: 'Almost!',
        subtitle: 'Your pet is on the edge — the next approved job tips it over.',
        emoji: '✨'
      });
    } finally {
      setBusy(null);
    }
  };

  const openSecret = () => {
    if (props.onOpenSecretCode) props.onOpenSecretCode();
    else setSecretOpen(true);
  };

  const openChat = () => {
    if (props.onOpenChat) props.onOpenChat();
    else setChatOpen(true);
  };

  const openInbox = async () => {
    if (props.onOpenInbox) {
      props.onOpenInbox();
      return;
    }
    setInboxOpen(true);
    if (!notifications.length) {
      try {
        setNotifications(await api.notifications(false));
      } catch {
        /* show empty state */
      }
    }
    if ((me?.unreadNotifications ?? 0) > 0) {
      try {
        await api.readAllNotifications();
        updateMe((prev) => ({ ...prev, unreadNotifications: 0 }));
      } catch {
        /* ignore */
      }
    }
  };

  const saveRename = async () => {
    if (!pet) return;
    const name = renameValue.trim().slice(0, 24);
    if (!name) return;
    setBusy('rename');
    try {
      const updated = await api.renamePet(pet.id, name);
      updatePet({ name: updated.name });
      setRenameOpen(false);
      push('New name, same creature.', 'success');
    } catch (err) {
      push(kidCopy(errorMessage(err), "Couldn't rename right now."), 'warn');
    } finally {
      setBusy(null);
    }
  };

  const wave = (member: ParadePet) => {
    primeAudio();
    playSound('tap');
    setWaved(member.userId);
    window.setTimeout(() => setWaved(null), 1600);
    push(`You waved at ${member.petName ?? member.ownerName}! 🐾`, 'info');
    props.onVisitPet?.(member.userId, member.petName ?? member.ownerName);
  };

  /** Revive button + the Pet button fallback. The pet stage itself reacts inside PetInteract. */
  const onPetTap = () => {
    primeAudio();
    playSound('tap');
    updatePet({ mood: 'happy' });
    setBubbleOpen(true);
  };
  const onPetSaid = (line: string) => {
    setReactionLine(line);
    setBubbleOpen(true);
    window.clearTimeout(reactionTimer.current);
    reactionTimer.current = window.setTimeout(() => setReactionLine(null), 5000);
  };

  /* ---------------------------------------------------------------- render */

  if (!me) {
    return (
      <div class={cn('kc-screen', props.class)}>
        <div class="kc-screen__inner">
          <header class="kc-topbar">
            <div class="kc-topbar__title"><h1>Home</h1><p>Waking up your pet…</p></div>
            <MuteButton />
          </header>
          <div class="kc-content">
            {hook.error ? (
              <Card tone="lemon">
                <h2 style={{ marginTop: 0 }}>Can't reach the family server</h2>
                <p style={{ color: 'var(--kc-text-muted)' }}>{kidCopy(hook.error)}</p>
                <Button onClick={() => void hook.refresh()}>Try again</Button>
              </Card>
            ) : (
              <>
                <div class="kc-card" style={{ height: '340px', opacity: 0.55 }} />
                <div class="kc-card" style={{ height: '80px', opacity: 0.4 }} />
                <div class="kc-card" style={{ height: '140px', opacity: 0.3 }} />
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!pet) {
    return (
      <div class={cn('kc-screen', props.class)}>
        <div class="kc-screen__inner">
          <header class="kc-topbar">
            <div class="kc-topbar__title">
              <h1>Hi, {me.user.displayName}!</h1>
              <p>One thing first</p>
            </div>
            <OfflineChip online={outbox.online} pending={outbox.pending} />
            <MuteButton />
          </header>
          <div class="kc-content">
            <Card tone="brand" class="kc-empty" >
              <div class="kc-empty__emoji">🥚</div>
              <h3>Pick your creature</h3>
              <p>Twelve starters are waiting. Choose the one that feels like yours — it grows with every job you finish.</p>
              <Button size="lg" onClick={() => props.onNeedsOnboarding?.()}>
                Meet the starters <Glyph name="arrow-right" size={20} />
              </Button>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div class={cn('kc-screen', props.class)}>
      <div class="kc-screen__inner">
        <header class="kc-topbar">
          <div class="kc-topbar__title">
            <h1>{greeting()}, {me.user.displayName}</h1>
            <p>{balances ? `${formatNumber(balances.cpEarned)} pts this month` : 'Welcome back'}</p>
          </div>
          <div class="kc-topbar__right">
            <OfflineChip online={outbox.online} pending={outbox.pending} stale={hook.stale} />
            <MuteButton />
            {props.onLock && (
              <button type="button" class="kc-icon-btn" aria-label="Lock the app" onClick={props.onLock}>
                <Glyph name="lock" />
              </button>
            )}
          </div>
        </header>

        <Content>
          <HomeBlock name="hud">
          {/* HUD */}
          <div class="kc-hud">
            <div class="kc-hud__pills">
              <span class="kc-stat kc-stat--sc" aria-label={`${balances?.scBalance ?? 0} store coins`}>
                <span class="kc-stat__emoji" aria-hidden="true">🪙</span>
                <span class="kc-num">{formatNumber(balances?.scBalance ?? 0)}</span>
              </span>
              <span class="kc-stat kc-stat--ep" aria-label={`${balances?.epEarned ?? 0} evolution points`}>
                <span class="kc-stat__emoji" aria-hidden="true">✨</span>
                <span class="kc-num">{formatNumber(balances?.epEarned ?? 0)}</span>
              </span>
              <span class="kc-stat kc-stat--streak" aria-label={`${streak?.currentLen ?? 0} day streak`}>
                <span class="kc-stat__emoji" aria-hidden="true">🔥</span>
                <span class="kc-num">{formatNumber(streak?.currentLen ?? 0)}</span>
              </span>
              {balances && balances.drawTickets > 0 && (
                <span class="kc-stat" aria-label={`${balances.drawTickets} bonus draw tickets`}>
                  <span class="kc-stat__emoji" aria-hidden="true">🎟️</span>
                  <span class="kc-num">{balances.drawTickets}</span>
                </span>
              )}
            </div>
            {props.onOpenCloset && (
              <button type="button" class="kc-icon-btn" onClick={props.onOpenCloset} aria-label="Open closet">
                <Glyph name="hanger" />
              </button>
            )}
          </div>
          </HomeBlock>

          <HomeBlock name="pending">
          {/* Pending inspection — always visible while points are held */}
          {(balances?.cpHeld ?? 0) > 0 && (
            <button type="button" class="kc-pending-chip" onClick={() => props.onOpenChores?.()}>
              <Glyph name="clock" size={20} />
              <span><strong>{formatNumber(balances?.cpHeld ?? 0)} pts</strong> waiting inspection</span>
              <span aria-hidden="true">·</span>
              <span style={{ fontWeight: 600 }}>usually under 2 hours</span>
              <Glyph name="chevron" size={18} />
            </button>
          )}
          </HomeBlock>

          <HomeBlock name="inbox">
          {/* Nudge inbox */}
          {(me.unreadNotifications > 0 || nudge) && (
            <button type="button" class="kc-banner kc-banner--nudge" onClick={() => void openInbox()} style={{ border: 'none', textAlign: 'left', cursor: 'pointer' }}>
              <span class="kc-banner__emoji" aria-hidden="true">📬</span>
              <span style={{ flex: 1 }}>
                <strong>{nudge?.title ?? `${me.unreadNotifications} new ${me.unreadNotifications === 1 ? 'note' : 'notes'}`}</strong>
                <p>{nudge?.body ?? 'Tap to read your inbox.'}</p>
              </span>
              <Glyph name="chevron" size={18} />
            </button>
          )}
          </HomeBlock>

          <HomeBlock name="reset">
          {/* Monthly reset */}
          {isResetWindow(me.localDay) && (
            <div class="kc-banner">
              <span class="kc-banner__emoji" aria-hidden="true">🗓️</span>
              <div>
                <strong>{monthName(me.monthKey)} starts fresh</strong>
                <p>You drop at most one tier. Your Gold+ store perks stick around for a month, and your pet keeps everything.</p>
              </div>
            </div>
          )}
          </HomeBlock>

          <HomeBlock name="tier">
          {/* Tier strip */}
          <div class="kc-tier-strip">
            <div class="kc-tier-strip__top">
              <TierBadge tier={balances?.tier} size="md" />
              <span class="kc-tier-strip__text">
                <strong class="kc-num">{formatNumber(balances?.cpMonth ?? 0)}</strong> pts
              </span>
            </div>
            <ProgressBar
              value={tierProgress.value}
              max={tierProgress.max}
              tone="brand"
              height={12}
              label={`Progress to ${tierLabel(nextTier ?? 'diamond')}`}
            />
            <p class="kc-tier-strip__hint">{tierHint}</p>
          </div>
          </HomeBlock>

          <HomeBlock name="hero">
          {/* Pet hero */}
          <section
            class={cn(
              'kc-hero',
              pet.isSkeleton && 'is-skeleton',
              movingIn && (moveInStill ? 'is-movein-still' : 'is-movein')
            )}
            aria-label={`${pet.name}, ${STAGE_LABEL[pet.stage] ?? pet.stage} stage`}
          >
            {/* The room is a thing you own, so it is named on the hero, not buried in the Closet. */}
            <div class="kc-hero__placard">
              <span class="kc-hero__room" data-testid="room-plaque">
                <span aria-hidden="true">🏠</span> {currentHouseName}
              </span>
              <button
                type="button"
                class="kc-hero__change"
                data-testid="house-change"
                aria-label={`${currentHouseName}. ${currentHouseName === houseDefault.name ? 'Pick a home for your pet' : 'Change your pet\u2019s home'}`}
                onClick={() => {
                  primeAudio();
                  playSound('tap');
                  setHouseOpen(true);
                  void loadRooms();
                }}
              >
                {currentHouseName === houseDefault.name ? 'Make it yours' : 'Change'}
              </button>
            </div>

            <div class="kc-hero__top">
              <div class="kc-hero__name">
                <h2>
                  {pet.name}
                  <button
                    type="button"
                    class="kc-hero__rename"
                    aria-label={`Rename ${pet.name}`}
                    onClick={() => {
                      setRenameValue(pet.name);
                      setRenameOpen(true);
                    }}
                  >
                    ✏️
                  </button>
                </h2>
                <span class="kc-hero__sub">
                  {speciesName(pet.speciesSlug)} · {pet.powerDescription ? 'power unlocked' : 'growing'}
                </span>
              </div>
              <div class="kc-hero__chips">
                <span class="kc-pill kc-pill--grape" style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: '12px' }}>
                  {STAGE_LABEL[pet.stage] ?? pet.stage}
                </span>
                {pet.isSkeleton && (
                  <button type="button" class="kc-pill kc-pill--danger" style={{ border: 'none', cursor: 'pointer' }} onClick={onPetTap}>
                    💀 Revive
                  </button>
                )}
              </div>
            </div>

            {/* JOE-8: the EP row and care meters sit ABOVE the pet stage. They used to
                live under the 232px stage + actions + bubble, ~250px below the 390x844
                fold — a kid had to scroll past the pet to learn EP even exists. The
                pet still leads the hero; the numbers that GROW the pet lead the fold. */}
            {uiV2 ? <HomeStatus pet={pet} happiness={happiness} /> : <>
            <div class="kc-hero__ep" data-testid="home-ep">
              <div class="kc-hero__ep-row">
                <span>✨ {formatNumber(pet.growthEp)} EP</span>
                <span>{pet.epToNextStage == null ? 'Max stage' : `${formatNumber(pet.epToNextStage)} to ${STAGE_LABEL[nextStage(pet.stage)] ?? 'next'}`}</span>
              </div>
              <ProgressBar
                value={pet.growthEp}
                max={Math.max(1, pet.growthEp + (pet.epToNextStage ?? 0))}
                tone="ep"
                height={10}
                label="Evolution progress"
              />
            </div>

            <div class="kc-meters" data-testid="home-meters">
              <div class={cn('kc-meter', isFull && 'is-full')} data-testid="hunger-meter" data-full={isFull ? 'true' : 'false'}>
                <span class="kc-meter__icon" aria-hidden="true">🍖</span>
                <ProgressBar value={pet.hunger} max={100} tone="sc" height={14} label={`Hunger ${pet.hunger} out of 100`} />
                <span class="kc-meter__label">
                  {isFull ? <span class="kc-pill kc-pill--full" data-testid="hunger-full">FULL!</span> : hungerLabel(pet.hunger)}
                </span>
              </div>
              <div class="kc-meter">
                <span class="kc-meter__icon" aria-hidden="true">💛</span>
                <ProgressBar value={happiness} max={100} tone="mint" height={14} label={`Happiness ${happiness} out of 100`} />
                <span class="kc-meter__label">{happinessLabel(happiness)}</span>
              </div>
            </div>
            </>}

            <div class="kc-hero__stage" style={{ position: 'relative' }}>
              <PetInteract
                pet={pet}
                size={232}
                celebrate={Boolean(celebrate)}
                reaction={reaction}
                onLine={onPetSaid}
                onTap={() => { updatePet({ mood: 'happy' }); setBubbleOpen(true); }}
                onRub={() => updatePet({ mood: 'happy' })}
              />
            </div>

            {/* Dress up + homes: the two things a kid changes about their pet, on the first screen. */}
            <div class="kc-hero__actions">
              <button
                type="button"
                class="kc-hero__act"
                data-testid="home-dressup"
                onClick={() => {
                  primeAudio();
                  playSound('tap');
                  props.onOpenCloset?.();
                }}
                aria-label={`Dress up ${pet.name}`}
              >
                <span aria-hidden="true">🎩</span> Dress up
              </button>
              <button
                type="button"
                class="kc-hero__act"
                data-testid="home-houses"
                onClick={() => {
                  primeAudio();
                  playSound('tap');
                  setHouseOpen(true);
                  void loadRooms();
                }}
                aria-label="Pick a home for your pet"
              >
                <span aria-hidden="true">🏠</span> Homes
              </button>
            </div>

            {bubbleOpen && speech && (
              <button
                type="button"
                class="kc-hero__bubble"
                onClick={() => setBubbleOpen(false)}
                aria-label={`${pet.name} says: ${speech}. Tap to dismiss.`}
              >
                💬 {speech}
              </button>
            )}

          </section>
          </HomeBlock>

          <HomeBlock name="checkin">
          {/* Check-in */}
          <Button
            full
            size="xl"
            variant={streak?.checkedInToday ? 'secondary' : 'primary'}
            class={cn('kc-checkin', streak?.checkedInToday && 'is-done')}
            onClick={() => void onCheckIn()}
            disabled={streak?.checkedInToday || busy === 'checkin'}
            loading={busy === 'checkin'}
          >
            <span class="kc-checkin__inner">
              <span class="kc-checkin__label">
                {streak?.checkedInToday ? '✓ Checked in' : '✅ Check in'}
              </span>
              <span class="kc-checkin__sub">
                {streak?.checkedInToday
                  ? `Come back tomorrow · 🔥 ${streak.currentLen} day streak`
                  : `+5 🪙 · +5 ✨ · feeds your pet · 🔥 ${streak?.currentLen ?? 0}`}
              </span>
            </span>
          </Button>
          </HomeBlock>

          <HomeBlock name="care">
          {/* Pet care */}
          <section aria-label="Pet care">
            <div class="kc-carebar">
              <button type="button" class="kc-care-btn" onClick={() => void onCare('pet')} aria-label={`Pet ${pet.name}`}>
                <span class="kc-care-btn__emoji" aria-hidden="true">🐾</span>
                Pet
              </button>
              <button type="button" class="kc-care-btn" onClick={() => void onCare('play')} aria-label={`Play ball with ${pet.name} (free)`} data-testid="play-btn">
                <span class="kc-care-btn__emoji" aria-hidden="true"><BallIcon size={24} class="kc-care-btn__ball" /></span>
                Play
              </button>
              <button type="button" class="kc-care-btn" onClick={() => void onCare('rest')} aria-label={`Let ${pet.name} rest`} data-testid="rest-btn">
                <span class="kc-care-btn__emoji" aria-hidden="true">😴</span>
                Rest
              </button>
              <button
                type="button"
                class={cn('kc-care-btn', pet.freeSnackLeftToday && 'is-ready')}
                onClick={() => void onCare('snack')}
                disabled={!pet.freeSnackLeftToday || busy === 'care:snack'}
                aria-label="Free daily snack"
              >
                <span class="kc-care-btn__emoji" aria-hidden="true">🍎</span>
                {pet.freeSnackLeftToday ? 'Free snack' : 'Snack ✓'}
              </button>
              <button
                type="button"
                class="kc-care-btn"
                onClick={() => void onCare('feed')}
                disabled={busy === 'care:feed'}
                aria-label="Feed your pet a meal — one meal makes them FULL"
                data-testid="feed-btn"
              >
                <span class="kc-care-btn__emoji" aria-hidden="true">🍖</span>
                {(balances?.scBalance ?? 0) >= 5 ? 'Kibble · 5🪙' : 'Kibble · free'}
              </button>
              {!uiV2 && <button
                type="button"
                class={cn('kc-care-btn', readyToEvolve && 'is-ready')}
                onClick={() => void onEvolve()}
                disabled={busy === 'evolve'}
                aria-label={readyToEvolve ? 'Evolve your pet' : 'Evolution progress'}
              >
                <span class="kc-care-btn__emoji" aria-hidden="true">✨</span>
                {readyToEvolve ? 'Evolve!' : 'Evolve'}
              </button>}
            </div>
            <div class={uiV2 ? 'wc2-home__extra-care' : undefined}>
            {uiV2 && <Button size="md" variant="secondary" onClick={() => void onEvolve()}
              disabled={busy === 'evolve'} ariaLabel={readyToEvolve ? 'Evolve your pet' : 'Evolution progress'}>
              ✨ {readyToEvolve ? 'Evolve!' : 'Growth'}
            </Button>}
            {me.aiEnabled === false ? (
              <Button full variant="soft" size="md" onClick={openChat} class="kc-talk-btn is-sleeping" data-testid="talk-btn-sleeping">
                <span aria-hidden="true">😴</span> {pet.name} is sleeping
              </Button>
            ) : (
              <Button full variant="soft" size="md" onClick={openChat} class="kc-talk-btn" data-testid="talk-btn">
                <span aria-hidden="true">💬</span> Talk to {pet.name}
              </Button>
            )}
            </div>
          </section>
          </HomeBlock>

          <HomeBlock name="parade">
          {/* Parade */}
          <section aria-label="Household pet parade">
            <SectionTitle
              action={
                props.onOpenCloset ? (
                  <button type="button" class="kc-link" onClick={props.onOpenCloset}>My pets</button>
                ) : undefined
              }
            >
              🐾 Pet parade
            </SectionTitle>
            <div class="kc-para-scroll">
              {parade.map((member) => {
                const isMe = member.userId === me.user.id || member.userId === 'me';
                return (
                  <button
                    key={member.userId}
                    type="button"
                    class={cn('kc-para', isMe && 'is-me')}
                    onClick={() => (isMe ? props.onOpenCloset?.() : wave(member))}
                    aria-label={
                      member.petName
                        ? `${member.ownerName}'s ${member.petName}, ${member.mood ?? 'idle'}${isMe ? ' (you)' : '. Tap to wave.'}`
                        : `${member.ownerName} has not picked a pet yet`
                    }
                  >
                    <span class="kc-para__pet">
                      {member.speciesSlug ? (
                        <PetThumb speciesSlug={member.speciesSlug} size={48} />
                      ) : (
                        <span class="kc-para__emoji" aria-hidden="true">🥚</span>
                      )}
                      <span class={cn('kc-para__dot', `kc-para__dot--${moodDot(member.mood, member.isSkeleton)}`)} aria-hidden="true" />
                      {waved === member.userId && <span class="kc-para__wave" aria-hidden="true">👋</span>}
                    </span>
                    <span class="kc-para__name">{member.petName ?? member.ownerName}</span>
                    <TierBadge tier={member.tier} size="sm" />
                  </button>
                );
              })}
            </div>
          </section>
          </HomeBlock>

          <HomeBlock name="draw">
          {/* Free daily draw (moved here from the Card Machine; paid draws + tickets stay in the store) */}
          <section aria-label="Daily draw">
            <DailyDrawCard onDraw={props.onOpenDailyDraw ?? props.onOpenStore} />
          </section>
          </HomeBlock>

          <HomeBlock name="reminders">
          {/* Reminders (server-computed due state, per-day done ticks) */}
          <section aria-label="Reminders">
            <RemindersCard onOpen={props.onOpenReminders} limit={uiV2 ? 2 : undefined} />
          </section>
          </HomeBlock>

          <HomeBlock name="jobs">
          {/* Today */}
          <section aria-label="Today's jobs">
            <SectionTitle
              action={
                props.onOpenChores ? (
                  <button type="button" class="kc-link" onClick={props.onOpenChores}>See all</button>
                ) : undefined
              }
            >
              Today for you
            </SectionTitle>
            {todayChores.length ? (
              <div class="kc-chore-mini-row">
                {todayChores.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    class="kc-chore-mini"
                    onClick={() => props.onOpenChores?.()}
                    aria-label={`${c.title}, ${c.pointsBase} points, ${c.roomName}`}
                  >
                    <span class="kc-chore-mini__top">
                      <span style={{ fontSize: '24px' }} aria-hidden="true">{c.emoji}</span>
                      <span class="kc-pill kc-pill--sc">+{c.pointsBase} 🪙</span>
                    </span>
                    <span class="kc-chore-mini__title">{c.title}</span>
                    <span class="kc-chore-mini__meta">
                      {c.roomName}
                      {c.estimatedMinutes ? ` · ${minutesLabel(c.estimatedMinutes)}` : ''}
                    </span>
                    {c.bigChore && <span class="kc-pill kc-pill--mythic">🎟️ +1 Draw</span>}
                  </button>
                ))}
              </div>
            ) : (
              <div class="kc-empty" style={{ padding: '20px' }}>
                <div class="kc-empty__emoji" aria-hidden="true">🎉</div>
                <h3>All clear!</h3>
                <p>New jobs drop tomorrow. Your pet gets a bonus idle wiggle.</p>
              </div>
            )}
          </section>
          </HomeBlock>

          <HomeBlock name="secret">
          {/* Secret code */}
          <button type="button" class="kc-secret-card" onClick={openSecret}>
            <span class="kc-secret-card__emoji" aria-hidden="true">🎁</span>
            <span class="kc-secret-card__text">
              <strong>Found a Secret Code?</strong>
              <span>Cleaned somewhere sneaky? Type the code from the paper slip.</span>
            </span>
            <Glyph name="chevron" size={22} />
          </button>
          </HomeBlock>

          <HomeBlock name="error">
          {error && <div class="kc-login__error" role="alert">{error}</div>}
          </HomeBlock>
          <HomeBlock name="next">
            {uiV2 && <NextStepCard chore={suggestedChore} loading={today.loading}
              error={today.error} stale={today.stale || !outbox.online}
              onRetry={() => void today.refresh()}
              onBrowse={props.onOpenChores ?? props.onOpenJobBoard}
              onStart={(chore) => {
                primeAudio();
                playSound('tap');
                setSelectedChore(chore);
              }} />}
          </HomeBlock>
        </Content>
      </div>

      {/* overlays */}
      <ChoreDetailModal open={Boolean(selectedChore)} chore={selectedChore}
        onClose={() => setSelectedChore(null)}
        onSubmitted={(chore, result, queued) => {
          setSubmittedJobs((prev) => new Set([...prev, chore.id]));
          today.patchChore(chore.id, (current) => ({
            ...current, myClaimStatus: 'pending', myOpenClaimId: result?.claim?.id ?? current.myOpenClaimId
          }));
          push(queued ? "Saved! It'll send when you're back online." : 'Sent to a grown-up to check.', queued ? 'info' : 'success');
          void hook.refresh();
        }} />
      <SecretCodeModal
        open={secretOpen}
        onClose={() => setSecretOpen(false)}
        onRedeemed={(res) => {
          updateMe((prev) => ({ ...prev, balances: { ...prev.balances, ...pickNumbers(res.balances) } }));
          setCelebrate({
            kind: 'code',
            title: 'Treasure found!',
            subtitle: res.redemption?.codeLabel ? `That spot is actually clean: ${res.redemption.codeLabel}` : 'That spot is actually clean.',
            emoji: '🎁',
            coins: res.awards.sc,
            ep: res.awards.ep
          });
          void hook.refresh();
        }}
      />

      <PetChatModal open={chatOpen} onClose={() => setChatOpen(false)} pet={pet} enabled={me.aiEnabled !== false} />

      <Sheet open={inboxOpen} onClose={() => setInboxOpen(false)} title="Your inbox" subtitle="Notes from a grown-up">
        {notifications.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {notifications.map((n) => (
              <div key={n.id} class="kc-card" style={{ padding: '14px', boxShadow: 'none' }}>
                <div class="kc-row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <strong style={{ fontFamily: 'var(--kc-font-ui)' }}>{n.title}</strong>
                  <span style={{ fontSize: 'var(--kc-text-micro)', color: 'var(--kc-text-subtle)' }}>{shortDate(n.createdAt)}</span>
                </div>
                <p style={{ margin: '4px 0 0', color: 'var(--kc-text-muted)', fontSize: 'var(--kc-text-label)' }}>{n.body}</p>
              </div>
            ))}
          </div>
        ) : (
          <div class="kc-empty" style={{ border: 'none', background: 'transparent' }}>
            <div class="kc-empty__emoji" aria-hidden="true">📭</div>
            <h3>Nothing new</h3>
            <p>Nudges from your grown-ups show up here.</p>
          </div>
        )}
      </Sheet>

      <Sheet
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename your pet"
        subtitle="Any name. It's yours."
        footer={
          <div class="kc-row" style={{ gap: '8px' }}>
            <Button variant="ghost" size="md" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button full size="md" onClick={() => void saveRename()} loading={busy === 'rename'} disabled={!renameValue.trim()}>
              Save name
            </Button>
          </div>
        }
      >
        <input
          class="kc-name-input"
          value={renameValue}
          maxLength={24}
          onInput={(e) => setRenameValue((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void saveRename();
          }}
        />
      </Sheet>

      {celebrate && (
        <Celebration
          show
          kind={celebrate.kind}
          title={celebrate.title}
          subtitle={celebrate.subtitle}
          emoji={celebrate.emoji}
          coins={celebrate.coins}
          ep={celebrate.ep}
          pet={pet}
          onDone={() => setCelebrate(null)}
          onSkip={() => setCelebrate(null)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismiss} />

      <HousePicker
        open={houseOpen}
        onClose={() => setHouseOpen(false)}
        houses={houseOptions}
        busySlug={houseBusy}
        onPick={(h) => void pickHouse(h)}
        onOpenShop={() => props.onOpenStore?.()}
      />

      {movingIn && <HouseMoveIn slug={movingIn} houseName={moveInName} reduced={moveInStill} onDone={endMoveIn} />}
    </div>
  );
}

/* ------------------------------------------------------------------ helpers */

function pickNumbers(balances: Partial<MePayload['balances']> | undefined): Partial<MePayload['balances']> {
  if (!balances) return {};
  const out: Partial<MePayload['balances']> = {};
  const keys: (keyof MePayload['balances'])[] = [
    'cpEarned', 'cpHeld', 'cpProjected', 'epEarned', 'scBalance', 'cpMonth', 'tier',
    'tierLabel', 'nextTier', 'cpToNextTier', 'allowsRealStore', 'allowsDailyCashout',
    'storeDiscountPct', 'drawTickets', 'freeDrawsLeftToday', 'purchasedDrawsLeftToday', 'pityCount'
  ];
  for (const k of keys) {
    if (balances[k] !== undefined) (out as Record<string, unknown>)[k] = balances[k];
  }
  return out;
}

function pickPetCare(pet: Partial<PetSummary> | undefined): Partial<PetSummary> {
  if (!pet) return {};
  const out: Partial<PetSummary> = {};
  if (pet.hunger != null) out.hunger = pet.hunger;
  if (pet.full != null) out.full = pet.full;
  if (pet.mood) out.mood = pet.mood;
  if (pet.isSkeleton != null) out.isSkeleton = pet.isSkeleton;
  if (pet.growthEp != null) out.growthEp = pet.growthEp;
  if (pet.stage) out.stage = pet.stage;
  if (pet.epToNextStage !== undefined) out.epToNextStage = pet.epToNextStage;
  return out;
}

function mergeParade(me: MePayload | null): ParadePet[] {
  if (!me) return [];
  const server = me.parade ?? [];
  const own: ParadePet = {
    userId: me.user.id,
    ownerName: me.user.displayName,
    accentColor: me.user.accentColor,
    tier: me.balances.tier,
    petId: me.activePet?.id ?? null,
    petName: me.activePet?.name ?? null,
    speciesSlug: me.activePet?.speciesSlug ?? null,
    stage: me.activePet?.stage ?? null,
    mood: me.activePet?.mood ?? null,
    isSkeleton: me.activePet?.isSkeleton ?? false,
    equipped: me.activePet?.equipped ?? []
  };

  const byKey = new Map<string, ParadePet>();
  for (const p of server) byKey.set(p.userId, p);
  byKey.set(me.user.id, own);

  const ordered: ParadePet[] = [];
  for (const fallback of HOUSEHOLD_FALLBACK) {
    const match = server.find(
      (p) =>
        p.userId === fallback.id ||
        p.ownerName.toLowerCase() === fallback.displayName.toLowerCase()
    );
    if (fallback.id === me.user.id || fallback.username === me.user.username) {
      ordered.push(own);
    } else if (match) {
      ordered.push(match);
    } else {
      ordered.push({
        userId: fallback.id,
        ownerName: fallback.displayName,
        accentColor: fallback.accentColor,
        tier: 'bronze',
        petId: null,
        petName: null,
        speciesSlug: null,
        stage: null,
        mood: null,
        isSkeleton: false,
        equipped: []
      });
    }
  }
  for (const p of server) {
    if (!ordered.some((o) => o.userId === p.userId || o.ownerName === p.ownerName)) ordered.push(p);
  }
  return ordered;
}

function moodDot(mood: PetMood | null, skeleton: boolean): 'happy' | 'hungry' | 'skeleton' | 'idle' {
  if (skeleton) return 'skeleton';
  if (mood === 'hungry') return 'hungry';
  if (mood === 'happy' || mood === 'celebrating') return 'happy';
  return 'idle';
}

export function hungerLabel(v: number): string {
  if (v >= 90) return 'FULL!';
  if (v >= 70) return 'Almost full';
  if (v >= 50) return 'Happy';
  if (v >= 30) return 'A little hungry';
  if (v >= 15) return 'Hungry';
  return 'Really hungry';
}

function happinessLabel(v: number): string {
  if (v >= 80) return 'Glowing';
  if (v >= 55) return 'Happy';
  if (v >= 35) return 'Okay';
  return 'Wants a hug';
}

function nextStage(stage: string): string {
  if (stage === 'baby') return 'teen';
  if (stage === 'teen') return 'adult';
  if (stage === 'adult') return 'elite';
  return 'elite';
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Morning';
  if (h < 17) return 'Hey';
  if (h < 21) return 'Evening';
  return 'Hey';
}

function isResetWindow(localDay: string): boolean {
  const day = Number(localDay?.slice(8, 10));
  return Number.isFinite(day) && day <= 3;
}

function monthName(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return 'This month';
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long' });
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default HomeScreen;