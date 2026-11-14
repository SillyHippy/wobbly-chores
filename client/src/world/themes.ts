/**
 * Room theme palettes for the Pocket-Love room box.
 *
 * The server stores only themeSlug — paint is a client concern. Colors follow
 * the app's soft pastel system (kid.css tokens) and the kid.css block appended
 * for the room box consumes them as CSS custom properties
 * (--wr-floor/--wr-wall/--wr-accent), so dark mode needs no extra rules.
 */
import type { WorldRoom } from '../lib/worldTypes';

export interface RoomTheme {
  /** Grid cell background. */
  floor: string;
  /** Wall strip behind the grid. */
  wall: string;
  /** Accent for the room name / selected states. */
  accent: string;
  /** Wall decoration emoji (a poster decal on the wall strip). */
  wallDecal: string;
}

export const ROOM_THEMES: Record<string, RoomTheme> = {
  house_default: {
    floor: '#F7E8D8',
    wall: '#FBEFE2',
    accent: '#E58A5B',
    wallDecal: '🪟'
  },
  house_treehouse: {
    floor: '#E3EFD3',
    wall: '#EFF7E4',
    accent: '#5FA05A',
    wallDecal: '🍃'
  },
  house_dome: {
    floor: '#DCEEF7',
    wall: '#EAF6FD',
    accent: '#4FA3DC',
    wallDecal: '🫧'
  },
  house_castle: {
    floor: '#E7E0F2',
    wall: '#F1ECF9',
    accent: '#8E79C9',
    wallDecal: '🚩'
  },
  house_spaceship: {
    floor: '#E0E4EC',
    wall: '#EDF0F6',
    accent: '#5B7BD5',
    wallDecal: '⭐'
  },
  house_gamer: {
    floor: '#FBE3EC',
    wall: '#FDEFF4',
    accent: '#E0679A',
    wallDecal: '🎮'
  }
};

/** Fallback keeps an unknown/renamed theme slug rendering instead of crashing. */
export const FALLBACK_THEME: RoomTheme = {
  floor: '#F3EDE4',
  wall: '#F8F4EE',
  accent: '#8B8B8B',
  wallDecal: '🏠'
};

export function themeFor(room: Pick<WorldRoom, 'themeSlug'>): RoomTheme {
  return ROOM_THEMES[room.themeSlug] ?? FALLBACK_THEME;
}
