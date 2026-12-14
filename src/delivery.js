import { deliveryPose } from './fold.js';

const lerp = (a, b, t) => a * (1 - t) + b * t;

// Resample the visible sheet on the roller onto the cheaper desktop grid.
// The page on the machine has its origin at the top, the loose one at centre.
export function fromRoller(paper, station, geometry, yaw) {
  const { height, widthSegments: nx, heightSegments: ny } = paper.geometry.parameters;
  const scale = paper.getWorldScale(paper.scale.clone()).x;
  const center = station.worldToLocal(paper.localToWorld(paper.position.clone().set(0, -height / 2, 0)));
  const src = paper.geometry.attributes.position, { uv } = geometry.attributes;
  const positions = new Float32Array(uv.count * 3);
  for (let i = 0; i < uv.count; i++) {
    const x = uv.getX(i) * nx, y = (1 - uv.getY(i)) * ny;
    const col = Math.min(nx - 1, Math.floor(x)), row = Math.min(ny - 1, Math.floor(y));
    const k = row * (nx + 1) + col;
    const sample = (j, a) => lerp(src.getComponent(j, a), src.getComponent(j + 1, a), x - col);
    const coord = a => lerp(sample(k, a), sample(k + nx + 1, a), y - row);
    positions[3 * i] = coord(0) * scale;
    positions[3 * i + 1] = coord(2) * scale;
    positions[3 * i + 2] = -(coord(1) + height / 2) * scale;
  }
  const light = paper.material.emissive.clone().multiplyScalar(paper.material.emissiveIntensity);
  return { center, yaw, pitch: Math.PI / 2 + paper.rotation.x, positions, light, elapsed: 0 };
}

export function deliverSheet(sheet, dt) {
  const { delivery: start, mesh, geo, flat0 } = sheet;
  const { center, positions } = start;
  const t = Math.min(1, start.elapsed / .72);
  start.elapsed += dt;
  const { travel, settle, sweep, turn, release, arch, pitch, roll, lift } = deliveryPose(t);
  // Fade the extra light used to read the type instead of switching it
  // off abruptly when changing meshes.
  mesh.material.emissive.copy(start.light).multiplyScalar(1 - release);
  const yaw = lerp(start.yaw, sheet.pr.t, travel);
  mesh.rotation.set(start.pitch * (1 - turn) + pitch, yaw, roll, 'YXZ');
  mesh.position.set(
    lerp(center.x, sheet.px.t, travel) + .028 * sweep * Math.sin(yaw),
    lerp(center.y, sheet.floor, settle) + lift,
    lerp(center.z, sheet.pz.t, travel) + .028 * sweep * Math.cos(yaw)
  );
  const { position, uv } = geo.attributes;
  for (let i = 0; i < position.count; i++) {
    const j = 3 * i, u = uv.getX(i), v = uv.getY(i);
    // A broad bend across the sheet as the bottom edge swings forward.
    const bow = arch * (4 * v * (1 - v) - .35 * (u - .5) ** 2);
    position.setXYZ(i, lerp(positions[j], flat0[j], release),
      lerp(positions[j + 1], flat0[j + 1], release) + bow,
      lerp(positions[j + 2], flat0[j + 2], release));
  }
  return t === 1;
}
