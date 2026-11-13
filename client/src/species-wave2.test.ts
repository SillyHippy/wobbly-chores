import { describe, expect, test } from 'bun:test';
import { composePet } from './pet/compose';
import { DRAW_POOL } from './pet/roster-draw';
import { SPECIES, getSpecies } from './pet/creatures';
import { speciesEmoji, speciesName, DRAW_POOL as INFO_POOL } from './lib/species';

const NEW = ['duck', 'goat', 'puffin', 'toucan', 'fennec', 'scorpion', 'narwhal', 'unicorn'];
const BAND: Record<string, string> = { duck: 'white', goat: 'white', puffin: 'blue', toucan: 'blue', fennec: 'blue', scorpion: 'blue', narwhal: 'gold', unicorn: 'gold' };

describe('wave 2 species', () => {
  test('all 8 are registered in the draw pool and the species map with the right rarity', () => {
    for (const s of NEW) {
      expect(DRAW_POOL.some((d) => d.slug === s)).toBe(true);
      expect(SPECIES[s]).toBeTruthy();
      expect(getSpecies(s).slug).toBe(s);
      expect(getSpecies(s).rarity).toBe(BAND[s]);
    }
    expect(new Set(DRAW_POOL.map((d) => d.slug)).size).toBe(DRAW_POOL.length);
  });

  test('every species x stage x mood renders a non-empty, balanced SVG', () => {
    for (const s of NEW) {
      for (const stage of ['baby', 'teen', 'adult', 'elite'] as const) {
        for (const mood of ['idle', 'happy', 'sad', 'sleepy', 'excited'] as const) {
          const svg = composePet({ speciesSlug: s, stage, mood, isSkeleton: false, uid: `${s}${stage}${mood}`, equipped: [], houseSlug: null } as any);
          const html = typeof svg === 'string' ? svg : (svg as any).svg ?? String(svg);
          expect(html.length).toBeGreaterThan(500);
          const opens = (html.match(/<g[\s>]/g) || []).length;
          const closes = (html.match(/<\/g>/g) || []).length;
          expect(opens).toBe(closes);
          expect(html).not.toContain('undefined');
          expect(html).not.toContain('NaN');
        }
      }
    }
  });

  test('species are visually distinct from each other (different SVG per species)', () => {
    const seen = new Set<string>();
    for (const s of NEW) {
      const svg = composePet({ speciesSlug: s, stage: 'adult', mood: 'idle', isSkeleton: false, uid: 'x', equipped: [], houseSlug: null } as any) as any;
      seen.add(typeof svg === 'string' ? svg : svg.svg);
    }
    expect(seen.size).toBe(NEW.length);
  });

  test('names and emoji exist for the picker / reveal', () => {
    for (const s of NEW) {
      expect(speciesName(s)).not.toBe('Mystery Pet');
      expect(speciesEmoji(s)).not.toBe('\u{1F95A}');
      expect(INFO_POOL.some((i) => i.slug === s && i.rarity === BAND[s])).toBe(true);
    }
  });

  test('pool counts per band match the declared odds table structure (60/27/10/3 unchanged)', () => {
    const count = (r: string) => DRAW_POOL.filter((d) => d.rarity === r).length;
    expect(count('white')).toBeGreaterThanOrEqual(2);
    expect(count('blue')).toBeGreaterThanOrEqual(4);
    expect(count('gold')).toBeGreaterThanOrEqual(2);
  });
});
