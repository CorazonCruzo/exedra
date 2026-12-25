// A page on its way across the gutter, in the book and in the folder: it never
// enters the pages below it, and becomes one of them without a step. Needs no
// browser: the real classes run on the vendored three.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
registerHooks({
  resolve(name, context, next) {
    if (name === 'three') return next(new URL('vendor/three/three.module.js', root).href, context);
    if (name.startsWith('three/addons/')) return next(new URL('vendor/three/addons/' + name.slice(13), root).href, context);
    return next(name, context);
  },
});
globalThis.location ??= { search: '' };
// Nothing is drawn here, but the paper of the folder prepares its stamps on load.
class Canvas {
  constructor(width = 1, height = 1) { Object.assign(this, { width, height, style: {} }); }
  getContext() {
    const pixels = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
    return new Proxy({ canvas: this, getImageData: pixels, createImageData: (w, h) => pixels(0, 0, w, h) }, {
      get: (own, key) => key in own ? own[key] : () => new Proxy(() => {}, { get: () => () => 0 }), set: () => true,
    });
  }
}
globalThis.OffscreenCanvas ??= Canvas;
globalThis.document ??= { createElement: () => new Canvas(), documentElement: {}, addEventListener() {}, querySelectorAll: () => [] };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const THREE = await import('three');
const { Book, BOOK } = await import('../src/book.js');
const { Stroke, lean, LEAN, LEAN_FAST, thinSheet, translucent } = await import('../src/leaf.js');
const { Binder, BINDER, arch } = await import('../src/binder.js');
const { Spring, TURN, TURN_FAST, holdSettled, turnStep } = await import('../src/util.js');

const { PI } = Math;
const DUST = 1e-6;   // a micrometre: rounding of the 32-bit vertices
const plain = () => new THREE.MeshStandardMaterial();
function book(pages, { rest = 1, pressed = 0, i = 0, ratio } = {}) {
  const mats = Object.fromEntries(['front', 'back', 'spine', 'endpaper', 'edge'].map(key => [key, plain()]));
  const bk = new Book({ pages, ratio, pose: 'open', flat: !!pressed }, { rest: !!rest, mats });
  bk.go(i, true);
  return bk;
}

// Rows of points of a mesh from head to tail, in the axes of the body.
function rails(mesh, half) {
  const p = mesh.geometry.attributes.position, n = mesh.geometry.attributes.normal, uv = mesh.geometry.attributes.uv, out = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = p.getZ(i).toFixed(5), a = half ? half.w(p.getX(i), p.getY(i)) : [p.getX(i), p.getY(i)];
    const nx = n.getX(i), ny = n.getY(i), N = half ? [nx * half.ex[0] + ny * half.ey[0], nx * half.ex[1] + ny * half.ey[1], n.getZ(i)] : [nx, ny, n.getZ(i)];
    if (!out.has(key)) out.set(key, []);
    out.get(key).push({ x: a[0], y: a[1], N, u: uv.getX(i), v: uv.getY(i) });
  }
  return [...out.values()];
}
// How deep a point is inside a half: its section goes from the hinge along the
// top page and down the slanting fore-edge. Zero outside.
function depth(poly, x, y) {
  let inside = false, best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  if (inside) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], dx = poly[i].x - a.x, dy = poly[i].y - a.y, l = dx * dx + dy * dy;
    const t = l ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - a.x - dx * t, y - a.y - dy * t));
  }
  return inside ? best : 0;
}
const sections = bk => bk.halves.filter(h => h.pageMesh.visible).map(h => {
  const page = rails(h.pageMesh, h)[0], q = h.w(bk.s.Wp, 0), o = h.w(0, 0);
  return { h, page, poly: [{ x: o[0], y: o[1] }, ...page, { x: q[0], y: q[1] }] };
});
// The deepest point of a sheet: vertices, pieces between them and the triangles from row to row.
function sinking(sheet, bodies) {
  let worst = 0;
  const probe = (x, y) => { for (const { poly } of bodies) worst = Math.max(worst, depth(poly, x, y)); };
  sheet.forEach((row, r) => {
    const below = sheet[r + 1];
    for (let k = 0; k < row.length; k++) {
      const a = row[k], b = row[k + 1];
      probe(a.x, a.y);
      // Near the gutter every quarter of a piece, farther out its middle.
      if (b) for (const f of k < 30 ? [.25, .5, .75] : [.5]) probe(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f);
      if (below) probe((a.x + below[k].x) / 2, (a.y + below[k].y) / 2);
      if (below && b) probe((a.x + below[k + 1].x) / 2, (a.y + below[k + 1].y) / 2);
    }
  });
  return worst;
}
test('the measure itself notices a page that is 0.1 mm too low', () => {
  const bk = book(120, { i: 30 }), [left, right] = sections(bk);
  for (const body of [left, right]) {
    const low = body.page.map(p => ({ x: p.x, y: p.y - 1e-4 })), sunk = sinking([low], [body]);
    assert.ok(sunk > 5e-5 && sunk < 1.01e-4, String(sunk));
  }
});

const STEPS = [0, .002, .006, .015, .03, .05, .08, .12, .18, .25, .35, .45, .55, .65, .75, .82, .88, .92, .95, .97, .985, .994, .998, 1];

test('two resting pages meet in the gutter without passing through each other', () => {
  for (const pages of [8, 40, 120, 600]) for (const rest of [0, 1]) for (const pressed of [0, 1]) {
    const bk = book(pages, { rest, pressed });
    for (let f = 1; f < 20; f++) {
      bk.go(Math.round(bk.leaves * f / 20), true);
      const bodies = sections(bk);
      if (bodies.length === 2) for (const k of [0, 1]) {
        const sunk = sinking([bodies[k].page], [bodies[1 - k]]);
        assert.ok(sunk < DUST, `${pages} pages, leaf ${bk.i}, rest ${rest}, pressed ${pressed}: ${(sunk * 1e3).toFixed(3)} mm`);
      }
    }
  }
});

test('the top page lies on its stack, the shoulder at the spine included', () => {
  for (const pages of [8, 120, 900]) for (const rest of [0, 1]) for (const pressed of [0, 1]) for (const f of [.1, .33, .5, .9]) {
    const bk = book(pages, { rest, pressed, i: Math.round(Math.ceil(pages / 2) * f) });
    for (const h of bk.halves) if (h.pageMesh.visible) {
      const page = rails(h.pageMesh, h)[0], q = h.w(bk.s.Wp, 0), o = h.w(0, 0), top = h.f.pts.map(p => h.w(...p)).map(([x, y]) => ({ x, y }));
      const sunk = sinking([page], [{ poly: [{ x: o[0], y: o[1] }, ...top, { x: q[0], y: q[1] }] }]);
      assert.ok(sunk < DUST, `${pages} pages, leaf ${bk.i}: ${(sunk * 1e3).toFixed(3)} mm`);
    }
  }
});

for (const pages of [8, 120, 700]) test(`no point of a turning leaf enters the pages, ${pages} pages`, () => {
  const L = Math.ceil(pages / 2);
  for (const i of new Set([0, 2, L / 3 | 0, L >> 1, L * 2 / 3 | 0, L - 2])) for (const rest of [0, 1]) for (const pressed of [0, 1]) for (const dir of [1, -1]) {
    const bk = book(pages, { rest, pressed, i });
    if (!bk.flip(dir)) { assert.ok(dir < 0 && i === 0); continue; }
    // By itself, and led by a hand at the head and in the middle of the edge.
    for (const corner of [1, 0, -1]) {
      bk.turn.corner = corner;
      for (const p of corner === 1 ? STEPS : STEPS.filter((_, k) => k % 3 === 1)) {
        bk.turnS.v = dir > 0 ? p * PI : (1 - p) * PI;
        bk.bendTurning();
        const sheet = rails(bk.turning.o);
        assert.equal(sheet.length, 9);
        const sunk = sinking(sheet, sections(bk));
        assert.ok(sunk < DUST, `leaf ${i}, dir ${dir}, rest ${rest}, pressed ${pressed}, held ${corner}, p ${p}: ${(sunk * 1e3).toFixed(4)} mm`);
      }
    }
  }
});

test('a leaf that lifts or lands is the page itself: same place, slope and print', () => {
  for (const pages of [8, 120, 700]) for (const rest of [0, 1]) for (const pressed of [0, 1]) for (const dir of [1, -1]) {
    const L = Math.ceil(pages / 2), i = Math.max(2, L / 3 | 0), bk = book(pages, { rest, pressed, i });
    const page = side => { const h = bk.halves[side]; return rails(h.pageMesh, h); };
    // Which face looks up, and which way its print runs, on either side.
    const same = (leaf, rest, left, when) => leaf.forEach((row, r) => {
      const v = r / (leaf.length - 1), line = rest[0];
      for (const a of rest[r ? 1 : 0]) {
        if (r && r < leaf.length - 1) break;
        const near = row.reduce((m, b) => Math.hypot(b.x - a.x, b.y - a.y) < Math.hypot(m.x - a.x, m.y - a.y) ? b : m);
        assert.ok(Math.hypot(near.x - a.x, near.y - a.y) < 2e-6, `${when}: place, ${Math.hypot(near.x - a.x, near.y - a.y) * 1e3} mm`);
        assert.ok(Math.abs((left ? 1 - near.u : near.u) - a.u) < 1e-5, when + ': print');
      }
      for (const b of row) {
        assert.ok(Math.abs(b.v - v) < 1e-6);
        // Between the nodes of the page its normal is interpolated, exactly as the video card does.
        const u = left ? 1 - b.u : b.u, at = line.findIndex((a, j) => j && (u - line[j - 1].u) * (u - a.u) <= 0 && a.u !== line[j - 1].u), k = at < 0 ? line.length - 1 : at, A = line[k - 1], B = line[k];
        const f = (u - A.u) / (B.u - A.u), n = [0, 1].map(j => A.N[j] + (B.N[j] - A.N[j]) * f), l = Math.hypot(...n), up = left ? -1 : 1;
        const cos = up * (b.N[0] * n[0] + b.N[1] * n[1]) / l;
        assert.ok(cos > Math.cos(.012), `${when}: slope, ${Math.acos(Math.min(1, cos))} rad`);
        assert.ok(Math.abs(b.N[2]) < 1e-6);
      }
    });
    const before = page(dir > 0 ? 1 : 0);
    assert.ok(bk.flip(dir));
    same(rails(bk.turning.o), before, dir < 0, 'lift ' + pages);
    bk.turnS.v = dir > 0 ? PI : 0; bk.bendTurning();
    const landed = rails(bk.turning.o), others = [0, 1].map(k => bk.halves[k].h);
    bk.finishTurn();
    same(landed, page(dir > 0 ? 0 : 1), dir > 0, 'land ' + pages);
    assert.ok(Math.abs(bk.halves[dir > 0 ? 1 : 0].h - others[dir > 0 ? 1 : 0]) < 1e-9);
  }
});

test('covers and halves keep still when a leaf is taken and when it lands', () => {
  for (const pages of [8, 40, 120]) for (const rest of [0, 1]) {
    const bk = book(pages, { rest, i: Math.max(1, pages / 6 | 0) }), marks = () => bk.halves.flatMap(h => [...h.w(0, 0), ...h.w(bk.s.Bw, 0)]);
    const apart = (a, b) => Math.max(...a.map((v, k) => Math.abs(v - b[k])));
    const still = marks(); bk.flip(1); assert.ok(apart(still, marks()) < 1e-7);
    bk.turnS.v = PI; bk.bendTurning(); const down = marks(); bk.finishTurn(); assert.ok(apart(down, marks()) < 1e-7);
  }
});

test('the way of every point is monotonous, so following leaves never cross', () => {
  const way = new Stroke();
  for (const wind of [0, .8, 1]) for (const tilt of [LEAN, LEAN_FAST]) for (const held of [1, .3, 0, -1]) for (let u = 0; u <= 1; u += .05) for (const z of [-1, -.5, 0, .5, 1]) {
    let was = 0;
    for (let p = 0; p <= 1.0001; p += .005) {
      const q = way.set(Math.min(1, p), wind).at(Stroke.bend(u), Stroke.arch(u)), v = q + tilt * lean(z, held) * Stroke.give(u, q);
      assert.ok(v >= was - 1e-9 && v <= 1, `wind ${wind} u ${u} z ${z} p ${p}: ${was} → ${v}`);
      was = v;
    }
    assert.ok(Math.abs(was - 1) < 1e-12);
  }
});

test('the paper bends without stretching: under 2 % from row to row', () => {
  const bk = book(300, { i: 60 }); bk.flip(1);
  for (const corner of [1, 0, -1]) for (const p of STEPS) {
    bk.turn.corner = corner; bk.turnS.v = p * PI; bk.bendTurning();
    const sheet = rails(bk.turning.o), dz = .26 / 8;
    for (let r = 1; r < sheet.length; r++) sheet[r].forEach((b, k) => {
      const a = sheet[r - 1][k]; assert.ok(Math.hypot(b.x - a.x, b.y - a.y, dz) / dz < 1.02, `held ${corner} p ${p}`);
    });
  }
});

// The softer sheet leans further, and a wide page carries the lean further out: the worst books there can be.
test('narrow, wide, thin and very thick books: no stretching over 2 %, no page entered', t => {
  let most = 0, deepest = 0;
  for (const ratio of [BOOK.ratioMin, BOOK.ratioMax]) for (const pages of [4, 300, 1300, 6000]) {
    const L = Math.ceil(pages / 2);
    for (const i of new Set([0, L >> 1, L - 2])) for (const dir of [1, -1]) {
      const bk = book(pages, { ratio, i });
      if (!bk.flip(dir)) continue;
      const dz = 2 * Math.abs(bk.turning.o.geometry.attributes.position.getZ(0)) / 8;
      for (const corner of [1, .4, -1]) for (const wind of [0, 1, -1]) for (const p of STEPS.filter((_, k) => k % 2)) {
        bk.turn.corner = corner; bk.turnS.v = (dir > 0 ? p : 1 - p) * PI; bk.turnS.flow = wind ? wind * 1e4 * dir : 0; bk.bendTurning();
        const sheet = rails(bk.turning.o), bodies = sections(bk);
        for (let r = 1; r < sheet.length; r++) sheet[r].forEach((b, k) => { const a = sheet[r - 1][k]; most = Math.max(most, Math.hypot(b.x - a.x, b.y - a.y, dz) / dz - 1); });
        if (wind === 0) deepest = Math.max(deepest, sinking(sheet, bodies));
      }
    }
  }
  t.diagnostic(`stretch ${(most * 100).toFixed(2)} %, depth ${(deepest * 1e6).toFixed(3)} µm`);
  assert.ok(most < .02, String(most)); assert.ok(deepest < DUST, String(deepest));
});

test('the held corner goes first, whichever way the leaf turns', () => {
  const bk = book(300, { i: 60 });
  for (const dir of [1, -1]) for (const corner of [1, -1]) {
    bk.flip(dir); bk.turn.corner = corner; bk.turnS.v = PI / 2; bk.bendTurning();
    const sheet = rails(bk.turning.o), head = sheet[0].at(-1), tail = sheet.at(-1).at(-1);
    assert.ok((tail.x - head.x) * dir * corner < -.01);
    bk.finishTurn(true);
  }
});

test('led by hand, let go either way, in a row and under a held arrow, a leaf stays above the pages', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const bk = book(240, { i: 40 });
  const run = (limit, each) => {
    let frames = 0;
    while (bk.turn || bk.chain) {
      clock += 1000 / 60; bk.update(1 / 60); each?.(frames);
      if (bk.turn && frames % 3 === 0) assert.ok(sinking(rails(bk.turning.o), sections(bk)) < DUST);
      assert.ok(++frames < limit);
    }
    return frames;
  };
  for (const dir of [1, -1]) for (const z of [.12, 0, -.12]) for (const back of [true, false]) {
    const from = bk.i, x0 = dir * .16;
    assert.ok(bk.grab(dir, bk.G[0] + x0, z));
    assert.ok(Math.abs(bk.turn.corner - z / .13) < 1e-9);
    // A jerky hand: over the gutter, off the book and back again.
    run(200, k => {
      if (k > 60) return;
      if (k === 60) { bk.drag(bk.G[0] + x0 * (back ? .7 : -.7)); clock += 200; bk.release(); }
      else bk.drag(bk.G[0] + x0 * Math.cos(k * .13) * 1.2);
    });
    assert.equal(bk.i, back ? from : from + dir);
    if (!back) { bk.flip(-dir); run(120); }
    assert.equal(bk.i, from);
  }
  bk.go(43); run(150); assert.equal(bk.i, 43);
  bk.holdFlip(-1); let held = 0;
  run(400, k => { held++; if (k === 120) bk.endHold(); });
  assert.ok(bk.i <= 36 && held < 160, `leaf ${bk.i} after ${held} frames`);
  for (const h of bk.halves) assert.equal(h.pageMat.userData.shut.x, 0);
});

test('leaves of a riffle stay above both halves', () => {
  for (const [from, to, rest] of [[10, 240, 1], [240, 30, 1], [40, 200, 0]]) {
    const bk = book(500, { rest, i: from }); bk.go(to);
    let flying = 0;
    for (let k = 0; bk.rif && k < 400; k++) {
      bk.update(1 / 60);
      if (k % 4) continue;
      const bodies = sections(bk);
      for (const f of bk.pool) if (f.o.visible && bk.rif) {
        const sheet = rails(f.o); flying++;
        assert.equal(sheet.length, 5);
        assert.ok(sinking(sheet, bodies) < DUST);
      }
    }
    assert.equal(bk.i, to); assert.ok(flying > 20);
  }
});

// The folder: sheets lie loose, so their place is a height and an arch.
function folder(n, i) {
  Binder.prototype.mat = function (k) { return k < 0 || k >= n ? null : (this.fake ??= new Map()).get(k) ?? this.fake.set(k, Object.assign(plain(), { userData: { through: { value: 0 } } })).get(k); };
  Binder.prototype.warm = () => {};
  const mats = Object.fromEntries(['leather', 'cover', 'inside', 'lining'].map(key => [key, plain()])), sheets = Array.from({ length: n }, (_, id) => ({ id, lines: [] }));
  const b = new Binder({ id: 1, name: 'x', pose: 'open', i }, { mats: { ...mats, normal: null }, sheets: () => sheets });
  b.setPose('open', true); return b;
}
// Rails of a sheet in the axes of the folder; the left one lies on the open cover.
function strips(b, mesh) {
  b.group.updateMatrixWorld(true);
  const p = mesh.geometry.attributes.position, back = b.body.matrixWorld.clone().invert().multiply(mesh.matrixWorld), v = new THREE.Vector3(), out = new Map();
  for (let i = 0; i < p.count; i++) {
    const key = p.getZ(i).toFixed(5); v.fromBufferAttribute(p, i).applyMatrix4(back);
    if (!out.has(key)) out.set(key, []);
    out.get(key).push({ x: v.x, y: v.y });
  }
  return [...out.values()];
}
test('a sheet of the folder turns above both stacks and lands exactly on them', () => {
  for (const [n, i] of [[2, 1], [12, 3], [40, 38], [200, 0], [200, 20], [200, 180], [200, 199]]) for (const dir of [1, -1]) {
    const b = folder(n, i), top = side => strips(b, side > 0 ? b.right : b.left)[0], far = (a, c) => Math.max(...a.map((p, k) => Math.hypot(p.x - c[k].x, p.y - c[k].y)));
    const before = (dir > 0 ? b.right : b.left).visible && top(dir);
    if (!b.flip(dir)) continue;
    for (const row of strips(b, b.turning)) assert.ok(far(row, before) < 2e-6, `lift ${n}/${i}: ${far(row, before)}`);
    for (const corner of [1, 0, -1]) for (const p of STEPS) {
      b.turn.corner = corner; b.turnS.v = dir > 0 ? p * PI : (1 - p) * PI; b.bendTurning();
      const through = b.turning.material.userData.through.value;
      assert.ok(p > 0 && p < 1 ? through > 0 && through <= .35 : through < 1e-9);
      for (const side of [1, -1]) {
        const mesh = side > 0 ? b.right : b.left; if (!mesh.visible) continue;
        const line = top(side), foot = [{ x: line[0].x, y: 0 }, ...line, { x: line.at(-1).x, y: 0 }], sunk = sinking(strips(b, b.turning), [{ poly: foot }]);
        assert.ok(sunk < DUST, `${n} sheets, ${i}, dir ${dir}, side ${side}, held ${corner}, p ${p}: ${(sunk * 1e3).toFixed(3)} mm`);
      }
    }
    const landed = strips(b, b.turning); b.finishTurn();
    for (const row of landed) assert.ok(far(row, top(-dir)) < 2e-6, `land ${n}/${i}: ${far(row, top(-dir))}`);
    for (const m of b.fake.values()) assert.equal(m.userData.through.value, 0);
  }
  assert.ok(arch(.01, .006) > 0 && BINDER.sheet > 1e-4);
});

test('an ordinary leaf comes down softly and in good time', () => {
  const way = new Stroke();
  for (const [spring, longest] of [[TURN, 1], [TURN_FAST, .65]]) for (const hz of [60, 120]) {
    const s = new Spring(0, ...spring); s.t = PI; let time = 0, over = 0;
    while (!holdSettled(s, false)) { s.step(1 / hz); time += 1 / hz; over = Math.max(over, s.v - PI); assert.ok(time < 2); }
    assert.ok(time < longest, spring + ': ' + time);
    assert.ok(over < .008);
    // What is left of the way when the page takes over: the height of the edge.
    way.set(Math.min(1, s.v / PI)); let y = 0;
    for (let k = 0; k < 50; k++) { const u = (k + .5) / 50; y += Math.sin(PI * way.at(Stroke.bend(u), Stroke.arch(u))) * .177 / 50; }
    assert.ok(y < .0003, (y * 1e3).toFixed(3) + ' mm');
  }
  // A held arrow keeps its own, quicker rule.
  assert.ok(holdSettled({ t: PI, v: PI - .05, vel: 3 }, true) && !holdSettled({ t: PI, v: PI - .05, vel: 0 }, false));
});

// The height of the free edge above the page it lies on or has left.
const edge = bk => { const row = rails(bk.turning.o)[4], end = row.at(-1), h = bk.halves[end.x > bk.G[0] ? 1 : 0], p = rails(h.pageMesh, h)[0].at(-1); return end.y - p.y; };

test('a leaf leaves the page at once, and at any refresh rate lies down on the next one softly and exactly', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const times = [];
  for (const hz of [60, 90, 120, 144]) for (const dir of [1, -1]) {
    const bk = book(240, { i: 40 }), start = dir > 0 ? 0 : PI;
    const from = bk.halves[dir > 0 ? 1 : 0], page = rails(from.pageMesh, from)[0].at(-1);
    clock += 5000; assert.ok(bk.flip(dir));
    // Taken, it is still the page itself; it only moves already.
    const end = rails(bk.turning.o)[4].at(-1);
    assert.equal(bk.turnS.v, start); assert.equal(bk.turnS.vel * dir, 4.6); assert.ok(Math.hypot(end.x - page.x, end.y - page.y) < 2e-6);
    let was = start, time = 0, peak = 0, last = 0, preEndY = 0;
    while (bk.turn) {
      const { turnS } = bk; clock += 1000 / hz; time += 1 / hz; bk.update(1 / hz);
      const step = (turnS.v - was) * dir, speed = step * hz;
      // No pause at the start, strictly monotonic forward flight, feather-soft cushion into contact.
      assert.ok(step >= 0, `${hz} Hz, ${time}: backward step ${step}`);
      if (bk.turn) {
        peak = Math.max(peak, speed);
        preEndY = edge(bk);
        if (time < .06) assert.ok(speed > 2.5, `${hz} Hz, ${time}: ${speed} rad/s`);
      } else last = step;
      was = turnS.v; assert.ok(time < 1);
    }
    assert.equal(was, dir > 0 ? PI : 0);
    assert.ok(peak > 8, `${hz} Hz peak: ${peak} rad/s`);
    assert.ok(last * hz < 1.5, `${hz} Hz touchdown speed: ${last * hz} rad/s`);
    assert.ok(preEndY < .0004, `${hz} Hz edge before handoff: ${(preEndY * 1e3).toFixed(3)} mm`);
    assert.ok(time > .52 && time < .57, `${hz} Hz: ${time} s`);
    times.push(time);
    assert.equal(bk.i, 40 + dir);
  }
  assert.ok(Math.max(...times) - Math.min(...times) < .02, `refresh spread: ${times}`);
  // Within a 60th of a second the edge is well off the paper.
  const bk = book(240, { i: 40 }); clock += 5000; bk.flip(1); clock += 1000 / 60; bk.update(1 / 60);
  assert.ok(edge(bk) > .01, `${(edge(bk) * 1e3).toFixed(1)} mm`);
});

test('air resistance billows the sheet in motion, exhales when held still, and cushions the landing', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const way = new Stroke();
  // Past the crest, trapped air holds the fore-edge back behind the root; wind deepens the cushion & S-belly.
  const calm = { ...way.set(.75, 0) }, windy = { ...way.set(.75, .7) };
  assert.ok(calm.edge < calm.root - .12 && windy.edge < calm.edge - .03);
  assert.ok(windy.bow > calm.bow * 2);
  // Hand drag builds wind; pausing lets the sail exhale smoothly; release keeps wind continuous and lands softly.
  const bk = book(240, { i: 40 });
  assert.ok(bk.grab(1, bk.G[0] + .16, .08));
  for (let k = 0; k < 10; k++) { clock += 16; bk.drag(bk.G[0] + .16 * Math.cos(.25 + k * .18)); bk.update(.016); }
  const movingWind = bk.turnS.wind;
  assert.ok(movingWind > .3, `expected positive wind while dragging, got ${movingWind}`);
  // Pause hand mid-air: after ~64 ms wind still lingers (not snapped), after ~350 ms it has relaxed softly.
  let peakWind = movingWind;
  for (let k = 0; k < 4; k++) { clock += 16; bk.update(.016); peakWind = Math.max(peakWind, bk.turnS.wind); }
  const lingerWind = bk.turnS.wind;
  assert.ok(lingerWind > .08 && lingerWind < peakWind, `lingering wind: ${lingerWind} vs peak ${peakWind}`);
  for (let k = 0; k < 22; k++) { clock += 16; bk.update(.016); }
  assert.ok(Math.abs(bk.turnS.wind) < .02, `relaxed wind: ${bk.turnS.wind}`);
  // Quick flick release has continuous wind and lands smoothly without overshoot.
  clock += 16; bk.drag(bk.G[0] - .05); bk.update(.016);
  const beforeRelease = bk.turnS.wind;
  bk.release();
  clock += 16; bk.update(.016);
  assert.ok(Math.abs(bk.turnS.wind - beforeRelease) < .5);
  let steps = 0;
  while (bk.turn && steps++ < 100) { clock += 16; bk.update(.016); assert.ok(bk.turnS.v >= -1e-9 && bk.turnS.v <= PI + 1e-9); }
  assert.ok(!bk.turn && bk.i === 41);
  // Folder preserves hover lift into the turn and clears it cleanly when returned.
  const b = folder(10, 4); b.perk(1, .014, true);
  assert.ok(b.grab(1, .08, .05)); assert.ok(b.turn.up > .01);
  for (let k = 0; k < 8; k++) { clock += 16; b.update(.016); }
  b.release(); assert.ok(b.turn.back && b.turn.releaseAt > 0);
  while (b.turn) { clock += 16; b.update(.016); }
  assert.equal(b.i, 4);
});

test('the end of the way neither overshoots nor depends on the pace of the frames', () => {
  for (const [spring, vel, hold] of [[TURN, 2.8, false], [TURN_FAST, 5.2, false], [[2210, 89], 7.5, true]]) for (const dt of [1 / 240, 1 / 144, 1 / 60, 1 / 30, .1]) {
    const s = new Spring(0, ...spring); s.t = PI; s.vel = vel;
    for (let k = 0, was = 0; k < 400 && !s.resting; k++) { turnStep(s, dt, hold); assert.ok(s.v >= was && s.v <= PI + 1e-12, `${spring} ${dt}: ${s.v}`); was = s.v; }
    assert.equal(s.v, PI); assert.equal(s.vel, 0);
  }
});

test('taps in a row turn faster, a single calm one keeps its pace', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const sounds = [], bk = book(240, { i: 40 }); bk.ctx.sound = (name, o) => sounds.push(o.fast);
  const after = ms => { while (ms > 0) { clock += 10; ms -= 10; bk.update(.01); } };
  bk.flip(1); assert.equal(bk.turnS.k, TURN[0]); assert.ok(!bk.rapid);
  after(200); assert.ok(bk.turn && bk.flip(1)); assert.equal(bk.i, 41); assert.ok(bk.rapid);
  assert.equal(bk.turnS.v, 0); assert.equal(bk.turnS.k, TURN_FAST[0]); assert.equal(bk.turnS.vel, 5.2);
  // The leaf has landed, but the next tap still belongs to the same run.
  after(400); assert.ok(!bk.turn && bk.flip(1)); assert.equal(bk.turnS.k, TURN_FAST[0]);
  after(1000); assert.ok(!bk.rapid && bk.flip(-1)); assert.equal(bk.turnS.k, TURN[0]); assert.equal(bk.turnS.vel, -4.6);
  // The other way is refused while a leaf is in the air, and so is a leaf held by the hand.
  assert.equal(bk.flip(1), false); after(1000);
  assert.ok(bk.grab(1, bk.G[0] + .16, 0)); assert.equal(bk.turnS.vel, 0); assert.equal(bk.flip(1), false);
  assert.deepEqual(sounds.slice(0, 4), [false, true, true, false]);
});

// A file of pages that are drawn when the test says so.
function paged(bk) {
  const asked = [];
  bk.source = {
    supersample: true, tones: null,
    render: (n, h, { ss = 1, signal, priority }) => new Promise((done, fail) => {
      const job = { n, h, ss, priority, live: true, draw: () => { job.live = false; done({ width: h * .7, height: h, close() {} }); } };
      signal.addEventListener('abort', () => { job.live = false; fail(Object.assign(new Error(), { name: 'AbortError' })); });
      asked.push(job);
    }),
  };
  bk.fill.src = bk.source;   // no fillers of its own accord
  return asked;
}
const settle = () => new Promise(done => setImmediate(done));

test('a run of leaves asks for small pages, half a blink after it the spread is sharp again', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const bk = book(240, { i: 40 }), asked = paged(bk), wait = ms => { clock += ms; t.mock.timers.tick(ms); };
  const drawAll = async () => { for (const job of asked) if (job.live) job.draw(); await settle(); while (bk.uploads.length) bk.upload(bk.uploads.shift()); };
  bk.setDetail(1700, true); assert.equal(bk.detail, 2048); assert.equal(bk.sampling, 2);
  // Calm reading: the whole neighbourhood in full quality, nothing less.
  assert.ok(asked.length >= 4 && asked.every(j => j.h === 2048 && j.ss === 2)); await drawAll();
  assert.ok(bk.spreadReady); const sharp = bk.imgs.get(80).tex; asked.length = 0;
  bk.flip(1); while (bk.turn) { clock += 10; bk.update(.01); }
  assert.ok(asked.length && asked.every(j => j.h === 2048 && j.ss === 2)); await drawAll(); wait(1000); assert.ok(bk.spreadReady);
  // Quickly: four leaves with 150 ms between them.
  asked.length = 0; const kept = bk.imgs.get(84), was = kept.tex; assert.ok(was);
  bk.flip(1);
  for (let k = 0; k < 4; k++) { for (let m = 0; m < 15; m++) { bk.update(.01); wait(10); } assert.ok(bk.flip(1)); }
  assert.equal(bk.imgs.get(80)?.tex === sharp || !bk.imgs.has(80), true);
  const quick = asked.filter(j => j.h !== 2048); assert.ok(quick.length >= 6 && quick.every(j => j.h === 768 && j.ss === 1));
  assert.ok(asked.slice(asked.indexOf(quick[0])).every(j => j.h === 768), 'a big page was asked for in the middle of the run');
  while (bk.turn) { bk.update(.01); wait(10); }
  await drawAll(); assert.ok(bk.spread().every(n => bk.imgs.get(n).tex)); assert.ok(!bk.spreadReady);
  asked.length = 0; wait(119); assert.equal(asked.length, 0);
  wait(11); assert.ok(!bk.rapid); assert.ok(asked.length >= 2 && asked.every(j => j.h === 2048 && j.ss === 2));
  for (const n of bk.spread()) assert.ok(asked.some(j => j.n === n), 'page ' + n);
  // The small picture stays until the sharp one is there.
  assert.ok(bk.spread().every(n => bk.imgs.get(n).tex)); await drawAll(); assert.ok(bk.spreadReady);
  bk.dispose();
});

test('a leaf taken by hand after a quick run is drawn sharp', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const bk = book(240, { i: 40 }), asked = paged(bk); bk.setDetail(1700, true);
  bk.flip(1); for (let k = 0; k < 10; k++) { clock += 10; bk.update(.01); } bk.flip(1); while (bk.turn) { clock += 10; bk.update(.01); }
  assert.ok(bk.rapid); assert.ok(bk.grab(1, bk.G[0] + .16, 0)); assert.ok(!bk.rapid);
  for (const n of [...bk.spread(), 2 * bk.turn.k + 1, 2 * bk.turn.k + 2]) assert.ok(asked.some(j => j.live && j.n === n && j.h === 2048 && j.ss === 2), 'page ' + n);
  bk.dispose();
});

test('while a leaf is in the air only pages in sight and small ones go to the video card', () => {
  const bk = book(240, { i: 40 }), page = (n, h) => { const e = { n, tex: null, h: 0, q: 0, req: null, t: 0 }; bk.imgs.set(n, e); return { e, h, q: h, bmp: { width: 8, height: 8, close() {} } }; };
  bk.source = { render: () => new Promise(() => {}), tones: null }; bk.fill.src = bk.source;
  bk.flip(1); const near = page(87, 2048), small = page(88, 768), seen = page(83, 2048), fill = { fill: { n: 5, tex: null, ink: .1 }, src: bk.source, bmp: near.bmp };
  const upgrade = page(80, 2048); const prevTex = upgrade.e.tex = { dispose() {} };
  bk.uploads = [fill, near, upgrade, small, seen];
  assert.ok(bk.commit()); assert.ok(seen.e.tex && !small.e.tex);
  assert.ok(bk.commit()); assert.ok(small.e.tex && !near.e.tex);
  // An already-visible page waits to upgrade to 2048px until the flying leaf lands (zero mid-turn texture stall).
  assert.equal(bk.commit(), false); assert.deepEqual(bk.uploads, [fill, near, upgrade]);
  // Down on the page: the visible spread upgrade lands first, then the rest in order.
  bk.turn = null; assert.ok(bk.commit()); assert.ok(upgrade.e.tex !== prevTex && !near.e.tex);
  assert.ok(bk.commit()); assert.ok(fill.fill.tex && !near.e.tex); assert.ok(bk.commit()); assert.ok(near.e.tex); assert.equal(bk.commit(), false);
  bk.dispose();
});

test('under a shadow map a frame old the leaf knows how far it has gone', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  const bk = book(240, { i: 40 }), lag = () => bk.turnMat.userData.lag.value, landed = bk.landings;
  bk.stale(true); assert.equal(lag(), 0);
  bk.holdFlip(1); let was = null, most = 0;
  for (let k = 0; k < 90; k++) {
    clock += 1000 / 60; bk.update(1 / 60); bk.stale(true);
    const now = bk.turn && rails(bk.turning.o)[4], same = was?.turn === bk.turn;
    // No point of the leaf has moved farther than twice the allowance (the edge); most of it, less.
    if (now && same) { const gone = now.map((p, j) => Math.hypot(p.x - was.row[j].x, p.y - was.row[j].y)).sort((a, b) => a - b); most = Math.max(most, lag()); if (lag() < .25) assert.ok(gone[gone.length >> 1] <= lag() + 1e-4, `${gone[gone.length >> 1]} > ${lag()}`); }
    was = now && { turn: bk.turn, row: now };
  }
  assert.ok(most > .02 && most <= .25); assert.ok(bk.landings - landed >= 5);
  bk.stale(false); assert.equal(lag(), 0);
});

test('only a held arrow in the hall rests the shadow maps, every other frame and never when a leaf lands', t => {
  let clock = 1000; t.mock.method(performance, 'now', () => clock);
  // The hall itself needs a browser; this rule of it is taken from the source.
  const room = readFileSync(new URL('src/room.js', root), 'utf8'), rule = room.match(/let shadowRest = false[\s\S]*?\n\}\n/)[0];
  const watch = (bk, { reading = false, drag = null, level = 0, may = true } = {}, frames = 120, each) => {
    const rest = Function('books', 'reading', 'drag', 'shadowDirty', rule + 'return restShadows;')([{ book: bk }], reading, drag, true), log = [];
    for (let k = 0; k < frames; k++) {
      const { landings } = bk; clock += 1000 / 60; bk.update(1 / 60); each?.(k);
      log.push({ skip: rest(may, level), landed: bk.landings !== landings, lag: bk.turnMat.userData.lag.value });
    }
    return log;
  };
  const held = () => { const bk = book(400, { i: 40 }); assert.ok(bk.holdFlip(1)); return bk; };
  const log = watch(held()), rests = log.filter(f => f.skip).length;
  assert.ok(rests > 35 && rests <= 60, `${rests} of 120`); assert.ok(log.filter(f => f.landed).length > 8);
  log.forEach((f, k) => { assert.ok(!(f.skip && (f.landed || log[k - 1]?.skip)), 'frame ' + k); assert.equal(f.lag > 0, f.skip); });
  // Reading, a hand on something, the warm-up frame: exact maps throughout.
  for (const o of [{ reading: true }, { drag: {} }, { may: false }]) assert.ok(watch(held(), o).every(f => !f.skip && f.lag === 0));
  const bk = book(400, { i: 40 }); bk.flip(1); assert.ok(watch(bk).every(f => !f.skip));
  // After the arrow is let go the last leaf comes down, and its landing is drawn exactly.
  const last = held(), end = watch(last, {}, 120, k => { if (k === 40) last.endHold(); }); assert.ok(!last.holding);
  assert.ok(end.slice(end.findLastIndex(f => f.landed)).every(f => !f.skip));
  // A riffle rests them on a device that has already been slowed down, and nowhere else.
  const riffle = level => { const b = book(500, { i: 10 }); b.go(240); return watch(b, { level }, 80); };
  assert.ok(riffle(0).every(f => !f.skip)); assert.ok(riffle(1).every((f, k, all) => !(f.skip && (f.landed || all[k - 1]?.skip))));
});

test('a leaf takes shadows like the page it leaves, and the shader patches land', () => {
  const bk = book(120, { i: 30 }), { ShaderChunk, ShaderLib } = THREE;
  for (const o of [bk.turning.o, bk.inkSeed, ...bk.pool.map(f => f.o), ...bk.halves.map(h => h.pageMesh)]) assert.ok(o.receiveShadow);
  for (const o of [bk.turning.o, ...bk.pool.map(f => f.o)]) assert.ok(o.castShadow);
  const sh = { vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  thinSheet(sh); translucent(sh, '.35');
  for (const word of ['sheetSun( directionalShadowMatrix[ i ]', 'sheetSpot( spotLightMatrix[ i ]', 'vec3 sheetBias(']) assert.equal(sh.vertexShader.split(word).length, 2, word);
  assert.ok(!/shadowWorldNormal \* (directional|spot)LightShadows/.test(sh.vertexShader));
  assert.ok(sh.fragmentShader.startsWith('#define BACKLIT') && sh.fragmentShader.includes('.35 * saturate( dot( - geometryNormal'));
  // The whole page material, with and without the relief of the paper.
  for (const paperNormal of [null, Object.assign(new THREE.Texture(), { repeat: new THREE.Vector2(1.2, 2.9) })]) {
    const mats = Object.fromEntries(['front', 'back', 'spine', 'endpaper', 'edge'].map(key => [key, plain()]));
    const m = new Book({ pages: 20, pose: 'open' }, { mats: { ...mats, paperNormal, squash: { value: new THREE.Vector4(1, 1, 1, 1) } } }).turnMat;
    const page = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    m.onBeforeCompile(page);
    const { fragmentShader: f } = page;
    for (const word of ['uShut.x : uShut.y', 'uSq.z + uSq.w', '1. - vMapUv.x, 1. - vMapUv.y)).rgb * uMul', '.35 * getHemisphereLightIrradiance']) assert.ok(f.includes(word), word);
    assert.equal(f.includes('normalScale * faceDirection') && f.includes('uniform mat3 normalMapTransform') && f.includes('normalMap, grainUv'), !!paperNormal);
    if (paperNormal) assert.equal(f.split('getTangentFrame( - vViewPosition, normal,')[1].match(/\w*[uU]v/)[0], 'grainUv');
    assert.ok(page.uniforms.uShut && page.uniforms.uBack && page.uniforms.uPaper);
  }
  assert.equal(ShaderChunk.shadowmap_vertex.includes('sheetSun'), false);
});

test('slow non-cancellable MuPDF renders never leave visible spreads blank at 2048 or 3072 px', async t => {
  let clock = 1000;
  t.mock.method(performance, 'now', () => clock);
  const makeSlowMu = (msHi, msLo) => {
    let busy = false, queue = [], seq = 0, running = null;
    const pump = () => {
      if (busy || !queue.length) return;
      let bi = 0;
      queue.forEach((q, i) => { const b = queue[bi]; if (q.pri > b.pri || (q.pri === b.pri && q.seq < b.seq)) bi = i; });
      const it = queue.splice(bi, 1)[0];
      it.state = 'run'; busy = true;
      running = { it, end: clock + (it.h > 900 ? msHi : msLo) };
    };
    return {
      supersample: false, tones: null,
      prioritize(n, pri) { for (const q of queue) if (q.n === n && pri > q.pri) q.pri = pri; },
      running(n) { return !!(running && running.it.n === n); },
      tick() {
        if (running && clock >= running.end) {
          const it = running.it; running = null; busy = false;
          if (it.state !== 'done') { it.state = 'done'; it.res({ width: Math.round(it.h * .7), height: it.h, close() {} }); }
          pump();
        }
      },
      render(n, h, { priority = 0, signal } = {}) {
        return new Promise((res, rej) => {
          const it = { n, h, pri: priority, seq: seq++, res, rej, state: 'wait' };
          signal?.addEventListener('abort', () => {
            if (it.state === 'done') return;
            const was = it.state; it.state = 'done';
            rej(Object.assign(new Error('abort'), { name: 'AbortError' }));
            if (was === 'wait') { const idx = queue.indexOf(it); if (idx >= 0) queue.splice(idx, 1); }
          }, { once: true });
          queue.push(it); pump();
        });
      },
    };
  };
  for (const [detail, flipEvery, msHi, msLo, reverseAt] of [[2048, 480, 320, 150, 99], [3072, 750, 420, 160, 4], [3072, 520, 420, 160, 99]]) {
    const bk = book(200, { i: 20 }), src = makeSlowMu(msHi, msLo);
    bk.source = src; bk.fill.src = src;
    bk.noteCost(768, msLo); bk.noteCost(detail, msHi);
    bk.setDetail(detail, true);
    for (let s = 0; s < 5000; s += 16) { clock += 16; src.tick(); await settle(); bk.update(.016); }
    for (let step = 0; step < 8; step++) {
      bk.flip(step >= reverseAt ? -1 : 1);
      for (let s = 0; s < flipEvery; s += 16) {
        clock += 16; src.tick(); await settle(); bk.update(.016);
        for (const n of bk.spread()) if (n > 0) assert.ok(bk.imgs.get(n)?.tex, `detail ${detail}, step ${step}, page ${n} blank`);
      }
    }
    bk.dispose();
  }
});
