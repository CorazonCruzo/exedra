// Desktop memory and thread counts can be rounded or masked. A single low
// estimate should not skip the WebGL check and replace the hall with a photo.
export function preferLite(mode, phone, device) {
  if (mode === 'full') return false;
  if (mode === 'lite') return true;
  if (device.connection?.saveData) return true;
  const lowMemory = device.deviceMemory > 0 && device.deviceMemory <= 2;
  const fewThreads = device.hardwareConcurrency > 0 && device.hardwareConcurrency <= 2;
  return phone ? lowMemory || fewThreads : lowMemory && fewThreads;
}

// Measure only consecutive, actively rendered frames. Slow down quickly, but
// require sustained headroom before paying for another buffer resize.
export class AdaptiveQuality {
  constructor() { this.reset(); }
  reset() {
    this.measuredLevel = 0;
    this.turnLevel = null;
    this.pause();
  }
  // Keep one resolution throughout a turn. Measure the live frames, but
  // don't evaluate the next detail level until it has actually been drawn.
  setTurning(active) {
    this.turnLevel = active ? this.level : null;
  }
  get level() { return this.turnLevel ?? this.measuredLevel; }
  pause() {
    this.previous = null;
    this.elapsed = this.frames = this.fast = 0;
  }
  sample(time, budget = 60) {
    if (this.level !== this.measuredLevel) return;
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
    // A deliberately paced 30 fps stream can never average less than 26 ms.
    const interval = budget > 0 ? 1000 / budget : 0;
    this.fast = mean < Math.max(26, interval + 2) ? this.fast + this.elapsed : 0;
    this.elapsed = this.frames = 0;
    if (mean > Math.max(36, interval + 4) && this.level < 2) this.measuredLevel++;
    else if (this.fast >= 7000 && this.level > 0) this.measuredLevel--;
    else return;
    this.pause();
  }
}

// The typewriter and room share a buffer. PDF reading has a separate budget.
// Never change the source page, print/export resolution or the saved setting.
export function pixelRatio(mode, level, pixels, native, reading, override, steady = false) {
  if (mode === 'fine') return native;
  const cap = budget => Math.sqrt(budget / Math.max(1, pixels));
  if (reading) return Math.min(native, cap(mode === 'eco' ? 2100000 : 4100000));
  if (mode === 'eco') return Math.min(native, 1, cap(1400000));
  // Desktop Auto starts sharp. Slow navigation must not leave a low-resolution
  // canvas behind at the desk. Bound very large displays to one UHD frame.
  const normal = Math.min(native, override > 0 ? override : cap(3840 * 2160));
  if (steady) return normal;
  if (level === 1) return Math.min(normal * .86, cap(1750000));
  if (level === 2) return Math.min(normal * .74, cap(1150000));
  return normal;
}

// The old wide-angle cache is useful only if live turns actually miss frames.
// A low CPU count on its own says little about the GPU or the display.
export function cacheTurn(mode, level, writing) {
  return mode === 'eco' || (mode === 'auto' && level > 0 && !writing);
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
    if (!fps) { this.fps = 0; return true; }
    const step = 1000 / fps;
    if (fps === this.fps && now < this.next - 1) return false;
    this.next = fps === this.fps && now - this.next < step ? this.next + step : now + step;
    this.fps = fps;
    return true;
  }
}

export function frameBudget(mode, writing, modest, turning = false, level = 0, flipping = false) {
  // Live desktop turns and active page turns follow display refresh so 60/75/90/120/144 Hz panels
  // never stutter on a fixed 60 fps pacer boundary. Keep the old limits on cached turns and Eco.
  if (turning) {
    if (!cacheTurn(mode, level, writing)) return 0;
    return mode === 'eco' ? 30 : 60;
  }
  if (flipping && mode !== 'eco' && (!modest || level === 0)) return 0;
  if (mode === 'fine') return 90;
  if (mode === 'eco') return 24;
  // The carriage and keys move at 60 fps while a strong desktop keeps up.
  // Once Auto has lowered the detail, writing goes back to an even 30.
  return modest || writing && level > 0 ? 30 : 60;
}
