/**
 * Eggs — the draw result, re-skinned.
 *
 * Blueprint §2.1: the server roll does not change. What changes is that a draw
 * now returns an EGG the kid watches hatch. Two rules make that safe, and both
 * live here rather than in the client:
 *
 *   1. `shell` IS the rarity. Never a client-side colour decision, so the tier
 *      the kid sees on the shell is exactly the tier the server rolled.
 *   2. `seed` is derived from the draw's stored rng_commitment, so a replayed
 *      response (same draw id) reproduces the same crack pattern. Skip and
 *      replay can never change what the egg looks like.
 *
 * The bands are the live 60 / 27 / 10 / 3 roll in rewards.routes.ts (rollDraw);
 * re-deriving them here would let the shell drift away from the odds table.
 */
import { sha256Hex } from './http'

export type EggRarity = 'white' | 'blue' | 'gold' | 'purple'

export interface EggPayload {
  /** Always identical to the draw's rarity — the tier is leaked on purpose (§2.2). */
  shell: EggRarity
  /** 16 hex chars, stable per draw id. Drives wobble phase and crack offsets. */
  seed: string
  /** True only when this draw added a species the kid did not own. */
  isNew: boolean
}

/**
 * @param rarity        the rarity the server rolled (rolled BEFORE the pool pick)
 * @param rngCommitment the value stored in card_draws.rng_commitment — stable per draw
 * @param isNew         new species for this kid (not merely a new pet row)
 */
export function eggPayload(rarity: EggRarity, rngCommitment: string, isNew: boolean): EggPayload {
  return {
    shell: rarity,
    seed: sha256Hex(`egg:${rngCommitment}`).slice(0, 16),
    isNew,
  }
}

/** Every shell a roll can produce, in odds order. Used by the tests, not the route. */
export const EGG_BANDS: Array<{ shell: EggRarity; oddsPct: number }> = [
  { shell: 'white', oddsPct: 60 },
  { shell: 'blue', oddsPct: 27 },
  { shell: 'gold', oddsPct: 10 },
  { shell: 'purple', oddsPct: 3 },
]
