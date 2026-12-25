import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAIR_OBB, chairPairMTV, chairPenetrates, moveChairSafely } from '../src/chair-physics.js';

const ENV = {
  bounds: { x: 5.85, z: [-14.0, -3.5] },
  tables: [[-2.65, -7.2], [2.65, -7.2], [-2.65, -11.4], [2.65, -11.4]],
  L: 3.4, D: 1.15, inset: 0.1095, legR: 0.06,
  seat: { min: { x: -0.28, z: -0.36 }, max: { x: 0.28, z: 0.27 } },
  back: { min: { x: -0.24, z: -0.36 }, max: { x: 0.24, z: -0.20 } },
};

test('chairs never intersect from any angle during slow drag', () => {
  const list = [
    { x: 0.0, z: -9.0, rot: 0 },
    { x: 1.4, z: -9.0, rot: 0.45 },
  ];
  for (let angle = 0; angle < Math.PI * 2; angle += 0.35) {
    list[0].rot = angle;
    list[1].x = Math.cos(angle) * 1.4;
    list[1].z = -9.0 + Math.sin(angle) * 1.4;
    list[1].rot = angle + 1.1;
    // Drag chair 1 straight toward chair 0's center in small steps
    for (let s = 1; s <= 12; s++) {
      const t = s / 12;
      moveChairSafely(list, 1, list[1].x * (1 - t), -9.0 + (list[1].z + 9.0) * (1 - t), list[1].rot, ENV);
      const mtv = chairPairMTV(list[0].x, list[0].z, list[0].rot, list[1].x, list[1].z, list[1].rot);
      assert.ok(!mtv || mtv.overlap <= 0.003, `chairs overlapped at angle ${angle.toFixed(2)}: ${mtv?.overlap}`);
    }
  }
});

test('fast mouse drag across another chair cannot tunnel through it', () => {
  const list = [
    { x: 0.0, z: -9.2, rot: 0.2 },
    { x: -1.1, z: -9.2, rot: 0.0 },
  ];
  // Single huge 2.5 m jump straight across chair 0 from left to right
  moveChairSafely(list, 1, 1.4, -9.2, 0.0, ENV);
  assert.ok(list[1].x < list[0].x - 0.5, `chair tunneled past blocker! landed at x=${list[1].x.toFixed(3)}`);
  assert.equal(chairPenetrates(list, 1, list[1].x, list[1].z, list[1].rot, ENV), false);
});

test('rotating a chair next to a neighbor or table cannot swing into overlap', () => {
  const list = [
    { x: 0.0, z: -9.2, rot: 0.0 },
    { x: 0.60, z: -9.2, rot: 0.0 }, // closely side-by-side (width 0.584 -> 1.6 cm gap)
  ];
  // Rotate chair 1 by 90 deg (deeper backrest would clip into chair 0 if pushed poorly)
  moveChairSafely(list, 1, list[1].x, list[1].z, Math.PI / 2, ENV);
  const mtv = chairPairMTV(list[0].x, list[0].z, list[0].rot, list[1].x, list[1].z, list[1].rot);
  assert.ok(!mtv || mtv.overlap <= 0.003, `rotation caused overlap: ${mtv?.overlap}`);
  assert.equal(chairPenetrates(list, 1, list[1].x, list[1].z, list[1].rot, ENV), false);
});

test('pinching a chair between a table and another chair preserves zero penetration', () => {
  const list = [
    { x: -2.65, z: -6.15, rot: Math.PI }, // facing table 0
    { x: -1.90, z: -6.15, rot: Math.PI }, // right neighbor
    { x: -3.40, z: -6.15, rot: Math.PI }, // left neighbor
  ];
  // Try jamming chair 0 straight into chair 1 and into the table simultaneously
  moveChairSafely(list, 0, -1.90, -7.2, Math.PI + 0.5, ENV);
  assert.equal(chairPenetrates(list, 0, list[0].x, list[0].z, list[0].rot, ENV), false);
});

test('previously saved overlapping chairs separate cleanly on snap load', () => {
  const list = [
    { x: 0.0, z: -9.2, rot: 0.0 },
    { x: 0.25, z: -9.1, rot: 1.57 }, // deeply overlapping legacy save!
  ];
  moveChairSafely(list, 1, list[1].x, list[1].z, list[1].rot, ENV, true);
  assert.equal(chairPenetrates(list, 1, list[1].x, list[1].z, list[1].rot, ENV), false);
  const mtv = chairPairMTV(list[0].x, list[0].z, list[0].rot, list[1].x, list[1].z, list[1].rot);
  assert.ok(!mtv || mtv.overlap <= 0.003, `legacy overlap did not resolve: ${mtv?.overlap}`);
  assert.ok(CHAIR_OBB.hx >= 0.28 && CHAIR_OBB.hz >= 0.31);
});
