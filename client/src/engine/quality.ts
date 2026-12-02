export type Quality = 'low' | 'medium' | 'high';

export class FrameMonitor {
  private elapsed = 0;
  private frames = 0;
  private slowMs = 0;

  reset() { this.elapsed = this.frames = this.slowMs = 0; }

  frame(milliseconds: number, quality: Quality) {
    if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
    this.elapsed += milliseconds;
    this.frames++;
    if (this.elapsed < 1000) return null;
    const fps = this.frames * 1000 / this.elapsed;
    this.slowMs = fps < 30 ? this.slowMs + this.elapsed : 0;
    const downgrade = quality !== 'low' && this.slowMs >= 3000;
    this.elapsed = this.frames = 0;
    return { fps: Math.round(fps), downgrade };
  }
}

export function pixelRatio(deviceRatio: number, quality: Quality) {
  const ratio = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  return Math.min(ratio, quality === 'low' ? 1.25 : 2);
}
