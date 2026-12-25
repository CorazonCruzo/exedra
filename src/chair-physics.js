// Exact 2D Oriented Bounding Box (SAT) & swept sub-stepped collision solver for lower-hall reading chairs.
// Guarantees chairs never pass through, tunnel across, or rotate into each other, tables, or table legs.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const wrapDelta = a => {
  const t = Math.PI * 2;
  let d = (a + Math.PI) % t;
  if (d < 0) d += t;
  return d - Math.PI;
};

// Full scaled GreenChair_01 footprint (narrow .82 x 1 x .94 -> x in [-.276, .276], z in [-.355, .269])
// plus a 1.6 cm physical clearance margin so wood frames & velvet never clip at any angle.
export const CHAIR_OBB = { hx: 0.292, hz: 0.328, cz: -0.043 };

/**
 * Exact 2D Separating Axis Theorem (SAT) minimum translation vector (MTV)
 * separating chair A from chair B in the world XZ plane.
 * Returns null if separated, or `{ x, z, overlap }` pushing chair A out of chair B.
 */
export function chairPairMTV(ax, az, aRot, bx, bz, bRot, obb = CHAIR_OBB) {
  const ca = Math.cos(aRot), sa = Math.sin(aRot);
  const cb = Math.cos(bRot), sb = Math.sin(bRot);
  // Chair local axes in world XZ: +X = (cos, -sin), +Z = (sin, cos)
  const acx = ax + obb.cz * sa, acz = az + obb.cz * ca;
  const bcx = bx + obb.cz * sb, bcz = bz + obb.cz * cb;
  const dx = acx - bcx, dz = acz - bcz;

  // Fast broad-phase bounding circle reject (diagonal radius ~0.439 m -> 2R = 0.878 m)
  const maxD = 2 * Math.hypot(obb.hx, obb.hz);
  if (dx * dx + dz * dz >= maxD * maxD) return null;

  const uAx = ca, uAz = -sa, vAx = sa, vAz = ca;
  const uBx = cb, uBz = -sb, vBx = sb, vBz = cb;
  const axes = [
    [uAx, uAz],
    [vAx, vAz],
    [uBx, uBz],
    [vBx, vBz],
  ];

  let minOverlap = Infinity, pushX = 0, pushZ = 0;
  for (let k = 0; k < 4; k++) {
    const nx = axes[k][0], nz = axes[k][1];
    const rA = obb.hx * Math.abs(uAx * nx + uAz * nz) + obb.hz * Math.abs(vAx * nx + vAz * nz);
    const rB = obb.hx * Math.abs(uBx * nx + uBz * nz) + obb.hz * Math.abs(vBx * nx + vBz * nz);
    const dist = dx * nx + dz * nz;
    const overlap = rA + rB - Math.abs(dist);
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dist >= 0 ? 1 : -1;
      pushX = nx * sign;
      pushZ = nz * sign;
    }
  }
  return { x: pushX * minOverlap, z: pushZ * minOverlap, overlap: minOverlap };
}

function backrestBounds(rot, back) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const lx of [back.min.x, back.max.x]) {
    for (const lz of [back.min.z, back.max.z]) {
      const wx = lx * cos + lz * sin, wz = lz * cos - lx * sin;
      if (wx < x0) x0 = wx;
      if (wx > x1) x1 = wx;
      if (wz < z0) z0 = wz;
      if (wz > z1) z1 = wz;
    }
  }
  return { x0, x1, z0, z1 };
}

function tableLegsFor(L, D, inset) {
  const out = [];
  for (const a of [-1, 0, 1]) {
    for (const c of [-1, 1]) {
      out.push([a * (L / 2 - inset), c * (D / 2 - inset)]);
    }
  }
  return out;
}

/** Single-pose projection onto room walls, reading tables, table legs, and all other chairs via 2D SAT. */
export function resolveChairPose(list, i, x, z, rot, env, passes = 6) {
  const { bounds, tables, L, D, inset, legR, seat, back, obb = CHAIR_OBB } = env;
  const hx = L / 2 + 0.01, hz = D / 2 + 0.01;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const { x0, x1, z0, z1 } = backrestBounds(rot, back);
  const legs = env._legs ?? (env._legs = tableLegsFor(L, D, inset));

  x = clamp(x, -bounds.x, bounds.x);
  z = clamp(z, bounds.z[0], bounds.z[1]);

  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (const [tx, tz] of tables) {
      const left = x + x1 - (tx - hx);
      const right = tx + hx - (x + x0);
      const near = z + z1 - (tz - hz);
      const far = tz + hz - (z + z0);
      const out = Math.min(left, right, near, far);
      if (out > 0) {
        if (out === left) x -= left;
        else if (out === right) x += right;
        else if (out === near) z -= near;
        else z += far;
        moved = true;
      }
      for (const [ax, az] of legs) {
        const lx = tx + ax - x, lz = tz + az - z;
        if (lx * lx + lz * lz > 1) continue;
        const px = lx * cos - lz * sin, pz = lx * sin + lz * cos;
        const qx = clamp(px, seat.min.x, seat.max.x), qz = clamp(pz, seat.min.z, seat.max.z);
        const d = Math.hypot(px - qx, pz - qz);
        if (d >= legR) continue;
        let mx, mz;
        if (d > 1e-6) {
          mx = (qx - px) / d * (legR - d);
          mz = (qz - pz) / d * (legR - d);
        } else {
          const e = [px - seat.min.x, seat.max.x - px, pz - seat.min.z, seat.max.z - pz];
          const m = Math.min(...e), k = e.indexOf(m);
          mx = k === 0 ? m + legR : k === 1 ? -m - legR : 0;
          mz = k === 2 ? m + legR : k === 3 ? -m - legR : 0;
        }
        x += mx * cos + mz * sin;
        z += mz * cos - mx * sin;
        moved = true;
      }
    }

    for (let j = 0; j < list.length; j++) {
      if (j === i) continue;
      const o = list[j];
      const mtv = chairPairMTV(x, z, rot, o.x, o.z, o.rot, obb);
      if (mtv) {
        const pad = 1e-4;
        const scale = (mtv.overlap + pad) / mtv.overlap;
        x += mtv.x * scale;
        z += mtv.z * scale;
        moved = true;
      }
    }

    const cx = clamp(x, -bounds.x, bounds.x), cz = clamp(z, bounds.z[0], bounds.z[1]);
    if (cx !== x || cz !== z) { x = cx; z = cz; moved = true; }
    if (!moved) break;
  }

  return { x, z, rot };
}

/** Strict overlap test (epsilon 2 mm) verifying zero penetration against chairs, tables, legs, and walls. */
export function chairPenetrates(list, i, x, z, rot, env, eps = 0.002) {
  const { bounds, tables, L, D, inset, legR, seat, back, obb = CHAIR_OBB } = env;
  if (x < -bounds.x - eps || x > bounds.x + eps || z < bounds.z[0] - eps || z > bounds.z[1] + eps) return true;

  for (let j = 0; j < list.length; j++) {
    if (j === i) continue;
    const o = list[j];
    const mtv = chairPairMTV(x, z, rot, o.x, o.z, o.rot, obb);
    if (mtv && mtv.overlap > eps) return true;
  }

  const hx = L / 2 + 0.01, hz = D / 2 + 0.01;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const { x0, x1, z0, z1 } = backrestBounds(rot, back);
  const legs = env._legs ?? (env._legs = tableLegsFor(L, D, inset));
  for (const [tx, tz] of tables) {
    const out = Math.min(x + x1 - (tx - hx), tx + hx - (x + x0), z + z1 - (tz - hz), tz + hz - (z + z0));
    if (out > eps) return true;
    for (const [ax, az] of legs) {
      const lx = tx + ax - x, lz = tz + az - z;
      if (lx * lx + lz * lz > 1) continue;
      const px = lx * cos - lz * sin, pz = lx * sin + lz * cos;
      const qx = clamp(px, seat.min.x, seat.max.x), qz = clamp(pz, seat.min.z, seat.max.z);
      if (Math.hypot(px - qx, pz - qz) < legR - eps) return true;
    }
  }
  return false;
}

/**
 * Continuous sub-stepped chair motion from current pose `(s.x, s.z, s.rot)` toward `(targetX, targetZ, targetRot)`.
 * Prevents fast-drag tunneling through other chairs/tables and prevents wedging or overlapping rotations.
 * When `snap` is true (e.g. healing previously stored overlapping chairs), resolves directly at target.
 */
export function moveChairSafely(list, i, targetX, targetZ, targetRot, env, snap = false) {
  const s = list[i];
  const goalRot = targetRot ?? s.rot;
  if (snap) {
    const p = resolveChairPose(list, i, targetX, targetZ, goalRot, env, 12);
    s.x = p.x; s.z = p.z; s.rot = p.rot;
    return p;
  }

  // If the starting pose itself was somehow overlapping (legacy state), allow immediate separation first.
  const startBad = chairPenetrates(list, i, s.x, s.z, s.rot, env, 0.004);
  if (startBad) {
    const healed = resolveChairPose(list, i, targetX, targetZ, goalRot, env, 12);
    s.x = healed.x; s.z = healed.z; s.rot = healed.rot;
    return healed;
  }

  let curX = s.x, curZ = s.z, curRot = s.rot;
  const totalDx = targetX - curX, totalDz = targetZ - curZ;
  const totalDist = Math.hypot(totalDx, totalDz);
  const dRot = wrapDelta(goalRot - curRot);
  const steps = Math.min(48, Math.max(1, Math.ceil(totalDist / 0.055), Math.ceil(Math.abs(dRot) / 0.10)));
  const stepX = totalDx / steps, stepZ = totalDz / steps, stepRot = dRot / steps;

  for (let k = 0; k < steps; k++) {
    const wantX = curX + stepX, wantZ = curZ + stepZ, wantRot = curRot + stepRot;
    const cand = resolveChairPose(list, i, wantX, wantZ, wantRot, env, 8);
    // Reject jumps that teleported across an obstacle (> 0.24 m lateral pop in one tiny 0.055 m step!)
    const jump = Math.hypot(cand.x - curX, cand.z - curZ);
    const maxStep = Math.hypot(stepX, stepZ) + 0.14;
    if (jump <= maxStep && !chairPenetrates(list, i, cand.x, cand.z, cand.rot, env, 0.003)) {
      curX = cand.x; curZ = cand.z; curRot = cand.rot;
      continue;
    }
    // Fallback 1: allow pure translation slide while holding current rotation (prevents backrest swing snag)
    if (Math.abs(stepRot) > 1e-5) {
      const slide = resolveChairPose(list, i, wantX, wantZ, curRot, env, 8);
      if (Math.hypot(slide.x - curX, slide.z - curZ) <= maxStep && !chairPenetrates(list, i, slide.x, slide.z, curRot, env, 0.003)) {
        curX = slide.x; curZ = slide.z;
        continue;
      }
    }
    // Blocked cleanly: stay at last valid collision-free pose
    break;
  }

  s.x = curX; s.z = curZ; s.rot = curRot;
  return { x: curX, z: curZ, rot: curRot };
}
