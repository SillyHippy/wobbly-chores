/**
 * Regression: typing a secret code in the admin composer must keep ONE continuous focus on the SAME input node.
 * Root cause was Sheet's focus effect depending on the (inline, new-every-render) onClose prop: every keystroke
 * re-rendered the parent, re-ran the effect, and 40ms later focused the header Close button, dropping the keyboard.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
const g = globalThis as any;
const KEYS = ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'KeyboardEvent', 'InputEvent', 'MouseEvent', 'HTMLInputElement', 'SVGElement', 'MutationObserver', 'CustomEvent'];
const saved: Record<string, PropertyDescriptor | undefined> = {};
function installDom() {
  for (const k of KEYS) {
    saved[k] = Object.getOwnPropertyDescriptor(g, k);
    try { Object.defineProperty(g, k, { value: k === 'window' ? win : k === 'document' ? win.document : (win as any)[k], configurable: true, writable: true }); } catch { /* readonly */ }
  }
}
function restoreDom() {
  for (const k of KEYS) {
    if (saved[k]) Object.defineProperty(g, k, saved[k]!); else delete g[k];
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const setTimeoutReal = win.setTimeout.bind(win);
(win as any).setTimeout = (fn: any, ms?: number) => setTimeoutReal(fn, ms);

let render: any; let h: any; let Sheet: any; let CodeComposerSheet: any; let useState: any;
beforeAll(async () => {
  installDom();
  ({ render, h } = await import('preact'));
  ({ useState } = await import('preact/hooks'));
  ({ Sheet } = await import('./screens/admin/ui'));
  ({ CodeComposerSheet } = await import('./screens/admin/SecretCodesTab'));
});
afterAll(() => { restoreDom(); });

function typeChar(input: HTMLInputElement, ch: string) {
  input.value = input.value + ch;
  input.dispatchEvent(new (win as any).Event('input', { bubbles: true }));
}

describe('secret code entry keeps focus', () => {
  test('generic Sheet with inline onClose: input keeps focus through 6 keystrokes', async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    function Host() {
      const [v, setV] = useState('');
      return h(Sheet, { open: true, onClose: () => setV(''), title: 'T', footer: h('button', {}, 'Go') },
        h('input', { 'data-testid': 'i', value: v, onInput: (e: any) => setV(e.target.value) }));
    }
    render(h(Host, {}), root);
    await sleep(80);
    const input = root.querySelector('[data-testid=i]') as HTMLInputElement;
    input.focus();
    expect(document.activeElement).toBe(input);
    for (const ch of 'CLEAN7') {
      typeChar(input, ch);
      await sleep(90); // longer than the Sheet's 40ms focus timer
      expect(document.activeElement).toBe(input);
      expect(root.querySelector('[data-testid=i]')).toBe(input); // same DOM node, never re-mounted
    }
    expect(input.value).toBe('CLEAN7');
    render(null, root);
  });

  test('real CodeComposerSheet: 6 chars typed, same node focused after every key, no error while typing, no clear on failed submit', async () => {
    const root = document.createElement('div'); document.body.appendChild(root);
    const props = () => ({ open: true, onClose: () => {}, onCreate: async () => null, onPrint: () => {}, pointsPerDollar: 100, rooms: [], roomsFallback: false, roomsError: null, onRetryRooms: () => {} });
    render(h(CodeComposerSheet, props()), root);
    await sleep(80);
    const input = root.querySelector('[data-testid=code-input]') as HTMLInputElement;
    expect(input.getAttribute('inputmode')).toBe('text');
    expect(input.getAttribute('autocapitalize')).toBe('characters');
    expect(input.getAttribute('autocorrect')).toBe('off');
    expect(input.getAttribute('spellcheck')).toBe('false');
    input.focus();
    input.value = '';
    input.dispatchEvent(new (win as any).Event('input', { bubbles: true }));
    await sleep(60);
    for (const ch of 'SPARK9') {
      typeChar(input, ch);
      await sleep(90);
      expect(document.activeElement).toBe(input);
      expect(root.querySelector('[data-testid=code-input]')).toBe(input);
      expect(root.querySelector('.wc-field__error')).toBeNull(); // no per-keystroke errors
    }
    expect(input.value).toBe('SPARK9');
    // helper text with the 6-8 rule is visible
    expect(root.querySelector('.wc-field__hint')?.textContent).toContain('6');
    // failed submit (code too short) keeps the value and shows the error
    input.value = 'AB';
    input.dispatchEvent(new (win as any).Event('input', { bubbles: true }));
    await sleep(60);
    const note = root.querySelector('input[maxlength="90"]') as HTMLInputElement;
    note.value = 'under the couch';
    note.dispatchEvent(new (win as any).Event('input', { bubbles: true }));
    await sleep(60);
    const btn = Array.from(root.querySelectorAll('button')).find((b: any) => /Create/.test(b.textContent)) as HTMLButtonElement;
    btn.click();
    await sleep(90);
    expect(root.querySelector('.wc-field__error')?.textContent).toContain('6');
    expect((root.querySelector('[data-testid=code-input]') as HTMLInputElement).value).toBe('AB'); // never cleared
    render(null, root);
  });
});
