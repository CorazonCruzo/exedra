// Блики в латуни и лаке. Карта отражений всё равно снималась лишь один раз,
// до включения солнца. Сохраняем результат PMREMGenerator для исходного стола.
// Формат — CubeUV RGBA16F, 256 на грань, разности с предыдущим пикселем и gzip.
import * as THREE from 'three';

const W = 768, H = 1024;
export async function loadEnvironment() {
  if (!globalThis.DecompressionStream) return null;
  try {
    const response = await fetch('assets/hall.pmrem.gz');
    if (!response.ok) throw new Error(response.status);
    // Некоторые серверы уже снимают gzip (Content-Encoding).
    const bytes = await response.arrayBuffer();
    const raw = bytes.byteLength === W * H * 8 ? bytes :
      await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (raw.byteLength !== W * H * 8) throw new Error('PMREM size');
    const data = new Uint16Array(raw);
    for (let i = 4; i < data.length; i++) data[i] += data[i - 4];
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
    t.mapping = THREE.CubeUVReflectionMapping;
    t.colorSpace = THREE.LinearSRGBColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  } catch (e) { console.warn('PMREM', e); return null; }
}
