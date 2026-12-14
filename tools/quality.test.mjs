import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality, cacheTurn, FramePacer, phonePixelRatio, pixelRatio, preferLite } from '../src/quality.js';

function session() {
  const quality = new AdaptiveQuality();
  let time = 0;
  quality.sample(time);
  function run(frames, dt) {
    for (let i = 0; i < frames; i++) quality.sample(time += dt);
    return quality.level;
  }
  return { quality, run };
}

test('sustained slow frames reduce quality in steps, sustained headroom restores it', () => {
  const { run, quality } = session();
  assert.equal(run(30, 50), 1);
  assert.equal(run(30, 50), 2);
  assert.equal(run(500, 30), 2);
  assert.equal(run(220, 24), 2);
  assert.equal(run(120, 24), 1);
  assert.equal(run(500, 16), 0);
  run(60, 50);
  quality.reset();
  assert.equal(quality.level, 0);
});

test('a hitch, idle frames and interrupted measurements do not trigger a downgrade', () => {
  const { run, quality } = session();
  for (let i = 0; i < 10; i++) {
    run(1, 210);
    run(55, 28);
    run(5, 500);
    run(10, 80);
    quality.pause();
    assert.equal(quality.level, 0);
  }
});

test('pixel budgets cover dense and native displays, preserve manual modes and PDF detail', () => {
  const hd = 1920 * 1080, retina = 1280 * 800;
  for (const [pixels, native] of [[hd, 1], [retina, 2], [4 * hd, 1]]) {
    const ratios = [0, 1, 2].map(level => pixelRatio('auto', level, pixels, native));
    assert.ok(ratios[0] > ratios[1] && ratios[1] > ratios[2]);
    assert.equal(ratios[0], native);
    assert.ok(ratios[1] ** 2 * pixels <= 1750001);
    assert.ok(ratios[2] ** 2 * pixels <= 1150001);
    assert.equal(pixelRatio('fine', 2, pixels, native), native);
    assert.equal(pixelRatio('eco', 2, pixels, native), pixelRatio('eco', 0, pixels, native));
  }
  assert.equal(pixelRatio('auto', 0, retina, 2), 2);
  assert.equal(pixelRatio('auto', 0, retina, 2, false, 1), 1);
  assert.equal(pixelRatio('auto', 2, retina, 2, true), 2);
});

test('desktop Auto restores the full desk immediately after slow motion', () => {
  const pixels = 1728 * 1117;
  const { run, quality } = session();
  assert.equal(run(90, 40), 2);
  const ratio = (steady, mode = 'auto') => pixelRatio(mode, quality.level, pixels, 2, false, 0, steady);
  assert.ok(ratio(false) < 1);
  quality.pause();
  assert.equal(ratio(true), 2);
  assert.equal(ratio(true, 'eco'), ratio(false, 'eco'));
  assert.equal(pixelRatio('auto', 2, pixels, 2, false, 1.25, true), 1.25);
  assert.equal(pixelRatio('auto', 0, 3840 * 2160, 2, false, 0, true), 1);
  assert.equal(pixelRatio('fine', 2, 3840 * 2160, 2, false, 0, true), 2);
});

test('a long slow turn keeps its resolution and only changes one level for the next turn', () => {
  const { run, quality } = session();
  for (let i = 0; i < 120; i++) {
    quality.setTurning(true);
    assert.equal(run(1, 50), 0);
    assert.equal(cacheTurn('auto', quality.level, false), false);
  }
  quality.setTurning(false);
  assert.equal(quality.level, 1);
  quality.setTurning(true);
  assert.equal(cacheTurn('auto', quality.level, false), true);
  quality.reset();
  assert.equal(quality.level, 0);
});

test('recovery also works when writing is deliberately paced at 30 fps', () => {
  for (const hz of [60, 75, 90, 120]) {
    const a = new AdaptiveQuality(), p = new FramePacer();
    for (let i = 0; i < 90; i++) a.sample(i * 40, 30);
    assert.equal(a.level, 2);
    a.pause();
    for (let i = 0; i < hz * 16; i++) {
      const time = 4000 + i * 1000 / hz;
      if (p.due(time, 30)) a.sample(time, 30);
    }
    assert.equal(a.level, 0);
  }
});

test('cache is reserved for slow turns and Economy, never full-quality writing', () => {
  assert.equal(cacheTurn('auto', 0, false), false);
  assert.equal(cacheTurn('auto', 1, false), true);
  assert.equal(cacheTurn('auto', 2, true), false);
  assert.equal(cacheTurn('eco', 0, true), true);
  assert.equal(cacheTurn('fine', 2, false), false);
});

test('desktop tries WebGL even with rounded or incomplete hardware estimates', () => {
  for (const device of [{}, { deviceMemory: 4, hardwareConcurrency: 8 },
    { deviceMemory: 4, hardwareConcurrency: 2 }, { hardwareConcurrency: 2 },
    { deviceMemory: 2 }, { deviceMemory: 0, hardwareConcurrency: 0 }]) {
    assert.equal(preferLite(null, false, device), false);
    assert.equal(preferLite('lite', false, device), true);
  }
  for (const device of [{ deviceMemory: 2, hardwareConcurrency: 2 }, { connection: { saveData: true } }]) {
    assert.equal(preferLite(null, false, device), true);
    assert.equal(preferLite('full', false, device), false);
  }
});

test('phone defaults to 3D with a lightweight fallback and explicit override', () => {
  const mobile = { deviceMemory: 4, hardwareConcurrency: 8 };
  assert.equal(preferLite(null, true, mobile), false);
  assert.equal(preferLite(null, true, {}), false);
  assert.equal(preferLite('lite', true, mobile), true);
  for (const limited of [{ deviceMemory: 2 }, { hardwareConcurrency: 2 }, { connection: { saveData: true } }]) {
    assert.equal(preferLite(null, true, limited), true);
    assert.equal(preferLite('full', true, limited), false);
  }
});

test('phone writing keeps native detail above the keyboard, independently of navigation', () => {
  for (const level of [1, 2]) {
    const writing = pixels => phonePixelRatio('auto', level, pixels, 2.75, true);
    assert.equal(writing(390 * 414), 2.75);
    assert.ok(writing(390 * 790) ** 2 * 390 * 790 <= 2100001);
    assert.equal(phonePixelRatio('auto', level, 390 * 790, 1, true), 1);
  }
  const hall = level => phonePixelRatio('auto', level, 390 * 790, 3, false);
  assert.ok(hall(1) > hall(2) && hall(2) > 1.5);
  for (const writing of [true, false]) {
    const ratio = mode => phonePixelRatio(mode, 2, 390 * 790, 3, writing);
    assert.ok(ratio('eco') < ratio('auto') && ratio('auto') < ratio('fine'));
  }
});
