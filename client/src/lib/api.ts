// Typed fetch client for /api/v1.
// Owns: bearer token, persistent X-Device-Id, Idempotency-Key generation,
// session-lock (423) signalling, offline detection, and payload normalisation.
//
// The server is the only source of truth. Every mutation that can be retried
// takes an explicit idempotency key so the offline outbox can replay it safely.

import type {
  Balances, ChoreItem, MePayload, PetSummary, Rarity, TierKey, UserSummary
} from './types';

/* ------------------------------------------------------------------ storage */

const TOKEN_KEY = 'kc.token';
const USER_KEY = 'kc.user';
const DEVICE_KEY = 'kc.deviceId';
const API_BASE_KEY = 'kc.apiBase';

function readLS(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLS(key: string, value: string | null): void {
  try {
    if (value == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    /* private mode — ignore */
  }
}

function uuid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  // RFC 4122 v4 fallback for old Safari / insecure origins.
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Stable per-install id. Not access control (SPEC §2, no device binding) — audit + push routing only. */
export function getDeviceId(): string {
  let id = readLS(DEVICE_KEY);
  if (!id) {
    id = uuid();
    writeLS(DEVICE_KEY, id);
  }
  return id;
}

export function getApiBase(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return readLS(API_BASE_KEY) ?? env?.VITE_API_BASE ?? '/api/v1';
}

export function setApiBase(base: string | null): void {
  writeLS(API_BASE_KEY, base);
}

export function getToken(): string | null {
  return readLS(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  writeLS(TOKEN_KEY, token);
}

export function getCachedUser(): UserSummary | null {
  const raw = readLS(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserSummary;
  } catch {
    return null;
  }
}

export function setCachedUser(user: UserSummary | null): void {
  writeLS(USER_KEY, user ? JSON.stringify(user) : null);
}

export function newIdempotencyKey(): string {
  return uuid();
}

/* -------------------------------------------------------------------- errors */

export class OfflineError extends Error {
  readonly offline = true;
  constructor(message = "You're offline — saved and ready to send.") {
    super(message);
    this.name = 'OfflineError';
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;
  readonly retryAfterSeconds: number | null;

  constructor(
    status: number,
    code: string,
    message: string,
    details: Record<string, unknown> = {},
    requestId: string | null = null,
    retryAfterSeconds: number | null = null
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isOffline(err: unknown): boolean {
  return err instanceof OfflineError || (typeof navigator !== 'undefined' && !navigator.onLine);
}

export function isSessionLocked(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 423 || err.code === 'SESSION_LOCKED');
}

export function isAuthExpired(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === 'SESSION_EXPIRED' || err.code === 'AUTH_REQUIRED')
  );
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof OfflineError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something hiccuped. Try again in a sec!';
}

/* ------------------------------------------------------------------- signals */

const LOCK_EVENT = 'kc:session-locked';
const AUTH_EVENT = 'kc:session-expired';
const NET_EVENT = 'kc:network';

export function onSessionLocked(fn: () => void): () => void {
  const handler = () => fn();
  window.addEventListener(LOCK_EVENT, handler);
  return () => window.removeEventListener(LOCK_EVENT, handler);
}

export function onSessionExpired(fn: () => void): () => void {
  const handler = () => fn();
  window.addEventListener(AUTH_EVENT, handler);
  return () => window.removeEventListener(AUTH_EVENT, handler);
}

export function onNetworkChange(fn: (online: boolean) => void): () => void {
  const handler = (e: Event) => fn(Boolean((e as CustomEvent).detail));
  window.addEventListener(NET_EVENT, handler);
  return () => window.removeEventListener(NET_EVENT, handler);
}

/* ------------------------------------------------------------------ payloads */

export type ClaimStatus = 'none' | 'pending' | 'approved' | 'sent_back';

export interface Chore extends Omit<ChoreItem, 'myClaimStatus'> {
  myClaimStatus: ClaimStatus;
  claimState?: string;
  version?: number;
  available?: boolean;
  lockedReason?: string | null;
}

export type ChoreDetail = Chore;

export interface ChecklistAck {
  itemId: string;
  acknowledged: boolean;
}

export interface ClaimSubmission {
  choreId: string;
  deepClean?: boolean;
  checklist: ChecklistAck[];
  stepsSeen?: number;
  createdOffline?: boolean;
  clientRequestId?: string;
  clientCreatedAt?: string;
}

export interface ClaimResult {
  claim: {
    id: string;
    choreId: string;
    status: string;
    localDay?: string;
    pointsTotal?: number;
    pointsBase?: number;
    pointsDeepClean?: number;
    sendbackCount?: number;
    submittedAt?: string;
  };
  balances?: Partial<Balances>;
  message?: string;
}

export interface CheckInResult {
  alreadyCheckedIn: boolean;
  localDay?: string;
  streak: { currentLen: number; longestLen?: number; checkedInToday?: boolean; freezeTokens?: number; before?: number; after?: number };
  awards: { cp: number; ep: number; sc?: number; streakBonus?: unknown };
  pet?: Partial<PetSummary> & { id?: string };
  balances?: Partial<Balances>;
}

export interface CareResult {
  pet: Partial<PetSummary> & { id?: string };
  scSpent?: number;
  balances?: Partial<Balances>;
  revived?: boolean;
  celebration?: { animation?: string; skippable?: boolean };
}

export interface RosterUser {
  id: string;
  username: string;
  displayName: string;
  role: string;
  avatarKey: string | null;
  accentColor: string;
  emoji?: string | null;
  hasPet?: boolean;
  requiresPetSetup?: boolean;
}

export interface LoginResult {
  token: string;
  expiresAt: string | null;
  /** 0 = no routine background lock (login-simplification.md §6.4). */
  idleLockSeconds: number;
  user: UserSummary;
  requiresPetSetup: boolean;
  requiresPinChange: boolean;
  /** Owner claim only: one-time recovery codes, shown once and never stored by the app. */
  recoveryCodes?: string[];
  recoveryCodesLeft?: number;
}

export interface InviteInfo {
  valid: boolean;
  role: 'member' | 'coadmin';
  purpose: 'join' | 'replace';
  suggestedName: string | null;
  avatarKey: string | null;
  expiresAt: string | null;
}

/** Shared by login / claim / invite accept / recover so every sign-in lands the same way. */
export function toLoginResult(raw: Raw, fallbackName = ''): LoginResult {
  return {
    token: str(raw.token),
    expiresAt: raw.expiresAt ? str(raw.expiresAt) : null,
    idleLockSeconds: num(raw.idleLockSeconds, 0),
    user: {
      id: str(raw.user?.id),
      username: str(raw.user?.username, raw.username ?? fallbackName),
      displayName: str(raw.user?.displayName, fallbackName),
      role: (raw.user?.role as UserSummary['role']) ?? 'member',
      avatarKey: raw.user?.avatarKey ?? null,
      accentColor: str(raw.user?.accentColor, '#6C5CE7'),
      mustChangePin: Boolean(raw.user?.mustChangePin ?? raw.requiresPinChange),
      multiPetUnlocked: Boolean(raw.user?.multiPetUnlocked),
      chatOptIn: raw.user?.chatOptIn !== false
    },
    requiresPetSetup: raw.requiresPetSetup !== false,
    requiresPinChange: Boolean(raw.requiresPinChange ?? raw.user?.mustChangePin),
    recoveryCodes: Array.isArray(raw.recoveryCodes) ? (raw.recoveryCodes as unknown[]).map((c) => str(c)) : undefined,
    recoveryCodesLeft: typeof raw.recoveryCodesLeft === 'number' ? raw.recoveryCodesLeft : undefined
  };
}

export interface CodeRedeemResult {
  redeemed: boolean;
  redemption?: { id: string; codeLabel?: string | null; iconKey?: string | null; redeemedAt?: string };
  awards: { cp: number; ep: number; sc: number; drawTickets?: number };
  balances?: Partial<Balances>;
  pet?: Partial<PetSummary>;
  tier?: { before?: TierKey; after?: TierKey; changed?: boolean };
  celebration?: { animation?: string; sound?: string; skippable?: boolean };
}

export interface DrawRarityOdds {
  key: Rarity;
  label: string;
  oddsPct: number;
}

export interface DrawState {
  localDay?: string;
  dailyFree: { total: number; used: number; remaining: number };
  purchased: { max: number; used: number; remaining: number; priceSc: number };
  tickets: number;
  pity: { drawsSinceRare: number; threshold: number; guaranteedRareIn: number };
  canDraw: boolean;
  nextDrawSource: 'daily' | 'purchased' | 'ticket';
}

export interface DrawOdds {
  rarities: DrawRarityOdds[];
  pityThreshold: number;
  pityRule: string;
  disclosure: string;
}

export interface DrawResultItem {
  kind: string;
  species?: { id: string; slug: string; name: string; rarity: Rarity; power?: { key: string; description: string } | null };
  outfit?: { id: string; name: string; slug?: string; rarity?: Rarity };
  amountEp?: number;
  amountSc?: number;
  petCreated?: { id: string; isActive: boolean } | null;
}

export interface DrawResult {
  draw: {
    id: string;
    source: 'daily' | 'purchased' | 'ticket';
    rarity: Rarity;
    resultKind: string;
    costSc?: number;
    pityBefore?: number;
    pityAfter?: number;
    /** The server ships the egg with the roll it belongs to (blueprint §2.1). */
    egg?: { shell: string; seed: string; isNew: boolean };
  };
  result: DrawResultItem;
  /**
   * The same roll, re-skinned: `shell` is the server's rolled rarity and `seed`
   * comes from the stored rng_commitment. Older servers omit it, and the client
   * falls back to the card reveal.
   */
  egg?: { shell: string; seed: string; isNew: boolean };
  balances?: Partial<Balances>;
  reveal?: { animation?: string; durationMs?: number; skippable?: boolean };
}

export interface Prize {
  id: string;
  slug: string;
  name: string;
  emoji: string;
  description: string;
  section: 'digital' | 'real_life' | 'cash' | string;
  kind: string;
  priceSc: number;
  /** What this kid actually pays after their tier discount (server-computed). */
  effectivePriceSc?: number;
  minTier: TierKey | null;
  stock: number | null;
  perUserLimit: number | null;
  locked: boolean;
  lockedReason: string | null;
  affordable: boolean;
  outfitId?: string | null;
  seasonTag?: string | null;
  cashCents?: number | null;
  /** True when the kid already owns this cosmetic (the server refuses a second purchase). */
  owned?: boolean;
  /** Outfit category for cosmetics (hat, face, back, outfit, aura, house, consumable, skin). */
  category?: string | null;
  /* ---- real art for a cosmetic row (server joins `outfits`) ---- */
  /** Art key, e.g. `acc_disco_hat` — what `getOutfit()` / `getHouse()` actually keys on. */
  svgKey?: string | null;
  /** Slot the item occupies on the pet (head, face, body, back, aura, room…). */
  slot?: string | null;
  /** Optional tint applied by the renderer. */
  colorHex?: string | null;
  /* ---- direct-purchase pets (kind === 'pet') — see server/src/petStore.ts ---- */
  speciesId?: string;
  speciesSlug?: string;
  /** Species rarity. Doubles as the price band (white 100 / blue 250 / gold 500 / purple 1000). */
  rarity?: Rarity;
  family?: string;
  /** Roster keys the pet rig renders from (client/src/pet). */
  svgBodyKey?: string;
  paletteKey?: string;
  powerKey?: string | null;
  powerDescription?: string | null;
  /** How many of this species the kid already has. Shown, never a reason to refuse a sale. */
  ownedCount?: number;
}

export interface StorePrizesResult {
  prizes: Prize[];
  scBalance: number;
  tier: TierKey;
  discountPct: number;
  /** The household cash rate (economy.points_per_dollar) straight from the server. */
  pointsPerDollar: number | null;
}

/** POST /store/buy-pet — a creature bought outright with Store Coins. */
export interface BuyPetResult {
  pet: PetSummary;
  species: {
    id: string;
    slug: string;
    name: string;
    rarity: Rarity;
    family: string;
    svgBodyKey: string;
    paletteKey: string;
  };
  pricePaid: number;
  /** True when this purchase became the kid's active pet (they had none). */
  isActive: boolean;
  balances?: Partial<Balances>;
}

export interface StoreRedeemResult {
  redemption: {
    id: string;
    status: string;
    scSpent: number;
    payoutMode: 'weekly' | 'daily' | 'instant';
    requestedAt?: string;
  };
  balances?: Partial<Balances>;
  fulfillment?: { required: boolean; message?: string };
  granted?: { inventoryId: string; outfitId: string; equipped: boolean } | null;
}

export interface InventoryItem {
  id: string;
  outfitId: string;
  name: string;
  category: string;
  slot: string;
  rarity: Rarity;
  quantity: number;
  equipped: boolean;
  targetKind: string | null;
  targetId: string | null;
  svgKey?: string | null;
  colorHex?: string | null;
  emoji?: string | null;
}

export interface OutfitItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  slot: string;
  rarity: Rarity;
  priceSc: number | null;
  owned: boolean;
  appliesTo: string;
  emoji?: string | null;
  layerSlot?: string | null;
  /** Art key (`acc_disco_hat`) — the Closet draws the real item, not a category emoji. */
  svgKey?: string | null;
  colorHex?: string | null;
  storeVisible?: boolean;
  isConsumable?: boolean;
  minTier?: string | null;
}

export interface Reminder {
  id: string;
  userId: string;
  userName: string | null;
  createdBy: string;
  createdByName: string | null;
  /** True when a parent set it for this member. */
  createdByParent: boolean;
  title: string;
  /** 24-hour HH:MM, repeats daily. */
  timeOfDay: string;
  choreId: string | null;
  choreTitle: string | null;
  choreEmoji: string | null;
  /** Ticked off for today (family local day, decided by the server). */
  doneToday: boolean;
  /** Computed on the server from the family clock: done | now | overdue | upcoming. */
  dueState: 'done' | 'now' | 'overdue' | 'upcoming' | null;
  minutesUntil: number | null;
  /** Its time falls in quiet hours: shown in the app, but it never buzzes. */
  quiet: boolean;
}

export interface ReminderInput {
  title?: string;
  timeOfDay?: string;
  choreId?: string | null;
}

export interface HouseholdMember {
  id: string;
  displayName: string;
  role: string;
}

export interface ChatMessage {
  id: string;
  role: 'child' | 'pet';
  text: string;
  createdAt: string;
  disclosure?: string;
}

export interface ChatReply {
  messageId: string;
  reply: string;
  disclosure: string;
  guardrails?: { topicScoped?: boolean; redactions?: string[] };
  remainingToday?: number;
}

export interface AppNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  priority: 'normal' | 'high' | string;
  readAt: string | null;
  createdAt: string;
  payload?: Record<string, unknown>;
}

export interface TierPayload {
  monthKey: string;
  cpMonth: number;
  tier: TierKey;
  ladder: { key: TierKey; minCp: number; reached: boolean }[];
  resetMode: 'soft' | 'hard';
  dropCeiling: number;
}

/* ------------------------------------------------------------ normalisation */

type Raw = Record<string, any>;

const asArray = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export { rewardModeOf } from './rewardCopy';
import { rewardModeOf } from './rewardCopy';

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'string' ? Number(v) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function normalizeChore(raw: Raw): Chore {
  const deepClean = (raw.deepClean ?? {}) as Raw;
  const roomTag = str(raw.roomTag ?? raw.room_tag, 'house');
  const checklistRaw = raw.checklist ?? raw.checklistItems ?? [];
  const checklist = asArray<Raw | string>(checklistRaw).map((item, i) => {
    if (typeof item === 'string') {
      return { id: `ci_${i + 1}`, position: i + 1, text: item, isRequired: true };
    }
    return {
      id: str(item.id, `ci_${i + 1}`),
      position: num(item.position, i + 1),
      text: str(item.text ?? item.label),
      isRequired: item.isRequired !== false && item.required !== false
    };
  });
  const steps = asArray<Raw | string>(raw.steps).map((s) => (typeof s === 'string' ? s : str(s.text))).filter(Boolean);
  const claimState = str(raw.claimState ?? raw.claim_state, '');
  const myStatus: ClaimStatus =
    (raw.myClaimStatus as ClaimStatus) ??
    (raw.my_claim_status as ClaimStatus) ??
    (claimState === 'pending' ? 'pending'
      : claimState === 'paid' || raw.alreadyPaidThisPeriod ? 'approved'
        : claimState === 'sent_back' ? 'sent_back'
          : 'none');

  return {
    id: str(raw.id),
    title: str(raw.title, 'Chore'),
    emoji: str(raw.emoji, '🧹'),
    roomTag,
    roomName: str(raw.roomName, roomTag.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())),
    pointsBase: num(raw.pointsBase ?? raw.points_base, 10),
    deepCleanBonus: num(raw.deepCleanBonus ?? raw.deep_clean_bonus, 0),
    deepCleanEnabled: Boolean(raw.deepCleanEnabled ?? deepClean.enabled ?? false),
    deepCleanTasks: asArray<string>(raw.deepCleanTasks ?? deepClean.tasks).map((t) => (typeof t === 'string' ? t : str((t as Raw).text))),
    detailedInstructions: str(raw.detailedInstructions ?? raw.detailed_instructions),
    steps,
    checklist,
    isDaily: Boolean(raw.isDaily ?? raw.is_daily ?? raw.repeatPolicy === 'daily'),
    bigChore: Boolean(raw.bigChore ?? raw.big_chore),
    repeatPolicy: (raw.repeatPolicy as Chore['repeatPolicy']) ?? (raw.isDaily ? 'daily' : 'weekly'),
    estimatedMinutes: raw.estimatedMinutes == null ? null : num(raw.estimatedMinutes),
    focusHint: raw.focusHint ? str(raw.focusHint) : null,
    iconColor: str(raw.iconColor, 'var(--kc-accent-grape)'),
    myClaimStatus: myStatus,
    myOpenClaimId: raw.myOpenClaimId ? str(raw.myOpenClaimId) : raw.openClaimId ? str(raw.openClaimId) : null,
    mySendbackCount: num(raw.mySendbackCount ?? raw.sendbackCount, 0),
    myReviewNote: raw.myReviewNote ? str(raw.myReviewNote) : raw.reviewNote ? str(raw.reviewNote) : null,
    myReasonChips: asArray<string>(raw.myReasonChips ?? raw.reasonChips),
    hasUnsettledPenalty: Boolean(raw.hasUnsettledPenalty ?? raw.blockedPenalty ?? claimState === 'blocked_penalty'),
    takenBy: raw.takenBy && typeof raw.takenBy === 'object' && raw.takenBy.displayName
      ? { userId: str(raw.takenBy.userId), displayName: str(raw.takenBy.displayName), status: raw.takenBy.status === 'approved' ? 'approved' : raw.takenBy.status === 'sent_back' ? 'sent_back' : 'pending' }
      : null,
    shared: raw.shared === true,
    claimState,
    version: raw.version == null ? undefined : num(raw.version),
    available: raw.available !== false,
    lockedReason: raw.lockedReason == null ? null : str(raw.lockedReason)
  };
}

export function normalizePet(raw: Raw): PetSummary {
  const thresholds = (raw.stageThresholds ?? {}) as Raw;
  const power = (raw.power ?? {}) as Raw;
  const stage = (raw.stage ?? 'baby') as PetSummary['stage'];
  const epToNext =
    raw.epToNextStage != null
      ? num(raw.epToNextStage)
      : thresholds[stage === 'baby' ? 'teen' : stage === 'teen' ? 'adult' : stage === 'adult' ? 'elite' : 'elite'] != null
        ? Math.max(0, num(thresholds[stage === 'baby' ? 'teen' : stage === 'teen' ? 'adult' : stage === 'adult' ? 'elite' : 'elite']) - num(raw.growthEp ?? raw.ep))
        : null;
  return {
    id: str(raw.id),
    ownerId: str(raw.ownerId ?? raw.userId ?? raw.owner_id),
    speciesId: str(raw.speciesId ?? raw.species_id),
    speciesSlug: str(raw.speciesSlug ?? raw.species ?? raw.speciesSlugKey, 'capybara'),
    speciesName: str(raw.speciesName ?? raw.species_name, 'Pet'),
    family: str(raw.family, 'squishy'),
    rarity: (raw.rarity as Rarity) ?? 'white',
    name: str(raw.name, 'Pet'),
    stage,
    growthEp: num(raw.growthEp ?? raw.ep ?? raw.growth_ep),
    epToNextStage: epToNext,
    stageTeenEp: num(raw.stageTeenEp ?? thresholds.teen, 80),
    stageAdultEp: num(raw.stageAdultEp ?? thresholds.adult, 240),
    stageEliteEp: num(raw.stageEliteEp ?? thresholds.elite, 600),
    hunger: num(raw.hunger, 80),
    // Server-derived; fall back to hunger so a cached/older payload still shows FULL at 100.
    full: Boolean(raw.full ?? num(raw.hunger, 80) >= 100),
    mood: (raw.mood as PetSummary['mood']) ?? 'idle',
    isSkeleton: Boolean(raw.isSkeleton ?? raw.skeleton ?? raw.is_skeleton),
    isActive: raw.isActive !== false && raw.active !== false,
    powerKey: raw.powerKey ?? power.key ?? null,
    powerDescription: raw.powerDescription ?? power.description ?? null,
    speechLine: str(raw.speechLine ?? raw.speech, ''),
    freeSnackLeftToday: Boolean(raw.freeSnackLeftToday ?? raw.freeSnackAvailable ?? false),
    equipped: asArray<PetSummary['equipped'][number]>(raw.equipped).map((e) => ({
      inventoryId: str((e as Raw).inventoryId ?? (e as Raw).id),
      outfitId: str((e as Raw).outfitId),
      slug: str((e as Raw).slug),
      name: str((e as Raw).name),
      slot: str((e as Raw).slot, 'head'),
      svgKey: str((e as Raw).svgKey, ''),
      colorHex: (e as Raw).colorHex ?? null,
      rarity: ((e as Raw).rarity as Rarity) ?? 'white'
    })),
    houseSlug: raw.houseSlug ?? null
  };
}

export function normalizeMe(raw: Raw): MePayload {
  const tierRaw = (raw.tier ?? {}) as Raw;
  const nextRaw = (tierRaw.nextTier ?? {}) as Raw;
  const balRaw = (raw.balances ?? {}) as Raw;
  const streakRaw = (raw.streak ?? {}) as Raw;
  const pets = asArray<Raw>(raw.pets?.length ? raw.pets : raw.pet ? [raw.pet] : []).map(normalizePet);
  const activeRaw = (raw.activePet ?? raw.pet ?? pets.find((p) => p.isActive) ?? null) as Raw | null;
  const activePet = activeRaw ? normalizePet(activeRaw) : null;
  const userRaw = (raw.user ?? {}) as Raw;
  const tierKey = (balRaw.tier ?? tierRaw.key ?? 'bronze') as TierKey;

  return {
    user: {
      id: str(userRaw.id),
      username: str(userRaw.username),
      displayName: str(userRaw.displayName ?? userRaw.display_name, 'You'),
      role: (userRaw.role as UserSummary['role']) ?? 'member',
      avatarKey: userRaw.avatarKey ?? null,
      accentColor: str(userRaw.accentColor, '#6C5CE7'),
      mustChangePin: Boolean(userRaw.mustChangePin),
      multiPetUnlocked: Boolean(userRaw.multiPetUnlocked ?? userRaw.multi_pet_unlocked),
      chatOptIn: Boolean(userRaw.chatOptIn ?? true)
    },
    balances: {
      cpEarned: num(balRaw.cpEarned ?? balRaw.cp_earned),
      cpHeld: num(balRaw.cpHeld ?? balRaw.cp_held),
      cpProjected: num(balRaw.cpProjected ?? balRaw.cp_projected ?? balRaw.cpEarned),
      epEarned: num(balRaw.epEarned ?? balRaw.ep_earned),
      scBalance: num(balRaw.scBalance ?? balRaw.sc ?? balRaw.sc_balance),
      cpMonth: num(balRaw.cpMonth ?? tierRaw.cpMonth, num(balRaw.cpEarned)),
      tier: tierKey,
      tierLabel: str(tierRaw.label ?? balRaw.tierLabel, tierKey.charAt(0).toUpperCase() + tierKey.slice(1)),
      nextTier: (nextRaw.key as TierKey) ?? (balRaw.nextTier as TierKey) ?? null,
      cpToNextTier: num(balRaw.cpToNextTier ?? nextRaw.cpToGo, 0),
      // Server-sent only (red L1): a missing field means "no", never a client guess from the tier.
      allowsRealStore: Boolean(balRaw.allowsRealStore ?? tierRaw.allowsRealStore ?? false),
      allowsDailyCashout: Boolean(balRaw.allowsDailyCashout ?? tierRaw.allowsDailyCashout ?? false),
      rewardMode: rewardModeOf(balRaw.rewardMode ?? tierRaw.rewardMode),
      storeDiscountPct: num(balRaw.storeDiscountPct ?? tierRaw.storeDiscountPct, 0),
      drawTickets: num(balRaw.drawTickets ?? raw.draws?.tickets),
      freeDrawsLeftToday: num(balRaw.freeDrawsLeftToday ?? raw.draws?.dailyFree?.remaining, 1),
      purchasedDrawsLeftToday: num(balRaw.purchasedDrawsLeftToday ?? raw.draws?.purchased?.remaining, 1),
      pityCount: num(balRaw.pityCount ?? raw.draws?.pity?.drawsSinceRare)
    },
    activePet,
    pets: pets.length ? pets : activePet ? [activePet] : [],
    avatarEquipped: asArray<MePayload['avatarEquipped'][number]>(raw.avatarEquipped),
    hasWobblyAvatar: Boolean(raw.hasWobblyAvatar),
    streak: {
      currentLen: num(streakRaw.currentLen ?? streakRaw.current),
      longestLen: num(streakRaw.longestLen ?? streakRaw.longest),
      checkedInToday: Boolean(streakRaw.checkedInToday),
      freezeTokens: num(streakRaw.freezeTokens ?? streakRaw.freezesLeft)
    },
    unreadNotifications: num(raw.unreadNotifications ?? raw.inbox?.unread),
    parade: asArray<MePayload['parade'][number]>(raw.parade).map((p) => ({
      userId: str((p as Raw).userId),
      ownerName: str((p as Raw).ownerName ?? (p as Raw).userName, 'Family'),
      accentColor: str((p as Raw).accentColor, '#6C5CE7'),
      tier: ((p as Raw).tier as TierKey) ?? 'bronze',
      petId: (p as Raw).petId ?? null,
      petName: (p as Raw).petName ?? (p as Raw).name ?? null,
      speciesSlug: (p as Raw).speciesSlug ?? null,
      stage: ((p as Raw).stage as PetSummary['stage']) ?? null,
      mood: ((p as Raw).mood as PetSummary['mood']) ?? null,
      isSkeleton: Boolean((p as Raw).isSkeleton),
      equipped: asArray<PetSummary['equipped'][number]>((p as Raw).equipped)
    })),
    localDay: str(raw.localDay ?? raw.today?.localDay, new Date().toISOString().slice(0, 10)),
    monthKey: str(raw.monthKey, new Date().toISOString().slice(0, 7)),
    pendingReviewCount: num(raw.pendingReviewCount ?? raw.today?.claimsPending),
    aiEnabled: Boolean(raw.aiEnabled ?? true),
    syncedAt: Date.now()
  };
}

export function normalizePrize(raw: Raw): Prize {
  return {
    id: str(raw.id),
    slug: str(raw.slug, str(raw.id)),
    name: str(raw.name, 'Prize'),
    emoji: str(raw.emoji, '🎁'),
    description: str(raw.description),
    section: str(raw.section, 'digital'),
    kind: str(raw.kind, 'cosmetic'),
    priceSc: num(raw.priceSc, 0),
    effectivePriceSc: raw.effectivePriceSc == null ? num(raw.priceSc, 0) : num(raw.effectivePriceSc),
    minTier: (raw.minTier as TierKey) ?? null,
    stock: raw.stock == null ? null : num(raw.stock),
    perUserLimit: raw.perUserLimit == null ? null : num(raw.perUserLimit),
    locked: Boolean(raw.locked),
    lockedReason: raw.lockedReason ?? null,
    affordable: Boolean(raw.affordable),
    outfitId: raw.outfitId ?? null,
    seasonTag: raw.seasonTag ?? null,
    cashCents: (raw.cashCents ?? raw.cashValueCents) == null ? null : num(raw.cashCents ?? raw.cashValueCents),
    owned: Boolean(raw.owned),
    category: raw.category ?? null,
    // Real art for a cosmetic row (item 3). Dropping these here made every hat fall back to 🎩.
    svgKey: raw.svgKey ?? null,
    slot: raw.slot ?? null,
    colorHex: raw.colorHex ?? null,
    speciesId: raw.speciesId ?? undefined,
    speciesSlug: raw.speciesSlug ?? undefined,
    rarity: (raw.rarity as Rarity) ?? undefined,
    family: raw.family ?? undefined,
    svgBodyKey: raw.svgBodyKey ?? undefined,
    paletteKey: raw.paletteKey ?? undefined,
    powerKey: raw.powerKey ?? null,
    powerDescription: raw.powerDescription ?? null,
    ownedCount: raw.ownedCount == null ? undefined : num(raw.ownedCount)
  };
}

export function normalizeDrawState(raw: Raw): DrawState {
  return {
    localDay: raw.localDay,
    dailyFree: {
      total: num(raw.dailyFree?.total, 1),
      used: num(raw.dailyFree?.used),
      remaining: num(raw.dailyFree?.remaining, 1)
    },
    purchased: {
      max: num(raw.purchased?.max, 1),
      used: num(raw.purchased?.used),
      remaining: num(raw.purchased?.remaining, 1),
      priceSc: num(raw.purchased?.priceSc, 25)
    },
    tickets: num(raw.tickets),
    pity: {
      drawsSinceRare: num(raw.pity?.drawsSinceRare),
      threshold: num(raw.pity?.threshold, 10),
      guaranteedRareIn: num(raw.pity?.guaranteedRareIn, 10)
    },
    canDraw: raw.canDraw !== false,
    nextDrawSource: (raw.nextDrawSource as DrawState['nextDrawSource']) ?? 'daily'
  };
}

const DEFAULT_ODDS: DrawOdds = {
  rarities: [
    { key: 'white', label: 'Common', oddsPct: 60 },
    { key: 'blue', label: 'Rare', oddsPct: 27 },
    { key: 'gold', label: 'Epic', oddsPct: 10 },
    { key: 'purple', label: 'Mythic', oddsPct: 3 }
  ],
  pityThreshold: 10,
  pityRule: 'A Rare or better is guaranteed within 10 draws.',
  disclosure: 'No real money. Odds are fixed and shown before you draw.'
};

export function normalizeOdds(raw: Raw): DrawOdds {
  const rarities = asArray<Raw>(raw?.rarities);
  if (!rarities.length) return DEFAULT_ODDS;
  return {
    rarities: rarities.map((r) => ({
      key: (r.key as Rarity) ?? 'white',
      label: str(r.label, 'Common'),
      oddsPct: num(r.oddsPct)
    })),
    pityThreshold: num(raw.pityThreshold, 10),
    pityRule: str(raw.pityRule, DEFAULT_ODDS.pityRule),
    disclosure: str(raw.disclosure, DEFAULT_ODDS.disclosure)
  };
}

export { DEFAULT_ODDS };

/* ------------------------------------------------------------------- request */

interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  idempotencyKey?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  /** Do not throw OfflineError when navigator.onLine is false (used by cache warmers). */
  force?: boolean;
}

interface Envelope<T> {
  data: T;
  page?: { nextCursor: string | null; hasMore: boolean };
  meta?: Record<string, unknown>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const base = getApiBase().replace(/\/$/, '');
  const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, String(v));
  }
  const qs = params.toString();
  if (!qs) return url;
  return url.includes('?') ? `${url}&${qs}` : `${url}?${qs}`;
}

/** Exported for the world API module (client/src/lib/world.ts) — same envelope/auth machinery. */
export async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const envelope = await requestEnvelope<T>(method, path, opts);
  return envelope.data;
}

/**
 * Outbox replays declare the user who queued them (X-Replay-Owner). The server
 * rejects the call when it does not match the authenticated session.
 * Keyed by Idempotency-Key so no call signature has to change.
 */
const replayOwners = new Map<string, string>();
export function registerReplayOwner(idempotencyKey: string, ownerId: string): void {
  replayOwners.set(idempotencyKey, ownerId);
}
export function releaseReplayOwner(idempotencyKey: string): void {
  replayOwners.delete(idempotencyKey);
}

async function requestEnvelope<T>(method: string, path: string, opts: RequestOptions = {}): Promise<Envelope<T>> {
  if (!opts.force && typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new OfflineError();
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Device-Id': getDeviceId()
  };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json; charset=utf-8';
  if (opts.idempotencyKey) {
    headers['Idempotency-Key'] = opts.idempotencyKey;
    const replayOwner = replayOwners.get(opts.idempotencyKey);
    if (replayOwner) headers['X-Replay-Owner'] = replayOwner;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 15000);
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort();
    else opts.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: controller.signal,
      credentials: 'same-origin',
      cache: 'no-store'
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError(408, 'TIMEOUT', "That took too long. Check your signal and try again.");
    }
    throw new OfflineError();
  } finally {
    window.clearTimeout(timeout);
  }

  if (res.status === 204) return { data: undefined as unknown as T };

  const text = await res.text();
  let json: any = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const err = (json?.error ?? {}) as Raw;
    const details = (err.details ?? {}) as Record<string, unknown>;
    const retryAfter =
      Number(res.headers.get('Retry-After')) ||
      (typeof details.retryAfterSeconds === 'number' ? (details.retryAfterSeconds as number) : null);
    const apiErr = new ApiError(
      res.status,
      str(err.code, `HTTP_${res.status}`),
      str(err.message, defaultMessageFor(res.status)),
      details,
      err.requestId ? str(err.requestId) : null,
      retryAfter && retryAfter > 0 ? retryAfter : null
    );
    if (res.status === 423) window.dispatchEvent(new CustomEvent(LOCK_EVENT));
    if (res.status === 401 && (apiErr.code === 'SESSION_EXPIRED' || apiErr.code === 'AUTH_REQUIRED')) {
      window.dispatchEvent(new CustomEvent(AUTH_EVENT));
    }
    if (res.status >= 500) window.dispatchEvent(new CustomEvent(NET_EVENT, { detail: false }));
    throw apiErr;
  }

  if (json && typeof json === 'object' && 'data' in json) {
    return { data: json.data as T, page: json.page, meta: json.meta };
  }
  return { data: json as T };
}

function defaultMessageFor(status: number): string {
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return "That one isn't open to you yet.";
  if (status === 404) return "We couldn't find that.";
  if (status === 409) return 'Someone got there first.';
  if (status === 423) return 'Locked — pop your PIN in.';
  if (status === 429) return 'Too many tries. Take a break and try again in a bit.';
  if (status >= 500) return 'The family server is having a moment. Try again soon.';
  return 'Something hiccuped. Try again in a sec!';
}

function normalizeReminder(r: Raw): Reminder {
  return {
    id: str(r.id),
    userId: str(r.userId),
    userName: r.userName ?? null,
    createdBy: str(r.createdBy),
    createdByName: r.createdByName ?? null,
    createdByParent: Boolean(r.createdByParent),
    title: str(r.title),
    timeOfDay: str(r.timeOfDay, '00:00'),
    choreId: r.choreId ?? null,
    choreTitle: r.choreTitle ?? null,
    choreEmoji: r.choreEmoji ?? null,
    doneToday: Boolean(r.doneToday),
    dueState: (r.dueState as Reminder['dueState']) ?? null,
    minutesUntil: r.minutesUntil == null ? null : num(r.minutesUntil),
    quiet: Boolean(r.quiet)
  };
}

/* ---------------------------------------------------------------- api surface */

export const api = {
  /* ---- auth ---- */
  async roster(): Promise<RosterUser[]> {
    let data: Raw[];
    try {
      data = await request<Raw[]>('GET', '/users/roster');
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        data = await request<Raw[]>('GET', '/auth/roster');
      } else throw err;
    }
    return asArray<Raw>(data).map((u) => ({
      id: str(u.id),
      username: str(u.username),
      displayName: str(u.displayName ?? u.display_name, 'Family'),
      role: str(u.role, 'member'),
      avatarKey: u.avatarKey ?? null,
      accentColor: str(u.accentColor, '#6C5CE7'),
      emoji: u.emoji ?? null,
      hasPet: u.hasPet == null ? undefined : Boolean(u.hasPet),
      requiresPetSetup: u.requiresPetSetup == null ? Boolean(u.requiresPetSetup) : Boolean(u.requiresPetSetup)
    }));
  },

  async login(username: string, pin: string): Promise<LoginResult> {
    const raw = await request<Raw>('POST', '/auth/login', {
      body: {
        username,
        pin,
        deviceId: getDeviceId(),
        deviceLabel: deviceLabel()
      }
    });
    return toLoginResult(raw, username);
  },

  /** Owner claim: the private one-time setup code from the server, then the owner's OWN name + PIN. */
  async claim(input: { setupCode: string; displayName: string; pin: string; avatarKey?: string | null }): Promise<LoginResult> {
    const raw = await request<Raw>('POST', '/auth/claim', {
      body: { ...input, deviceId: getDeviceId(), deviceLabel: deviceLabel() }
    });
    return toLoginResult(raw, input.displayName);
  },

  async checkInvite(code: string): Promise<InviteInfo> {
    const raw = await request<Raw>('POST', '/auth/invite/check', { body: { code } });
    return {
      valid: raw.valid !== false,
      role: raw.role === 'coadmin' ? 'coadmin' : 'member',
      purpose: raw.purpose === 'replace' ? 'replace' : 'join',
      suggestedName: raw.suggestedName ? str(raw.suggestedName) : null,
      avatarKey: raw.avatarKey ? str(raw.avatarKey) : null,
      expiresAt: raw.expiresAt ? str(raw.expiresAt) : null
    };
  },

  /** One-use invite on the person's own device. The role is decided by the server, never sent. */
  async acceptInvite(input: { code: string; displayName: string; avatarKey: string | null; pin: string }): Promise<LoginResult> {
    const raw = await request<Raw>('POST', '/auth/invite/accept', {
      body: { code: input.code, displayName: input.displayName, avatarKey: input.avatarKey, pin: input.pin, deviceId: getDeviceId(), deviceLabel: deviceLabel() }
    });
    return toLoginResult(raw, input.displayName);
  },

  async recover(input: { recoveryCode: string; pin: string }): Promise<LoginResult> {
    const raw = await request<Raw>('POST', '/auth/recover', {
      body: { ...input, deviceId: getDeviceId(), deviceLabel: deviceLabel() }
    });
    return toLoginResult(raw);
  },

  async unlock(pin: string): Promise<{ token: string; expiresAt: string | null }> {
    const raw = await request<Raw>('POST', '/auth/unlock', { body: { pin } });
    return { token: str(raw.token), expiresAt: raw.expiresAt ? str(raw.expiresAt) : null };
  },

  async changePin(currentPin: string, newPin: string): Promise<void> {
    await request<unknown>('POST', '/auth/pin', { body: { currentPin, newPin } });
  },

  async lock(): Promise<void> {
    await request<unknown>('POST', '/auth/lock', { body: {}, force: true });
  },

  async logout(): Promise<void> {
    await request<unknown>('POST', '/auth/logout', { body: {} });
  },

  async refresh(): Promise<{ token: string; expiresAt: string | null }> {
    const raw = await request<Raw>('POST', '/auth/refresh', { body: {} });
    return { token: str(raw.token), expiresAt: raw.expiresAt ? str(raw.expiresAt) : null };
  },

  /* ---- me ---- */
  async me(): Promise<MePayload> {
    return normalizeMe(await request<Raw>('GET', '/me'));
  },

  async tier(): Promise<TierPayload> {
    return request<TierPayload>('GET', '/me/tier');
  },

  /* ---- chores ---- */
  async chores(params: { due?: 'today' | 'all'; room?: string; limit?: number } = {}): Promise<{ chores: Chore[]; localDay: string | null }> {
    const env = await requestEnvelope<Raw[]>('GET', '/chores', {
      query: { due: params.due ?? 'all', room: params.room, limit: params.limit ?? 100 }
    });
    const meta = env.meta ?? {};
    return {
      chores: asArray<Raw>(env.data).map(normalizeChore),
      localDay: meta.localDay ? str(meta.localDay) : null
    };
  },

  async chore(id: string): Promise<Chore> {
    return normalizeChore(await request<Raw>('GET', `/chores/${encodeURIComponent(id)}`));
  },

  async rooms(): Promise<{ roomTag: string; name: string; emoji: string; choreCount: number }[]> {
    const raw = await request<Raw[]>('GET', '/rooms');
    return asArray<Raw>(raw).map((r) => ({
      roomTag: str(r.roomTag),
      name: str(r.name, str(r.roomTag)),
      emoji: str(r.emoji, '🏠'),
      choreCount: num(r.choreCount)
    }));
  },

  /* ---- claims ---- */
  async submitClaim(submission: ClaimSubmission, key = newIdempotencyKey()): Promise<ClaimResult> {
    return request<ClaimResult>('POST', '/claims', { body: submission, idempotencyKey: key, timeoutMs: 20000 });
  },

  async resubmitClaim(claimId: string, submission: Omit<ClaimSubmission, 'choreId'>, key = newIdempotencyKey()): Promise<ClaimResult> {
    return request<ClaimResult>('POST', `/claims/${encodeURIComponent(claimId)}/resubmit`, {
      body: submission,
      idempotencyKey: key
    });
  },

  async cancelClaim(claimId: string): Promise<unknown> {
    return request<unknown>('POST', `/claims/${encodeURIComponent(claimId)}/cancel`, { body: {} });
  },

  /* ---- check-in ---- */
  async checkIn(key = newIdempotencyKey()): Promise<CheckInResult> {
    return request<CheckInResult>('POST', '/checkins', { body: {}, idempotencyKey: key });
  },

  /* ---- pets ---- */
  async pets(): Promise<PetSummary[]> {
    return asArray<Raw>(await request<Raw[]>('GET', '/pets')).map(normalizePet);
  },

  async adoptPet(input: { speciesId: string; name: string; source?: 'starter' | 'card' }): Promise<PetSummary> {
    const body = { ...input, source: input.source ?? 'starter', cardDrawId: null };
    try {
      return normalizePet(await request<Raw>('POST', '/pets/adopt', { body, idempotencyKey: newIdempotencyKey() }));
    } catch (err) {
      // Documented route is POST /pets; /pets/adopt is the friendlier alias in the brief.
      if (err instanceof ApiError && err.status === 404) {
        return normalizePet(await request<Raw>('POST', '/pets', { body, idempotencyKey: newIdempotencyKey() }));
      }
      throw err;
    }
  },

  async activatePet(petId: string): Promise<void> {
    await request<unknown>('POST', `/pets/${encodeURIComponent(petId)}/activate`, { body: {} });
  },

  async renamePet(petId: string, name: string): Promise<PetSummary> {
    return normalizePet(await request<Raw>('PATCH', `/pets/${encodeURIComponent(petId)}`, { body: { name } }));
  },

  async care(petId: string, kind: 'pet' | 'play' | 'snack' | 'feed' | 'rest', itemId?: string, key = newIdempotencyKey()): Promise<CareResult> {
    return request<CareResult>('POST', `/pets/${encodeURIComponent(petId)}/care`, {
      body: { kind, itemId },
      idempotencyKey: key
    });
  },

  async revivePet(petId: string): Promise<CareResult> {
    return request<CareResult>('POST', `/pets/${encodeURIComponent(petId)}/revive`, {
      body: {},
      idempotencyKey: newIdempotencyKey()
    });
  },

  /**
   * Evolution normally fires automatically on point approval. This exists for the
   * "Evolve" button when a pet is sitting exactly on its threshold. Older servers
   * without the route 404 — callers treat that as "next approval will do it".
   */
  async evolvePet(petId: string): Promise<CareResult> {
    return request<CareResult>('POST', `/pets/${encodeURIComponent(petId)}/evolve`, {
      body: {},
      idempotencyKey: newIdempotencyKey()
    });
  },

  /* ---- secret codes ---- */
  async redeemCode(code: string, key = newIdempotencyKey()): Promise<CodeRedeemResult> {
    const raw = await request<Raw>('POST', '/codes/redeem', {
      body: { code, deviceId: getDeviceId() },
      idempotencyKey: key
    });
    return {
      redeemed: raw.redeemed !== false,
      redemption: raw.redemption,
      awards: {
        cp: num(raw.awards?.cp),
        ep: num(raw.awards?.ep),
        sc: num(raw.awards?.sc),
        drawTickets: num(raw.awards?.drawTickets)
      },
      balances: raw.balances,
      pet: raw.pet,
      tier: raw.tier,
      celebration: raw.celebration
    };
  },

  /* ---- draws ---- */
  async drawState(): Promise<DrawState> {
    return normalizeDrawState(await request<Raw>('GET', '/draws/state'));
  },

  async drawOdds(): Promise<DrawOdds> {
    return normalizeOdds(await request<Raw>('GET', '/draws/odds'));
  },

  async draw(use: 'daily' | 'purchased' | 'ticket', key = newIdempotencyKey()): Promise<DrawResult> {
    return request<DrawResult>('POST', '/draws', { body: { use }, idempotencyKey: key, timeoutMs: 20000 });
  },

  /* ---- store ---- */
  async prizes(section?: string): Promise<StorePrizesResult> {
    const env = await requestEnvelope<Raw[]>('GET', '/store/prizes', { query: { section } });
    const meta = env.meta ?? {};
    return {
      prizes: asArray<Raw>(env.data).map(normalizePrize),
      scBalance: num(meta.scBalance),
      tier: (meta.tier as TierKey) ?? 'bronze',
      discountPct: num(meta.discountPct),
      pointsPerDollar: meta.pointsPerDollar == null ? null : num(meta.pointsPerDollar)
    };
  },

  async redeemPrize(prizeId: string, note?: string, key = newIdempotencyKey()): Promise<StoreRedeemResult> {
    return request<StoreRedeemResult>('POST', '/store/redeem', {
      body: { prizeId, note },
      idempotencyKey: key
    });
  },

  /* ---- closet ---- */
  async inventory(): Promise<InventoryItem[]> {
    const raw = await request<Raw[]>('GET', '/inventory');
    return asArray<Raw>(raw).map((i) => ({
      id: str(i.id),
      outfitId: str(i.outfitId),
      name: str(i.name, 'Item'),
      category: str(i.category, 'misc'),
      slot: str(i.slot, 'head'),
      rarity: (i.rarity as Rarity) ?? 'white',
      quantity: num(i.quantity, 1),
      equipped: Boolean(i.equipped),
      targetKind: i.targetKind ?? null,
      targetId: i.targetId ?? null,
      svgKey: i.svgKey ?? null,
      colorHex: i.colorHex ?? null,
      emoji: i.emoji ?? null
    }));
  },

  async outfits(): Promise<OutfitItem[]> {
    const raw = await request<Raw[]>('GET', '/outfits');
    return asArray<Raw>(raw).map((o) => ({
      id: str(o.id ?? o.outfitId),
      slug: str(o.slug, str(o.id)),
      name: str(o.name, 'Item'),
      category: str(o.category, 'misc'),
      slot: str(o.slot ?? o.layerSlot, 'head'),
      rarity: (o.rarity as Rarity) ?? 'white',
      priceSc: o.priceSc == null ? null : num(o.priceSc),
      owned: Boolean(o.owned),
      appliesTo: str(o.appliesTo, 'both'),
      emoji: o.emoji ?? null,
      layerSlot: o.layerSlot ?? null,
      svgKey: o.svgKey ?? null,
      colorHex: o.colorHex ?? null,
      storeVisible: Boolean(o.storeVisible),
      isConsumable: Boolean(o.isConsumable),
      minTier: o.minTier ?? null
    }));
  },

  async buyOutfit(outfitId: string, key = newIdempotencyKey()): Promise<{ pricePaid: number; balances?: Partial<Balances> }> {
    return request<{ pricePaid: number; balances?: Partial<Balances> }>('POST', '/store/buy-outfit', {
      body: { outfitId },
      idempotencyKey: key
    });
  },

  /**
   * Buy a specific creature outright (server/src/petStore.ts). `name` is optional — the
   * server names it after the species when the kid does not pick one.
   */
  async buyPet(speciesId: string, name?: string, key = newIdempotencyKey()): Promise<BuyPetResult> {
    return request<BuyPetResult>('POST', '/store/buy-pet', {
      body: name ? { speciesId, name } : { speciesId },
      idempotencyKey: key
    });
  },

  /* ---- reminders (own) + parent-only household management ---- */
  async reminders(): Promise<Reminder[]> {
    const raw = await request<Raw>('GET', '/reminders');
    return asArray<Raw>(raw.reminders).map(normalizeReminder);
  },

  async setReminderDone(id: string, done: boolean, key = newIdempotencyKey()): Promise<Reminder> {
    const raw = await request<Raw>(done ? 'POST' : 'DELETE', `/reminders/${encodeURIComponent(id)}/done`, { idempotencyKey: key });
    return normalizeReminder(raw.reminder);
  },

  async createReminder(input: ReminderInput, key = newIdempotencyKey()): Promise<Reminder> {
    const raw = await request<Raw>('POST', '/reminders', { body: input, idempotencyKey: key });
    return normalizeReminder(raw.reminder);
  },

  async updateReminder(id: string, input: ReminderInput, key = newIdempotencyKey()): Promise<Reminder> {
    const raw = await request<Raw>('PATCH', `/reminders/${encodeURIComponent(id)}`, { body: input, idempotencyKey: key });
    return normalizeReminder(raw.reminder);
  },

  async deleteReminder(id: string, key = newIdempotencyKey()): Promise<void> {
    await request<unknown>('DELETE', `/reminders/${encodeURIComponent(id)}`, { idempotencyKey: key });
  },

  async householdReminders(): Promise<Reminder[]> {
    const raw = await request<Raw>('GET', '/admin/reminders');
    return asArray<Raw>(raw.reminders).map(normalizeReminder);
  },

  async createReminderFor(userId: string, input: ReminderInput, key = newIdempotencyKey()): Promise<Reminder> {
    const raw = await request<Raw>('POST', '/admin/reminders', { body: { ...input, userId }, idempotencyKey: key });
    return normalizeReminder(raw.reminder);
  },

  async updateHouseholdReminder(id: string, input: ReminderInput, key = newIdempotencyKey()): Promise<Reminder> {
    const raw = await request<Raw>('PATCH', `/admin/reminders/${encodeURIComponent(id)}`, { body: input, idempotencyKey: key });
    return normalizeReminder(raw.reminder);
  },

  async deleteHouseholdReminder(id: string, key = newIdempotencyKey()): Promise<void> {
    await request<unknown>('DELETE', `/admin/reminders/${encodeURIComponent(id)}`, { idempotencyKey: key });
  },

  async householdMembers(): Promise<HouseholdMember[]> {
    const raw = await request<Raw[]>('GET', '/admin/users');
    return asArray<Raw>(raw)
      .filter((u) => u.isActive !== false && u.is_active !== 0)
      .map((u) => ({ id: str(u.id), displayName: str(u.displayName ?? u.display_name, 'Member'), role: str(u.role, 'member') }));
  },

  async equip(inventoryId: string, targetKind: 'pet' | 'avatar', targetId: string): Promise<unknown> {
    return request<unknown>('POST', `/inventory/${encodeURIComponent(inventoryId)}/equip`, {
      body: { targetKind, targetId }
    });
  },

  async unequip(inventoryId: string): Promise<unknown> {
    return request<unknown>('POST', `/inventory/${encodeURIComponent(inventoryId)}/unequip`, { body: {} });
  },

  /* ---- notifications ---- */
  async notifications(unreadOnly = false): Promise<AppNotification[]> {
    const env = await requestEnvelope<Raw[]>('GET', '/notifications', {
      query: { unreadOnly, limit: 30 }
    });
    return asArray<Raw>(env.data).map((n) => ({
      id: str(n.id),
      kind: str(n.kind, 'nudge'),
      title: str(n.title, 'A note'),
      body: str(n.body),
      priority: str(n.priority, 'normal'),
      readAt: n.readAt ?? null,
      createdAt: str(n.createdAt, new Date().toISOString()),
      payload: n.payload
    }));
  },

  async readNotification(id: string): Promise<void> {
    await request<unknown>('POST', `/notifications/${encodeURIComponent(id)}/read`, { body: {} });
  },

  async readAllNotifications(): Promise<void> {
    await request<unknown>('POST', '/notifications/read-all', { body: {} });
  },

  /* ---- AI pet chat ---- */
  async chat(message: string): Promise<ChatReply> {
    return request<ChatReply>('POST', '/chat', { body: { message }, timeoutMs: 30000 });
  },

  async chatHistory(): Promise<ChatMessage[]> {
    const raw = await request<Raw[]>('GET', '/chat/messages', { query: { limit: 30 } });
    return asArray<Raw>(raw).map((m) => ({
      id: str(m.id),
      role: (m.role === 'pet' ? 'pet' : 'child') as ChatMessage['role'],
      text: str(m.text),
      createdAt: str(m.createdAt, new Date().toISOString()),
      disclosure: m.disclosure
    }));
  },

  async health(): Promise<{ status: string }> {
    return request<{ status: string }>('GET', '/health', { force: true, timeoutMs: 5000 });
  },

  async featureFlags(): Promise<FeatureFlags> {
    return request<FeatureFlags>('GET', '/config/flags');
  }
};

export interface FeatureFlags {
  'ui.gallery': boolean;
  'ui.v2': boolean;
  'engine3d.enabled': boolean;
  'engine3d.species': string;
  'house.v2': boolean;
  'chores.steps_v2': boolean;
  'push.enabled': boolean;
  'pets.social': boolean;
  'avatar.ragdoll': boolean;
}

function deviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android';
  if (/Macintosh/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows';
  return 'Web';
}

export type Api = typeof api;
