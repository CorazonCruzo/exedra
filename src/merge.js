// Несколько сеток с одним материалом — одной. Видеокарта рисует те же треугольники, но получает одну команду вместо десятка,
// и столько же раз реже — в каждой карте теней.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// parts не двигаются друг относительно друга; матрицы их уже посчитаны (updateMatrixWorld). Новая сетка встаёт на место первой, в её осях:
// точки и нормали частей, которые стоят так же, не пересчитываются вовсе. each(geometry, i) — дописать части свои атрибуты.
// Луч по-прежнему проверяет части по одной: у каждой своя рамка, и мимо неё треугольники не перебираются. Ответ приходит от имени новой сетки.
export function mergeParts(parts, name = '', each = null) {
  const first = parts[0], inv = first.matrixWorld.clone().invert(), indexed = parts.every(o => o.geometry.index);
  const rel = parts.map(o => o.matrixWorld.equals(first.matrixWorld) ? null : new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
  const geometry = mergeGeometries(parts.map((o, i) => {
    const g = indexed || !o.geometry.index ? o.geometry.clone() : o.geometry.toNonIndexed();
    if (rel[i]) g.applyMatrix4(rel[i]);
    each?.(g, i); return g;
  }));
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, first.material);
  mesh.name = name; mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.layers.mask = first.layers.mask;
  mesh.position.copy(first.position); mesh.quaternion.copy(first.quaternion); mesh.scale.copy(first.scale);
  first.parent.add(mesh);
  for (const o of parts) o.removeFromParent();
  mesh.updateMatrixWorld(true);
  mesh.raycast = (rc, hits) => {
    parts.forEach((o, i) => {
      if (rel[i]) o.matrixWorld.multiplyMatrices(mesh.matrixWorld, rel[i]); else o.matrixWorld.copy(mesh.matrixWorld);
      const from = hits.length; o.raycast(rc, hits);
      for (let k = from; k < hits.length; k++) hits[k].object = mesh;
    });
  };
  return mesh;
}
