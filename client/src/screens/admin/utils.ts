/** Small formatting helpers shared by every admin tab. No dependencies. */

export function cls(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return '—';
  return `$${(cents / 100).toFixed(2)}`;
}

export function moneyFromPoints(points: number, pointsPerDollar = 100): string {
  if (!pointsPerDollar) return '—';
  return `$${(points / pointsPerDollar).toFixed(2)}`;
}

export function num(value: number | null | undefined): string {
  if (value == null) return '—';
  return value.toLocaleString('en-US');
}

export function signed(value: number): string {
  return value > 0 ? `+${value}` : `${value}`;
}

/** "12m", "3h 05m", "2d" — admin rows are scanned, not read. */
export function waitLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) return '—';
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h < 24) return m ? `${h}h ${String(m).padStart(2, '0')}m` : `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

export function minutesSince(iso: string): number {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return 0;
  return Math.max(0, (Date.now() - then) / 60000);
}

export function timeAgo(iso: string): string {
  return waitLabel(minutesSince(iso));
}

export function shortTime(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone
    }).format(date);
  } catch {
    return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
}

export function shortDate(iso: string, timeZone?: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone
    }).format(date);
  } catch {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

export function dayAndTime(iso: string, timeZone?: string): string {
  return `${shortDate(iso, timeZone)} · ${shortTime(iso, timeZone)}`;
}

export function nowLabel(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'short'
    }).format(new Date());
  } catch {
    return new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
}

/** True when `now` sits inside the family quiet window (handles midnight wrap). */
export function inQuietHours(timeZone: string, start = '20:00', end = '08:00'): boolean {
  let hour: number;
  let minute: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone
    }).formatToParts(new Date());
    hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  } catch {
    hour = new Date().getHours();
    minute = new Date().getMinutes();
  }
  const toMin = (value: string) => {
    const [h, m] = value.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const now = hour * 60 + minute;
  const from = toMin(start);
  const to = toMin(end);
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function pluralize(count: number, one: string, many?: string): string {
  return count === 1 ? one : many ?? `${one}s`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function toInt(value: string | number, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Stable pastel-ish accent from a name, used when the server sends none. */
const ACCENTS = ['#6C5CE7', '#2FD3B4', '#FF7BB0', '#FFC93C', '#49A6FF', '#FF6B3D'];

export function accentFor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 997;
  return ACCENTS[hash % ACCENTS.length];
}

export function parseTimeToMinutes(value: string): number {
  const [h, m] = value.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function to12h(value: string): string {
  const [hRaw, mRaw] = value.split(':');
  const h = Number(hRaw);
  const suffix = h >= 12 ? 'pm' : 'am';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${mRaw ?? '00'}${suffix}`;
}

export function csvEscape(value: unknown): string {
  const text = value == null ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const body = rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')).join('\n');
  const csv = `${headers.map(csvEscape).join(',')}\n${body}`;
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Codes use a printable-safe alphabet when GENERATED — no O/0/I/1/L (SPEC §5, API §7). */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateSecretCode(words: string[] = ['CLEAN', 'SPARK', 'SHINE', 'FRESH', 'TIDY', 'SCRUB', 'GLOW', 'TREASURE']): string {
  const word = words[Math.floor(Math.random() * words.length)];
  const tail = Array.from({ length: 2 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
  return `${word}${tail}`;
}

/**
 * Joe item 7: a code the parent wrote on a slip is valid at any length, 1–24, letters or numbers.
 * "500" and "X" are real codes. Nothing about the kid's typing is rejected up front.
 */
export function isValidCode(code: string): boolean {
  return /^[A-Z0-9]{1,24}$/.test(code.trim().toUpperCase().replace(/\s+/g, ''));
}

export function ambiguousChars(code: string): string[] {
  return Array.from(new Set(code.toUpperCase().split('').filter((char) => 'O0I1L'.includes(char))));
}

/** `CLEAN77` → `CLEA N77`? No — printers read better as 4+tail. */
export function printableCode(code: string): string {
  const clean = code.toUpperCase();
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)} ${clean.slice(4)}`;
}
