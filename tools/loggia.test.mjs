// The glazing of the hall and the sky behind it, built without a browser: the
// real modules run on the vendored three.js, and the lines of the bars are read
// back from the finished geometry, where a pane would show a crooked one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), read = name => readFileSync(new URL(name, root), 'utf8');
registerHooks({
  resolve(name, context, next) {
    if (name === 'three') return next(new URL('vendor/three/three.module.js', root).href, context);
    if (name.startsWith('three/addons/')) return next(new URL('vendor/three/addons/' + name.slice(13), root).href, context);
    return next(name, context);
  },
});
// What the module asks of a page: canvases to paint on, a question about motion.
const nothing = () => {}, brush = new Proxy({}, {
  get: (own, key) => own[key] ?? (key === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) })
    : /Gradient$/.test(key) ? () => ({ addColorStop: nothing }) : nothing),
  set: (own, key, value) => { own[key] = value; return true; },
});
const element = () => ({ style: {}, getContext: () => brush, addEventListener: nothing, removeEventListener: nothing });
globalThis.location ??= { search: '' };
globalThis.document ??= { createElement: element, createElementNS: element };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener: nothing });
globalThis.Path2D ??= class {};

const THREE = await import('three');
const { buildLoggia, BAYS, EDGE, PITCH, RISE, SPAN, angleAt } = await import('../src/loggia.js');
const { cloneHooked, forged, skylit } = await import('../src/finishes.js');
const { lightDirection, MOON } = await import('../src/sun.js');

const FRONT = -14.54, BACK = 4.22, TOP = 7, NEAR = 1e-4;
// The hall as it was before the bars were profiled.
const BEFORE = { triangles: 93146, meshes: 49 };
const cloth = () => new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture() });
let paintings = 0;
const renderer = { extensions: { has: () => true }, getRenderTarget: () => null, setRenderTarget: nothing, render: () => { paintings++; } };
const scene = new THREE.Scene();
const loggia = buildLoggia(scene, { front: FRONT, back: BACK, top: TOP, railX: 5.5, fabric: cloth(), walnut: cloth(), vista: 'assets/art/winter.webp', renderer });
const meshes = []; scene.traverse(o => { if (o.isMesh) meshes.push(o); });
const ironwork = meshes.filter(o => 'FORGED' in (o.material.defines ?? {}));

// The bevelled noses of the bars: strips rubbed quite bright from edge to edge.
// Each gives the middle of its two ends, its width and the way it faces.
const noses = ironwork.flatMap(({ geometry }) => {
  const { position: p, normal: n, aForge: f } = geometry.attributes, found = [];
  for (let i = 0; i + 6 <= p.count; i += 3) {
    if (![0, 1, 2, 3, 4, 5].every(k => f.getX(i + k) === 1)) continue;
    const corners = new Map();
    for (let k = 0; k < 6; k++) { const at = new THREE.Vector3().fromBufferAttribute(p, i + k); corners.set(at.toArray().map(v => v.toFixed(5)).join(), at); }
    if (corners.size !== 4) continue;
    // Six points of two triangles, four of them different: a strip. The first two run along the bar or across it.
    const [a, ...rest] = corners.values(), [mate, b, c] = rest.sort((u, v) => u.distanceTo(a) - v.distanceTo(a));
    found.push({ width: a.distanceTo(mate), ends: [a.clone().add(mate).multiplyScalar(.5), b.clone().add(c).multiplyScalar(.5)], face: new THREE.Vector3().fromBufferAttribute(n, i) });
    i += 3;
  }
  return found;
});
const one = list => { const out = []; for (const v of list.sort((a, b) => a - b)) if (!out.length || v - out.at(-1) > .01) out.push(v); return out; };
const wide = (nose, w) => Math.abs(nose.width - w) < 2e-5;
// Back from the nose of a bar to its line on the glass.
const onGlass = (nose, deep, k = 0) => nose.ends[k].clone().addScaledVector(nose.face, -deep);

test('the roof, both lunettes and the high rear windows share one set of lines', () => {
  const lines = Array.from({ length: 11 }, (_, i) => (i - 5) * PITCH);
  assert.ok(Math.abs(3 * PITCH - SPAN * Math.sin(EDGE)) < 1e-12);
  const sky = one(noses.filter(o => wide(o, .22 * .024) && o.ends[0].y > TOP + 1 && Math.abs(o.face.z) < .01).map(o => onGlass(o, .042).x));
  assert.equal(sky.length, 5);
  for (const [z, turn] of [[FRONT, 1], [BACK, -1]]) {
    const bars = noses.filter(o => o.face.z * turn > .99 && o.ends[0].y > TOP - .01 && (wide(o, .22 * .026) || wide(o, .22 * .034)));
    const lunette = one(bars.map(o => o.ends[0].x));
    assert.equal(lunette.length, 11);
    lunette.forEach((x, i) => assert.ok(Math.abs(x - lines[i]) < NEAR, `lunette ${z}: bar ${i}`));
    sky.forEach((x, i) => assert.ok(Math.abs(x - lunette[i + 3]) < NEAR, `the roof and the lunette part at bar ${i - 2}`));
    // They stand in the plane of the pane.
    for (const o of bars) assert.ok(Math.abs(onGlass(o, wide(o, .22 * .026) ? .044 : .052).z - z) < NEAR);
  }
  const rear = one(noses.filter(o => o.face.z < -.99 && o.ends[0].y < TOP - .1 && o.ends[0].z > BACK - .2 && wide(o, .22 * .034)).map(o => o.ends[0].x));
  assert.deepEqual(rear.map(x => Math.round(x / PITCH)), [-5, -3, -1, 1, 3, 5]);
  for (const x of rear) assert.ok(Math.abs(x - Math.round(x / PITCH) * PITCH) < NEAR);
  for (let i = -5; i <= 5; i++) assert.ok(Math.abs(SPAN * Math.sin(angleAt(i)) - i * PITCH) < 1e-12);
});

test('the curbs edge the skylight on the third line', () => {
  const curbs = noses.filter(o => wide(o, .015) && Math.abs(o.face.z) < .01);
  assert.equal(curbs.length % 10, 0); assert.ok(curbs.length >= 10); // five bays, two sides
  for (const o of curbs) for (const k of [0, 1]) {
    // The nose lies a millimetre and a half towards the crown from the line of the curb.
    const side = Math.sign(o.ends[k].x), across = new THREE.Vector3(-side * o.face.y, side * o.face.x, 0), at = onGlass(o, .058, k).addScaledVector(across, .0015);
    assert.ok(Math.abs(Math.abs(at.x) - SPAN * Math.sin(EDGE)) < NEAR, `curb at ${at.x}`);
    assert.ok(Math.abs(at.y - TOP - RISE * Math.cos(EDGE)) < NEAR);
  }
});

test('one ring closes each end of the vault, and nothing hangs beneath it', () => {
  const source = read('src/loggia.js');
  assert.ok(!/\.245\b/.test(source), 'the doubled arch is back');
  assert.match(source, /for\(let i=1;i<bays;i\+\+\)\{\s*const z=far\+bay\*i;\s*add\(ribs,sweepArch\(RIB,/);
  // Between the bars of a lunette no metal reaches deeper than the ring itself.
  const depth = (x, y) => { let a = Math.asin(Math.max(-1, Math.min(1, x / SPAN))); for (let i = 0; i < 6; i++) { const s = Math.sin(a), c = Math.cos(a), k = Math.hypot(s / SPAN, c / RISE); const nx = s / SPAN / k, d = (SPAN * s - x) * nx + (RISE * c - y) * (c / RISE / k); a = Math.asin(Math.max(-1, Math.min(1, (x + d * nx) / SPAN))); } return Math.hypot(SPAN * Math.sin(a) - x, RISE * Math.cos(a) - y); };
  let ring = 0, deepest = 0;
  for (const { geometry: { attributes: { position: p } } } of ironwork) for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) - TOP, z = p.getZ(i);
    if (y < .15 || Math.abs(x) > 6.6 || Math.min(Math.abs(z - FRONT), Math.abs(z - BACK)) > .07) continue;
    if (Math.abs(x / PITCH - Math.round(x / PITCH)) * PITCH < .03) continue;
    ring++; deepest = Math.max(deepest, depth(x, y));
  }
  assert.ok(ring > 500);
  assert.ok(deepest > .0715 && deepest < .0725, `the ring is ${deepest} m deep`);
  // The bars end two to three millimetres inside its rebate, cut to the slope.
  const ends = noses.filter(o => Math.abs(o.face.z) > .99 && o.ends[0].y > TOP - .01 && (wide(o, .22 * .026) || wide(o, .22 * .034))).map(o => o.ends.reduce((a, b) => a.y > b.y ? a : b));
  const tops = new Map(); for (const e of ends) { const key = `${Math.round(e.x / PITCH)} ${e.z > 0}`; if (!(tops.get(key)?.y > e.y)) tops.set(key, e); }
  assert.equal(tops.size, 22);
  for (const { x, y } of tops.values()) { const at = depth(x, y - TOP); assert.ok(at > .0625 && at < .0655, `the bar at ${x} ends ${at} m under the vault`); }
});

test('eight cast bosses cover the crossings of the ribs with the curbs', () => {
  // The button in the middle of a boss stands highest of all, 84 mm off the glass.
  const crown = new Set(), bay = (BACK - FRONT) / 5;
  for (const { geometry: { attributes: { position: p, normal: n, aForge: f } } } of ironwork) for (let i = 0; i < p.count; i++) {
    if (f.getX(i) !== 1 || p.getY(i) < TOP + 2) continue;
    const v = new THREE.Vector3().fromBufferAttribute(p, i), side = Math.sign(v.x), glass = new THREE.Vector3(side * SPAN * Math.sin(EDGE), TOP + RISE * Math.cos(EDGE), 0);
    const face = new THREE.Vector3().fromBufferAttribute(n, i), over = v.clone().setZ(0).sub(glass);
    const rib = Math.round((v.z - FRONT) / bay);
    if (Math.abs(v.z - FRONT - bay * rib) < 1e-5 && over.distanceTo(face.multiplyScalar(.084)) < 1e-4) crown.add(`${side} ${rib}`);
  }
  assert.deepEqual([...crown].sort(), [-1, 1].flatMap(s => [1, 2, 3, 4].map(i => `${s} ${i}`)).sort());
});

test('the mullions and rails stand where the panes of vista.js expect them', () => {
  const south = noses.filter(o => o.face.z > .99 && o.ends[0].y < TOP - .2 && o.ends[0].z < FRONT + .2 && wide(o, .22 * .024));
  const upright = o => Math.abs(o.ends[0].x - o.ends[1].x) < 1e-5;
  const mullions = one(south.filter(upright).map(o => o.ends[0].x)), want = BAYS.flatMap(([x, r]) => [x - r / 3, x + r / 3]).sort((a, b) => a - b);
  assert.equal(mullions.length, 6);
  mullions.forEach((x, i) => assert.ok(Math.abs(x - want[i]) < NEAR));
  for (const [x, r, h] of BAYS) {
    const rails = one(south.filter(o => !upright(o) && Math.abs((o.ends[0].x + o.ends[1].x) / 2 - x) < r).map(o => o.ends[0].y));
    assert.equal(rails.length, 2);
    [.48, h - .3].forEach((y, i) => assert.ok(Math.abs(rails[i] - y) < NEAR));
  }
  const pane = loggia.outside.glass.fragmentShader, [side, middle] = [BAYS[2], BAYS[1]].map(bay => bay.map(v => v.toFixed(4)));
  for (const line of [`mix(${middle[1]},${side[1]},abs(bay))`, `mix(${middle[2]},${side[2]},abs(bay))`, `bay*${side[0]}`, 'abs(x-r/3.)', 'abs(at.y-.48)', 'abs(at.y-spring+.3)']) assert.ok(pane.includes(line), line);
});

test('every part is sound, and the whole is lighter than it was', () => {
  let triangles = 0;
  for (const { geometry, material } of meshes) {
    const { position, normal, aForge } = geometry.attributes;
    triangles += (geometry.index?.count ?? position.count) / 3;
    for (const a of Object.values(geometry.attributes)) assert.ok(a.array.every(Number.isFinite), 'a hole in the geometry');
    if (normal) for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3);
    // Only the bronze carries its wear, and all of the bronze does.
    assert.equal(Boolean(aForge), 'FORGED' in (material.defines ?? {}));
    if (aForge) { assert.equal(aForge.count, position.count); assert.equal(aForge.itemSize, 2); assert.ok(aForge.array.every(v => v >= 0 && v <= 1)); }
  }
  assert.ok(triangles <= BEFORE.triangles, `${triangles} triangles`);
  assert.ok(meshes.length <= BEFORE.meshes, `${meshes.length} batches`);
  assert.equal(new Set(ironwork.map(o => o.material.customProgramCacheKey())).size, 2); // against the sky and against the wall
  // Fittings that were turned or cast apart come with an even wear.
  assert.ok(ironwork.some(({ geometry: { attributes: { aForge: f } } }) => { for (let i = 0; i < f.count; i++) if (Math.abs(f.getX(i) - .35) < 1e-6 && f.getY(i) === 1) return true; }));
});

test('a face of the ironwork is lit from the side it is seen from', () => {
  const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
  let seen = 0;
  for (const { geometry: { attributes: { position: p, normal } } } of ironwork) for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    n.fromBufferAttribute(normal, i); b.cross(c);
    if (b.length() < 1e-9) continue;
    assert.ok(b.normalize().dot(n) > .5, `triangle ${i / 3} is inside out`); seen++;
  }
  assert.ok(seen > 20000);
});

test('the bronze lands in the shader of three, alone and against the sky', () => {
  const { ShaderLib, MeshStandardMaterial } = THREE, open = { value: 1 };
  const compiled = mat => { const sh = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader }; mat.onBeforeCompile(sh); return sh; };
  const plain = forged(new MeshStandardMaterial()), roof = skylit(forged(new MeshStandardMaterial()), open), sky = skylit(new MeshStandardMaterial(), open);
  for (const mat of [plain, roof, cloneHooked(roof)]) {
    const { vertexShader: v, fragmentShader: f, uniforms } = compiled(mat);
    assert.equal(mat.color.getHexString(), '493b30'); assert.equal(mat.metalness, .72); assert.equal(mat.roughness, .51);
    assert.ok('FORGED' in mat.defines && 'STANDARD' in mat.defines);
    assert.equal(v.split('attribute vec2 aForge;').length, 2);
    assert.ok(v.includes('vForge = aForge;') && f.includes('varying vec2 vForge;') && f.includes('texture2D(patina'));
    assert.ok(uniforms.patina.value.isDataTexture);
    assert.ok(f.indexOf('#include <metalnessmap_fragment>') < f.indexOf('float rubbed') && f.indexOf('float rubbed') < f.indexOf('#include <lights_fragment_begin>'));
  }
  const over = compiled(roof), bare = compiled(sky);
  for (const sh of [over, bare]) { assert.equal(sh.uniforms.roofSky, open); assert.equal(sh.fragmentShader.split('uniform float roofSky;').length, 2); assert.equal(sh.fragmentShader.split('#include <opaque_fragment>').length, 2); }
  // The gleam of the sky asks for the wear only where there is some.
  assert.ok(over.fragmentShader.includes('#ifdef FORGED') && !bare.fragmentShader.includes('varying vec2 vForge'));
  assert.ok(!('FORGED' in (sky.defines ?? {})));
  assert.notEqual(plain.customProgramCacheKey(), roof.customProgramCacheKey());
  // Red and green of the patina belong to brass and wax; the skin of the casting fills the blue.
  const { data, width } = compiled(plain).uniforms.patina.value.image; let low = 255, high = 0;
  for (let i = 2; i < data.length; i += 4) { low = Math.min(low, data[i]); high = Math.max(high, data[i]); }
  assert.equal(width, 128); assert.ok(high - low > 120);
});

test('the sky knows where the sun is and is painted again only when it must be', () => {
  const { uniforms: view, paintSky } = loggia.outside, { value: seconds } = view.seconds;
  const light = elev => lightDirection({ elev, dir: new THREE.Vector3(.4, Math.sin(elev * Math.PI / 180), -.8) });
  const paint = () => { const n = paintings; paintSky(renderer, null); return paintings - n; };
  loggia.aim(light(20)); loggia.lighting(1, 1, 0, 0, { elev: 20, dawn: .2 });
  assert.ok(view.sunDir.value.distanceTo(light(20)) < 1e-9); assert.equal(view.sunElev.value, 20);
  assert.equal(paint(), 1); assert.equal(paint(), 0);
  // The sun turns by more than half a degree.
  loggia.aim(light(22)); assert.equal(paint(), 1); assert.equal(paint(), 0);
  // Between two paintings the clouds drift, and each painting starts from rest.
  view.seconds.value = seconds + .3; assert.equal(paint(), 0);
  const { x, y } = view.skyDrift.value; assert.ok(x < 0 && y > 0 && Math.hypot(x, y) < .003);
  view.seconds.value = seconds + .5; assert.equal(paint(), 1); assert.equal(view.skyDrift.value.length(), 0);
  // After dark the light comes from the moon that the shader draws.
  loggia.aim(light(-20)); loggia.lighting(0, 1, 0, 1, { elev: -20, dawn: .2 });
  assert.ok(view.sunDir.value.distanceTo(MOON) < 1e-6); assert.equal(view.sunElev.value, -20);
  assert.ok(loggia.outside.skyGlass.fragmentShader.includes('luna=normalize(vec3(.213,.77,-.71))'));
  assert.deepEqual(view.climate.value.toArray(), [1, 0, 0]);
});

test('window columns have smooth analytical front normals and walnut highlight filtering', () => {
  const walnutMeshes = meshes.filter(o => o.material.customProgramCacheKey?.().includes('gloss-loggia'));
  assert.ok(walnutMeshes.length >= 4, 'loggia walnut batches carry gloss-loggia');
  // Preserve #include <roughnessmap_fragment> so finishWalnut can still hook it later in room.js.
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  walnutMeshes[0].material.onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes('#include <roughnessmap_fragment>'), 'finishWalnut roughness hook preserved');
  // Raycast tightly either side of center on the front (+z) face of the inner right column at y = 2 m: zero vertex-normal seam kink.
  const ray = new THREE.Raycaster(), hits = [];
  for (const dx of [-.0001, .0001]) {
    ray.set(new THREE.Vector3(2.38 + dx, 2.0, FRONT + 2.0), new THREE.Vector3(0, 0, -1));
    const res = ray.intersectObjects(walnutMeshes, false);
    assert.ok(res.length > 0, `hit column at dx=${dx}`);
    hits.push(res[0].normal.clone().normalize());
  }
  const deg = Math.acos(Math.min(1, Math.max(-1, hits[0].dot(hits[1])))) * 180 / Math.PI;
  assert.ok(deg < 0.5, `front vertex normal kink was ${deg.toFixed(4)} deg`);
});

test('vault ceiling coffers have real 3D sculptural depth and vertex-color occlusion', () => {
  const plasterMeshes = meshes.filter(o => 'SUNLESS' in (o.material.defines ?? {}));
  assert.equal(plasterMeshes.length, 5, 'five bay meshes');
  let minDepth = Infinity, maxDepth = -Infinity;
  for (const { geometry, material } of plasterMeshes) {
    assert.equal(material.vertexColors, true);
    assert.equal(material.roughnessMap, null);
    assert.ok(geometry.attributes.color, 'coffer AO vertex colors');
    const p = geometry.attributes.position, n = geometry.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) - TOP;
      // Signed outward offset from the base vault ellipse (SPAN=7, RISE=3.1)
      let a = Math.asin(Math.max(-1, Math.min(1, x / SPAN)));
      for (let k = 0; k < 6; k++) {
        const sx = Math.sin(a) / SPAN, cy = Math.cos(a) / RISE, l = Math.hypot(sx, cy);
        const nx = sx / l, ny = cy / l, d = (x - SPAN * Math.sin(a)) * nx + (y - RISE * Math.cos(a)) * ny;
        a = Math.asin(Math.max(-1, Math.min(1, (x - d * nx) / SPAN)));
      }
      const sx = Math.sin(a) / SPAN, cy = Math.cos(a) / RISE, l = Math.hypot(sx, cy);
      const d = (x - SPAN * Math.sin(a)) * (sx / l) + (y - RISE * Math.cos(a)) * (cy / l);
      minDepth = Math.min(minDepth, d); maxDepth = Math.max(maxDepth, d);
      // Every plaster normal points inward (against outward ellipse normal)
      assert.ok(n.getX(i) * (sx / l) + n.getY(i) * (cy / l) < -0.1, 'coffer normal points inward');
    }
  }
  const spanMM = (maxDepth - minDepth) * 1000;
  assert.ok(spanMM > 110 && spanMM < 125, `coffer 3D depth ${spanMM.toFixed(1)} mm`);
  // Verify Phase 12 directional vault shader hooks, rosette attributes and walnut arch casings.
  const mat = plasterMeshes[0].material;
  assert.ok(mat.customProgramCacheKey().includes('vault-plaster'), 'vault-plaster shader hook');
  for (const { geometry } of plasterMeshes) {
    assert.ok(geometry.attributes.aBayUV && geometry.attributes.aVault, 'vault transfer & rosette attributes');
  }
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  mat.onBeforeCompile(sh);
  assert.ok(sh.vertexShader.includes('vLEast') && sh.fragmentShader.includes('uTransfer') && sh.fragmentShader.includes('uRosette'));
});
