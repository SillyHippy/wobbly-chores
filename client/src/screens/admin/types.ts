/**
 * Admin-surface DTOs.
 *
 * These mirror `design/API-ROUTES.md` §15 / §6 / §7 / §10 / §13 / §14 exactly —
 * snake_case never crosses the wire, so nothing here is snake_cased either.
 * `client/src/lib/types.ts` stays the single source of truth for anything the
 * kid app also consumes; this file only adds shapes that are admin-only.
 */
import type { Role, TierKey } from '../../lib/types';

export type { Role, TierKey };

export type AdminTabKey = 'review' | 'chores' | 'codes' | 'prizes' | 'people' | 'settings';

export interface AdminUser {
  id: string;
  username?: string;
  displayName: string;
  role: Role;
  accentColor: string;
  avatarKey?: string | null;
  /** Kids only in practice, but nullable for adults. */
  age?: number | null;
  tier?: TierKey;
  cpMonth?: number;
  scBalance?: number;
  streak?: number;
  isActive?: boolean;
  /** Per-child AI chat opt-in (SPEC §7). */
  chatOptIn?: boolean;
  openClaims?: number;
}

export interface ClaimChecklistLine {
  id: string;
  text: string;
  acknowledged: boolean;
}

export interface QueueClaim {
  claimId: string;
  userId: string;
  userName: string;
  userRole?: Role;
  accentColor?: string;
  choreId?: string;
  choreTitle: string;
  emoji: string;
  roomTag: string;
  roomName?: string;
  pointsBase?: number;
  pointsDeepClean?: number;
  /** H4: another open claim already covers this physical chore in the same bucket. */
  duplicateOf?: string | null;
  pointsTotal: number;
  deepCleanClaimed: boolean;
  sendbackCount: number;
  waitingMinutes: number;
  submittedAt?: string;
  /** Only present on `GET /claims/{id}`; the queue payload is intentionally thin. */
  checklist?: ClaimChecklistLine[];
  focusHint?: string | null;
}

export interface QueueStoreRequest {
  redemptionId: string;
  userId?: string;
  userName: string;
  prizeName: string;
  prizeEmoji?: string;
  scSpent: number;
  requestedAt: string;
  payoutMode?: 'weekly' | 'daily';
  cashCents?: number | null;
}

export interface QueuePayload {
  claims: QueueClaim[];
  storeRequests: QueueStoreRequest[];
  counts: { claims: number; storeRequests: number };
}

export interface ClaimReview {
  decision: 'approved' | 'sent_back' | 'cancelled';
  note: string;
  reasonChips: string[];
  reviewer: string;
  createdAt: string;
}

export interface ClaimDetail extends QueueClaim {
  checklist: ClaimChecklistLine[];
  reviews: ClaimReview[];
  penalty: {
    sendbackCount: number;
    accruedCp: number;
    settled: boolean;
    blocksReclaim: boolean;
  };
  canResubmit: boolean;
  canCancel: boolean;
}

export type RepeatPolicy = 'daily' | 'weekly' | 'once' | 'always';

export interface AdminChore {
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
  checklist: string[];
  isDaily: boolean;
  bigChore: boolean;
  /** H4: several kids may each be paid for this chore on the same day (e.g. yard work). */
  shared?: boolean;
  repeatPolicy: RepeatPolicy;
  estimatedMinutes: number | null;
  focusHint: string | null;
  active: boolean;
  version: number;
  /** Aggregates used by the list header only. */
  openClaims?: number;
  claimsThisWeek?: number;
}

export interface RoomOption {
  roomTag: string;
  name: string;
  emoji: string;
  choreCount?: number;
}

export type CodeMode = 'single_use' | 'per_child';
export type CodeStatus = 'redeemable' | 'inactive' | 'expired' | 'exhausted';

export interface SecretCode {
  id: string;
  code: string;
  printable?: string;
  label: string;
  locationNote: string;
  hint?: string;
  iconKey?: string;
  roomTag?: string;
  awards: { cp: number; ep: number; sc: number; drawTickets: number };
  redemptionMode: CodeMode;
  perUserLimit: number;
  maxRedemptions: number;
  redemptionCount: number;
  distinctUsers: number;
  lastRedeemedAt?: string | null;
  status: CodeStatus;
  expiresAt?: string | null;
  createdAt: string;
  /** Present on the list payload in demo/preview data. */
  redemptions?: CodeRedemption[];
}

export interface CodeRedemption {
  userId: string;
  userName: string;
  redeemedAt: string;
  awards: { cp: number; ep: number; sc: number; drawTickets: number };
}

export type PrizeType = 'digital' | 'privilege' | 'real_life' | 'cash';
export type FulfillMode = 'auto' | 'parent' | 'cash_payout';

export interface Prize {
  id: string;
  name: string;
  emoji: string;
  description?: string;
  section: 'digital' | 'real_life';
  type: PrizeType;
  priceSc: number;
  minTier: TierKey;
  stock: number | null;
  perUserLimit: number | null;
  fulfillment: FulfillMode;
  cashoutCadence?: 'weekly' | 'daily' | null;
  active: boolean;
  waitingCount?: number;
}

export type RedemptionStatus = 'requested' | 'approved' | 'fulfilled' | 'declined' | 'held';

export interface Redemption {
  id: string;
  userId: string;
  userName: string;
  accentColor?: string;
  prizeId: string;
  prizeName: string;
  prizeEmoji: string;
  prizeType: PrizeType;
  scSpent: number;
  cashCents: number | null;
  payoutMode: 'weekly' | 'daily';
  status: RedemptionStatus;
  requestedAt: string;
  tier?: TierKey;
  note?: string;
  paidMethod?: string | null;
}

export type AuditAction =
  | 'claim.submit'
  | 'claim.approve'
  | 'claim.sendback'
  | 'claim.recheck'
  | 'claim.cancel'
  | 'points.adjust'
  | 'points.hold'
  | 'points.release'
  | 'points.penalty'
  | 'chore.create'
  | 'chore.update'
  | 'chore.archive'
  | 'chore.batch.create'
  | 'code.create'
  | 'code.redeem'
  | 'code.revoke'
  | 'code.expire'
  | 'prize.create'
  | 'prize.update'
  | 'prize.redeem.request'
  | 'prize.fulfil'
  | 'prize.decline'
  | 'prize.paid'
  | 'user.create'
  | 'user.pin_reset'
  | 'user.tier_change'
  | 'user.role_change'
  | 'config.update'
  | 'session.unlock'
  | 'auth.fail'
  | 'export.csv';

export interface AuditEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: AuditAction;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  pointDelta: number | null;
  stepUp: boolean;
  approvalId?: string | null;
  requestId: string;
  localDay: string;
  createdAt: string;
  device?: string;
  ip?: string;
}

export interface AdminConfig {
  'family.name'?: string;
  'family.timezone'?: string;
  'economy.points_per_dollar'?: number;
  'economy.ep_per_point'?: number;
  'economy.sc_per_point'?: number;
  'tier.reset_mode'?: 'soft' | 'hard';
  'penalty.recheck_pct'?: number;
  'penalty.free_sendbacks'?: number;
  'penalty.max_sendbacks'?: number;
  'quiet_hours.start'?: string;
  'quiet_hours.end'?: string;
  'codes.max_failed_attempts'?: number;
  'draw.daily_free'?: number;
  'draw.purchased_max'?: number;
  'ai.log_retention_days'?: number;
  [key: string]: string | number | boolean | undefined;
}

export interface AiConfig {
  enabled: boolean;
  baseUrl: string;
  /** Write-only on the wire; read-back is masked (`sk-…abcd`). */
  apiKey: string;
  model: string;
  maxReplyChars: number;
  logRetentionDays: number;
  /** Server-side key reference (masked or env:NAME); the raw key is never returned. */
  keyRef?: string;
  hasKey?: boolean;
  /** Last four characters of a stored key at most; never the key. */
  keyLast4?: string;
  /** Chat cannot work until base URL, model and key are all set. */
  setupNeeded?: boolean;
  missing?: Array<'base_url' | 'model' | 'api_key'>;
  perChildOptIn?: Record<string, boolean>;
}

export interface AiTestResult {
  ok: boolean;
  stage: 'setup' | 'address' | 'network' | 'provider' | 'ok';
  message: string;
  missing?: string[];
  status?: number;
  latencyMs?: number;
  model?: string;
}

export interface ChatLogEntry {
  id: string;
  userId: string;
  userName: string;
  role: 'child' | 'pet';
  text: string;
  createdAt: string;
  flagged?: boolean;
}

export interface AdminApproval {
  id: string;
  initiatorName: string;
  action: string;
  summary: string;
  requestedAt: string;
  expiresAt: string;
}

export interface StepUpResult {
  status: 'approved' | 'pending';
  stepUpToken?: string;
  approvalId?: string;
  expiresAt?: string;
}

export interface StepUpRequest {
  action: string;
  entityType: string;
  entityId?: string | null;
  /** Exactly what will change, e.g. "Approve 3 claims → +385 points total". */
  summary: string;
  detail?: string;
  danger?: boolean;
  /**
   * High-frequency decisions may mint a token silently while the session's
   * step-up window is still open (dashboard gates this; first action still
   * requires PIN + hold).
   */
  fast?: boolean;
}

export interface RuntimeSettings {
  pointsPerDollar: number;
  timezone: string;
  quietStart: string;
  quietEnd: string;
  penaltyPct: number;
  freeSendbacks: number;
  maxSendbacks: number;
  familyName: string;
}

export interface NudgeTemplate {
  id: 'pet_missed' | 'tier_close' | 'secret_code' | 'chores_close' | 'custom';
  emoji: string;
  label: string;
  title: string;
  body: string;
}

export interface SentNudge {
  id: string;
  userIds: string[];
  title: string;
  body: string;
  createdAt: string;
  scheduledFor?: string | null;
  skipped: number;
}
