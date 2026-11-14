/**
 * UX audit gap 3 — duplicate chore titles. The editor sheet must warn (softly,
 * non-blocking) when a new chore's title matches an active chore, case-insensitively.
 *
 *   cd client && bun test src/chore-dedupe.test.ts
 */
import { describe, expect, test } from 'bun:test'
import { validateChore } from './screens/admin/ChoreManagerTab'
import type { AdminChore } from './screens/admin/types'

function chore(overrides: Partial<AdminChore> = {}): AdminChore {
  return {
    id: '',
    title: '',
    emoji: '🧹',
    roomTag: 'kitchen',
    roomName: 'Kitchen',
    pointsBase: 10,
    deepCleanBonus: 0,
    deepCleanEnabled: false,
    deepCleanTasks: [],
    detailedInstructions: '',
    steps: ['wipe the counter'],
    checklist: ['counter is clean'],
    isDaily: true,
    bigChore: false,
    repeatPolicy: 'daily',
    estimatedMinutes: 10,
    focusHint: null,
    active: true,
    version: 0,
    ...overrides
  };
}

function issueFor(issues: Array<{ severity: string; message: string }>, needle: string) {
  return issues.find((issue) => issue.message.includes(needle));
}

describe('duplicate chore title warning', () => {
  test('same title, different case → soft warning, never an error', () => {
    const existing = [chore({ id: 'ch_1', title: 'Take Out Trash' })];
    const issues = validateChore(chore({ title: 'take out trash' }), existing);

    const dup = issueFor(issues, 'Take Out Trash');
    expect(dup).toBeTruthy();
    expect(dup?.severity).toBe('warning');
    expect(issues.some((issue) => issue.severity === 'error')).toBe(false);
  });

  test('trimmed whitespace still matches', () => {
    const existing = [chore({ id: 'ch_1', title: 'Feed the fish' })];
    const issues = validateChore(chore({ title: '  feed the fish  ' }), existing);
    expect(issueFor(issues, 'Feed the fish')).toBeTruthy();
  });

  test('a unique title gets no duplicate warning', () => {
    const existing = [chore({ id: 'ch_1', title: 'Take out trash' })];
    const issues = validateChore(chore({ title: 'Sweep the porch' }), existing);
    expect(issueFor(issues, 'already exists')).toBeUndefined();
  });

  test('editing the same chore never warns against itself', () => {
    const existing = [chore({ id: 'ch_1', title: 'Take out trash' })];
    const issues = validateChore(chore({ id: 'ch_1', title: 'Take out trash' }), existing);
    expect(issueFor(issues, 'already exists')).toBeUndefined();
  });

  test('the warning names the room so the parent can tell the twins apart', () => {
    const existing = [chore({ id: 'ch_1', title: 'Take out trash', roomTag: 'kitchen' })];
    const issues = validateChore(chore({ title: 'Take out trash', roomName: 'Kitchen' }), existing);
    expect(issueFor(issues, 'Kitchen')).toBeTruthy();
  });
});
