import { FramebufferTexture, LinearFilter, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from '../vendor/three/three.module.js';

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
