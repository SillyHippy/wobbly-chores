/**
 * Item 13 — the "whoa" beat (blueprint §5.5). Timings are a spec, so they are
 * asserted, not eyeballed: 420ms end to end, 12 sparkles from the slot anchor,
 * exactly two sound bites 300ms apart, and a 140ms no-motion variant.
 */
import { describe, expect, test } from 'bun:test'
import {
  WHOA_BEATS,
  WHOA_PARTICLES,
  WHOA_REDUCED_MS,
  WHOA_SOUNDS,
  WHOA_TOTAL_MS,
  whoaAnchor,
  whoaParticles,
  whoaPlan
} from './pet/whoa'

describe('whoa beat timings', () => {
  test('the beat is 420ms and the settle lands on the last millisecond', () => {
    expect(WHOA_TOTAL_MS).toBe(420)
    expect(WHOA_BEATS[WHOA_BEATS.length - 1]).toEqual({ at: 420, kind: 'settle' })
  })

  test('every beat sits inside the window and in order', () => {
    let last = -1
    for (const beat of WHOA_BEATS) {
      expect(beat.at).toBeGreaterThan(last)
      expect(beat.at).toBeLessThanOrEqual(WHOA_TOTAL_MS)
      last = beat.at
    }
  })

  test('the blueprint beats are all present', () => {
    expect(WHOA_BEATS.map((b) => b.kind)).toEqual(['drop', 'sparkles', 'flash', 'giggle', 'chip', 'chime', 'settle'])
  })

  test('exactly two bites, 300ms apart — coin then approve', () => {
    expect(WHOA_SOUNDS.length).toBe(2)
    expect(WHOA_SOUNDS[0]).toEqual({ at: 0, name: 'coin' })
    expect(WHOA_SOUNDS[1]).toEqual({ at: 300, name: 'approve' })
  })
})

describe('whoa plan', () => {
  test('normal motion: 12 particles, drop on, full 420ms', () => {
    const plan = whoaPlan('hat', false)
    expect(plan.totalMs).toBe(420)
    expect(plan.particles).toBe(WHOA_PARTICLES)
    expect(plan.drop).toBe(true)
    expect(plan.beats).toBe(WHOA_BEATS)
  })

  test('reduced motion: 140ms, no particles, no drop, both sounds still play', () => {
    const plan = whoaPlan('hat', true)
    expect(plan.totalMs).toBe(WHOA_REDUCED_MS)
    expect(plan.totalMs).toBeLessThanOrEqual(200)
    expect(plan.particles).toBe(0)
    expect(plan.drop).toBe(false)
    expect(plan.sounds.length).toBe(2)
  })

  test('sparkles come from the slot anchor, never screen centre', () => {
    expect(whoaAnchor('hat')).toEqual({ x: 50, y: 16 })
    expect(whoaAnchor('feet')).toEqual({ x: 50, y: 88 })
    expect(whoaAnchor('held')).toEqual({ x: 74, y: 64 })
    // an unknown slot falls back to the collar rather than throwing
    expect(whoaAnchor('nonsense')).toEqual(whoaAnchor('body'))
    expect(whoaAnchor(null)).toEqual(whoaAnchor('body'))
  })

  test('the anchor always lands inside the creature canvas', () => {
    for (const slot of ['hat', 'eyewear', 'face', 'body', 'back', 'held', 'feet', 'aura', 'room']) {
      const a = whoaAnchor(slot)
      expect(a.x).toBeGreaterThanOrEqual(0)
      expect(a.x).toBeLessThanOrEqual(100)
      expect(a.y).toBeGreaterThanOrEqual(0)
      expect(a.y).toBeLessThanOrEqual(100)
    }
  })

  test('particles are deterministic and spread around the anchor', () => {
    const first = whoaParticles(whoaAnchor('hat'))
    const second = whoaParticles(whoaAnchor('hat'))
    expect(first).toEqual(second)
    expect(first.length).toBe(12)
    expect(new Set(first.map((p) => `${p.dx},${p.dy}`)).size).toBe(12)
  })
})
