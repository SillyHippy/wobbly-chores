// Shared household roster fallback so the login screen and pet parade still render
// before the server answers (or when the family is offline on first paint).

import type { RosterUser } from './api';

export const HOUSEHOLD_FALLBACK: RosterUser[] = [
  { id: 'u_joseph', username: 'joseph', displayName: 'Joseph', role: 'admin', avatarKey: null, accentColor: '#FF6B3D', emoji: '👨' },
  { id: 'u_kimberly', username: 'kimberly', displayName: 'Kimberly', role: 'coadmin', avatarKey: null, accentColor: '#FF7BB0', emoji: '👩' },
  { id: 'u_tristan', username: 'tristan', displayName: 'Tristan', role: 'member', avatarKey: null, accentColor: '#6C5CE7', emoji: '🎨' },
  { id: 'u_jackson', username: 'jackson', displayName: 'Jackson', role: 'member', avatarKey: null, accentColor: '#49A6FF', emoji: '🎮' },
  { id: 'u_isabella', username: 'isabella', displayName: 'Isabella', role: 'member', avatarKey: null, accentColor: '#2FD3B4', emoji: '🦄' }
];

export const HOUSEHOLD_NAMES = HOUSEHOLD_FALLBACK.map((p) => p.displayName);

export function householdMember(idOrName: string): RosterUser | undefined {
  const key = idOrName.toLowerCase();
  return HOUSEHOLD_FALLBACK.find((p) => p.id === idOrName || p.username === key || p.displayName.toLowerCase() === key);
}
