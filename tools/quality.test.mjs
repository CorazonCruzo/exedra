import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AdaptiveQuality, cacheTurn, frameBudget, FramePacer, phonePixelRatio, pixelRatio, preferLite } from '../src/quality.js';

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

test('writing runs at 60 fps on a strong desktop in Auto, at 30 on modest or slowed ones', () => {
  assert.equal(frameBudget('auto', true, false, false, 0), 60);
  for (const level of [1, 2]) assert.equal(frameBudget('auto', true, false, false, level), 30);
  for (const level of [0, 1, 2]) {
    assert.equal(frameBudget('auto', true, true, false, level), 30);
    assert.equal(frameBudget('eco', true, false, false, level), 24);
    assert.equal(frameBudget('eco', true, true, false, level), 24);
    // Walking, looking around and live page turns follow smooth refresh without pacer judder.
    assert.equal(frameBudget('auto', false, false, false, level), 60);
  }
  assert.equal(frameBudget('auto', false, false, false, 0, true), 0);
  assert.equal(frameBudget('fine', false, false, false, 0, true), 0);
  assert.equal(frameBudget('eco', false, false, false, 0, true), 24);
  // A slow machine lowers the detail first, then settles at an even 30 fps.
  const a = new AdaptiveQuality();
  let time = 0;
  for (let i = 0; i < 60; i++) a.sample(time += 40, frameBudget('auto', true, false, false, a.level));
  assert.ok(a.level > 0);
  assert.equal(frameBudget('auto', true, false, false, a.level), 30);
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

// Адрес с лишней или старой версией (?v=) загрузил бы модуль дважды, пропущенный модуль ждал бы своей очереди.
test('the hall preloads exactly the modules it imports, versions included', () => {
  const root = new URL('../', import.meta.url), read = url => readFileSync(new URL(url.split('?')[0]), 'utf8');
  const { imports } = JSON.parse(read(new URL('index.html', root).href).match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
  const table = Object.entries(imports).map(([from, to]) => [from.startsWith('.') ? new URL(from, root).href : from, new URL(to, root).href]);
  const resolve = (name, base) => {
    const url = name.startsWith('.') ? new URL(name, base).href : name;
    const hit = table.find(([from]) => from === url) ?? table.find(([from]) => from.endsWith('/') && url.startsWith(from));
    return hit ? hit[1] + url.slice(hit[0].length) : url;
  };
  const start = new URL('src/start.js', root).href, source = read(start), needed = new Set();
  (function follow(url) {
    if (needed.has(url)) return;
    needed.add(url);
    for (const [, name] of read(url).matchAll(/^(?:import|export)\s(?:[^;'"]*?\sfrom\s*)?['"]([^'"]+)['"]/gm)) follow(resolve(name, url));
  })(resolve(source.match(/import\('(\.\/room\.js[^']*)'\)/)[1], start));
  // Сам зал, заставку и словарь start.js просит напрямую.
  for (const url of needed) if (/\/src\/(room|loader|i18n)\.js/.test(url)) needed.delete(url);
  const listed = source.match(/const HALL = `([^`]+)`/)[1].split(/\s+/).map(name => resolve(name, start));
  assert.deepEqual([...listed].sort(), [...needed].sort());
  // Лёгкий режим не должен просить three: подсказки ставятся только в ветке зала.
  const [hall, lite] = source.slice(source.indexOf('if (room) {')).split('\n} else {');
  assert.equal(source.match(/preloadHall\(\)/g).length, 2);
  assert.match(hall, /preloadHall\(\);/);
  assert.doesNotMatch(lite, /preloadHall|room\.js|three/);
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
