import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, DynamicDrawUsage, InstancedMesh, PerspectiveCamera, Scene, Vector3 } from '../vendor/three/three.module.js';
import { createHallPass, createTurnView, followTurn, TurnInput, turnAngle } from '../src/turn-view.js';
import { suffixEdit } from '../src/mobile.js';

test('phone input reconciles Cyrillic, composition, newline, substitutions and deletion', () => {
  assert.deepEqual(suffixEdit('Привет', 'Привет мир!\n'), { remove: 0, insert: ' мир!\n' });
  assert.deepEqual(suffixEdit('в залл', 'в зал'), { remove: 1, insert: '' });
  assert.deepEqual(suffixEdit('вчира', 'вчера '), { remove: 3, insert: 'ера ' });
  assert.deepEqual(suffixEdit('你好', '你们'), { remove: 1, insert: '们' });
  assert.deepEqual(suffixEdit('да👍', 'да'), { remove: 1, insert: '' });
  assert.deepEqual(suffixEdit('A', 'A'), { remove: 0, insert: '' });
});

test('desktop drags preserve precision and never run away on a long sweep', () => {
  for (const gain of [.65, 1, 1.5]) {
    const g = 1.75 / 1117 * gain;
    const angle = x => turnAngle(x, 1728, g, gain, false);
    assert.equal(angle(52), 52 * g);
    let sum = 0;
    for (let x = 1; x <= 1200; x++) {
      const delta = angle(x) - angle(x - 1);
      assert.ok(delta > 0 && delta <= 1.35 * g + 1e-12);
      sum += delta;
    }
    assert.ok(Math.abs(sum - angle(1200)) < 1e-10);
    assert.equal(angle(-1200), -angle(1200));
  }
  assert.ok(Math.abs(turnAngle(390 * .72, 390, .0032, 1, true) - Math.PI) < 1e-10);
});

test('turns settle without overshooting, reversing or depending on refresh rate', () => {
  const samples = [];
  for (const hz of [30, 60, 90, 120]) {
    const axis = { v: 0, t: 1, vel: 0 };
    for (let i = 1; i <= hz / 10; i++) followTurn(axis, 1 / hz);
    samples.push(axis.v);
    assert.ok(axis.v > .90 && axis.v < .92);
    axis.t = -.3;
    for (let i = 0; i < hz; i++) {
      const before = axis.v;
      followTurn(axis, 1 / hz);
      assert.ok(axis.v <= before && axis.v >= axis.t);
    }
    assert.equal(axis.v, axis.t);
    assert.equal(axis.vel, 0);
  }
  assert.ok(Math.max(...samples) - Math.min(...samples) < 1e-10);
});

test('a 125 Hz mouse moves the camera evenly across display refresh rates', () => {
  for (const hz of [30, 60, 75, 90, 120, 144]) {
    const input = new TurnInput(), yaw = { v: 0, vel: 0, t: 0 }, pitch = { ...yaw };
    let next = 8;
    for (let i = 1; i <= 2 * hz; i++) {
      const now = i * 1000 / hz, before = yaw.v;
      // One radian per second, sampled between animation callbacks.
      while (next <= now) {
        input.beforeMove(next, yaw.t, pitch.t);
        yaw.t = next / 1000;
        pitch.t = -yaw.t / 2;
        next += 8;
      }
      input.advance(now, 1 / hz, yaw, pitch);
      if (now > 400) assert.ok(Math.abs((yaw.v - before) * hz - 1) < .003);
      assert.ok(Math.abs(pitch.v + yaw.v / 2) < 1e-8);
    }
  }
});

test('turn speed stays uniform when the pointer alternates short and long intervals', () => {
  const intervals = [6, 7, 5, 9, 6, 6, 5, 7, 9, 8, 8, 9, 13, 12, 12, 5, 11, 14];
  for (const hz of [60, 90, 120, 144]) {
    const input = new TurnInput(), yaw = { v: 0, vel: 0, t: 0 }, pitch = { ...yaw };
    let next = 0, event = 0, sum = 0, count = 0;
    for (let frame = 1; frame <= 3 * hz; frame++) {
      const now = frame * 1000 / hz, before = yaw.v;
      while (next <= now) {
        input.beforeMove(next, yaw.t, pitch.t);
        yaw.t = next / 1000;
        next += intervals[event++ % intervals.length];
      }
      input.advance(now, 1 / hz, yaw, pitch);
      if (now > 600) {
        sum += ((yaw.v - before) * hz - 1) ** 2;
        count++;
      }
    }
    assert.ok(Math.sqrt(sum / count) < .011);
  }
});

test('a steady drag keeps its speed when the browser batches one or two frames', () => {
  const input = new TurnInput(), yaw = { v: 0, vel: 0, t: 0 }, pitch = { ...yaw };
  const gaps = [1, 2, 1, 1, 2, 2, 1];
  let now = 0;
  for (let i = 0; i < 120; i++) {
    const dt = gaps[i % gaps.length] / 60, before = yaw.v;
    now += 1000 * dt;
    input.beforeMove(now, yaw.t, pitch.t, true);
    yaw.t = now * .001;
    pitch.t = -yaw.t / 3;
    input.advance(now, dt, yaw, pitch);
    if (now > 400) assert.ok(Math.abs((yaw.v - before) / dt - 1) < .001);
    assert.ok(Math.abs(pitch.v + yaw.v / 3) < 1e-8);
  }
});

test('fine integer movements stay smooth and a fresh turn covers half the step in 50 ms', () => {
  const input = new TurnInput(), yaw = { v: 0, vel: 0, t: 0 }, pitch = { ...yaw };
  let next = 8, total = 0, count = 0;
  for (let i = 1; i <= 240; i++) {
    const now = i * 1000 / 120, before = yaw.v;
    while (next <= now) {
      const target = Math.round(next * .051) * .0016;
      if (target !== yaw.t) {
        input.beforeMove(next, yaw.t, pitch.t);
        yaw.t = target;
      }
      next += 8;
    }
    input.advance(now, 1 / 120, yaw, pitch);
    if (now > 600) {
      total += ((yaw.v - before) * 120 / (.051 * 1.6) - 1) ** 2;
      count++;
    }
  }
  assert.ok(Math.sqrt(total / count) < .027);
  input.clear();
  const start = yaw.v;
  yaw.t = start + .2;
  input.advance(2050, .05, yaw, pitch);
  assert.ok((yaw.v - start) / .2 > .5);
});

test('motion after the frame timestamp waits, even if delivered in one packet', () => {
  const input = new TurnInput(), yaw = { v: 0, vel: 0, t: 0 }, pitch = { ...yaw };
  input.beforeMove(12, 0, 0);
  input.beforeMove(21, .2, 0);
  yaw.t = .5;
  input.advance(10, .01, yaw, pitch);
  assert.equal(yaw.v, 0);
  input.advance(20, .01, yaw, pitch);
  const expected = { v: 0, vel: 0, t: .2 };
  followTurn(expected, .008);
  assert.equal(yaw.v, expected.v);
  input.advance(30, .01, yaw, pitch);
  // Compare the analytic ramp against a dense piecewise approximation
  // of the same movement from 12 to 21 ms.
  Object.assign(expected, { v: 0, vel: 0, t: .2 });
  for (let i = 0; i < 900; i++) {
    expected.t = .2 + .3 * (i + .5) / 900;
    followTurn(expected, .00001);
  }
  expected.t = .5;
  followTurn(expected, .009);
  assert.ok(Math.abs(yaw.v - expected.v) < 1e-7);
  assert.ok(Math.abs(yaw.vel - expected.vel) < 1e-6);
  input.beforeMove(42, .5, 0);
  input.clear();
  yaw.t = -.1;
  input.advance(40, .01, yaw, pitch);
  assert.ok(yaw.v < expected.v);
});

test('only static rows outside the view are skipped and shadows see all rows', () => {
  const scene = new Scene(), camera = new PerspectiveCamera(50, 1, .02, 60);
  const row = (x, z) => {
    const mesh = new InstancedMesh(undefined, undefined, 1);
    mesh.boundingBox = new Box3(new Vector3(x, -1, z), new Vector3(x + .2, 1, z + 10));
    scene.add(mesh);
    return mesh;
  };
  const outside = row(6, -8), inside = row(0, -8), moving = row(7, -8), hidden = row(-6, -8);
  moving.instanceMatrix.setUsage(DynamicDrawUsage);
  hidden.visible = false;
  const draw = createHallPass(scene), renderer = {
    shadowMap: { needsUpdate: false },
    render() {
      assert.equal(inside.visible, true);
      assert.equal(moving.visible, true);
      assert.equal(hidden.visible, false);
      assert.equal(outside.visible, this.shadowMap.needsUpdate);
    }
  };
  draw(renderer, camera);
  assert.equal(outside.visible, true);
  renderer.shadowMap.needsUpdate = true;
  draw(renderer, camera);
  renderer.shadowMap.needsUpdate = false;
  renderer.render = () => { throw Error('interrupted'); };
  assert.throws(() => draw(renderer, camera), /interrupted/);
  assert.equal(outside.visible, true);
  assert.equal(hidden.visible, false);
});

function fixture() {
  const camera = new PerspectiveCamera(50, 1.6, .02, 60);
  const view = createTurnView(), scene = {}, size = [1280, 800];
  const frames = [];
  const renderer = {
    getDrawingBufferSize: s => s.set(...size),
    render(object, camera) {
      if (object === scene) frames.push(camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse));
    },
    copyFramebufferToTexture() {}
  };
  const draw = now => {
    camera.updateMatrixWorld();
    const before = camera.projectionMatrix.clone();
    view.draw(renderer, scene, camera, now);
    assert.deepEqual(camera.projectionMatrix, before);
    assert.deepEqual(camera.projectionMatrixInverse, before.invert());
  };
  return { view, frames, camera, size, draw, renderer };
}

test('turning in place projects the same rays at near and far distances', () => {
  const { draw, camera, view, frames } = fixture();
  camera.position.set(1, 2, 4);
  draw(0);
  camera.rotation.set(.02, -.05, .03);
  draw(18);
  assert.equal(frames.length, 1);
  const transfer = view.surface.material.uniforms.transfer.value;
  for (const distance of [-.94, .99]) {
    const p = new Vector3(.81, -.63, distance);
    const source = p.clone().unproject(camera).applyMatrix4(frames[0]);
    const sample = p.clone().setZ(0).applyMatrix4(transfer);
    assert.ok(Math.hypot(source.x - sample.x, source.y - sample.y) < 1e-10);
  }
});

test('a large turn, moving, time, resizing and stopping invalidate the old view', () => {
  const { draw, camera, size, frames, view } = fixture();
  draw(0);
  camera.rotation.y = 1.9;
  draw(30);
  camera.position.x += .05;
  draw(45);
  draw(200);
  size[1] = 720;
  draw(210);
  assert.equal(frames.length, 5);
  view.clear();
  assert.equal(view.surface.material.uniforms.frame.value, null);
  draw(220);
  assert.equal(frames.length, 6);
});

test('a failed copy restores the camera lens', () => {
  const { draw, camera, renderer } = fixture();
  const lens = camera.projectionMatrix.clone();
  renderer.copyFramebufferToTexture = () => { throw Error('copy'); };
  assert.throws(() => draw(0), /copy/);
  assert.deepEqual(camera.projectionMatrix, lens);
});
