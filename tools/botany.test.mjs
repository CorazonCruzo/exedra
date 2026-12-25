// The six plants of the hall, built without a browser: the real module runs on
// the vendored three.js, textures and all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
registerHooks({
  resolve(name, context, next) {
    if (name === 'three') return next(new URL('vendor/three/three.module.js', root).href, context);
    if (name.startsWith('three/addons/')) return next(new URL('vendor/three/addons/' + name.slice(13), root).href, context);
    return next(name, context);
  },
});
globalThis.location ??= { search: '' };
const THREE = await import('three');
const { PLANTS, growPlant, inBloom, prepareBotany, setSeason } = await import('../src/botany.js');

const MOST = 56000, names = Object.keys(PLANTS), meshes = plant => { const list = []; plant.traverse(o => { if (o.isMesh) list.push(o); }); return list; };
const triangles = o => (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
const boxOf = o => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o, true); };
const read = name => readFileSync(new URL(name, root), 'utf8');
// The pots, stands and brass of a plant, and how far from the axis some of its meshes reach.
const hard = plant => meshes(plant).filter(o => o.name !== 'green' && o.parent.name !== 'blooms');
const reachOf = list => Math.max(...list.map(o => { const { array } = o.geometry.attributes.position; let far = 0; for (let i = 0; i < array.length; i += 3) far = Math.max(far, Math.hypot(array[i], array[i + 2])); return far; }));
// Where the hall puts them: the table in room.js, with its two names for places.
const PLACES = (() => {
  const room = read('src/room.js'), rail = Number(room.match(/RAIL_Z = (-?[\d.]+)/)[1]), table = room.match(/const GREENERY = (\[[\s\S]*?\n\]);/)[1];
  assert.match(room, /far: RAIL_Z - HALL\.len \+ 1\.5 \}/); const far = rail - Number(room.match(/HALL = \{ w: 14, len: ([\d.]+)/)[1]) + 1.5;
  return Object.fromEntries(Function('SIDE', 'RAIL_Z', `return ${table}`)({ far }, rail).map(([name, x, z, rot = 0]) => [name, { x, z, rot }]));
})();
// Either the splash screen paints the textures bit by bit, or the first plant asks for them: both ways lead to the same sheet.
const painting = prepareBotany();
const plants = Object.fromEntries(names.map(name => [name, growPlant(name, { vista: 'winter' })]));
await painting;

test('six plants of five kinds stand in six different pots', () => {
  assert.deepEqual(names, ['camellia', 'gallery', 'rex', 'nidus', 'fig', 'lounge']);
  assert.equal(new Set(names.map(n => PLANTS[n].vessel)).size, 6);
  assert.equal(new Set(names.map(n => PLANTS[n].species)).size, 5);
  // The sixth is downstairs, planted by the lounge.
  assert.deepEqual(Object.keys(PLACES), names.filter(n => n !== 'lounge'));
});

test('every vertex is a number, every normal a direction, every index a vertex', () => {
  for (const name of names) for (const o of meshes(plants[name])) {
    const { position, normal, uv, color } = o.geometry.attributes, index = o.geometry.index?.array;
    for (const a of [position, normal, uv, color]) { assert.ok(a?.count === position.count, name); assert.ok(a.array.every(Number.isFinite), `${name}: a hole in the geometry`); }
    for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, `${name}: normal ${i}`);
    if (index) assert.ok(index.every(i => i < position.count));
    assert.ok(o.geometry.boundingBox && !o.geometry.boundingBox.isEmpty() && o.geometry.boundingSphere.radius > .01, name);
    // The leaves and all that shares their sheet of textures stay on it.
    if (o.name === 'green' || o.parent.name === 'blooms') assert.ok(uv.array.every(v => v > 0 && v < 1), name);
  }
});

test('each plant has its height, stands on the floor and keeps its place', () => {
  for (const name of names) {
    const { height, keep, reach, vessel } = PLANTS[name], b = boxOf(plants[name]);
    assert.ok(Math.abs(b.max.y / height - 1) < .1, `${name}: ${b.max.y.toFixed(3)} m instead of ${height}`);
    assert.ok(Math.abs(b.min.y) < .002, `${name} stands at ${b.min.y}`);
    assert.ok(b.min.z >= keep[0] - 1e-6 && b.max.z <= keep[1] + 1e-6, `${name}: ${b.min.z.toFixed(3)}…${b.max.z.toFixed(3)}, ${vessel}`);
    if (reach) assert.ok(reachOf(meshes(plants[name])) <= reach + 1e-6, `${name} reaches ${reachOf(meshes(plants[name])).toFixed(3)} m`);
  }
});

test('at the south window the camellia leans to the glass and leaves the walk free', () => {
  const { z } = PLACES.camellia, b = boxOf(plants.camellia), pots = hard(plants.camellia).map(boxOf);
  assert.ok(Math.abs(z + 13.93) < 1e-9);
  assert.ok(b.max.z <= .23, `it reaches ${b.max.z.toFixed(3)} m over the walk`);
  assert.ok(-b.min.z > b.max.z);
  assert.ok(b.min.z + z > -14.54, 'it touches the glass');
  for (const p of pots) assert.ok(p.max.z + z + .06 < -13.59, 'the pot stands in the way');
  // The other window belongs to the spruces outside.
  assert.ok(Object.values(PLACES).every(p => p.z > -10 || p.x > 0));
});

test('to the right of the desk three plants stand in an open arc, clear of the desk, railing, walks, bookcases and each other', () => {
  const { rex, nidus, fig, gallery } = PLACES, pot = name => reachOf(hard(plants[name]));
  const worldBox = name => {
    const p = plants[name], { x, z, rot } = PLACES[name];
    p.position.set(x, 0, z); p.rotation.y = rot;
    const b = boxOf(p);
    p.position.set(0, 0, 0); p.rotation.y = 0; p.updateMatrixWorld(true);
    return b;
  };
  const potBox = name => {
    const p = plants[name], { x, z, rot } = PLACES[name], b = new THREE.Box3();
    p.position.set(x, 0, z); p.rotation.y = rot; p.updateMatrixWorld(true);
    for (const o of hard(p)) b.expandByObject(o, true);
    p.position.set(0, 0, 0); p.rotation.y = 0; p.updateMatrixWorld(true);
    return b;
  };
  assert.deepEqual(rex, { x: 2.92, z: -1.36, rot: -35 * Math.PI / 180 });
  assert.deepEqual(fig, { x: 3.84, z: -1.44, rot: 75 * Math.PI / 180 });
  assert.deepEqual(nidus, { x: 4.58, z: -.94, rot: -35 * Math.PI / 180 });
  assert.deepEqual(gallery, { x: -6.45, z: 3.39, rot: 105 * Math.PI / 180 });
  // Three-tier vertical hierarchy: Ficus (~2.0 m) > Asplenium (~1.38 m) > Begonia (~0.70 m).
  assert.ok(boxOf(plants.fig).max.y > 1.92 && boxOf(plants.nidus).max.y > 1.32 && boxOf(plants.rex).max.y > .65);
  for (const name of ['rex', 'fig', 'nidus']) {
    const b = worldBox(name), { x, z } = PLACES[name];
    // Clear of front ironwork railing (z = −2.04, 5 cm thick), desk right edge (x = 0.95), corner post (x = 5.5), walnut bookcases (front at x = 6.26), rear footpath (z = 2.35).
    assert.ok(b.min.z - (-2.04 + .05) >= .15, `${name} touches the railing (${b.min.z.toFixed(3)})`);
    assert.ok(b.min.x - .95 >= 1.63, `${name} crowds the desk (${b.min.x.toFixed(3)})`);
    assert.ok(Math.hypot(5.5 - x, -2.04 - z) >= 1.43, `${name} stands in the way to the side gallery`);
    assert.ok(6.26 - b.max.x >= 1.15, `${name} leans on the bookcases (${b.max.x.toFixed(3)})`);
    assert.ok(2.35 - b.max.z >= 2.75, `${name} reaches the walk behind the chair (${b.max.z.toFixed(3)})`);
    assert.ok(pot(name) <= .36, `${name}: pot radius ${pot(name).toFixed(3)}`);
  }
  // Room between neighbours, yet still one group; the begonia and the fern are the ends of the arc.
  for (const [a, b] of [['rex', 'fig'], ['fig', 'nidus']]) {
    const apart = Math.hypot(PLACES[a].x - PLACES[b].x, PLACES[a].z - PLACES[b].z);
    assert.ok(apart >= .82 && apart <= 1.05, `${a}-${b}: ${apart.toFixed(3)} m apart`);
  }
  for (const [a, b] of [['rex', 'fig'], ['fig', 'nidus'], ['rex', 'nidus']]) assert.ok(!potBox(a).intersectsBox(potBox(b)), `${a} and ${b} pots collide`);
  // From the chair behind the desk (z ≈ .85) they follow each other from left to right: low, tall, medium.
  const seen = ['rex', 'fig', 'nidus'].map(name => Math.atan2(.85 - PLACES[name].z, PLACES[name].x) * 180 / Math.PI);
  assert.ok(seen[0] - seen[1] > 6 && seen[1] - seen[2] > 6, seen.map(a => a.toFixed(1)).join('°, ') + '°');
  // Left foreground stays open; the bronze aspidistra stands quietly in the rear-left corner clear of the wall and left catalog.
  const gb = worldBox('gallery');
  assert.ok(gallery.z > 2.5 && gallery.x < -5.8, 'left foreground should remain clear');
  assert.ok(gb.min.x > -6.96 && gb.max.z < 4.20 && gb.max.x < -5.80, `gallery corner clearance: x=${gb.min.x.toFixed(2)}..${gb.max.x.toFixed(2)}, z=${gb.max.z.toFixed(2)}`);
  // The fern stands on its stand: walnut on the floor, the saucer flush on top of it.
  const [urn, stand, inlay] = hard(plants.nidus).map(boxOf);
  assert.ok(Math.abs(stand.min.y) < 1e-6 && Math.abs(stand.max.y - .34) < 1e-6 && Math.abs(urn.min.y - .34) < 1e-6);
  assert.ok(inlay.min.y > 0 && inlay.max.y < .34);
});

test('all six together are lighter than the budget', t => {
  const count = Object.fromEntries(names.map(name => [name, meshes(plants[name]).reduce((s, o) => s + triangles(o), 0)])), all = Object.values(count).reduce((a, b) => a + b);
  const draws = names.reduce((s, name) => s + meshes(plants[name]).length, 0);
  t.diagnostic(`${all} triangles (${names.map(n => `${n} ${count[n]}`).join(', ')}), ${draws} draws`);
  assert.ok(all <= MOST, `${all} triangles`);
  assert.ok(count.nidus <= 12500 && count.rex <= 6500);
  assert.equal(count.camellia + count.gallery + count.fig + count.lounge, 36750);
  assert.ok(draws >= 14 && draws <= 17, `${draws} draws`);
  assert.equal(meshes(plants.nidus).length, 4); assert.equal(meshes(plants.rex).length, 2);
});

test('leaves are opaque sculpture, each kind lets its own share of the sun through', () => {
  const seen = new Set();
  for (const name of names) for (const o of meshes(plants[name])) {
    const m = o.material;
    assert.ok(!m.transparent && m.depthWrite && !m.alphaTest && !m.alphaMap && m.opacity === 1, name);
    assert.ok(o.castShadow && o.receiveShadow && o.userData.sunOnly, name);
    // Lamps are dealt out by material, so no two plants may share one.
    assert.ok(!seen.has(m), name + ' shares a material'); seen.add(m);
    if (o.name !== 'green') continue;
    assert.equal(m.side, THREE.DoubleSide); assert.equal(m.metalness, 0);
    assert.equal(Number(m.defines.THIN_LEAF), PLANTS[name].transmission);
    assert.ok(m.normalScale.x >= .16 && m.normalScale.x <= .28);
  }
  const { map, normalMap, roughnessMap } = plants.fig.getObjectByName('green').material;
  for (const t of [map, normalMap, roughnessMap]) { assert.equal(t.image.width, 1024); assert.equal(t.image.height, 1024); assert.equal(t, plants.lounge.getObjectByName('green').material[t === map ? 'map' : t === normalMap ? 'normalMap' : 'roughnessMap']); }
});

test('the patches of a leaf land in the shader of three', () => {
  const { ShaderLib } = THREE;
  for (const mesh of [plants.fig.getObjectByName('green'), plants.camellia.getObjectByName('blooms').children[0]]) {
    const sh = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    mesh.material.onBeforeCompile(sh);
    assert.ok(sh.fragmentShader.includes('leafThin') && sh.fragmentShader.includes('gl_FrontFacing'));
    assert.ok(sh.vertexShader.includes('leafSide('));
  }
});

test('only the begonia is wine-red below', () => {
  for (const name of names) {
    const { defines } = plants[name].getObjectByName('green').material;
    if (!PLANTS[name].under) { assert.ok(!('LEAF_UNDER' in defines), name); continue; }
    assert.equal(name, 'rex');
    // The shader works with linear light, the plant names the colour as one sees it: #593332.
    const linear = defines.LEAF_UNDER.match(/[\d.]+/g).slice(1).map(Number), seen = new THREE.Color(...linear).getHexString();
    assert.equal(seen, '593332');
  }
});

test('the camellia flowers in winter and in spring only', () => {
  const plant = growPlant('camellia', { vista: 'lake' }), blooms = plant.getObjectByName('blooms');
  assert.ok(blooms && blooms.parent === plant && !blooms.visible);
  for (const vista of ['winter', 'spring']) { assert.ok(inBloom(vista)); assert.ok(growPlant('camellia', { vista }).getObjectByName('blooms').visible); }
  // It says when something changed, so that the shadows are drawn again only then.
  assert.equal(setSeason(plant, 'autumn'), false);
  assert.equal(setSeason(plant, 'winter'), true); assert.ok(blooms.visible);
  assert.equal(setSeason(plant, 'spring'), false); assert.ok(blooms.visible);
  assert.equal(setSeason(plant, 'lake'), true); assert.ok(!blooms.visible);
  for (const name of names) if (name !== 'camellia') assert.equal(setSeason(plants[name], 'winter'), false);
  // The box by which the hall leaves the plant out of a frame holds the flowers in every season.
  assert.ok(boxOf(plant).containsBox(boxOf(blooms)));
});

test('nothing of the plants is loaded from a file', () => {
  assert.doesNotMatch(read('src/botany.js'), /\.(glb|gltf|png|jpe?g|webp)\b/);
  assert.doesNotMatch(read('src/botany.js'), /\b(palm|cane|parlour)\b/i);
  assert.doesNotMatch(read('src/lounge.js').match(/LOUNGE_FILES = \{[\s\S]*?\n\};/)[0], /palm/);
  assert.doesNotMatch(read('src/room.js'), /potPalms|furniture\.palm/);
  assert.ok(existsSync(new URL('src/botany.js', root)));
});
