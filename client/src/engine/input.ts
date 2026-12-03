export interface Point { x: number; y: number }
export type Gesture =
  | { type: 'tap' | 'long-press' | 'rub' | 'drag-start' | 'drag-end'; point: Point }
  | { type: 'drag'; point: Point; delta: Point }
  | { type: 'pinch'; point: Point; scale: number }
  | { type: 'rotate'; point: Point; radians: number };
interface Pointer {
  start: Point; last: Point; at: number; moved: boolean; held: boolean; blocked: boolean;
  direction: number; changes: number[]; lastRub: number;
}
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const centre = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const angle = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
export function signedAngle(value: number) { return Math.atan2(Math.sin(value), Math.cos(value)); }

/** Pure deterministic classification: callers supply timestamps, never wall clocks. */
export class GestureClassifier {
  private pointers = new Map<number, Pointer>();
  private pair: { distance: number; angle: number } | null = null;
  constructor(private emit: (gesture: Gesture) => void) {}
  down(id: number, point: Point, now: number) {
    if (this.pointers.has(id)) this.cancel(id);
    this.pointers.set(id, {
      start: point, last: point, at: now, moved: false, held: false, blocked: false,
      direction: 0, changes: [], lastRub: -Infinity
    });
    if (this.pointers.size > 1) {
      for (const pointer of this.pointers.values()) pointer.blocked = true;
      const [a, b] = [...this.pointers.values()];
      this.pair = { distance: Math.max(.01, distance(a.last, b.last)), angle: angle(a.last, b.last) };
    }
  }
  advance(now: number) {
    if (this.pointers.size !== 1) return;
    const pointer = [...this.pointers.values()][0];
    if (!pointer.blocked && !pointer.moved && !pointer.held && distance(pointer.start, pointer.last) < 8 && now - pointer.at >= 450) {
      pointer.held = true;
      this.emit({ type: 'long-press', point: pointer.last });
    }
  }
  move(id: number, point: Point, now: number) {
    const pointer = this.pointers.get(id);
    if (!pointer) return;
    const delta = { x: point.x - pointer.last.x, y: point.y - pointer.last.y };
    pointer.last = point;
    if (this.pointers.size > 1) {
      const [a, b] = [...this.pointers.values()];
      const pair = this.pair!;
      const mid = centre(a.last, b.last);
      this.emit({ type: 'pinch', point: mid, scale: distance(a.last, b.last) / pair.distance });
      this.emit({ type: 'rotate', point: mid, radians: signedAngle(angle(a.last, b.last) - pair.angle) });
      return;
    }
    if (pointer.blocked) return;
    if (!pointer.moved && distance(pointer.start, point) > 8) {
      pointer.moved = true;
      this.emit({ type: 'drag-start', point: pointer.start });
    }
    if (!pointer.moved) return;
    this.emit({ type: 'drag', point, delta });
    const dominant = Math.abs(delta.x) >= Math.abs(delta.y) ? delta.x : delta.y;
    const direction = Math.abs(dominant) >= 2 ? Math.sign(dominant) : 0;
    pointer.changes = pointer.changes.filter((time) => now - time <= 1000);
    if (direction && pointer.direction && direction !== pointer.direction) pointer.changes.push(now);
    if (direction) pointer.direction = direction;
    if (pointer.changes.length >= 3 && now - pointer.lastRub >= 1000) {
      pointer.lastRub = now;
      this.emit({ type: 'rub', point });
    }
  }
  up(id: number, point: Point, now: number) {
    const pointer = this.pointers.get(id);
    if (!pointer) return;
    if (this.pointers.size === 1 && !pointer.blocked) {
      this.advance(now);
      if (pointer.moved) this.emit({ type: 'drag-end', point });
      else if (!pointer.held && now - pointer.at <= 250 && distance(pointer.start, point) < 8) this.emit({ type: 'tap', point });
    }
    this.cancel(id);
  }
  cancel(id?: number) {
    if (id === undefined) this.pointers.clear();
    else this.pointers.delete(id);
    if (this.pointers.size < 2) this.pair = null;
  }
}

/** Pointer capture keeps dragging safe when the finger leaves the canvas. */
export function attachInput(canvas: HTMLCanvasElement, emit: (gesture: Gesture) => void, onRelease: () => void = () => {}) {
  const classifier = new GestureClassifier(emit);
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  const capture = new Set<number>();
  const previousTouchAction = canvas.style.touchAction;
  canvas.style.touchAction = 'none';
  const point = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const clear = (id: number) => { clearTimeout(timers.get(id)); timers.delete(id); };
  const down = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    classifier.down(event.pointerId, point(event), performance.now());
    capture.add(event.pointerId);
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Older browsers may not support capture. */ }
    timers.set(event.pointerId, setTimeout(() => classifier.advance(performance.now()), 455));
  };
  const move = (event: PointerEvent) => { classifier.move(event.pointerId, point(event), performance.now()); };
  const release = (event: PointerEvent, cancel: boolean) => {
    clear(event.pointerId);
    if (cancel) classifier.cancel(event.pointerId);
    else classifier.up(event.pointerId, point(event), performance.now());
    capture.delete(event.pointerId);
    if (canvas.hasPointerCapture?.(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    onRelease();
  };
  const up = (event: PointerEvent) => release(event, false);
  const cancel = (event: PointerEvent) => release(event, true);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', cancel);
  canvas.addEventListener('lostpointercapture', cancel);
  return () => {
    for (const id of timers.keys()) clear(id);
    classifier.cancel();
    for (const id of capture) if (canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerup', up);
    canvas.removeEventListener('pointercancel', cancel);
    canvas.removeEventListener('lostpointercapture', cancel);
    canvas.style.touchAction = previousTouchAction;
  };
}
