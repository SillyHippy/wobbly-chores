import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');

describe('Admin > AI Settings (source contract)', () => {
  const tab = read('screens/admin/SettingsAndAuditTab.tsx');
  test('SETUP NEEDED state and one-tap Test connection are wired to the server test endpoint', () => {
    expect(tab).toContain('SETUP NEEDED');
    expect(tab).toContain('data-testid="ai-setup-needed"');
    expect(tab).toContain('data-testid="ai-test-btn"');
    expect(tab).toContain('data-testid="ai-test-result"');
    expect(tab).toContain("api.post<AiTestResult>('/admin/ai/test'");
    expect(tab).toContain('Test connection');
  });
  test('base URL + model + key can all be typed; the model is free text until a list is fetched', () => {
    expect(tab).toMatch(/label="Base URL"/);
    expect(tab).toMatch(/label="API key"/);
    expect(tab).toMatch(/<TextField\s+label="Model"/);
  });
  test('key field is a password input, write-only; read-back is only the last four', () => {
    expect(tab).toMatch(/label="API key"\s+type="password"/);
    expect(tab).toContain('keyLast4');
    const types = read('screens/admin/types.ts');
    expect(types).toContain('keyLast4?: string');
    expect(types).toContain('setupNeeded?: boolean');
  });
  test('the key is not stored in localStorage/console anywhere in the AI section', () => {
    const ai = tab.slice(tab.indexOf('function AiSection'), tab.indexOf('function ChatLogsSection'));
    expect(ai).not.toMatch(/localStorage|sessionStorage|console\./);
  });
});

describe('Kid side: sleeping pet instead of a broken chat (rendered in the 390px browser e2e)', () => {
  test('Home shows "is sleeping" when the server says AI is off and passes enabled to the modal', () => {
    const home = read('screens/kid/HomeScreen.tsx');
    expect(home).toContain('data-testid="talk-btn-sleeping"');
    expect(home).toContain('is sleeping');
    expect(home).toContain('enabled={me.aiEnabled !== false}');
  });
  test('the modal swaps the chat for a sleeping panel and drops the composer when disabled', () => {
    const modal = read('screens/kid/PetChatModal.tsx');
    expect(modal).toContain('My pet is sleeping');
    expect(modal).toContain('data-testid="pet-sleeping"');
    expect(modal).toContain('footer={disabled ? undefined');
  });
});
