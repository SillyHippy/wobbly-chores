/**
 * Item 9 — the FULL band. The meter and the server flag must agree at the boundary:
 * 89 is "Almost full", 90 is "FULL!", and the server's `full` flag is hunger >= 100.
 */
import { describe, expect, test } from 'bun:test'
import { hungerLabel } from './screens/kid/HomeScreen'

describe('hungerLabel bands', () => {
  test('the five bands cut exactly where the blueprint says', () => {
    expect(hungerLabel(0)).toBe('Really hungry')
    expect(hungerLabel(14)).toBe('Really hungry')
    expect(hungerLabel(15)).toBe('Hungry')
    expect(hungerLabel(29)).toBe('Hungry')
    expect(hungerLabel(30)).toBe('A little hungry')
    expect(hungerLabel(49)).toBe('A little hungry')
    expect(hungerLabel(50)).toBe('Happy')
    expect(hungerLabel(69)).toBe('Happy')
    expect(hungerLabel(70)).toBe('Almost full')
    expect(hungerLabel(89)).toBe('Almost full')
    expect(hungerLabel(90)).toBe('FULL!')
    expect(hungerLabel(100)).toBe('FULL!')
  })

  test('a pet at 89 never reads FULL', () => {
    for (let v = 0; v <= 89; v++) expect(hungerLabel(v)).not.toBe('FULL!')
  })
})
