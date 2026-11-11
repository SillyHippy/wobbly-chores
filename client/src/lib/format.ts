// Small display helpers shared by the kid screens.
// Pure functions only — safe to import from anywhere.

import type { TierKey } from './types';

export const TIER_ORDER: TierKey[] = ['bronze', 'silver', 'gold', 'platinum', 'diamond'];

export const TIER_LABEL: Record<TierKey, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
  platinum: 'Platinum',
  diamond: 'Diamond'
};

/** Minimum CP earned this month to reach each tier (design/SCHEMA.sql §tiers). */
export const TIER_MIN_CP: Record<TierKey, number> = {
  bronze: 0,
  silver: 100,
  gold: 250,
  platinum: 500,
  diamond: 900
};

export function tierLabel(tier: string | null | undefined): string {
  if (!tier) return 'Bronze';
  return TIER_LABEL[tier as TierKey] ?? capitalize(tier);
}

export function nextTierOf(tier: string | null | undefined): TierKey | null {
  const idx = TIER_ORDER.indexOf((tier ?? 'bronze') as TierKey);
  if (idx < 0) return 'silver';
  return TIER_ORDER[idx + 1] ?? null;
}

export function tierRank(tier: string | null | undefined): number {
  const idx = TIER_ORDER.indexOf((tier ?? 'bronze') as TierKey);
  return idx < 0 ? 0 : idx;
}

/** True when `tier` is at least `min` on the ladder. */
export function tierAtLeast(tier: string | null | undefined, min: string | null | undefined): boolean {
  if (!min) return true;
  return tierRank(tier) >= tierRank(min);
}

export function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function pct(value: number, max: number): number {
  if (!max || max <= 0) return 0;
  return clamp((value / max) * 100, 0, 100);
}

export function formatNumber(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

/** "+25" / "−10" with a real minus sign, never a hyphen. */
export function signed(n: number | null | undefined): string {
  const v = Math.round(n ?? 0);
  return v < 0 ? `−${formatNumber(Math.abs(v))}` : `+${formatNumber(v)}`;
}

export function minutesLabel(mins: number | null | undefined): string {
  if (!mins || mins <= 0) return '';
  if (mins < 60) return `~${Math.round(mins)} min`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m ? `~${h}h ${m}m` : `~${h}h`;
}

export function plural(n: number, one: string, many?: string): string {
  return n === 1 ? one : (many ?? `${one}s`);
}

/** "under 1 min", "4 min", "2 hr", "3 days" — friendly, never a countdown clock. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const secs = Math.max(0, Math.round((now - t) / 1000));
  if (secs < 60) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hr ago`;
  const days = Math.round(hrs / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function clockTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function initials(name: string | null | undefined): string {
  const clean = (name ?? '?').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Deterministic soft colour from a string — used for fallback avatars. */
export function colorFromString(s: string): string {
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) | 0;
  const palette = ['#FF6B3D', '#6C5CE7', '#2FD3B4', '#49A6FF', '#FF7BB0', '#FFC93C'];
  return palette[Math.abs(hash) % palette.length];
}

export function safeAccent(color: string | null | undefined, fallbackKey = 'kid'): string {
  if (color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) return color;
  return colorFromString(fallbackKey);
}

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

/** Kid-safe copy: strips the forbidden words from server messages. */
const FORBIDDEN: [RegExp, string][] = [
  [/\bfailed\b/gi, 'did not go through'],
  [/\binvalid\b/gi, 'not right'],
  [/\bdenied\b/gi, 'not allowed yet'],
  [/\berror\b/gi, 'hiccup'],
  [/\byou must\b/gi, 'please'],
  [/\byou didn't\b/gi, 'it looks like this needs another look']
];

export function kidCopy(message: string | null | undefined, fallback = 'Something hiccuped. Try again in a sec!'): string {
  if (!message) return fallback;
  let out = message;
  for (const [re, replacement] of FORBIDDEN) out = out.replace(re, replacement);
  return out;
}
