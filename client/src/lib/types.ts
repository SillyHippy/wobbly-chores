// Shared TypeScript contract between server and client
export type Role = 'admin' | 'coadmin' | 'member';
export type TierKey = 'bronze' | 'silver' | 'gold' | 'platinum' | 'diamond';
export type Rarity = 'white' | 'blue' | 'gold' | 'purple';
export type PetStage = 'baby' | 'teen' | 'adult' | 'elite';
export type PetMood = 'idle' | 'happy' | 'hungry' | 'sleeping' | 'celebrating' | 'skeleton';

export interface UserSummary {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  avatarKey: string | null;
  accentColor: string;
  mustChangePin: boolean;
  multiPetUnlocked: boolean;
  chatOptIn: boolean;
}

export interface Balances {
  cpEarned: number;
  cpHeld: number;
  cpProjected: number;
  epEarned: number;
  scBalance: number;
  cpMonth: number;
  tier: TierKey;
  tierLabel: string;
  nextTier: TierKey | null;
  cpToNextTier: number;
  allowsRealStore: boolean;
  allowsDailyCashout: boolean;
  /** Per-child reward mode (dual reward). Server-sent; the client never guesses it. */
  rewardMode?: 'internal' | 'both' | 'external';
  storeDiscountPct: number;
  drawTickets: number;
  freeDrawsLeftToday: number;
  purchasedDrawsLeftToday: number;
  pityCount: number;
}

export interface EquippedItem {
  inventoryId: string;
  outfitId: string;
  slug: string;
  name: string;
  slot: string;
  svgKey: string;
  colorHex: string | null;
  rarity: Rarity;
}

export interface PetSummary {
  id: string;
  ownerId: string;
  speciesId: string;
  speciesSlug: string;
  speciesName: string;
  family: string;
  rarity: Rarity;
  name: string;
  stage: PetStage;
  growthEp: number;
  epToNextStage: number | null;
  stageTeenEp: number;
  stageAdultEp: number;
  stageEliteEp: number;
  hunger: number;
  /** Derived from hunger >= 100 server-side; the meter's FULL state reads this, not a round number. */
  full: boolean;
  mood: PetMood;
  isSkeleton: boolean;
  isActive: boolean;
  powerKey: string | null;
  powerDescription: string | null;
  speechLine: string;
  freeSnackLeftToday: boolean;
  equipped: EquippedItem[];
  houseSlug: string | null;
}

export interface ParadePet {
  userId: string;
  ownerName: string;
  accentColor: string;
  tier: TierKey;
  petId: string | null;
  petName: string | null;
  speciesSlug: string | null;
  stage: PetStage | null;
  mood: PetMood | null;
  isSkeleton: boolean;
  equipped: EquippedItem[];
}

export interface ChoreItem {
  id: string;
  title: string;
  emoji: string;
  roomTag: string;
  roomName: string;
  pointsBase: number;
  deepCleanBonus: number;
  deepCleanEnabled: boolean;
  deepCleanTasks: string[];
  detailedInstructions: string;
  steps: string[];
  checklist: { id: string; position: number; text: string; isRequired: boolean }[];
  isDaily: boolean;
  bigChore: boolean;
  repeatPolicy: 'daily' | 'weekly' | 'once' | 'always';
  estimatedMinutes: number | null;
  focusHint: string | null;
  iconColor: string;
  myClaimStatus: 'none' | 'pending' | 'approved' | 'sent_back';
  myOpenClaimId: string | null;
  mySendbackCount: number;
  myReviewNote: string | null;
  myReasonChips: string[];
  hasUnsettledPenalty: boolean;
  /** H4: a sibling already has this chore today (pending, sent back or paid). Null when free or shared. */
  takenBy?: { userId: string; displayName: string; status: 'pending' | 'sent_back' | 'approved' } | null;
  /** Parent marked the chore as one several kids can each do (e.g. yard work). */
  shared?: boolean;
}

export interface MePayload {
  /** Client-side stamp of when this snapshot was produced (fresh fetch, cache write or optimistic edit). Lets a screen tell a stale prop from fresh data. */
  syncedAt?: number;
  user: UserSummary;
  balances: Balances;
  activePet: PetSummary | null;
  pets: PetSummary[];
  avatarEquipped: EquippedItem[];
  hasWobblyAvatar: boolean;
  streak: {
    currentLen: number;
    longestLen: number;
    checkedInToday: boolean;
    freezeTokens: number;
  };
  unreadNotifications: number;
  parade: ParadePet[];
  localDay: string;
  monthKey: string;
  pendingReviewCount: number;
  aiEnabled: boolean;
}
