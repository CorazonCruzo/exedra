import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality, phonePixelRatio, pixelRatio, preferLite } from '../src/quality.js';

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
    assert.ok(ratios[0] ** 2 * pixels <= 2700001);
    assert.ok(ratios[2] ** 2 * pixels <= 1150001);
    assert.equal(pixelRatio('fine', 2, pixels, native), native);
    assert.equal(pixelRatio('eco', 2, pixels, native), pixelRatio('eco', 0, pixels, native));
  }
  assert.equal(pixelRatio('auto', 0, retina, 2), 1.5);
  assert.equal(pixelRatio('auto', 0, retina, 2, false, 1), 1);
  assert.equal(pixelRatio('auto', 2, retina, 2, true), 2);
});

test('phone defaults to 3D with a lightweight fallback and explicit override', () => {
  const mobile = { deviceMemory: 4, hardwareConcurrency: 8 };
  assert.equal(preferLite(null, true, mobile), false);
  assert.equal(preferLite(null, true, {}), false);
  assert.equal(preferLite(null, false, mobile), true);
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
