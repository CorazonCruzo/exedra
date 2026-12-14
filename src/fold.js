// Distances are in metres. A free sheet curves most at the point held by
// the reader, then hangs almost straight. Integrate the slope and its
// squared value to shorten the horizontal projection as the paper bends.
// The hand and the collision tests must use the same shape as the mesh.
export function flexPoint(out,x,z,grab,bend) {
  if (bend < .0005) return out.set(x,0,z);
  const dx=x-grab.x, dz=z-grab.z, u=Math.abs(dx), v=Math.abs(dz);
  const L=.064, ex=1-Math.exp(-u/L), ez=1-Math.exp(-v/L);
  const sx=bend*3.3, sz=bend*5.35;
  const drop=sx*(u-L*ex)+sz*(v-L*ez);
  const shortenX=.5*sx*sx*(u-L*ex*(1+.5*ex));
  const shortenZ=.5*sz*sz*(v-L*ez*(1+.5*ez));
  return out.set(x-Math.sign(dx)*shortenX,-drop,z-Math.sign(dz)*shortenZ);
}

// Local coordinates in metres. The stock keeps a trace of the roller at
// the top and a much smaller turn at the two free corners. Always positive
// and identical between sheets, so a stack follows the same profile.
export function paperRise(u, v) {
  const edge = 2 * u - 1;
  return .00115 * v ** 6 * (.72 + edge * edge * (.28 - .18 * edge))
    + .00052 * (1 - v) ** 7 * edge ** 2 * (1 + .32 * edge);
}

function ease(t) {
  t = Math.max(0, Math.min(t, 1));
  return t * t * (3 - 2 * t);
}

// Draw the sheet clear of the carriage before lowering it. The trailing
// edge uncurls last. All channels settle without overshooting the desk.
export function deliveryPose(t) {
  const travel = ease(t / .88);
  const settle = ease((t - .28) / .56);
  const flatten = ease((t - .68) / .32);
  const sweep = Math.sin(Math.PI * travel);
  return {
    travel, settle, sweep,
    turn: ease(t / .81),
    release: ease(t / .54),
    arch: .017 * sweep + .009 * (1 - flatten) * ease(t / .34),
    pitch: .085 * (1 - flatten) * ease(t / .48),
    roll: -.095 * sweep,
    lift: .036 * Math.sin(Math.PI * ease(t / .67)),
  };
}

// Minimum vertical correction for the actual curved mesh. Use the same
// scratch vector for all vertices during both manual and automatic placement.
export function sheetClearance(position, rotation, point, x, y, z, floor, desk, surfaces, skin) {
  let lift = 0;
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyQuaternion(rotation);
    const height = surfaces.top(x + point.x, z + point.z);
    const support = height > 0 ? Math.max(floor, desk + height + skin) : floor;
    lift = Math.max(lift, support - (y + point.y));
  }
  return lift;
}
