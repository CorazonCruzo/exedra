import { Box3, FramebufferTexture, Frustum, StaticDrawUsage, LinearFilter, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from '../vendor/three/three.module.js';

// Integrate sensitivity over displacement, so splitting one drag into more
// pointer events never changes the final heading. Touch keeps its short reach.
export function turnAngle(distance, width, sensitivity, gain, touch) {
  const reach = width * (touch ? .72 : .48);
  const precision = Math.min(64, reach * .32);
  const span = reach - precision;
  if (span <= 0) return distance * sensitivity;
  const u = Math.max(0, (Math.abs(distance) - precision) / span);
  const extra = u < .35 ? u * u / .7 : u - .175;
  const slope = Math.max(0, Math.PI * gain - sensitivity * reach) / (.825 * span);
  // A wide screen used to nearly triple horizontal speed halfway through a drag.
  const boost = touch ? slope : Math.min(slope, sensitivity * .35);
  return distance * sensitivity + Math.sign(distance) * boost * span * extra;
}

// Use the same response throughout a turn. Re-estimating it from the last
// two pointer events makes the camera pulse when their spacing alternates.
// The three low-pass stages integrate exactly between pointer samples.
const rate = 54;
export function followTurn(axis, dt, target = axis.t) {
  const gap = target - axis.v;
  const s = rate * dt, decay = Math.exp(-s);
  const continuing = axis.vel * gap > 0;
  const first = continuing ? target - (axis.turnLead ?? axis.v) : gap;
  const second = continuing ? gap - axis.vel / rate : gap;
  const left = (gap + s * (second + .5 * s * first)) * decay;
  if (left * gap <= 0 || Math.abs(left) < 1e-5) {
    axis.v = axis.turnLead = target;
    axis.vel = 0;
  } else {
    axis.turnLead = target - first * decay;
    axis.v = target - left;
    axis.vel = rate * (left - (second + s * first) * decay);
  }
}

// A new pointer position describes travel since the previous sample. Add
// the response to that linear ramp to the response to the old, held aim.
// Integrating the three stages analytically also works when a frame landed
// between the two events. Never predict beyond a measured position.
function travel(axis, delta, dt) {
  if (!delta) return;
  const s = rate * dt, decay = Math.exp(-s);
  const lead = axis.vel ? axis.turnLead ?? axis.v : axis.v;
  axis.turnLead = lead + delta * (1 - (1 - decay) / s);
  axis.v += delta * (1 - (3 - (3 + 2 * s + .5 * s * s) * decay) / s);
  axis.vel += delta * (1 - (1 + s + .5 * s * s) * decay) / dt;
}

// A pointer packet can cover several samples, sometimes even past the frame
// timestamp. Integrate up to each change using the aim *before* that change.
export class TurnInput {
  steps = [];
  clear() { this.steps.length = 0; this.lastTime = undefined; }
  beforeMove(time, yaw, pitch, continuous = false) {
    const last = this.steps.at(-1);
    if (last && time <= last.time) return;
    this.steps.push({ time, yaw, pitch, continuous });
  }
  advance(now, dt, yaw, pitch) {
    let at = now - 1000 * dt, used = 0;
    for (const step of this.steps) {
      const end = Math.min(now, step.time);
      if (end > at) {
        followTurn(yaw, (end - at) / 1000, step.yaw);
        followTurn(pitch, (end - at) / 1000, step.pitch);
        at = end;
      }
      if (step.time > now) break;
      // Composited pointer events can span two refreshes. Reconstruct the
      // full ramp even on a missed frame, but don't backdate a new gesture.
      const interval = (step.time - this.lastTime) / 1000;
      // Single-pixel ticks can contain a long silent period at low speeds.
      const elapsed = step.continuous && interval <= .040 ? interval : Math.min(.010, interval);
      if (elapsed > .0001) {
        const next = this.steps[used + 1];
        travel(yaw, (next?.yaw ?? yaw.t) - step.yaw, elapsed);
        travel(pitch, (next?.pitch ?? pitch.t) - step.pitch, elapsed);
      }
      this.lastTime = step.time;
      used++;
    }
    if (used) this.steps.splice(0, used);
    if (now > at) {
      followTurn(yaw, (now - at) / 1000);
      followTurn(pitch, (now - at) / 1000);
    }
  }
}

// A sphere around a long row of shelves can include the eye even when
// all the books are off screen. The room builds these fixed batches in
// world coordinates. Refine the sphere test for the main view only.
export function createHallPass(scene) {
  const rows = scene.children.filter(o => o.isInstancedMesh && o.boundingBox &&
    o.frustumCulled && !o.children.length && o.instanceMatrix.usage === StaticDrawUsage);
  const frustum = new Frustum(), projection = new Matrix4(), box = new Box3(), hidden = [];
  return (renderer, camera) => {
    if (renderer.shadowMap.needsUpdate) return renderer.render(scene, camera);
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    try {
      for (const row of rows) {
        if (!row.visible || row.parent !== scene) continue;
        box.copy(row.boundingBox).applyMatrix4(row.matrixWorld).expandByScalar(.02);
        if (frustum.intersectsBox(box)) continue;
        hidden.push(row);
        row.visible = false;
      }
      renderer.render(scene, camera);
    } finally {
      for (const row of hidden) row.visible = true;
      hidden.length = 0;
    }
  };
}

// A rotation about a fixed eye has no parallax. Each new screen ray maps
// exactly to a ray in the last wider view, including near the desk edges.
// All four corners must stay in front of the old camera and inside its image.
export function coversView(matrix) {
  const m = matrix.elements;
  for (let x = -1; x <= 1; x += 2) {
    for (let y = -1; y <= 1; y += 2) {
      const w = x * m[3] + y * m[7] + m[15];
      if (w <= 0 || Math.abs(x * m[0] + y * m[4] + m[12]) > .996 * w ||
          Math.abs(x * m[1] + y * m[5] + m[13]) > .996 * w) return false;
    }
  }
  return true;
}

export function createTurnView() {
  const view = new Matrix4(), transfer = new Matrix4(), projection = new Matrix4();
  const eye = new Vector3(), size = new Vector2();
  const frame = { value: null };
  let expires = 0;
  const surface = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { frame, transfer: { value: transfer } },
    depthWrite: false, depthTest: false, toneMapped: false,
    vertexShader: `
      uniform mat4 transfer;
      varying vec3 source;
      void main() {
        gl_Position = vec4(position.xy, 0., 1.);
        source = (transfer * gl_Position).xyw;
      }`,
    fragmentShader: `
      uniform sampler2D frame;
      varying vec3 source;
      void main() {
        gl_FragColor = texture2D(frame, .5 + .5 * source.xy / source.z);
      }`
  }));
  surface.frustumCulled = false;
  function clear() {
    expires = 0;
    frame.value?.dispose();
    frame.value = null;
  }
  function draw(renderer, scene, camera, now) {
    renderer.getDrawingBufferSize(size);
    const image = frame.value?.image;
    if (!image || image.width !== size.x || image.height !== size.y) {
      clear();
      frame.value = new FramebufferTexture(size.x, size.y);
      frame.value.magFilter = frame.value.minFilter = LinearFilter;
    }
    transfer.multiplyMatrices(view, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    if (now >= expires || !eye.equals(camera.position) || !coversView(transfer)) {
      // Render to the normal output, with the same lights and colour conversion.
      // Restore the real lens before picking, overlays or the next input event.
      projection.copy(camera.projectionMatrix);
      try {
        camera.projectionMatrix.elements[0] /= 1.34;
        camera.projectionMatrix.elements[5] /= 1.26;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        renderer.render(scene, camera);
        renderer.copyFramebufferToTexture(frame.value);
        view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        eye.copy(camera.position);
        expires = now + 125;
      } finally {
        camera.projectionMatrix.copy(projection);
        camera.projectionMatrixInverse.copy(projection).invert();
      }
      transfer.multiplyMatrices(view, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    }
    renderer.render(surface, camera);
  }
  return { draw, clear, surface };
}
