import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizePrize } from './lib/api';
import { OUTFITS_BY_SLUG, HOUSES } from './pet/outfits';
import { NEW_OUTFITS } from '../../server/src/marketplace';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');

describe('store batch (client)', () => {
  test('Economy save mints the step-up action the server requires (config.update, never config.change)', () => {
    const src = read('screens/admin/SettingsAndAuditTab.tsx');
    expect(src).toContain("action: 'config.update'");
    expect(src).not.toContain("'config.change'");
  });

  test('the kid store holds no hardcoded cash rate and no client copy of the shelf', () => {
    const src = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(src).not.toContain('100 pts = $1');
    expect(src).not.toContain('REAL_FALLBACK');
    expect(src).not.toContain('DIGITAL_FALLBACK');
    expect(src).toContain('pointsPerDollar');
    expect(read('screens/kid/ClosetAndPetsScreen.tsx')).not.toContain('CATALOG_FALLBACK');
  });

  test('normalizePrize reads the server shape: cashValueCents, owned, category', () => {
    const p = normalizePrize({ id: 'pr_cash_5', slug: 'cash-5', name: '$5', priceSc: 500, cashValueCents: 500, owned: true, category: 'hat' });
    expect(p.cashCents).toBe(500);
    expect(p.owned).toBe(true);
    expect(p.category).toBe('hat');
    expect(normalizePrize({ id: 'x', name: 'y' }).owned).toBe(false);
  });

  test('every sellable new outfit has real art (nothing is sold that renders as nothing)', () => {
    for (const o of NEW_OUTFITS) {
      if (o.hidden || o.consumable) continue;
      const art = o.category === 'house' ? HOUSES[o.svg] : OUTFITS_BY_SLUG[o.svg];
      expect(art).toBeDefined();
      expect(String(art!.svg).length).toBeGreaterThan(50);
    }
    expect(NEW_OUTFITS.filter((o) => o.hidden).map((o) => o.category)).toEqual(['skin', 'skin']);
  });

  test('the admin phone nav fits six tabs and keeps 44px targets under 760px', () => {
    const css = read('screens/admin/admin.css');
    const block = css.slice(css.lastIndexOf('@media (max-width: 759.98px)'));
    expect(block).toContain('grid-auto-flow: column');
    expect(block).toContain('overflow-x: auto');
    expect(block).toContain('safe-area-inset-left');
    expect(block).toContain('.wc-btn--sm { min-height: 44px');
  });

  test('the Home screen renders the reminders card', () => {
    expect(read('screens/kid/HomeScreen.tsx')).toContain('<RemindersCard');
  });
});
