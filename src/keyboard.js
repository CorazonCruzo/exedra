// Some Linux input methods omit code, or report the numeric keypad even
// when Num Lock is off. Do not turn a printable layout character into a step.
const arrows = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
export function arrowKey(e) {
  if (arrows.includes(e.key)) return e.key;
  if (arrows.includes('Arrow' + e.key)) return 'Arrow' + e.key;
  if (arrows.includes(e.code)) return e.code;
  if (!e.key || e.key === 'Unidentified') return arrows[e.keyCode - 37];
}

export function isSpace(e) {
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.keyCode === 229) return false;
  if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Space') return true;
  if (e.key === 'Dead' || e.key === 'Process') return false;
  return e.code === 'Space' || ((!e.key || e.key === 'Unidentified') && e.keyCode === 32);
}

// Keep a tap that started and ended between two renders for exactly one step.
export class WalkKeys extends Set {
  pending = new Set();
  released = new Set();
  press(code) {
    this.released.delete(code);
    if (!this.has(code)) this.pending.add(code);
    this.add(code);
  }
  release(code) {
    if (!this.pending.has(code)) this.delete(code);
    else this.released.add(code);
  }
  consumed() {
    this.pending.clear();
    for (const code of this.released) this.delete(code);
    this.released.clear();
  }
  clear() {
    super.clear();
    this.pending.clear();
    this.released.clear();
    this.shift = false;
  }
}

// Iterate by code point, just like the on-screen keyboard. A single
// printable character can occupy two UTF-16 code units.
export function pasteCharacters(text) {
  const normalized = String(text).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\s+$/, '');
  return [...normalized].filter(ch => ch === '\n' || !/[\x00-\x1f\x7f\ud800-\udfff]/u.test(ch));
}
