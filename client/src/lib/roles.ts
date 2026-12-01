// Small pure helpers shared by App.tsx and the auth screens (unit-tested in auth-flow.test.ts).

export type AppTab = 'home' | 'jobs' | 'world' | 'store' | 'closet' | 'reminders' | 'admin' | 'house' | 'collection' | 'settings';

/** Only grown-ups ever get the admin surface. Children never render it (T10). */
export function canSeeAdmin(role: string | null | undefined): boolean {
  return role === 'admin' || role === 'coadmin';
}

export function visibleTabs(role: string | null | undefined): AppTab[] {
  const kid: AppTab[] = ['home', 'jobs', 'world', 'store', 'closet', 'reminders'];
  return canSeeAdmin(role) ? [...kid, 'admin'] : kid;
}

/** Any admin URL/hash a child lands on resolves to their own home. */
export function resolveTab(requested: AppTab, role: string | null | undefined): AppTab {
  return requested === 'admin' && !canSeeAdmin(role) ? 'home' : requested;
}

/**
 * Invite links look like `https://host/#/join?code=ABCDE-FGHIJ-KLMNO`. The code lives in
 * the fragment so it is never sent to the server in a request line or logged by proxies.
 */
export function parseInviteCode(hash: string | null | undefined): string | null {
  const raw = String(hash ?? '');
  const m = /^#\/?join(?:\?|\/)(?:code=)?([^&]+)/i.exec(raw);
  if (!m) return null;
  let code = '';
  try {
    code = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  code = code.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  return code.replace(/-/g, '').length >= 10 ? code : null;
}

export function isJoinHash(hash: string | null | undefined): boolean {
  return /^#\/?join\b/i.test(String(hash ?? ''));
}

/** Mirrors the server rule: 6-12 digits, not all the same digit, not a straight run. */
export function pinProblem(pin: string, confirm?: string): string | null {
  if (!/^\d{6,12}$/.test(pin)) return 'Your PIN must be 6 to 12 numbers.';
  if (/^(\d)\1+$/.test(pin) || '0123456789012'.includes(pin) || '9876543210987'.includes(pin)) {
    return 'That PIN is too easy to guess. Try a different one.';
  }
  if (confirm !== undefined && confirm !== pin) return "The two PINs don't match.";
  return null;
}

export interface AvatarOption {
  key: string;
  emoji: string;
  label: string;
}

export const AVATARS: AvatarOption[] = [
  { key: 'av_rocket', emoji: '🚀', label: 'Rocket' },
  { key: 'av_unicorn', emoji: '🦄', label: 'Unicorn' },
  { key: 'av_dino', emoji: '🦖', label: 'Dino' },
  { key: 'av_cat', emoji: '🐱', label: 'Cat' },
  { key: 'av_fox', emoji: '🦊', label: 'Fox' },
  { key: 'av_robot', emoji: '🤖', label: 'Robot' },
  { key: 'av_axolotl', emoji: '🦎', label: 'Axolotl' },
  { key: 'av_book', emoji: '📚', label: 'Books' },
  { key: 'av_soccer', emoji: '⚽', label: 'Soccer' },
  { key: 'av_star', emoji: '⭐', label: 'Star' },
  { key: 'av_crown', emoji: '👑', label: 'Crown' },
  { key: 'av_sparkle', emoji: '✨', label: 'Sparkle' }
];

export function avatarEmoji(key: string | null | undefined): string | null {
  return AVATARS.find((a) => a.key === key)?.emoji ?? null;
}
