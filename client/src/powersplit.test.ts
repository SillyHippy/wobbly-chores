// Admin power split client checks (P3, red-team B3): owner-only controls are not offered to a
// co-admin, fulfilment always sends its own step-up token, and the prize editor has a delete control.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(import.meta.dir, p), 'utf8');

describe('co-admin does not see owner-only controls', () => {
  const prizes = read('screens/admin/PrizesAndNudgesTab.tsx');
  const settings = read('screens/admin/SettingsAndAuditTab.tsx');
  const people = read('screens/admin/PeopleTab.tsx');

  test('grant tab, new prize, edit/pause/delete are gated on the owner role', () => {
    expect(prizes).toContain("const isOwnerRole = role === 'admin';");
    expect(prizes).toContain("...(isOwnerRole ? [{ value: 'grant' as const");
    expect(prizes).toContain("{section === 'grant' && isOwnerRole ? (");
    expect(prizes).toContain('{isOwnerRole ? <Btn variant="ink" icon={<Plus size={16} />}');
    expect(prizes).toContain('data-testid="prizes-owner-only"');
  });

  test('points adjust, economy config and AI config render an owner-only note for the co-admin', () => {
    for (const sec of ['points', 'economy', 'ai']) {
      expect(settings).toContain(`{section === '${sec}' && role !== 'admin' ? (`);
      expect(settings).toContain(`{section === '${sec}' && role === 'admin' ? (`);
    }
  });

  test('people management (invite / lost device / revoke others / cancel invite) is owner-only', () => {
    expect(people).toContain("const canManage = (u: PeopleUser) => !u.isOwner && u.role !== 'admin' && isOwner;");
    expect(people).toContain('data-testid="people-owner-only"');
    expect(people).not.toContain("inv.role === 'member' || isOwner");
  });
});

describe('fulfilment step-up and prize delete', () => {
  const prizes = read('screens/admin/PrizesAndNudgesTab.tsx');
  test('a requested prize gets a decide token AND a separate prize.fulfil token', () => {
    const block = prizes.slice(prizes.indexOf('const markFulfilled'), prizes.indexOf('const holdRedemption'));
    expect(block).toContain("action: 'prize.fulfil'");
    expect(block).toContain('{ stepUp: fulfilToken }');
  });
  test('prize editor has a Delete prize control wired to removePrize (step-up prize.delete)', () => {
    expect(prizes).toContain('data-testid="prize-delete"');
    expect(prizes).toContain('onDelete={(id) => {');
    const remove = prizes.slice(prizes.indexOf('const removePrize'), prizes.indexOf('const outstanding'));
    expect(remove).toContain("action: 'prize.delete'");
  });
});
