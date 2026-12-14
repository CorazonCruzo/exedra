import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from '../vendor/three/three.module.js';
import { fromRoller, deliverSheet } from '../src/delivery.js';
import { paperRise, sheetClearance } from '../src/fold.js';

function fixture() {
  const station = new Group(), machine = new Group();
  station.rotation.y = Math.PI / 2;
  station.add(machine);
  machine.position.set(0, 1.2, -.1);
  machine.rotation.y = -.37;
  machine.scale.setScalar(.093);
  const roller = new Mesh(new PlaneGeometry(2.85, 4, 20, 36).translate(0, -2, 0), new MeshStandardMaterial());
  roller.rotation.x = -.36;
  roller.position.y = 4;
  machine.add(roller);
  const geo = new PlaneGeometry(.21, .297, 12, 16).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geo, new MeshStandardMaterial());
  station.add(mesh);
  const { uv, position } = geo.attributes;
  for (let i = 0; i < uv.count; i++) position.setY(i, paperRise(uv.getX(i), uv.getY(i)));
  const sheet = {
    geo, mesh, floor: 1.00066, flat0: position.array.slice(),
    px: { t: .35 }, pz: { t: .04 }, pr: { t: -.41 },
    delivery: fromRoller(roller, station, geo, machine.rotation.y),
  };
  return { roller, sheet, position };
}

test('handoff keeps the printed face and corners aligned with the rotated carriage', () => {
  const { roller, sheet, position } = fixture();
  deliverSheet(sheet, 0);
  for (const i of [0, 12, 208, 220]) {
    const { uv } = sheet.geo.attributes;
    const source = roller.localToWorld(new Vector3((uv.getX(i) - .5) * 2.85, (uv.getY(i) - 1) * 4, 0));
    const delivered = sheet.mesh.localToWorld(new Vector3().fromBufferAttribute(position, i));
    assert.ok(source.distanceTo(delivered) < 1e-6);
  }
});

for (const fps of [10, 24, 60, 144]) {
  test('no paper vertex enters the desk or the stack at ' + fps + ' fps', () => {
    const { sheet, position } = fixture();
    const { mesh, floor } = sheet, point = new Vector3();
    const bare = { top: () => 0 };
    let finished = false, touched = false;
    for (let frame = 0; !finished && frame <= fps; frame++) {
      finished = deliverSheet(sheet, 1 / fps);
      const p = mesh.position;
      const lift = sheetClearance(position, mesh.quaternion, point, p.x, p.y, p.z, floor, 1, bare, .0003);
      p.y += lift;
      touched ||= lift > 1e-5;
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyQuaternion(mesh.quaternion);
        assert.ok(p.y + point.y >= floor - 1e-8);
      }
    }
    assert.ok(finished && touched);
    assert.ok(Math.abs(mesh.position.y - floor) < 1e-6);
    assert.deepEqual(position.array, sheet.flat0);
    assert.equal(mesh.material.emissive.getHex(), 0);
  });
}
