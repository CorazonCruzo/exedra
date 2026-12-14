import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from '../vendor/three/three.module.js';
import { createTurnView } from '../src/turn-view.js';
import { suffixEdit } from '../src/mobile.js';

test('phone input reconciles Cyrillic, composition, newline, substitutions and deletion', () => {
  assert.deepEqual(suffixEdit('Привет', 'Привет мир!\n'), { remove: 0, insert: ' мир!\n' });
  assert.deepEqual(suffixEdit('в залл', 'в зал'), { remove: 1, insert: '' });
  assert.deepEqual(suffixEdit('вчира', 'вчера '), { remove: 3, insert: 'ера ' });
  assert.deepEqual(suffixEdit('你好', '你们'), { remove: 1, insert: '们' });
  assert.deepEqual(suffixEdit('да👍', 'да'), { remove: 1, insert: '' });
  assert.deepEqual(suffixEdit('A', 'A'), { remove: 0, insert: '' });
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
