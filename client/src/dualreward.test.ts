// Dual reward client checks (P1): the client never computes eligibility, an internal-only child
// gets no Real-Life tab and no money copy, and the parent People tab has the one-tap mode control.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BANNED_KID_STRINGS, perkLine, rewardModeOf, showsRealLife, storeSubtitle } from './lib/rewardCopy';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');

describe('rewardCopy helpers', () => {
  test('mode parsing defaults to both; only internal hides the Real-Life tab', () => {
    expect(rewardModeOf(undefined)).toBe('both');
    expect(rewardModeOf('cash')).toBe('both');
    expect(rewardModeOf('internal')).toBe('internal');
    expect(showsRealLife({ rewardMode: 'internal' })).toBe(false);
    expect(showsRealLife({ rewardMode: 'both' })).toBe(true);
    expect(showsRealLife({ rewardMode: 'external' })).toBe(true);
  });

  test('internal perk lines never mention money; external ones do', () => {
    for (const t of ['silver', 'gold', 'platinum', 'diamond']) {
      const line = perkLine('internal', t)!;
      expect(line).toBeTruthy();
      expect(line).not.toMatch(/\$|cash|real-life|real life|money/i);
    }
    expect(perkLine('both', 'silver')).toMatch(/real-life/);
    expect(storeSubtitle('internal')).toBe('Your Shop. Everything here is yours to earn.');
  });
});

describe('kid screens render what the server returned', () => {
  test('no client-side eligibility fallbacks (red L1, blue \u00a72.5)', () => {
    const api = read('lib/api.ts');
    expect(api).not.toContain("allowsRealStore ?? tierKey !== 'bronze'");
    expect(api).toContain('allowsRealStore: Boolean(balRaw.allowsRealStore ?? tierRaw.allowsRealStore ?? false)');
    expect(api).toContain('rewardMode: rewardModeOf(');
    const store = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(store).not.toContain("allowsRealStore ?? tierAtLeast(tier, 'silver')");
    expect(store).toContain('const unlocked = balances?.allowsRealStore === true;');
  });

  test('internal-only: the Real-Life tab is not rendered at all (no locked door, no empty shelf)', () => {
    const store = read('screens/kid/StoreAndGachaScreen.tsx');
    expect(store).toContain('const realLife = showsRealLife(balances);');
    expect(store).toContain("...(realLife ? [{ value: 'real' as StoreTab, label: 'Real-Life'");
    expect(store).toContain("{activeTab === 'real' && realLife && <RealTab");
  });

  test('Home tier hint and the starter tour never promise money to an internal-only child', () => {
    const home = read('screens/kid/HomeScreen.tsx');
    expect(home).toContain("perkLine('internal', nextTier)");
    const starter = read('screens/kid/StarterPickerModal.tsx');
    expect(starter).not.toContain('Silver unlocks the real-life shelf');
  });

  test('banned framing strings are absent from every reward surface', () => {
    for (const f of ['screens/kid/StoreAndGachaScreen.tsx', 'screens/kid/HomeScreen.tsx', 'screens/kid/StarterPickerModal.tsx', 'screens/kid/DailyDrawCard.tsx']) {
      const src = read(f).toLowerCase();
      for (const s of BANNED_KID_STRINGS) expect(src.includes(s.toLowerCase()) ? `${f}: ${s}` : '').toBe('');
    }
  });
});

describe('parent People tab: per-child reward mode', () => {
  test('three cards, one tap, owner-only, step-up, PATCH /admin/users/:id/rewards', async () => {
    const people = read('screens/admin/PeopleTab.tsx');
    expect(people).toContain("action: 'people.rewards'");
    expect(people).toContain('`/admin/users/${u.id}/rewards`');
    expect(people).toContain('role="radiogroup"');
    expect(people).toContain('disabled={!isOwner');
    const mod = await import('./screens/admin/PeopleTab');
    expect(mod.REWARD_MODE_CARDS.map((c) => c.mode)).toEqual(['internal', 'both', 'external']);
    expect(mod.rewardSeesLine('internal')).toMatch(/no dollar amounts/);
  });
});
