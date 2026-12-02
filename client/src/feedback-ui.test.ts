import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { Window } from 'happy-dom';
import { h, render } from 'preact';
import { SkeletonList } from './ui/SkeletonList';
import { Toast } from './ui/Toast';
import { installPressFeedback } from './ui/press';

const win = new Window({ url: 'http://localhost' });
const keys = ['window', 'document', 'navigator', 'Element', 'HTMLElement', 'MouseEvent'];
const previous = new Map<string, PropertyDescriptor | undefined>();
let root: HTMLDivElement;
beforeAll(() => {
  for (const key of keys) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value: (win as any)[key], configurable: true });
  }
  root = document.createElement('div');
  document.body.append(root);
});
afterEach(() => { render(null, root); root.replaceChildren(); });
afterAll(() => {
  root.remove();
  for (const key of keys) {
    const descriptor = previous.get(key);
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else delete (globalThis as any)[key];
  }
  win.happyDOM.abort();
});

describe('loading and feedback components', () => {
  test('skeletons expose one loading status, not fake content', () => {
    render(h(SkeletonList, { count: 4, label: 'Loading your jobs…', grid: true }), root);
    expect(root.querySelector('[role="status"]')?.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelector('.wc2-skeleton__label')?.textContent).toBe('Loading your jobs…');
    expect(root.querySelectorAll('.wc2-skeleton[aria-hidden="true"]').length).toBe(4);
    expect(root.querySelector('.wc2-skeleton-list--grid')).not.toBeNull();
  });
  test('placeholder count is bounded', () => {
    render(h(SkeletonList, { count: 100 }), root);
    expect(root.querySelectorAll('.wc2-skeleton').length).toBe(12);
  });
  test('notifications retain readable text and can be dismissed', () => {
    let dismissed = '';
    render(h(Toast, { toast: { id: 'saved', message: 'Saved for later', tone: 'info' }, onDismiss: (id) => { dismissed = id; } }), root);
    const button = root.querySelector('button')!;
    expect(button.textContent).toContain('Saved for later');
    expect(button.getAttribute('title')).toBe('Dismiss notification');
    button.click();
    expect(dismissed).toBe('saved');
  });
  test('delegated haptics handle nested targets and clean up on unmount', () => {
    document.documentElement.dataset.ui = 'v2';
    let taps = 0;
    Object.defineProperty(navigator, 'vibrate', { value: () => { taps++; return true; }, configurable: true });
    root.innerHTML = '<button><span>Choose</span></button>';
    const remove = installPressFeedback(document);
    root.querySelector('span')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(taps).toBe(1);
    remove();
    root.querySelector('button')!.click();
    expect(taps).toBe(1);
  });
  test('disabled and aria-disabled controls never vibrate', () => {
    document.documentElement.dataset.ui = 'v2';
    let taps = 0;
    Object.defineProperty(navigator, 'vibrate', { value: () => { taps++; return true; }, configurable: true });
    root.innerHTML = '<button disabled>Wait</button><button aria-disabled="true">Wait</button>';
    const remove = installPressFeedback(document);
    for (const button of root.querySelectorAll('button')) button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    remove();
    expect(taps).toBe(0);
  });
});
