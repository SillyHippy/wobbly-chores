/**
 * Joe item 7 on the KID side: the slip decides the code.
 *
 * The old modal had a fixed 8 cells and a keypad with no 0 or 1, so a slip that said "500"
 * could not be typed at all. Now the field is a real text input (any length 1–24, letters or
 * numbers), the keypad carries the full A–Z 0–9 set, nothing is validated per keystroke, focus
 * never leaves the field mid-typing, and a failed redeem keeps what the kid typed.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'InputEvent', 'MouseEvent', 'HTMLInputElement', 'SVGElement', 'MutationObserver', 'CustomEvent', 'Response', 'Headers', 'Request', 'navigator', 'fetch'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
function installDom() {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    const value = k === 'window' ? win
      : k === 'document' ? win.document
      : k === 'navigator' ? (win as any).navigator
      : (win as any)[k];
    if (value !== undefined) {
      try { Object.defineProperty(g, k, { value, configurable: true, writable: true }); } catch { /* readonly */ }
    }
  }
}
function restoreDom() {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!); else delete g[k];
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let render: any; let h: any; let SecretCodeModal: any;
beforeAll(async () => {
  installDom();
  ({ render, h } = await import('preact'));
  ({ SecretCodeModal } = await import('./screens/kid/SecretCodeModal'));
});
afterAll(() => { restoreDom(); });

function typeChar(input: HTMLInputElement, ch: string) {
  input.value = input.value + ch;
  input.dispatchEvent(new (win as any).Event('input', { bubbles: true }));
}

describe('kid secret code entry', () => {
  test('"500" types in one continuous focus; no length rule, no per-keystroke error, survives a failed redeem', async () => {
    /* Every redeem fails with CODE_NOT_FOUND so we can prove the field is never cleared. */
    const calls: any[] = [];
    g.fetch = async (url: string, init: any) => {
      calls.push({ url, body: init?.body ? JSON.parse(init.body) : null });
      return new (win as any).Response(JSON.stringify({ error: { code: 'CODE_NOT_FOUND', message: 'nope' } }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    };

    const root = document.createElement('div');
    document.body.appendChild(root);
    render(h(SecretCodeModal, { open: true, onClose: () => {} }), root);
    await sleep(80);

    const input = root.querySelector('[data-testid=kid-code-input]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.maxLength).toBe(24); // not 8
    expect(input.getAttribute('inputmode')).toBe('text');
    expect(input.getAttribute('autocorrect')).toBe('off');

    input.focus();
    for (const ch of '500') {
      typeChar(input, ch);
      await sleep(60);
      expect(document.activeElement).toBe(input); // keyboard never drops
      expect(root.querySelector('[data-testid=kid-code-input]')).toBe(input); // never re-mounted
    }
    expect(input.value).toBe('500');
    expect(root.querySelector('.kc-code__msg')).toBeNull(); // nothing validated while typing

    const unlock = Array.from(root.querySelectorAll('button')).find((b: any) => /Unlock/.test(b.textContent)) as HTMLButtonElement;
    expect(unlock.disabled).toBe(false); // a 3-character code is enough to try
    unlock.click();
    await sleep(120);

    expect(calls.length).toBe(1);
    expect(calls[0].body?.code).toBe('500'); // sent verbatim, no client-side minimum
    expect(root.querySelector('.kc-code__msg')?.textContent ?? '').toContain("isn't active");
    expect((root.querySelector('[data-testid=kid-code-input]') as HTMLInputElement).value).toBe('500'); // NOT cleared
    render(null, root);
  });

  test('keypad carries 0 and 1 (the keypad could not type a code like "500" before)', async () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    render(h(SecretCodeModal, { open: true, onClose: () => {} }), root);
    await sleep(80);
    const labels = Array.from(root.querySelectorAll('.kc-keypad__key')).map((b: any) => b.getAttribute('aria-label'));
    expect(labels).toContain('0');
    expect(labels).toContain('1');
    expect(labels).toContain('O'); // no "ambiguous alphabet" any more
    expect(root.querySelectorAll('.kc-keypad__key').length).toBeGreaterThanOrEqual(36);
    render(null, root);
  });
});
