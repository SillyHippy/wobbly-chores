// Dual reward, kid-facing framing (blue-team §2.9). One currency, two shelves, one setting.
// Rules: never name what is absent; the in-app shelf is the default, not a fallback; no locked teaser
// for an internal-only child; never surface a sibling difference; turning external OFF is silent.
import type { Balances } from './types';

export type RewardMode = 'internal' | 'both' | 'external';

/** The mode as the server sent it. Unknown or missing => 'both' (the pre-migration behaviour). */
export function rewardModeOf(v: unknown): RewardMode {
  return v === 'internal' || v === 'external' ? v : 'both';
}

/** Does this child get a Real-Life tab at all? Server decides; the client only reads. */
export function showsRealLife(balances: Pick<Balances, 'rewardMode'> | null | undefined): boolean {
  return rewardModeOf(balances?.rewardMode) !== 'internal';
}

/** Tier perk lines per mode, one table so the tier strip and the store header cannot disagree. */
export const REWARD_PERK_COPY: Record<'internal' | 'external', Record<string, string>> = {
  external: {
    silver: 'real-life rewards + daily cashout',
    gold: '+5% off, daily cashout',
    platinum: '+10% off, exclusive cosmetics',
    diamond: '+15% off, mythic draw boost'
  },
  internal: {
    silver: 'exclusive outfits + daily bonus draw',
    gold: '+5% off the Shop, exclusive pet house',
    platinum: '+10% off, Platinum-only aura',
    diamond: '+15% off, Diamond nameplate + mythic aura'
  }
};

export function perkLine(mode: RewardMode, tierKey: string | null | undefined): string | null {
  if (!tierKey) return null;
  return (mode === 'internal' ? REWARD_PERK_COPY.internal : REWARD_PERK_COPY.external)[tierKey] ?? null;
}

/** Store header subtitle per mode. */
export function storeSubtitle(mode: RewardMode): string {
  return mode === 'internal' ? 'Your Shop. Everything here is yours to earn.' : 'Spend coins. Nothing here costs real money.';
}

/** Strings that must never reach a child's screen (grep-tested). */
export const BANNED_KID_STRINGS = ['unlock real life', 'cash is disabled', 'not available for you', 'ask your parents', "you don't have access", 'only for', 'upgrade to'];
