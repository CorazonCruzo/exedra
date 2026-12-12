// Обновить assets/hall.pmrem.gz после изменения освещения или обстановки.
// Чистый профиль, зал с ?mode=full&env=live, в консоли после открытия
// await import('./tools/environment.js')
// Берём карту самой сцены, без экранных эффектов и без преобразования цветов.
const { renderer, scene } = window.__rr;
const t = scene.environment;
if (!t.isRenderTargetTexture || t.image.width !== 768 || t.image.height !== 1024) throw Error('Expected live CubeUV');
const gl = renderer.getContext(), frame = gl.createFramebuffer(), prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
const values = new Float32Array(768 * 1024 * 4);
try {
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, renderer.properties.get(t).__webglTexture, 0);
  gl.readPixels(0, 0, 768, 1024, gl.RGBA, gl.FLOAT, values);
  if (gl.getError() !== gl.NO_ERROR) throw Error('PMREM readback failed');
} finally {
  gl.bindFramebuffer(gl.FRAMEBUFFER, prev); gl.deleteFramebuffer(frame);
}
const data = new Uint16Array(new Float16Array(values).buffer);
for (let i = data.length - 1; i >= 4; i--) data[i] -= data[i - 4];
const blob = await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const { download } = await import('../src/pdf.js');
download(blob, 'hall.pmrem.gz');
