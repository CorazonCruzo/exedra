// Small phone viewports need less fill than a laptop display. Keep a
// WebGL-free entrance on data saver, low-memory or two-core devices.
export function preferLite(mode, phone, device) {
  if (mode === 'full') return false;
  if (mode === 'lite') return true;
  return !!device.connection?.saveData || device.deviceMemory <= (phone ? 2 : 4) ||
    device.hardwareConcurrency <= 2;
}

// Measure only consecutive, actively rendered frames. Slow down quickly, but
// require sustained headroom before paying for another buffer resize.
export class AdaptiveQuality {
  constructor() { this.reset(); }
  reset() {
    this.level = 0;
    this.pause();
  }
  pause() {
    this.previous = null;
    this.elapsed = this.frames = this.fast = 0;
  }
  sample(time) {
    const dt = time - this.previous;
    if (this.previous === null || dt <= 0 || dt > 250) {
      this.pause();
      this.previous = time;
      return;
    }
    this.previous = time;
    this.elapsed += Math.min(dt, 100);
    this.frames++;
    if (this.elapsed < 1400) return;
    const mean = this.elapsed / this.frames;
    this.fast = mean < 26 ? this.fast + this.elapsed : 0;
    this.elapsed = this.frames = 0;
    if (mean > 36 && this.level < 2) this.level++;
    else if (this.fast >= 7000 && this.level > 0) this.level--;
    else return;
    this.pause();
  }
}

// The typewriter and room share a buffer. PDF reading has a separate budget.
// Never change the source page, print/export resolution or the saved setting.
export function pixelRatio(mode, level, pixels, native, reading, override) {
  if (mode === 'fine') return native;
  const cap = budget => Math.sqrt(budget / Math.max(1, pixels));
  if (reading) return Math.min(native, cap(mode === 'eco' ? 2100000 : 4100000));
  if (mode === 'eco') return Math.min(native, 1, cap(1400000));
  const normal = Math.min(native, override > 0 ? override : Math.min(1.5, cap(2700000)));
  if (level === 1) return Math.min(normal * .86, cap(1750000));
  if (level === 2) return Math.min(normal * .74, cap(1150000));
  return normal;
}

// A small, dense screen can afford more samples per letter than a laptop.
// When the keyboard opens, only the visible part of the room is rendered.
// Keep the sheet steady even if a slow frame changes the room's detail level.
export function phonePixelRatio(mode, level, pixels, native, writing) {
  const fit = (ratio, budget) => Math.min(native, ratio, Math.sqrt(budget / Math.max(1, pixels)));
  if (mode === 'fine') return fit(3, 3200000);
  if (mode === 'eco') return writing ? fit(2, 1100000) : fit(1.5, 780000);
  if (writing) return fit(3, 2100000);
  return level === 2 ? fit(1.75, 1050000) : fit(2.25, 1550000);
}

// Budget by elapsed time rather than "every nth refresh", including on 75,
// 90 and 120 Hz displays. Never try to catch up after backgrounding a tab.
export class FramePacer {
  next = 0;
  due(now, fps) {
    if (!fps) return true;
    const step = 1000 / fps;
    if (fps === this.fps && now < this.next - 1) return false;
    this.next = fps === this.fps && now - this.next < step ? this.next + step : now + step;
    this.fps = fps;
    return true;
  }
}

export function frameBudget(mode, writing, modest) {
  if (mode === 'fine') return 90;
  if (mode === 'eco') return 24;
  return writing || modest ? 30 : 60;
}
