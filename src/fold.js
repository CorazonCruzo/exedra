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
