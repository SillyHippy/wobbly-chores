import { describe, expect, test } from 'bun:test';
import { pressFeedback } from './ui/press';

describe('v2 haptic feedback', () => {
  test('a supported tap requests only ten milliseconds', () => {
    let duration = 0;
    expect(pressFeedback({ enabled: true, reducedMotion: false, vibrate: (ms) => { duration = ms; return true; } })).toBe(true);
    expect(duration).toBe(10);
  });
  test('legacy mode never vibrates', () => {
    expect(pressFeedback({ enabled: false, reducedMotion: false, vibrate: () => { throw new Error('should not call'); } })).toBe(false);
  });
  test('reduced motion never vibrates', () => {
    expect(pressFeedback({ enabled: true, reducedMotion: true, vibrate: () => { throw new Error('should not call'); } })).toBe(false);
  });
  test('unsupported devices still work', () => {
    expect(pressFeedback({ enabled: true, reducedMotion: false })).toBe(false);
  });
  test('browser policy rejection does not escape into the click handler', () => {
    expect(pressFeedback({ enabled: true, reducedMotion: false, vibrate: () => { throw new Error('blocked'); } })).toBe(false);
  });
  test('a declined request is not reported as successful', () => {
    expect(pressFeedback({ enabled: true, reducedMotion: false, vibrate: () => false })).toBe(false);
  });
});
