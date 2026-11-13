// Home "Daily draw" card state rule (pure, unit-tested).
import type { DrawState } from './api';

export type DailyDrawCardState = 'loading' | 'available' | 'used' | 'offline' | 'error';

/** Offline wins, then a load error, then the server's daily counter. Never guesses. */
export function dailyDrawState(online: boolean, state: Pick<DrawState, 'dailyFree'> | null, failed: boolean): DailyDrawCardState {
  if (!online) return 'offline';
  if (failed) return 'error';
  if (!state) return 'loading';
  return state.dailyFree.remaining > 0 ? 'available' : 'used';
}
