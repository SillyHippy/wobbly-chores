import { beforeEach, expect, test } from 'bun:test';
import { GestureClassifier, signedAngle, type Gesture } from './engine/input';
let events: Gesture[];
let input: GestureClassifier;
const p = (x = 0, y = 0) => ({ x, y });
beforeEach(() => { events = []; input = new GestureClassifier((event) => events.push(event)); });
const types = () => events.map((event) => event.type);
test('a short stationary click is a tap', () => {
  input.down(1, p(), 0); input.up(1, p(), 100); expect(types()).toEqual(['tap']);
});
test('small hand movement still permits a tap', () => {
  input.down(1, p(), 0); input.move(1, p(3, 2), 50); input.up(1, p(3, 2), 200); expect(types()).toEqual(['tap']);
});
test('a tap at the 250ms boundary is valid', () => {
  input.down(1, p(), 0); input.up(1, p(), 250); expect(types()).toEqual(['tap']);
});
test('a 300ms release is neither a tap nor a long press', () => {
  input.down(1, p(), 0); input.up(1, p(), 300); expect(events).toHaveLength(0);
});
test('long press fires once at 450ms', () => {
  input.down(1, p(), 0); input.advance(449); expect(events).toHaveLength(0);
  input.advance(450); input.advance(1000); input.up(1, p(), 1100); expect(types()).toEqual(['long-press']);
});
test('release can recognize a long press even if the timer was delayed', () => {
  input.down(1, p(), 0); input.up(1, p(), 500); expect(types()).toEqual(['long-press']);
});
test('a drag suppresses tap and long press', () => {
  input.down(1, p(), 0); input.move(1, p(20), 50); input.advance(500); input.up(1, p(20), 600);
  expect(types()).toEqual(['drag-start', 'drag', 'drag-end']);
});
test('a long press can transition into a held drag', () => {
  input.down(1, p(), 0); input.advance(450); input.move(1, p(20), 600); input.up(1, p(20), 700);
  expect(types()).toEqual(['long-press', 'drag-start', 'drag', 'drag-end']);
});
test('three direction changes in one second recognize rubbing', () => {
  input.down(1, p(), 0);
  [20, -20, 20, -20].forEach((x, i) => input.move(1, p(x), 100 + i * 100));
  expect(types().filter((type) => type === 'rub')).toHaveLength(1);
});
test('slow direction changes are not a rub', () => {
  input.down(1, p(), 0);
  [20, -20, 20, -20].forEach((x, i) => input.move(1, p(x), 100 + i * 1200));
  expect(types()).not.toContain('rub');
});
test('subpixel jitter does not count as rubbing', () => {
  input.down(1, p(), 0); input.move(1, p(20), 100);
  [20.1, 19.9, 20.1, 19.9].forEach((x, i) => input.move(1, p(x), 150 + i * 30));
  expect(types()).not.toContain('rub');
});
test('two pointers measure relative pinch and angle', () => {
  input.down(1, p(), 0); input.down(2, p(10), 10); input.move(2, p(20), 100);
  const pinch = events.find((event) => event.type === 'pinch');
  expect(pinch?.type === 'pinch' && pinch.scale).toBe(2);
  input.move(2, p(0, 20), 200);
  const rotate = events.filter((event) => event.type === 'rotate').at(-1);
  expect(rotate?.type === 'rotate' && rotate.radians).toBeCloseTo(Math.PI / 2);
});
test('a second finger suppresses accidental taps and long presses', () => {
  input.down(1, p(), 0); input.down(2, p(10), 100); input.advance(800);
  input.up(2, p(10), 900); input.up(1, p(), 1000); expect(events).toHaveLength(0);
});
test('remaining finger after pinch does not become a new drag', () => {
  input.down(1, p(), 0); input.down(2, p(10), 10); input.up(2, p(10), 100);
  input.move(1, p(50), 150); input.up(1, p(50), 200); expect(events).toHaveLength(0);
});
test('cancel clears pending actions and allows the next tap', () => {
  input.down(1, p(), 0); input.cancel(1); input.advance(800); input.up(1, p(), 900);
  input.down(2, p(), 1000); input.up(2, p(), 1100); expect(types()).toEqual(['tap']);
});
test('angle deltas wrap at the -pi/pi boundary', () => {
  expect(signedAngle(Math.PI * 2 - .1)).toBeCloseTo(-.1);
});
