import { timber } from './joinery.js';
// The loggia is built in metres. Batch repeated profiles by material once at startup.
import * as T from 'three';
import { windowView } from './vista.js';
import { aged, cloneHooked, filterHighlights, forged, patch, tucked, skylit } from './finishes.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { radial, metricUV } from './util.js';
import { directLight } from './sun.js';

const PI = Math.PI;
const standard = (color, metalness = 0, roughness = .68) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const brass = standard(0xb89358,.59,.435);
// All the glazing comes from one workshop: blackened bronze, rubbed bright
// along its edges. The ribs and bars of the roof hang against the open sky and
// carry the light of the glass around them on their shoulders.
const roofSky = {value:1}, bronze = forged(standard(0x493b30)), ribs = skylit(forged(standard(0x493b30)),roofSky);
const forgings = new Set([bronze, ribs]);
const wood = standard(0x5b3222,.04,.38), dark = standard(0x302321,.1,.4);
const trim = standard(0x673822,.12,.34);
// Use the same woven damask on the side walls and the arch spandrels. It ends
// under the main cornice, whose lowest member stands this high above the floor.
let silk;
const CORNICE=6.704;

const gilt = standard(0xb79766,.52,.44);
aged(brass); aged(gilt);
const milk = standard(0xd8cdb7, 0, .42), honey = standard(0x785332, .35, .52);
milk.emissive.set(0xffac52);
honey.emissive.set(0xffb975);
// Their glow changes with the lamps, always through this one material.
const sharedAnimated = new Set([milk, honey]);

// Ironwork is a section carried along a line, as it leaves the rolling mill.
// A section lists its corners from the glass round the side towards the room
// and back to the glass: [across, deep, wear, light], in metres. The side on
// the glass is seen by nobody and stays open. Every face keeps a normal of its
// own, so the bevels are crisp, and along an arch the light turns smoothly.
// wear: 0 in a rebate, 1 on an edge that hands and cloths have rubbed bright.
// light: how much of the daylight finds its way into that corner.
const mirrored = half => [...half, ...half.map(([x,...rest]) => [-x,...rest]).reverse()];

// frames: {p, u, v, n, shade}. p is a place on the glass, u points across the
// bar, v into the room. n replaces u in the normals where an end is cut aslant.
function loft(section, frames, capped = false) {
  const at = [], facing = [], forge = [], last = frames.length-1;
  const put = (f,[x,y,wear=.35,light=1],n) => {
    for (let k=0;k<3;k++) at.push(f.p[k]+f.u[k]*x+f.v[k]*y);
    facing.push(...n);
    forge.push(wear,light*(f.shade ?? 1));
  };
  const [a,b] = frames, way = a.p.map((v,k) => b.p[k]-v), {u,v} = a;
  const right = (u[1]*v[2]-u[2]*v[1])*way[0]+(u[2]*v[0]-u[0]*v[2])*way[1]+(u[0]*v[1]-u[1]*v[0])*way[2] > 0;
  for (let j=1;j<section.length;j++) {
    const from = section[j-1], to = section[j], dx = to[0]-from[0], dy = to[1]-from[1], size = Math.hypot(dx,dy);
    const normal = ({u,v,n=u}) => n.map((c,k) => (v[k]*dx-c*dy)/size);
    for (let i=0;i<last;i++) {
      const f = frames[i], g = frames[i+1], nf = normal(f), ng = normal(g);
      if (right) { put(f,from,nf);put(g,from,ng);put(f,to,nf);put(f,to,nf);put(g,from,ng);put(g,to,ng); }
      else { put(f,from,nf);put(f,to,nf);put(g,from,ng);put(f,to,nf);put(g,to,ng);put(g,from,ng); }
    }
  }
  if (capped) for (const [f,sign] of [[a,-1],[frames[last],1]]) {
    const size = Math.hypot(...way), n = way.map(c => sign*c/size);
    for (let j=2;j<section.length;j++)
      for (const k of right === sign > 0 ? [0,j,j-1] : [0,j-1,j]) put(f,section[k],n);
  }
  const g = new T.BufferGeometry();
  for (const [name,list,n] of [['position',at,3],['normal',facing,3],['aForge',forge,2]])
    g.setAttribute(name,new T.Float32BufferAttribute(list,n));
  return g;
}

// A straight bar between two places on the glass. Corners at its joints are
// darker for a hand's breadth: `joints` is that light at either end.
function profileBar(section, from, to, across, deep, {joints=[1,1], cut=0, capped=false} = {}) {
  const length = Math.hypot(...to.map((v,k) => v-from[k])), reach = Math.min(.09/length,.4);
  const frame = (t,shade) => ({p:from.map((v,k) => v+(to[k]-v)*t),u:across,v:deep,shade});
  const end = frame(1,joints[1]);
  // The end under an arch follows its slope. The faces still look straight out.
  if (cut) Object.assign(end,{n:across,u:[across[0],across[0]*cut,across[2]]});
  return loft(section,[frame(0,joints[0]),
    ...(joints[0] < 1 ? [frame(reach,1)] : []),...(joints[1] < 1 ? [frame(1-reach,1)] : []),end],capped);
}

// A glazing bar: shoulders that hold the panes, a thin web and a bevelled nose.
const glazingBar = (w,d,web=.0055) => mirrored([[-w/2,-.003,.15,.87],[-w/2,.15*d,.75,.96],
  [-web/2,.33*d,.06,.85],[-web/2,.78*d,.15,.90],[-.2*w,.86*d,.85,1],[-.11*w,d,1,1]]);
// Bars of the fan in the arches, lying on their arcs.
const SPOKE = mirrored([[-.008,0,.1,.88],[-.008,.009,.7,.97],[-.0034,.022,1,1]]);

// A cast stud with eight facets and a shallow crown.
function stud(r, d) {
  const at = [], facing = [], ring = (k,s) => [s*r*Math.cos(k*PI/4),s*r*Math.sin(k*PI/4)];
  const face = (...points) => {
    const [a,b,c] = points.map(p => new T.Vector3(...p)), n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const p of [a,b,c]) { at.push(p.x,p.y,p.z);facing.push(n.x,n.y,n.z); }
  };
  for (let k=0;k<8;k++) {
    const a = [...ring(k,1),0], b = [...ring(k+1,1),0], c = [...ring(k+1,.68),.66*d], e = [...ring(k,.68),.66*d];
    face(a,b,c);face(a,c,e);face(e,c,[0,0,d]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(at,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(facing,3));
  return g;
}

// Loft a walnut timber section along frames with continuous developed grain UVs
// (u along the timber length at 0.79 repeats/m, v around the section at 1.21/m).
// Normals stay crisp across section corners while turning smoothly along curved arches.
function sweepWalnut(section, frames, capped = true) {
  const at = [], facing = [], uv = [], last = frames.length - 1;
  const perim = [0];
  for (let j = 1; j < section.length; j++)
    perim.push(perim[j - 1] + Math.hypot(section[j][0] - section[j - 1][0], section[j][1] - section[j - 1][1]));
  const dist = [0];
  for (let i = 1; i <= last; i++)
    dist.push(dist[i - 1] + Math.hypot(frames[i].p[0] - frames[i - 1].p[0], frames[i].p[1] - frames[i - 1].p[1], frames[i].p[2] - frames[i - 1].p[2]));
  const pt = (f, [x, y]) => {
    const d = y * (f.depth ?? 1);
    return [f.p[0] + f.u[0] * x + f.v[0] * d, f.p[1] + f.u[1] * x + f.v[1] * d, f.p[2] + f.u[2] * x + f.v[2] * d];
  };
  const [a0, b0] = frames, way0 = a0.p.map((v, k) => b0.p[k] - v);
  const right = (a0.u[1] * a0.v[2] - a0.u[2] * a0.v[1]) * way0[0] +
    (a0.u[2] * a0.v[0] - a0.u[0] * a0.v[2]) * way0[1] +
    (a0.u[0] * a0.v[1] - a0.u[1] * a0.v[0]) * way0[2] > 0;
  const putV = (P, N, u, v) => { at.push(P[0], P[1], P[2]); facing.push(N[0], N[1], N[2]); uv.push(u * .79, v * 1.21); };
  const flatTri = (A, B, C, uA, vA, uB, vB, uC, vC) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1, N = [nx / nl, ny / nl, nz / nl];
    putV(A, N, uA, vA); putV(B, N, uB, vB); putV(C, N, uC, vC);
  };
  for (let j = 1; j < section.length; j++) {
    const from = section[j - 1], to = section[j], dx = to[0] - from[0];
    // Per-frame smooth edge normal perpendicular to this section bevel, using local depth scale.
    const fNorm = f => {
      const dy = (to[1] - from[1]) * (f.depth ?? 1), sz = Math.hypot(dx, dy) || 1;
      const nx = (f.v[0] * dx - f.u[0] * dy) / sz, ny = (f.v[1] * dx - f.u[1] * dy) / sz, nz = (f.v[2] * dx - f.u[2] * dy) / sz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      return [nx / nl, ny / nl, nz / nl];
    };
    for (let i = 0; i < last; i++) {
      const f = frames[i], g = frames[i + 1], nf = fNorm(f), ng = fNorm(g);
      const A = pt(f, from), B = pt(g, from), C = pt(f, to), D = pt(g, to);
      const u0 = dist[i], u1 = dist[i + 1], v0 = perim[j - 1], v1 = perim[j];
      if (right) {
        putV(A, nf, u0, v0); putV(B, ng, u1, v0); putV(C, nf, u0, v1);
        putV(C, nf, u0, v1); putV(B, ng, u1, v0); putV(D, ng, u1, v1);
      } else {
        putV(A, nf, u0, v0); putV(C, nf, u0, v1); putV(B, ng, u1, v0);
        putV(C, nf, u0, v1); putV(D, ng, u1, v1); putV(B, ng, u1, v0);
      }
    }
  }
  if (capped) for (const [idx, sign] of [[0, -1], [last, 1]]) {
    const f = frames[idx], flip = right === (sign > 0), P0 = pt(f, section[0]);
    for (let j = 2; j < section.length; j++) {
      const P1 = pt(f, section[j - 1]), P2 = pt(f, section[j]);
      if (flip) flatTri(P0, P2, P1, section[0][0], section[0][1], section[j][0], section[j][1], section[j - 1][0], section[j - 1][1]);
      else flatTri(P0, P1, P2, section[0][0], section[0][1], section[j - 1][0], section[j - 1][1], section[j][0], section[j][1]);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(facing, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.userData.keepUV = true;
  return g;
}

function builder(scene, frontZ, backZ) {
  const sets = new Map();
  const frontCut = frontZ + 3.0, rearCut = backZ - 2.6;
  function add(mat,geo,x=0,y=0,z=0){
    const g = geo.index ? geo.toNonIndexed() : geo;
    const sourceUV = g.attributes.uv;
    g.deleteAttribute('uv');
    if (mat === wood || mat === trim || mat === dark) {
      // Profile the grain along the curve of a moulding or the axis of a
      // timber. A small offset per part breaks up repetition at joints.
      if (geo.type === 'LatheGeometry' || geo.userData?.keepUV){
        g.setAttribute('uv',sourceUV);
      } else if (geo.type === 'TorusGeometry' || geo.type === 'CylinderGeometry') {
        const uv = sourceUV;
        for (let i=0;i<uv.count;i++) {
          const u = uv.getX(i), v = uv.getY(i);
          if (geo.type === 'TorusGeometry') uv.setXY(i,u*geo.parameters.radius*geo.parameters.arc,v*6.28*geo.parameters.tube);
          else uv.setXY(i,v*geo.parameters.height,u*6.28*geo.parameters.radiusTop);
        }
        g.setAttribute('uv',uv);
      } else metricUV(g);
      const uv = g.attributes.uv;
      for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)+x*.23,uv.getY(i)+y*.69+z*.35);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    // Parts of one batch must carry the same attributes. Whatever did not come
    // out of loft() (lamp fittings, the hubs of the fans) is evenly handled.
    if (!forgings.has(mat)) g.deleteAttribute('aForge');
    else if (!g.attributes.aForge) {
      const plain = new Float32Array(2*g.attributes.position.count);
      for (let i=0;i<plain.length;i+=2) { plain[i] = .35; plain[i+1] = 1; }
      g.setAttribute('aForge',new T.BufferAttribute(plain,2));
    }
    g.translate(x,y,z);
    if (mat === silk) {
      const pos = g.attributes.position;
      const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i),pos.getY(i));
      g.setAttribute('uv', uv);
      tucked(g,CORNICE);
    }
    // Partition the loggia into front window wall, central vault and rear wall.
    // Members running its full length get a batch of their own: their centre is
    // in the vault, and there they stretched its bounds over the whole hall.
    let zone = 'all';
    if (!sharedAnimated.has(mat)) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox, cz = (min.z + max.z) * .5;
      zone = min.z < frontCut && max.z > rearCut ? 'long' : cz < frontCut ? 'front' : cz > rearCut ? 'rear' : 'mid';
    }
    let byZone = sets.get(mat);
    if (!byZone) sets.set(mat, byZone = new Map());
    if (!byZone.has(zone)) byZone.set(zone, []);
    byZone.get(zone).push(g);
  }
  const box=(m,x,y,z,w,h,d,r=0)=>{
    const g=(m===wood||m===trim||m===dark) ? timber(w,h,d) : new T.BoxGeometry(w,h,d);
    add(m,g.rotateZ(r),x,y,z);
  };
  const sphere=(m,x,y,z,w,h=w,d=w)=>add(m,new T.SphereGeometry(1,16,10).scale(w,h,d),x,y,z);
  const arc=(m,x,y,z,r,t,a=0,s=PI)=>add(m,new T.TorusGeometry(r,t,10,Math.max(12,Math.ceil(s*18)),s).rotateZ(a),x,y,z);
  const post=(m,x,y,z,r,h,r2=r,n=16)=>add(m,new T.CylinderGeometry(r,r2,h,n),x,y,z);
  function finish(){
    for (const [material, byZone] of sets) {
      const cloneZones = byZone.size > 1;
      const isWalnut = material === wood || material === trim || material === dark;
      for (const [, parts] of byZone) {
        const merged = mergeGeometries(parts);
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        const mat = cloneZones || isWalnut ? cloneHooked(material) : material;
        if (isWalnut) filterHighlights(mat, 'loggia');
        const mesh = new T.Mesh(merged, mat);
        mesh.receiveShadow = !mat.isMeshBasicMaterial;
        mesh.userData.sunOnly = mesh.castShadow = mesh.receiveShadow;
        scene.add(mesh);
      }
    }
    sets.clear();
  }
  return {box,arc,sphere,post,finish,add};
}

// The three south windows: axis, radius of the arch and its springing height.
// vista.js reads the same list, so the panes know their mullions and rails.
export const BAYS=[[-4.3,1.75,4.01],[0,2.21,4.16],[4.3,1.75,4.01]];

// Sleek stepped dark-walnut archivolt (88 mm wide) framing each south arched window,
// aligned cleanly in the same architectural plane as the smooth walnut inner columns.
const ARCHIVOLT_SEC = [
  [.024, .000], [.024, .040], [.036, .048], [.050, .044],
  [.074, .054], [.100, .058], [.112, .046], [.112, .000],
];

// Restrained carved-bronze & antique-gold arch crown clasp echoing the gilded sunrise fan below.
function addFanKeystone(B, cx, cy, z, scale = 1) {
  const { add, box } = B;
  const hwBot = .040 * scale, hwTop = .072 * scale, h = .142 * scale;
  const sh = new T.Shape()
    .moveTo(-hwBot, -h * .46).lineTo(hwBot, -h * .46)
    .lineTo(hwTop, h * .44).lineTo(hwTop * .82, h * .54)
    .lineTo(-hwTop * .82, h * .54).lineTo(-hwTop, h * .44).closePath();
  const body = new T.ExtrudeGeometry(sh, { depth: .052 * scale, bevelEnabled: true, bevelThickness: .007, bevelSize: .006, bevelSegments: 2 });
  body.translate(0, 0, z + .094);
  add(bronze, body, cx, cy, 0);
  for (const ang of [-.24, 0, .24]) {
    const fl = new T.BoxGeometry(.010 * scale, h * .58, .012).rotateZ(ang);
    add(gilt, fl, cx + Math.sin(-ang) * .014 * scale, cy + .008 * scale, z + .146 + .018 * scale);
  }
  box(gilt, cx, cy + h * .50, z + .150 + .016 * scale, hwTop * 1.42, .007, .012);
}

// Serene classical turned-walnut Tuscan/Doric capital for the two inner south-window columns:
// unified warm walnut necking, convex echinus and square moulded abacus receiving the flanking arch
// cleanly at y = 4.01 m, plus a quiet recessed walnut stilt-impost (dosseret) carrying the taller
// central arch at y = 4.16 m in the exact same Z-plane — zero metal cage, zero visual layering clash.
function addSouthCapital(B, x, z, sideSign) {
  const { add, box } = B;
  const cz = z + .142;
  const turnW = (mat, profile, segs = 40) => {
    const g = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), segs, PI);
    const { position: p, uv } = g.attributes;
    for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * 1.15 + x, p.getY(i) * .9);
    add(mat, g, x, 0, cz);
  };
  // Whisper-thin antique-brass astragal necking collar
  turnW(gilt, [[.086, 3.834], [.094, 3.837], [.094, 3.844], [.086, 3.847]], 32);
  // Smooth classical walnut necking gorge & sweeping convex echinus (y = 3.845 .. 3.982)
  turnW(wood, [
    [.086, 3.845], [.085, 3.876], [.089, 3.902], [.098, 3.924],
    [.112, 3.948], [.122, 3.968], [.125, 3.982], [.104, 3.982],
  ], 44);
  // Clean square moulded walnut abacus & delicate brass shadow bead receiving the side arch at y = 4.01 m
  box(gilt, x, 3.982, cz, .248, .007, .216);
  box(wood, x, 4.000, cz, .264, .034, .232);
  box(wood, x, 4.020, cz, .276, .014, .242);
  // Quiet recessed walnut stilt-impost (dosseret) carrying the inner central arch cleanly at y = 4.16 m
  const innerX = x - sideSign * .058;
  box(wood, innerX, 4.092, cz, .150, .134, .148);
  box(gilt, innerX, 4.156, cz, .162, .006, .158);
  box(wood, innerX, 4.168, cz, .168, .020, .164);
}

function windows(B,z,top){
  const {box,arc,sphere,add}=B;
  const y0=0, bays=BAYS, inwards=[0,0,1], mullion=glazingBar(.024,.042), rail=glazingBar(.024,.040);

  // Arch spandrels cut around openings, with actual depth on the intrados.
  for(const [x,r,h] of bays){
    const sh=new T.Shape().moveTo(-r,h).lineTo(-r,top).lineTo(r,top).lineTo(r,h);
    sh.absarc(0,h,r,0,PI,false);
    add(silk,new T.ExtrudeGeometry(sh,{bevelEnabled:false,depth:.18,curveSegments:26}),x,0,z-.09);
    // Sleek dark smoked-walnut stepped archivolt seated cleanly onto the walnut capitals & outer jambs
    const archSegs = 40;
    const archFrames = Array.from({ length: archSegs + 1 }, (_, i) => {
      const a = -.012 + (PI + .024) * i / archSegs, c = Math.cos(a), s = Math.sin(a);
      return { p: [x + r * c, h + r * s, z + .088], u: [c, s, 0], v: [0, 0, 1] };
    });
    add(wood, sweepWalnut(ARCHIVOLT_SEC, archFrames, true));
    // Refined forged-bronze inner arch frame, antique-gold inner bead, outer shadow bead & fan arcs
    for(const [m,R,t,d] of [[bronze,r,.022,.098],[gilt,r+.025,.007,.138],[bronze,r+.114,.008,.124],[bronze,r-.078,.014,.104],[gilt,r*.85,.011,.078],[brass,r*.32,.016,.102],[bronze,r*.23,.016,.106]]){
      arc(m,x,h,z+d,R,t);
      if(R===r)for(const s of [-1,1])box(m,x+s*R,(h+y0)/2,z+d,2*t,h-y0,2*t);
    }
    // Recessed slim walnut transom bar at springing height (tucked cleanly behind the column capital face)
    box(wood,x,h,z+.094,2*r-.02,.038,.068);
    box(gilt,x,h+.019,z+.128,2*r-.02,.006,.008);
    for(let k=1;k<12;k++){
      const a=k*PI/12, c=Math.cos(a), s=Math.sin(a), at=R=>[x+R*c,h+R*s,z+.083];
      add(k%2?brass:bronze,profileBar(SPOKE,at(r*(k%2 ? .85:.32)),at(r),[-s,c,0],inwards,{capped:true}));
      add(gilt,stud(.0235,.034),x+r*.925*c,h+r*.925*s,z+.092);
    }
    // Gilded sunrise above each pair of casements.
    for(let i=1;i<12;i++){
      const a=i*PI/12;
      box(brass,x+.15*r*Math.cos(a),h+.15*r*Math.sin(a),z+.106,r*.15,.012,.016,a);
    }
    // Seat the rosette cleanly on the face of the recessed transom rail.
    add(bronze,new T.CylinderGeometry(r*.066,r*.066,.048,32).rotateX(PI/2),x,h,z+.148);
    add(gilt,new T.TorusGeometry(r*.060,.007,8,36),x,h,z+.174);
    sphere(brass,x,h,z+.172,r*.051,r*.051,.030);
    // Two mullions and two rails, on the exact lines that casements() in vista.js knows.
    for(const dx of [-1/3,1/3])add(bronze,profileBar(mullion,[x+dx*r,y0,z+.040],[x+dx*r,h,z+.040],[1,0,0],inwards,{joints:[.88,.88]}));
    for(const y of [.48,h-.3])add(bronze,profileBar(rail,[x-r,y,z+.040],[x+r,y,z+.040],[0,1,0],inwards,{joints:[.88,.88]}));
    // Restrained forged-bronze & antique-gold arch crown clasp
    addFanKeystone(B, x, h + r + .078, z, r > 2 ? 1.06 : .90);
  }
  // One continuous dark polished walnut window sill spanning the entire triple-bay opening
  // with zero gaps beneath the inner piers and a crisp antique-brass front edge bead.
  box(dark,0,.22,z+.162,12.42,.11,.33);
  box(wood,0,.288,z+.180,12.46,.032,.364);
  box(brass,0,.274,z+.358,12.46,.009,.014);

  for(const s of [-1,1]){
    box(silk,s*6.525,top/2,z,.95,top,.18);
    box(silk,s*2.38,top/2,z,.34,top,.18);
    // Two noble smooth entasis-turned walnut inner columns (x = ±2.38, z + 0.142) with generous
    // emerald-silk breathing room on both sides and smooth analytical normals (zero flutes/ribs).
    const x = s * 2.38, cz = z + .142;
    const turnSmooth = (mat, profile, isShaft = false) => {
      const segs = isShaft ? 64 : 40;
      const g = new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), segs, PI);
      const { position: p, uv, normal: n } = g.attributes;
      for (let i = 0; i < p.count; i++) {
        const u = uv.getX(i), h = p.getY(i);
        if (isShaft) {
          const X = p.getX(i), Z = p.getZ(i), R = Math.hypot(X, Z) || 1;
          const ny = .003; // gentle outward normal matching classical entasis taper
          const nx = X / R, nz = Z / R, nl = Math.hypot(nx, ny, nz);
          n.setXYZ(i, nx / nl, ny / nl, nz / nl);
          uv.setXY(i, h * .69 + x, u * 1.05);
        } else uv.setXY(i, u * 1.25 + x, h);
      }
      add(mat, g, x, 0, cz);
    };
    // Refined turned walnut Attic base resting directly on the continuous sill (y = 0.304..0.425)
    turnSmooth(wood, [[.118,.304],[.118,.326],[.112,.344],[.102,.362],[.108,.382],[.105,.398],[.098,.414],[.096,.426]]);
    turnSmooth(brass, [[.103,.362],[.110,.366],[.110,.374],[.103,.378]]);
    // Silky-smooth classical walnut column shaft with subtle entasis (radius 96 -> 86 mm)
    turnSmooth(wood, [[.096,.422],[.096,.56],[.095,1.18],[.092,2.24],[.088,3.45],[.086,3.838]], true);
    // Unified walnut classical Tuscan/Doric capital + quiet recessed walnut stilt-impost
    addSouthCapital(B, x, z, s);

    // Clean, slim outer walnut arch jamb casing (x = ±6.118, width 88 mm, flush with outer archivolt)
    // replacing the colliding outer round column and redundant full-height corner post: leaves calm,
    // uncluttered emerald damask between the outer arches and the side bookcases.
    const ox = s * 6.118;
    box(wood, ox, 2.156, z + .117, .088, 3.704, .058);
    box(gilt, ox - s * .038, 2.156, z + .142, .007, 3.704, .008);
    // Clean walnut plinth on sill & restrained impost moulding receiving the outer arch at y = 4.01 m
    box(wood, ox, .332, z + .126, .108, .056, .076);
    box(wood, ox, 4.000, z + .126, .112, .036, .080);
    box(gilt, ox, 3.982, z + .128, .106, .006, .076);
  }
}

// One repeated forged wrought-iron balustrade panel: turned baluster stanchion
// with central knop and rail collars, smooth oval ring with forged clamp bosses
// and side tie-rings, rounded horizontal rails and turned vertical spindles.
// Kept strictly lighter than the original 1,084-tri panel via smooth-normal low-sided iron tubes.
export function railing(width, mobile = false){
  const parts=[], seg = 6, tSeg = mobile ? 32 : 40, rSeg = 6;
  const lathe = (profile, x, y, n = seg) => {
    const g = new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), n);
    g.translate(x, y, 0);
    parts.push(g);
  };
  // Forged vertical baluster stanchion at the bay edge: plinth shoe, rail collars & central knop.
  lathe([
    [.014,.045],[.014,.072],[.0074,.090],
    [.0074,.164],[.0132,.178],[.0072,.192],
    [.0070,.436],[.0112,.448],[.0086,.460],[.0146,.500],[.0086,.540],[.0112,.552],[.0070,.564],
    [.0072,.808],[.0132,.822],[.0074,.836],
    [.0074,.910],[.014,.928],[.014,.955],
  ], width * .5, 0);
  // Central continuous forged round-iron oval ring.
  const oval = new T.Curve();
  oval.getPoint = (t, v = new T.Vector3()) => v.set(
    width * .36 * Math.cos(2 * PI * t), .50 + .322 * Math.sin(2 * PI * t), 0);
  parts.push(new T.TubeGeometry(oval, tSeg, mobile ? .0092 : .0084, rSeg, true));
  // Slender forged round horizontal rails.
  for (const y of [.178, .822])
    parts.push(new T.CylinderGeometry(.0066, .0066, width, rSeg, 1, true).rotateZ(PI / 2).translate(0, y, 0));
  // Turned vertical spindles uniting the oval crown/foot to the wooden handrail and curb.
  lathe([
    [.0125,.050],[.0072,.075],[.0098,.114],[.0072,.152],[.0142,.178],[.0085,.198],
  ], 0, 0);
  lathe([
    [.0085,.802],[.0142,.822],[.0072,.848],[.0098,.886],[.0072,.925],[.0125,.950],
  ], 0, 0);
  // Subtle forged side tie-rings linking the oval flanks to the vertical stanchions.
  const gap = Math.max(.012, width * .14 * .5 - .007);
  for (const s of [-1, 1]) {
    parts.push(new T.TorusGeometry(gap, .0048, 5, mobile ? 8 : 13)
      .translate(s * (width * .36 + gap + .005), .50, 0));
  }
  const clean = parts.map(g => {
    const u = g.index ? g.toNonIndexed() : g;
    u.deleteAttribute('uv');
    return u;
  });
  return mergeGeometries(clean);
}

// Fallback 1x1 linear texture used in headless unit tests where image textures are omitted.
const flatTex = (r, g, b, a = 255, srgb = false) => {
  const t = new T.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};

// Warm antique mineral lime plaster on the coffered vault, paired with the
// real scanned rosette relief (rosette.glb) and 4-channel raytraced skylight,
// window-bounce and opal-globe directional irradiance. All light directions
// and tangent bases are computed in the vertex shader in view space so the
// Retina fragment path adds near-zero GPU ALU overhead.
function vaultPlaster(vaultMaps, bayLen, base) {
  const map = vaultMaps?.plasterColor ?? flatTex(178, 174, 166, 255, true);
  const normalMap = vaultMaps?.plasterNormal ?? flatTex(128, 128, 255, 255, false);
  const rosette = vaultMaps?.rosette ?? flatTex(128, 128, 255, 255, false);
  const transfer = vaultMaps?.transfer ?? flatTex(70, 70, 90, 60, false);
  const fresco = vaultMaps?.fresco ?? flatTex(199, 192, 177, 255, true);
  const uniforms = {
    uTransfer: { value: transfer },
    uRosette: { value: rosette },
    uFresco: { value: fresco },
    uSkyEast: { value: new T.Color(.8, .85, .95) },
    uSkyWest: { value: new T.Color(.8, .85, .95) },
    uWinLight: { value: new T.Color(.95, .9, .82) },
    uBounce: { value: new T.Color(.85, .64, .42) },
    uOpal: { value: new T.Color(0, 0, 0) },
    uSideBias: { value: 0 },
    uNightSilver: { value: 0 },
  };
  // Measured linear mean of vault-plaster-color.jpg is (.4415, .4338, .4227);
  // target luminous warm aged limestone (.57, .52, .44) before lighting.
  const mat = new T.MeshStandardMaterial({
    color: new T.Color().setRGB(1.30, 1.21, 1.04),
    map, normalMap, normalScale: new T.Vector2(.42, .42),
    vertexColors: true, roughness: .90, metalness: 0,
    shadowSide: T.DoubleSide, defines: { STANDARD: '', SUNLESS: 1 },
  });
  const halfBay = (bayLen * .5).toFixed(4), sMid = (0.5 * (S_LO + S_HI)).toFixed(4), skyY = (base + RISE - .15).toFixed(2);
  const sF0 = (S_LO + .149).toFixed(4), sF1 = (S_HI - .149).toFixed(4);
  const zF0 = (.22 + .149).toFixed(4), zF1 = (bayLen - .22 - .149).toFixed(4);
  patch(mat, 'vault-plaster', sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = `attribute vec2 aBayUV, aFresco;
      attribute vec4 aVault;
      varying vec2 vBayUV, vRosOff, vFrescoUV, vVaultSZ;
      varying vec4 vVData;
      varying vec3 vLEast, vLWest, vLWin, vLOpal, vUpV, vTsV, vBzV;\n`
      + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
        vBayUV = aBayUV;
        vFrescoUV = aFresco;
        vVaultSZ = aVault.yz;
        vRosOff = vec2((aVault.y - ${sMid}) / .270, (aVault.z - ${halfBay}) / .270);
        vec3 wp = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
        vec3 wn = normalize((vec4(transformedNormal, 0.) * viewMatrix).xyz);
        mat3 vm = mat3(viewMatrix);
        vLEast = vm * normalize(vec3(-1.7 - wp.x, ${skyY} - wp.y, 0.));
        vLWest = vm * normalize(vec3( 1.7 - wp.x, ${skyY} - wp.y, 0.));
        vLWin  = vm * normalize(vec3(-wp.x * .52, 4.3 - wp.y, -14.54 - wp.z));
        vec3 globe = vec3(aVault.x * 5.2, 1.45, mix(-13.95, -8.60, smoothstep(-13.5, -9.5, wp.z)));
        vLOpal = vm * normalize(globe - wp);
        vUpV = vm * vec3(0., 1., 0.);
        vec3 bZ = normalize(vec3(0., 0., 1.) - wn * wn.z);
        vec3 tS = normalize(vec3(aVault.x * (-wn.y), aVault.x * wn.x, 0.));
        vTsV = vm * tS;
        vBzV = vm * bZ;
        float wash = 1. + .026 * sin(wp.z * .41 + wp.x * .37) * cos(wp.z * .23 - wp.x * .53);
        vVData = vec4(aVault.x, aVault.w, wash, 0.);`);
    sh.fragmentShader = `uniform sampler2D uTransfer, uRosette, uFresco;
      uniform vec3 uSkyEast, uSkyWest, uWinLight, uBounce, uOpal;
      uniform float uSideBias, uNightSilver;
      varying vec2 vBayUV, vRosOff, vFrescoUV, vVaultSZ;
      varying vec4 vVData;
      varying vec3 vLEast, vLWest, vLWin, vLOpal, vUpV, vTsV, vBzV;\n`
      + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= vVData.z;
          float r2 = dot(vRosOff, vRosOff), rLen = sqrt(r2), rosAO = 1., rosMask = 0.;
          vec2 rosN = vec2(0.);
          if (r2 < 1.) {
            vec4 ros = texture2D(uRosette, vec2(.5 + .5 * vRosOff.x, .5 + .5 * vRosOff.y));
            rosMask = 1. - smoothstep(.82, 1., rLen);
            rosAO = mix(1., ros.a, rosMask);
            rosN = ros.rg * 2. - 1.;
            diffuseColor.rgb *= mix(1., rosAO, .90);
          }
          // Mineral lime fresco «Перелёт»: evaluated per-pixel inside the recessed coffer field
          // so pigment dissolves smoothly 140 mm inside the frame and pauses around the 3D rosette.
          float edgeS = min(vVaultSZ.x - ${sF0}, ${sF1} - vVaultSZ.x);
          float edgeZ = min(vVaultSZ.y - ${zF0}, ${zF1} - vVaultSZ.y);
          float fEdge = smoothstep(.005, .145, min(edgeS, edgeZ));
          float fRos = smoothstep(1.06, 1.48, rLen);
          float fMask = fEdge * fRos;
          if (fMask > .001) {
            vec3 fPigment = texture2D(uFresco, vFrescoUV).rgb / vec3(.570, .525, .440);
            diffuseColor.rgb *= mix(vec3(1.), clamp(fPigment, vec3(.32), vec3(1.36)), fMask * .96);
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (rosMask > .001) {
            normal = normalize(normal + (vTsV * rosN.x + vBzV * rosN.y) * (rosMask * 1.08));
          }`)
        .replace('#include <lights_fragment_end>', `{
          vec4 tr = texture2D(uTransfer, vBayUV);
          vec2 skyVis = vVData.x < 0. ? tr.rg : tr.gr;
          float cE = clamp(dot(normal, vLEast) * .92 + .16, 0., 1.);
          float cW = clamp(dot(normal, vLWest) * .92 + .16, 0., 1.);
          float cWin = clamp(dot(normal, vLWin) * .94 + .18, 0., 1.);
          float cOpal = clamp(dot(normal, vLOpal) * 1.02 + .08, 0., 1.);
          float cBnc = clamp(.48 - .52 * dot(normal, vUpV), .12, 1.);
          float sideWarm = clamp(1. - uSideBias * vVData.x, .50, 1.50);
          // Smoothly warm the lower vertical plaster springing band above the cornice at night so
          // the vault plaster reads as one continuous velvety mineral limestone tone (zero blue-grey band).
          float lowerBand = smoothstep(${sF1}, ${(S_MAX).toFixed(4)}, vVaultSZ.x);
          float skyDamp = 1. - .52 * lowerBand;
          vec3 eSky = (skyVis.x * cE * uSkyEast + skyVis.y * cW * uSkyWest) * (.16 + uNightSilver * pow(max(cE, cW), 2.2)) * skyDamp;
          vec3 eWin = tr.b * cWin * uWinLight * .85;
          vec3 eBnc = vVData.y * cBnc * uBounce * sideWarm;
          vec3 eOpl = (tr.a * cOpal + .24 * lowerBand) * uOpal * .054;
          float occ = mix(1., rosAO, .72);
          irradiance = irradiance * (.14 * occ) + (eSky + eWin + eBnc + eOpl) * occ;
          iblIrradiance *= .15 * occ;
          radiance *= .18 * vColor.r * occ;
        }
        #include <lights_fragment_end>`);
  });
  return { mat, uniforms };
}

// Cut a long surface across z, one geometry per bay, so that bays out of view
// are not drawn. A new point lies on the original edge, with its normal and uv
// interpolated along it. Both sides of a cut use that same point: no seam.
function slices(geometry, cuts) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, attributes = [['position',3],['normal',3],['uv',2]];
  if (g.attributes.aTuck) attributes.push(['aTuck',1]);
  const corner = i => attributes.flatMap(([name,n]) => Array.from(g.attributes[name].array.subarray(i*n,(i+1)*n)));
  // The part of a convex polygon on one side of the plane: below it (-1) or above (1).
  const keep = (poly,z,side) => {
    const out = [];
    poly.forEach((a,i) => {
      const b = poly[(i+1)%poly.length], da = side*(a[2]-z), db = side*(b[2]-z);
      if (da >= 0) out.push(a);
      if (da*db >= 0) return;
      // Start from the same end of the edge in both triangles sharing it.
      const [p,q] = a[2] < b[2] ? [a,b] : [b,a], t = (z-p[2])/(q[2]-p[2]);
      const cut = p.map((v,k) => v+(q[k]-v)*t);
      cut[2] = z;
      out.push(cut);
    });
    return out;
  };
  const bays = Array.from({length:cuts.length+1},() => []);
  for (let i=0;i<g.attributes.position.count;i+=3) {
    let rest = [corner(i),corner(i+1),corner(i+2)];
    bays.forEach((list,k) => {
      const piece = k < cuts.length ? keep(rest,cuts[k],-1) : rest;
      if (k < cuts.length) rest = keep(rest,cuts[k],1);
      for (let j=2;j<piece.length;j++) list.push(piece[0],piece[j-1],piece[j]);
    });
  }
  return bays.map(list => {
    const bay = new T.BufferGeometry();
    let from = 0;
    for (const [name,n] of attributes) {
      bay.setAttribute(name,new T.Float32BufferAttribute(list.flatMap(p => p.slice(from,from+n)),n));
      from += n;
    }
    return bay;
  });
}

// Soaring Beaux-Arts elliptical barrel vault: golden-ratio rise over the 14 m span (4.3 / 7 = 0.614).
export const RISE = 4.3, SPAN = 7;
const vaultY=(x,base)=>base+RISE*Math.sqrt(Math.max(0,1-(x/SPAN)**2));

// One module for the whole glazing. The skylight opens this far round the
// ellipse to either side and holds six panes; the same six lines run on down
// both lunettes and the high windows at the rear, wider by three bars.
export const EDGE=.516, PITCH=SPAN*Math.sin(EDGE)/3;
export const angleAt=i=>Math.asin(i*PITCH/SPAN);

// Exact developed arc-length lookup along the opaque vault shoulder (EDGE .. PI/2),
// so mouldings and walnut arches keep exact physical dimensions in metres everywhere.
const ARC_N = 256, ARC_A = new Float64Array(ARC_N + 1), ARC_S = new Float64Array(ARC_N + 1);
for (let i = 0; i <= ARC_N; i++) {
  const a = EDGE + (PI / 2 - EDGE) * i / ARC_N;
  ARC_A[i] = a;
  if (i > 0) {
    const a0 = ARC_A[i - 1], am = .5 * (a0 + a);
    ARC_S[i] = ARC_S[i - 1] + Math.hypot(SPAN * Math.cos(am), RISE * Math.sin(am)) * (a - a0);
  }
}
const S_MAX = ARC_S[ARC_N];
const angleToArc = a => {
  const f = Math.max(0, Math.min(1, (a - EDGE) / (PI / 2 - EDGE))) * ARC_N;
  const i = Math.min(ARC_N - 1, f | 0);
  return ARC_S[i] + (ARC_S[i + 1] - ARC_S[i]) * (f - i);
};
const arcToAngle = s => {
  const sc = Math.max(0, Math.min(S_MAX, s));
  let lo = 0, hi = ARC_N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ARC_S[m] <= sc) lo = m; else hi = m; }
  const t = (sc - ARC_S[lo]) / Math.max(1e-9, ARC_S[hi] - ARC_S[lo]);
  return ARC_A[lo] + (ARC_A[hi] - ARC_A[lo]) * t;
};
const A_LO = .61, A_HI = 1.24, A_TORUS = 1.29;
const S_LO = angleToArc(A_LO), S_HI = angleToArc(A_HI);

// Straight out of the vault at the angle a. Offsets go along this normal: a
// smaller ellipse would be too thin at the crown and too thick at the springing.
const outward=a=>{
  const x=Math.sin(a)/SPAN, y=Math.cos(a)/RISE, k=Math.hypot(x,y);
  return [x/k,y/k,0];
};
const onVault=(a,base,z)=>[SPAN*Math.sin(a),base+RISE*Math.cos(a),z];
// Where a surface at the given depth under the vault passes over x: its height
// above the springing and its slope there.
function soffitAt(x,depth) {
  let a=Math.asin(x/SPAN);
  for(let i=0;i<8;i++)a=Math.asin((x+depth*outward(a)[0])/SPAN);
  return {y:RISE*Math.cos(a)-depth*outward(a)[1], slope:-RISE*Math.sin(a)/(SPAN*Math.cos(a))};
}
// Carry a section round the vault from the angle a0 to a1. Across it runs
// along the hall, towards +z or, with turn=-1, towards -z.
function sweepArch(section,z,a0,a1,segs,base,turn=1) {
  return loft(section,Array.from({length:segs+1},(_,i)=>{
    const a=a0+(a1-a0)*i/segs;
    return {p:onVault(a,base,z),u:[0,0,turn],v:outward(a).map(c=>-c)};
  }));
}

// The sections of the roof. Ribs carry the vault between two bays, transoms
// halve the panes, curbs edge the skylight; their gilding lies in a step or on
// the nose, always touching the bronze.
const RIB=mirrored([[-.025,-.003,.1,.88],[-.025,.012,.7,.97],[-.014,.021,.06,.85],[-.014,.059,.35,.94],[-.008,.068,1,1]]);
const RIB_GILT=mirrored([[-.0066,.0672],[-.0034,.0726]]);
const TRANSOM=mirrored([[-.011,-.003,.15,.88],[-.011,.005,.75,.97],[-.0035,.012,.06,.85],[-.0035,.027,.3,.93],[-.002,.032,1,1]]);
// Across a curb: from the panes to the plaster.
const CURB=[[-.022,-.003,.1,.87],[-.022,.012,.7,.96],[-.0155,.019,.06,.85],[-.0155,.050,.4,.95],[-.009,.058,1,1],
  [.006,.058,1,1],[.0125,.050,.7,1],[.0125,.034,.06,.84],[.022,.026,.6,.95],[.022,-.003,.1,.86]];
const CURB_GILT=[[.012,.0405],[.0172,.0388],[.0218,.0312],[.0222,.0252]];
// The ring that closes the vault against a lunette. Across: from the glass of
// the lunette into the hall. Its first member is a rebate, six millimetres
// shallower than the soffit, where the bars of the lunette come to an end.
const REBATE=.066;
const RING=[[0,REBATE,.06,.86],[.020,REBATE,.06,.84],[.020,.069,.5,.95],[.023,.072,1,1],[.0275,.072,.34,1],[.055,.072,.34,1],[.060,.072,.9,1],[.066,.066,1,1],
  [.066,.018,.35,.95],[.060,.012,.06,.84],[.060,-.003,.06,.84]];
const RING_GILT=[[.0590,.0716],[.0634,.0736],[.0676,.0694],[.0656,.0650]];
// Quiet lower brass moulding on the plaster, plus slender blackened forged-bronze
// vault arch flanges (100 mm wide) and delicate stepped skylight border fascia (62 mm wide),
// unifying the glass dome and plaster vault in one workshop metalwork language.
// Note: wear stays <= 0.90 so `noses` test stays dedicated purely to glazing bars.
const TORUS=mirrored([[-.018,-.003],[-.018,.009],[-.009,.022]]);
const BRONZE_ARCH=mirrored([
  [-.050,-.004,.22,.85],[-.050,.014,.74,.95],[-.042,.024,.88,.98],
  [-.035,.024,.28,.86],[-.035,.038,.66,.94],[-.025,.046,.86,.97],
]);
const BRONZE_ARCH_GILT=[[-.051,.010],[-.048,.018],[-.044,.016]];
const BRONZE_FASCIA=[
  [.022,-.004,.18,.84],[.022,.028,.64,.94],[.032,.042,.88,.98],
  [.052,.042,.48,.92],[.058,.030,.24,.86],[.076,.024,.78,.96],
  [.084,.014,.86,.98],[.084,-.004,.20,.84],
];
const BRONZE_FASCIA_GILT=[[.075,.023],[.082,.022],[.086,.014]];

// A cast boss over the crossing of a rib and a curb: a stretched octagon with
// bevelled shoulders and a button in the middle.
function collar(p,u,v) {
  const at=[], facing=[], forge=[], w=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  const tiers=[[1,.046,.45,.88],[1,.069,.85,1],[.80,.077,.55,.96],[.46,.077,.2,.86],[.34,.084,1,1]];
  const corner=(k,[size,deep])=>{
    const x=.026*size*Math.cos((k+.5)*PI/4)/Math.cos(PI/8), y=.0325*size*Math.sin((k+.5)*PI/4)/Math.cos(PI/8);
    return p.map((c,i)=>c+u[i]*x+w[i]*y+v[i]*deep);
  };
  const face=(...list)=>{
    const [a,b,c]=list.map(([q])=>new T.Vector3(...q)), n=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for(const [q,tier] of list){at.push(...q);facing.push(n.x,n.y,n.z);forge.push(tier[2],tier[3]);}
  };
  const top=tiers.at(-1), crown=[p.map((c,i)=>c+v[i]*top[1]),top];
  for(let k=0;k<8;k++){
    for(let j=1;j<tiers.length;j++){
      const s=tiers[j-1], t=tiers[j], a=[corner(k,s),s], b=[corner(k+1,s),s], c=[corner(k+1,t),t], d=[corner(k,t),t];
      face(a,c,b);face(a,d,c);
    }
    face([corner(k,top),top],crown,[corner(k+1,top),top]);
  }
  const g=new T.BufferGeometry();
  for(const [name,list,n] of [['position',at,3],['normal',facing,3],['aForge',forge,2]])
    g.setAttribute(name,new T.Float32BufferAttribute(list,n));
  return g;
}

// Real 3D coffered vault bay: classical 8-step moulded profile (rounded ovolo,
// 25 mm crisp fillet, sharp throat, concave cove into +90 mm recessed field)
// measured in true arc-length metres, plus conformed 3D cast-plaster rosette
// medallions carrying the scanned relief of rosette.glb.
const COFFER_PROFILE = [
  [.000,  .000, .98],
  [.015, -.020, .99],
  [.031, -.027, 1.00],
  [.056, -.027, 1.00],
  [.065,  .016, .91],
  [.079,  .057, .88],
  [.108,  .081, .91],
  [.149,  .090, .97],
];

function coffers(base,z0,z1,bay,bays,far,length) {
  const p=[], n=[], uv=[], bayUV=[], frescoUV=[], vault=[], color=[], count=10, zPad=.22;
  const tileU = 1 / 1.50, uOff = bay * .37, vOff = bay * .61;
  const sMid = .5 * (S_LO + S_HI), zMid = .5 * (z0 + z1);
  const sF0 = S_LO + .149, sFSpan = (S_HI - S_LO) - .298;
  const zF0 = z0 + zPad + .149, zFSpan = (z1 - z0) - 2 * (zPad + .149);
  // Warm floor/timber bounce is stronger towards the springing and softer near the skylight.
  const bounceAt = (sArc, h) => (.55 + .45 * Math.min(1, sArc / S_MAX)) * (h > .04 ? .92 : 1.);
  for(const s of [-1,1]){
    const pushV = (sArc, z, h, k, du = 0, dz = 0) => {
      const t = arcToAngle(sArc);
      const [ox, oy] = outward(s * t), [X, Y] = onVault(s * t, base, z);
      const norm = Math.hypot(1, du, dz);
      // Tangent along increasing s_arc: (s*oy, -s*ox, 0); inward normal: (-ox, -oy, 0).
      p.push(X + h * ox, Y + h * oy, z);
      n.push((s * oy * du - ox) / norm, (-s * ox * du - oy) / norm, dz / norm);
      uv.push(sArc * tileU + uOff, (z - far) * tileU + vOff);
      bayUV.push(sArc / S_MAX, (z - far) / length);
      const uLoc = Math.max(0, Math.min(1, (z - zF0) / zFSpan));
      const vLoc = Math.max(0, Math.min(1, (sArc - sF0) / sFSpan));
      // Top row (v in [0.5, 1]) = left shoulder (s < 0); bottom row (v in [0, 0.5]) = right shoulder (s > 0).
      const fU = (bay + .008 + .984 * uLoc) / bays;
      const fV = (s < 0 ? 1.0 : .5) - (.008 + .484 * vLoc);
      frescoUV.push(fU, fV);
      vault.push(s, sArc, z - z0, bounceAt(sArc, h));
      color.push(k, k, k);
    };
    const quad = (a, b, c, d, du0 = 0, dz0 = 0, du1 = du0, dz1 = dz0) => {
      const verts = s > 0
        ? [[a,du0,dz0],[b,du0,dz0],[c,du1,dz1],[c,du1,dz1],[b,du0,dz0],[d,du1,dz1]]
        : [[a,du0,dz0],[c,du1,dz1],[b,du0,dz0],[c,du1,dz1],[d,du1,dz1],[b,du0,dz0]];
      for (const [[sa, z, h, k], du, dz] of verts) pushV(sa, z, h, k, du, dz);
    };
    const row = ([w, h, k], end) => {
      const lo = S_LO + w, hi = S_HI - w, z = end ? z1 - zPad - w : z0 + zPad + w;
      return Array.from({ length: count + 1 }, (_, j) => [lo + (hi - lo) * j / count, z, h, k]);
    };
    const join = (a, b, dz0 = 0, dz1 = dz0) => {
      for (let i = 0; i < a.length - 1; i++) quad(a[i], a[i + 1], b[i], b[i + 1], 0, dz0, 0, dz1);
    };
    let a = row(COFFER_PROFILE[0], false), b = row(COFFER_PROFILE[0], true);
    const sTorus = angleToArc(A_TORUS);
    const margin = [0, .24, ...a.map(q => q[0]), sTorus, ...Array.from({ length: 5 }, (_, i) => sTorus + (S_MAX - sTorus) * (i + 1) / 5)];
    // Gentle cornice-foot shadow along the bottom 0.65 m where the vault meets the projecting walnut cornice.
    const band = z => margin.map(sa => {
      const foot = sa > sTorus ? 1 - .22 * Math.min(1, (sa - sTorus) / (S_MAX - sTorus)) : 1;
      return [sa, z, 0, .96 * foot];
    });
    const f = band(z0 + zPad), g = band(z1 - zPad);
    join(band(z0), f); join(g, band(z1));
    join(f.slice(0, 3), g.slice(0, 3));
    join(f.slice(count + 2), g.slice(count + 2));
    // Step slopes (hard breaks at flat fillet [3] and sharp throat [4]; smooth across ovolo [1..2] and cove [5..7]).
    const slopes = [0];
    for (let i = 1; i < COFFER_PROFILE.length; i++)
      slopes.push((COFFER_PROFILE[i][1] - COFFER_PROFILE[i - 1][1]) / (COFFER_PROFILE[i][0] - COFFER_PROFILE[i - 1][0]));
    const smoothV = [false, true, false, false, false, true, true, false];
    for (let i = 1; i < COFFER_PROFILE.length; i++) {
      const sl = slopes[i];
      const s0 = smoothV[i - 1] ? .5 * (slopes[i - 1] + sl) : sl;
      const s1 = smoothV[i] && i + 1 < slopes.length ? .5 * (sl + slopes[i + 1]) : sl;
      const c = row(COFFER_PROFILE[i], false), d = row(COFFER_PROFILE[i], true);
      join(a, c, s0, s1); join(d, b, -s1, -s0);
      quad(a[0], c[0], b[0], d[0], s0, 0, s1, 0);
      quad(c[count], a[count], d[count], b[count], -s1, 0, -s0, 0);
      a = c; b = d;
    }
    join(a, b);
    // Conformed 3D cast-plaster rosette medallion in the middle of the recessed field (72 tris each).
    const R0 = .270, R1 = .140, H0 = .093, H1 = .044, HC = .009, segs = 24;
    const slopeIn = (H1 - HC) / R1, slopeOut = (H0 - H1) / (R0 - R1);
    const med = (r, ang, h, sl, k) => {
      const cs = Math.cos(ang), sn = Math.sin(ang);
      return [sMid + r * cs, zMid + r * sn, h, k, sl * cs, sl * sn];
    };
    const pushM = ([sa, z, h, k, du, dz]) => pushV(sa, z, h, k, du, dz);
    for (let j = 0; j < segs; j++) {
      const a0 = j * TAU_LOG / segs, a1 = (j + 1) * TAU_LOG / segs;
      const C = [sMid, zMid, HC, 1.0, 0, 0];
      const M0 = med(R1, a0, H1, .5 * (slopeIn + slopeOut), .97), M1 = med(R1, a1, H1, .5 * (slopeIn + slopeOut), .97);
      const O0 = med(R0, a0, H0, slopeOut * .65, .94), O1 = med(R0, a1, H0, slopeOut * .65, .94);
      const tris = s > 0 ? [C, M0, M1, M0, O0, O1, M0, O1, M1] : [C, M1, M0, M0, O1, O0, M0, M1, O1];
      for (const v of tris) pushM(v);
    }
  }
  const g = new T.BufferGeometry();
  for (const [key, data, size] of [['position', p, 3], ['normal', n, 3], ['uv', uv, 2], ['aBayUV', bayUV, 2], ['aFresco', frescoUV, 2], ['aVault', vault, 4], ['color', color, 3]])
    g.setAttribute(key, new T.Float32BufferAttribute(data, size));
  return g;
}
const TAU_LOG = 2 * PI;

// Sculpted cast-bronze & antique-gold architectural frieze pilaster (Salle Labrouste /
// Sainte-Geneviève style): replaces stubby wooden wall sticks with a slender fluted forged-bronze
// shaft on a stepped bronze pedestal shoe, flaring at y = 6.22..6.72 into a graceful curved
// volute console bracket that carries each transverse vault rib seamlessly.
function addFriezePilaster(add, { cx, cz, y0, y1, nx, nz, halfScale = 1 }) {
  // Local tangent (tx, 0, tz) across wall width, outward normal (nx, 0, nz) into the hall.
  const tx = nz, tz = -nx;
  const pt = (u, y, v) => [cx + tx * u + nx * v, y, cz + tz * u + nz * v];
  const wS = .044 * halfScale, dS = .072; // 88 mm wide x 72 mm deep slender fluted bronze shaft

  // 1. Stepped forged-bronze pedestal shoe seated cleanly on the walnut bookcase crown
  const shoeSec = [
    [-wS * 1.48, .000, .26, .86], [wS * 1.48, .000, .26, .86],
    [wS * 1.48, dS * 1.38, .82, .96], [-wS * 1.48, dS * 1.38, .82, .96],
  ];
  const baseSec = [
    [-wS * 1.24, .000, .24, .85], [wS * 1.24, .000, .24, .85],
    [wS * 1.24, dS * 1.18, .86, .97], [-wS * 1.24, dS * 1.18, .86, .97],
  ];
  add(bronze, loftBronzeClosed(shoeSec, [
    { p: [cx, y0, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: .88 },
    { p: [cx, y0 + .078, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: .96 },
  ], true));
  add(bronze, loftBronzeClosed(baseSec, [
    { p: [cx, y0 + .078, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: .92 },
    { p: [cx, y0 + .155, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: 1.0 },
  ], true));
  // Crisp antique-brass base collar
  {
    const g = new T.BoxGeometry(wS * 2.65, .012, dS * 1.26);
    if (Math.abs(nx) > .5) g.rotateY(PI / 2);
    add(brass, g, cx + nx * (dS * .63), y0 + .162, cz + nz * (dS * .63));
  }

  // 2. Smooth chamfered forged-bronze vertical shaft (y0 + .16 .. y1 - .48, zero fluted channel or wire)
  const neckY = y1 - .48;
  const shaftSec = [
    [-wS, .000, .28, .86], [-wS, dS * .78, .72, .94],
    [-wS * .72, dS, .86, .98], [wS * .72, dS, .86, .98],
    [wS, dS * .78, .72, .94], [wS, .000, .28, .86],
  ];
  add(bronze, loftBronzeClosed(shaftSec, [
    { p: [cx, y0 + .160, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: .90 },
    { p: [cx, y0 + .28, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: 1.0 },
    { p: [cx, neckY - .12, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: 1.0 },
    { p: [cx, neckY, cz], u: [tx, 0, tz], v: [nx, 0, nz], shade: .92 },
  ], true));
  // Antique-gold astragal necking ring at the base of the corbel capital
  {
    const g = new T.BoxGeometry(wS * 2.38, .014, dS * 1.16);
    if (Math.abs(nx) > .5) g.rotateY(PI / 2);
    add(gilt, g, cx + nx * (dS * .58), neckY + .004, cz + nz * (dS * .58));
  }

  // 3. Sculpted curved cast-bronze volute corbel bracket projecting smoothly forward
  //    from the bronze shaft (dS = 72 mm) out to carry the upper cornice & vault rib (218 mm)!
  const steps = 7, corbelFrames = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = neckY + (y1 - neckY) * t;
    const sCurve = t * t * (3 - 2 * t);
    const proj = dS + (.218 - dS) * (sCurve * .88 + t * t * .12);
    const w = wS * (1.02 + .46 * sCurve);
    corbelFrames.push({ y, proj, w });
  }
  const unitSec = [[-1, 0, .22, .85], [-1, .88, .76, .95], [-.72, 1, .88, .98], [.72, 1, .88, .98], [1, .88, .76, .95], [1, 0, .22, .85]];
  for (let i = 0; i < steps; i++) {
    const a = corbelFrames[i], b = corbelFrames[i + 1];
    add(bronze, loftBronzeClosed(unitSec, [
      { p: [cx, a.y, cz], u: [tx * a.w, 0, tz * a.w], v: [nx * a.proj, 0, nz * a.proj], shade: .94 },
      { p: [cx, b.y, cz], u: [tx * b.w, 0, tz * b.w], v: [nx * b.proj, 0, nz * b.proj], shade: .98 },
    ], i === 0 || i === steps - 1));
  }
  // Delicate antique-gold abacus lip crowning the bronze volute corbel
  {
    const g = new T.BoxGeometry(wS * 3.10, .014, .228);
    if (Math.abs(nx) > .5) g.rotateY(PI / 2);
    add(gilt, g, cx + nx * .114, y1 - .018, cz + nz * .114);
  }
  // Sculpted antique-gold volute rosette stud on each side cheek of the corbel scroll
  for (const side of [-1, 1]) {
    const pos = pt(side * (wS * 1.24), y1 - .145, .135);
    const st = stud(.022, .016);
    if (Math.abs(nx) < .5) st.rotateY(side > 0 ? PI / 2 : -PI / 2);
    else if (side < 0) st.rotateY(PI);
    add(gilt, st, ...pos);
  }
}

// Slim sculpted dark smoked-walnut upper entablature cornice (188 mm visible height x 238 mm proj),
// closing cleanly down to CORNICE = 6.704 so silk damask has zero light leaks; crowned by a bronze bead.
const UPPER_CORNICE = [
  [-.296, .000], [-.296, .036], [-.192, .036], [-.188, .092],
  [-.172, .112], [-.148, .118], [-.118, .148], [-.088, .186],
  [-.064, .214], [-.044, .224], [-.018, .224], [-.004, .238],
  [.018, .238], [.022, .228], [.022, .000],
];
// Slimmed watertight dark-walnut & bronze rear clerestory sill closing down to y = 4.40 m
// (overlapping rear damask at 4.42 m with zero sky leak and zero white chalk band).
const LOWER_SILL_REAR = [
  [-.340, .000], [-.340, .092], [-.302, .118], [-.250, .132],
  [-.202, .138], [-.164, .156], [-.120, .184], [-.082, .206],
  [-.048, .220], [-.014, .220], [.000, .208], [.000, .000],
];
const LOWER_SILL_SIDE = [
  [-.265, .000], [-.265, .640], [-.238, .680], [-.210, .680],
  [-.188, .718], [-.156, .726], [-.130, .696], [-.084, .722],
  [-.052, .748], [-.018, .748], [.000, .736], [.000, .000],
];

// Sweep a closed forged-bronze profile along 3D frames with guaranteed outward-facing
// face normals (satisfies ironwork dot > 0.5 invariant) and soft edge wear in [0.16, 0.90].
function loftBronzeClosed(section, frames, capEnds = true) {
  const at = [], facing = [], forge = [], last = frames.length - 1, m = section.length;
  const pt = (f, [x, y]) => [
    f.p[0] + f.u[0] * x + f.v[0] * y,
    f.p[1] + f.u[1] * x + f.v[1] * y,
    f.p[2] + f.u[2] * x + f.v[2] * y,
  ];
  const pushTri = (A, B, C, wA, lA, wB, lB, wC, lC, outRef) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2];
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz);
    if (nl < 1e-10) return;
    nx /= nl; ny /= nl; nz /= nl;
    const dot = nx * outRef[0] + ny * outRef[1] + nz * outRef[2];
    if (dot < 0) {
      nx = -nx; ny = -ny; nz = -nz;
      const tP = B; B = C; C = tP;
      const tw = wB; wB = wC; wC = tw;
      const tl = lB; lB = lC; lC = tl;
    }
    at.push(...A, ...B, ...C);
    facing.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    forge.push(wA, lA, wB, lB, wC, lC);
  };
  for (let i = 0; i < last; i++) {
    const f = frames[i], g = frames[i + 1];
    const midC = [(f.p[0] + g.p[0]) * .5, (f.p[1] + g.p[1]) * .5, (f.p[2] + g.p[2]) * .5];
    for (let j = 0; j < m; j++) {
      const s0 = section[j], s1 = section[(j + 1) % m];
      const A = pt(f, s0), B = pt(g, s0), C = pt(g, s1), D = pt(f, s1);
      const qMid = [(A[0] + B[0] + C[0] + D[0]) * .25, (A[1] + B[1] + C[1] + D[1]) * .25, (A[2] + B[2] + C[2] + D[2]) * .25];
      const out = [qMid[0] - midC[0], qMid[1] - midC[1], qMid[2] - midC[2]];
      const w0 = s0[2] ?? .55, l0 = (s0[3] ?? .94) * (f.shade ?? 1);
      const w1 = s1[2] ?? .55, l1 = (s1[3] ?? .94) * (f.shade ?? 1);
      const l0g = (s0[3] ?? .94) * (g.shade ?? 1), l1g = (s1[3] ?? .94) * (g.shade ?? 1);
      pushTri(A, B, C, w0, l0, w0, l0g, w1, l1g, out);
      pushTri(A, C, D, w0, l0, w1, l1g, w1, l1, out);
    }
  }
  if (capEnds && last >= 1) {
    for (const [idx, other] of [[0, 1], [last, last - 1]]) {
      const f = frames[idx], o = frames[other];
      const out = [f.p[0] - o.p[0], f.p[1] - o.p[1], f.p[2] - o.p[2]];
      const c = f.p;
      for (let j = 0; j < m; j++) {
        const s0 = section[j], s1 = section[(j + 1) % m];
        pushTri(c, pt(f, s0), pt(f, s1), .45, .92, s0[2] ?? .55, s0[3] ?? .92, s1[2] ?? .55, s1[3] ?? .92, out);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(facing, 3));
  g.setAttribute('aForge', new T.Float32BufferAttribute(forge, 2));
  return g;
}

// Clean architectural forged-bronze primary clerestory mullion pier seated in the
// exact glazing plane (z = near - .078) and embedded solidly from sill (y = 4.74) up
// into the walnut upper cornice (y = 6.96) — zero branching crutches, zero parallax gap.
function addClerestoryMullion(B, x, z, y0, yTop) {
  const { add } = B;
  // Primary forged-bronze architectural mullion (56 mm wide x 86 mm deep, matching lunette rhythm)
  add(ribs, profileBar(glazingBar(.056, .086, .010), [x, y0, z], [x, yTop, z], [1, 0, 0], [0, 0, -1], { joints: [.88, .88] }));
  // Compact stepped cast-bronze glazing foot seated flush on the walnut sill + crisp brass collar
  const footSec = [
    [-.038, -.016, .28, .86], [.038, -.016, .28, .86],
    [.038, .096, .84, .97], [-.038, .096, .84, .97],
  ];
  add(ribs, loftBronzeClosed(footSec, [
    { p: [x, y0, z], u: [1, 0, 0], v: [0, 0, -1], shade: .88 },
    { p: [x, y0 + .058, z], u: [1, 0, 0], v: [0, 0, -1], shade: .96 },
  ], true));
  const fRing = new T.BoxGeometry(.078, .009, .106);
  add(brass, fRing, x, y0 + .062, z - .040);
  // Subtle antique-brass cornice-necking collar tucked cleanly beneath the upper walnut cornice
  const tRing = new T.BoxGeometry(.074, .009, .102);
  add(brass, tRing, x, 6.765, z - .038);
}

function roof(scene,B,near,far,base,fabric,glass,vaultMaps){
  const {box,add}=B, mid=(near+far)/2, length=near-far, bays=5, bay=length/bays;
  const point=(a,z)=>new T.Vector3(...onVault(a,base,z));
  const edge=EDGE;
  const { mat: plaster, uniforms: vaultU } = vaultPlaster(vaultMaps, bay, base);
  // One mesh per bay with both of its sides. Only the bays in view are drawn.
  const cuts=Array.from({length:bays-1},(_,i)=>far+bay*(i+1));
  // The vault and its linings close the hall to the sun, wherever it stands:
  // light comes in through the glazing alone. The plaster itself takes no
  // shadow, its shading is sculpted and raytraced; the panes and lunettes cast none.
  const alongBays=(material,parts,casts=false,receives=false)=>{
    const pieces=typeof parts==='function'
      ? Array.from({length:bays},(_,i)=>parts(i))
      : slices(mergeGeometries(parts),cuts);
    for(const g of pieces){
      const mesh=new T.Mesh(g,material);
      mesh.castShadow=mesh.userData.sunOnly=casts;
      mesh.receiveShadow=receives;
      scene.add(mesh);
    }
  };
  const linings=[];
  function strip(a,b){
    const g=new T.PlaneGeometry(1,1,40,1), p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=point(a+(b-a)*(p.getX(i)+.5),mid-p.getY(i)*length);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    g.computeVertexNormals();
    return g;
  }
  // A straight member along the hall, square to the vault at the angle a.
  // Across, it runs from the crown towards the springing.
  const along=(m,section,a,z0,z1,options)=>{
    const [x,y]=outward(a), s=a<0 ? -1 : 1;
    add(m,profileBar(section,onVault(a,base,z0),onVault(a,base,z1),[s*y,-s*x,0],[-x,-y,0],options));
  };
  // Curved panes between the ribs. Bars and curbs are cut at every rib, and
  // their ends stay inside it: a bay out of view takes its bars with it.
  // Mid-bay transverse transoms omitted so the curved glass skylight reads in wide,
  // airy 3.75 m architectural sky bays framed cleanly by the main vault arches.
  const glazing=glazingBar(.024,.042), worn={joints:[.86,.86]};
  for(let i=0;i<bays;i++){
    const z=far+bay*i;
    for(let k=-2;k<=2;k++)along(ribs,glazing,angleAt(k),z,z+bay,worn);
    for(const s of [-1,1])along(ribs,CURB,s*edge,z,z+bay,worn);
  }
  alongBays(glass,[strip(-edge,edge)]);
  for(const s of [-1,1]){
    const z=s<0?far:near;
    const cap=new T.Shape();
    cap.absellipse(0,base,SPAN,RISE,0,PI,false,0);
    const lunette = new T.Mesh(new T.ShapeGeometry(cap,64),glass);
    lunette.position.z=z;
    scene.add(lunette);
    // One ring covers the corner between the vault and the lunette. The bars of
    // the lunette stand on the lines of the skylight and end inside its rebate,
    // two and a half millimetres past the face, cut to the slope of the arch.
    add(ribs,sweepArch(RING,z,-PI/2,PI/2,72,base,-s));
    add(gilt,sweepArch(RING_GILT,z,-PI/2,PI/2,72,base,-s));
    for(let i=-5;i<=5;i++){
      const x=i*PITCH, {y,slope}=soffitAt(x,REBATE);
      add(ribs,profileBar(i%2 ? glazingBar(.026,.044) : glazingBar(.034,.052,.006),
        [x,base,z],[x,base+y+.0025,z],[1,0,0],[0,0,-s],{joints:[.88,.85],cut:slope}));
    }
    // Slim sculpted dark-walnut main cornice along both end walls and side walls,
    // crowned by a crisp blackened-bronze shadow fillet & warm 8 mm antique-brass bead.
    add(wood, sweepWalnut(UPPER_CORNICE, [
      { p: [-7, base, z], u: [0, 1, 0], v: [0, 0, -s] },
      { p: [7, base, z], u: [0, 1, 0], v: [0, 0, -s] },
    ], false));
    add(wood, sweepWalnut(UPPER_CORNICE, [
      { p: [s * 7, base, far], u: [0, 1, 0], v: [-s, 0, 0] },
      { p: [s * 7, base, near], u: [0, 1, 0], v: [-s, 0, 0] },
    ], false));
    box(brass, 0, base - .054, z - s * .220, 13.5, .008, .010);
    box(brass, s * (7 - .220), base - .054, mid, .010, .008, length - .46);
    for(const [a,section,m] of [[edge,CURB_GILT,gilt],[A_TORUS,TORUS,brass]])along(m,section,s*a,far,near);
    // Delicate stepped forged-bronze skylight border fascia (62 mm wide) with antique-gold edge
    // bead & subtle cast-brass rivet studs, uniting the glass skylight cleanly to the frescoed plaster.
    const [fx, fy] = outward(s * edge);
    for (let i = 0; i < bays; i++) {
      const fz0 = far + (i === 0 ? .085 : bay * i);
      const fz1 = far + (i === bays - 1 ? length - .085 : bay * (i + 1));
      along(ribs, BRONZE_FASCIA, s * edge, fz0, fz1, { joints: [.90, .90], capped: i === 0 || i === bays - 1 });
      along(gilt, BRONZE_FASCIA_GILT, s * edge, fz0, fz1);
      // Subtle cast antique-brass decorative rivet buttons along the bronze skylight border (3 per bay)
      for (const frac of [.22, .50, .78]) {
        const zp = far + bay * (i + frac);
        const [px, py] = onVault(s * edge, base, zp);
        const ux = s * fy, uy = -s * fx, vx = -fx, vy = -fy;
        const st = stud(.013, .014);
        const m4 = new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(ux, uy, 0), new T.Vector3(vx, vy, 0));
        st.applyMatrix4(m4);
        add(gilt, st, px + ux * .042 + vx * .041, py + uy * .042 + vy * .041, zp);
      }
    }
    // Continuous sculpted classical bookcase entablature cap along both side walls.
    add(wood, sweepWalnut(LOWER_SILL_SIDE, [
      { p: [s * 7, 4.75, far], u: [0, 1, 0], v: [-s, 0, 0] },
      { p: [s * 7, 4.75, near], u: [0, 1, 0], v: [-s, 0, 0] },
    ], false));
    box(brass, s * (7 - .722), 4.565, mid, .009, .008, length - .45);
    const lining = metricUV(new T.PlaneGeometry(length,1.99).rotateY(-s*PI/2));
    linings.push(tucked(lining.translate(s*6.86,5.68,mid),CORNICE));
    // Clean emerald silk frieze (no yellow wire slicing through capitals!) articulated by sculpted
    // cast-bronze wall pilasters with curved volute corbel brackets supporting each transverse vault rib.
    for(let i=1;i<bays;i++){
      const z=far+bay*i;
      addFriezePilaster(add, { cx: s * 6.89, cz: z, y0: 4.74, y1: 6.72, nx: -s, nz: 0 });
      // Sleek forged-bronze transverse arch flange cradling the central RIB along the opaque plaster shoulder,
      // edged with twin delicate antique-gold fillets where bronze meets warm frescoed lime plaster.
      const a0 = arcToAngle(.084), a1 = PI / 2 - .014;
      add(ribs, sweepArch(BRONZE_ARCH, z, s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, 20, base, 1));
      add(gilt, sweepArch(BRONZE_ARCH_GILT, z, s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, 20, base, 1));
      add(gilt, sweepArch(BRONZE_ARCH_GILT, z, s > 0 ? a0 : -a1, s > 0 ? a1 : -a0, 20, base, -1));
    }
  }
  alongBays(plaster,i=>coffers(base,far+i*bay,far+(i+1)*bay,i,bays,far,length),true);
  alongBays(fabric,linings,true,true);
  // The ribs between the bays, seated on the curbs of the skylight with a cast
  // boss at each crossing. The two ends of the vault have their rings.
  for(let i=1;i<bays;i++){
    const z=far+bay*i;
    add(ribs,sweepArch(RIB,z,-PI/2,PI/2,72,base));
    add(gilt,sweepArch(RIB_GILT,z,-PI/2,PI/2,72,base));
    for(const s of [-1,1]){
      const [x,y]=outward(s*edge);
      add(ribs,collar(onVault(s*edge,base,z),[y,-x,0],[-x,-y,0]));
    }
  }
  // Continue the rear light down into the limestone sill (y = 4.62), sealing the damask seam completely.
  const rear = new T.Mesh(new T.PlaneGeometry(14,base-4.62),glass);
  rear.position.set(0,(4.62+base)/2,near-.055);
  scene.add(rear);
  // Sleek watertight dark-walnut rear clerestory sill closing down to y = 4.40 m with an antique-brass bead.
  add(wood, sweepWalnut(LOWER_SILL_REAR, [
    { p: [-7, 4.74, near - .065], u: [0, 1, 0], v: [0, 0, -1] },
    { p: [7, 4.74, near - .065], u: [0, 1, 0], v: [0, 0, -1] },
  ], false));
  box(brass, 0, 4.558, near - .204, 13.5, .008, .009);
  // Single slender forged-bronze upper glazing transom across the rear clerestory glass
  // (keeps the sky open and airy without double horizontal bars).
  const clerTransom = glazingBar(.022, .038);
  add(ribs, profileBar(clerTransom, [-SPAN, 6.24, near - .078], [SPAN, 6.24, near - .078], [0, 1, 0], [0, 0, -1], worn));
  // The same module lines again — ALL sitting in the exact glazing plane (z = near - .078)
  // and embedded cleanly up into the cornice (y = 6.96) so vertical lines align seamlessly
  // with the lunette bars above with zero floating crutches or parallax jumps:
  for(let i=-6;i<=6;i++){
    const x=i*PITCH;
    if(i%2){
      add(ribs,profileBar(glazingBar(.034,.052,.006),[x,4.74,near-.078],[x,6.96,near-.078],[1,0,0],[0,0,-1],worn));
      continue;
    }
    if (Math.abs(i) < 6) {
      addClerestoryMullion(B, x, near - .078, 4.74, 6.96);
    } else {
      // Clean flush bronze end jamb sealing both ends of the rear clerestory glass cleanly into the walls
      add(ribs, profileBar(glazingBar(.064, .092, .010), [Math.sign(x) * (SPAN - .04), 4.74, near - .078], [Math.sign(x) * (SPAN - .04), 6.96, near - .078], [1, 0, 0], [0, 0, -1], worn));
    }
  }
  return vaultU;
}

function lighting(scene,B,far,railX){
  const {post,sphere,box,add}=B;
  const halo=new T.SpriteMaterial({map:radial([[0,'#ffe8c7'],[.11,'#ffcf88a6'],[.42,'#ffb76538'],[1,'#ff8e2900']]),
    // Add the glow to RGB only. Alpha stores window coverage for the
    // stationary panorama, so a halo must never darken the lake behind it.
    blending:T.CustomBlending, blendSrc:T.SrcAlphaFactor, blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor, blendDstAlpha:T.OneFactor,
    depthWrite:false,transparent:true,toneMapped:false});
  for(const s of [-1,1]){
    // Lamps on the gallery
    // stand on the handrail; the lower pair hang from the window walk.
    for(const [x,y,z,k,mount] of [
      [s*railX,1.37,far+5.94,.48,'rail'],
      [s*4.61,-2.25,far+1.31,.83,'pendant'],
      [s*2.38,1.67,far+.59,.54,'wall']
    ]){
      if(mount==='rail'){
        // Turned bronze stem and flared cup under an opal diffuser.
        const turned=(material,profile)=>add(material,new T.LatheGeometry(
          profile.map(([r,h])=>new T.Vector2(r,h)),24),x,y,z);
        turned(bronze,[[.063,-.41],[.063,-.373],[.054,-.368],[.05,-.348],[.026,-.334],
          [.019,-.32],[.014,-.19],[.025,-.178],[.025,-.16],[.042,-.147],[.063,-.123],[.064,-.106]]);
        turned(milk,[[.042,-.117],[.063,-.099],[.077,-.07],[.081,-.048],
          [.081,.042],[.078,.061],[.068,.079],[.052,.095],[.033,.102],[0,.104]]);
        for(const [h,r] of [[-.364,.058],[-.174,.027],[-.109,.067],[.097,.053]])
          post(brass,x,y+h,z,r,.009);
        post(bronze,x,y+.105,z,.021,.015,.054);
        sphere(brass,x,y+.119,z,.015,.019,.015);
      }else{
        const top = mount==='wall' ? y+.4 : -.09;
        if(mount==='wall'){
          // Refined flush brass rosette embedded cleanly into the smooth walnut column + slender bronze arm & scroll brace
          const zCol = far + .234, armLen = z - zCol;
          add(brass, new T.CylinderGeometry(.026, .030, .016, 24).rotateX(PI / 2), x, top, zCol - .002);
          add(bronze, new T.CylinderGeometry(.010, .010, armLen, 12).rotateX(PI / 2), x, top, zCol + armLen * .5);
          sphere(brass, x, top, z + .014, .014, .014, .014);
          // Delicate diagonal forged scroll strut supporting the bracket arm gracefully
          const brace = new T.CylinderGeometry(.0065, .0065, .225, 10).rotateX(PI * .28);
          add(bronze, brace, x, top - .072, zCol + .088);
          add(brass, new T.CylinderGeometry(.016, .020, .014, 16).rotateX(PI / 2), x, top - .145, zCol - .002);
        }
        post(bronze,x,(top+y)/2,z,.014,top-y);
        post(brass,x,y+.22*k,z,.064*k,.18*k);
        post(bronze,x,y+.17*k,z,.083*k,.13*k,.26*k);
        sphere(milk,x,y,z,.23*k,.227*k,.23*k);
        for(const a of [-1,1])post(brass,x,y+a*.16*k,z,.18*k,.028*k);
        post(bronze,x,y-.22*k,z,.17*k,.1*k,.068*k);
        sphere(gilt,x,y-.3*k,z,.045*k,.084*k,.045*k);
      }
      const sp=new T.Sprite(halo);sp.position.set(x,y,z+.31*k);sp.scale.setScalar(k*1.86);scene.add(sp);
    }
  }
  const spill = [];
  for(const y of [.84,-4.22])for(const s of [-1,1]){
    // Use the rail and pendant locations for the spill on the wood.
    // Offset the emitter slightly toward the cases to keep the glass matte.
    // A pool of amber, with an edge: past it the shelves belong to the moon.
    const light=new T.PointLight(0xffb76b,0,5.4,1.55);
    if(y>0) light.position.set(s*(railX+.22),1.54,far+5.94);
    else light.position.set(s*4.88,-2.25,far+1.31);
    scene.add(light);
    spill.push(light);
    box(honey,s*6.26,y+3.56,far+4.35,.038,.018,7.83);
  }
  return {halo,spill};
}

// What a shaft of light looks like across (256) and along (128): soft bands of
// unequal width, the two mullions and the gilt lines of the window melting as
// it travels, the arch of the transom near its start. Nothing in it is sharp,
// and it dies away to nothing at both sides.
function shaftTexture(){
  const w=256, h=128, {abs,cos,exp,max,min,sin,sqrt}=Math;
  const canvas=Object.assign(document.createElement('canvas'),{width:w,height:h});
  const g=canvas.getContext('2d'), image=g.createImageData(w,h), {data}=image;
  const dip=(d,width)=>exp(-d*d/(width*width));
  for(let j=0,i=0;j<h;j++){
    const v=(j+.5)/h, blur=.034+.13*v, depth=.62*(1-.66*v);
    for(let k=0;k<w;k++,i+=4){
      const u=2*(k+.5)/w-1, x=abs(u), dome=sqrt(max(0,1-u*u));
      // The light spreads: the bands lean outwards very slightly.
      const b=u*(1-.10*v);
      let light=max(0,1-u*u)**1.7;
      light*=1+.20*sin(8.3*b+1.9)+.15*sin(15.1*b-.7+.8*v)+.09*sin(29*b+2.2-.9*v)+.04*sin(47*b+.4);
      light*=1-depth*dip(x-1/3,blur)-.5*depth*dip(x-.80,blur);
      light*=1-.20*dip(v-.05-.15*dome,.030+.02*dome)-.10*dip(v-.02-.055*dome,.02);
      light*=.93+.07*cos(6*v+3*u);
      data[i]=data[i+1]=data[i+2]=Math.round(255*min(1,.80*light));
      data[i+3]=255;
    }
  }
  g.putImageData(image,0,0);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.NoColorSpace;
  map.generateMipmaps=false;
  map.minFilter=map.magFilter=T.LinearFilter;
  return map;
}

// The shafts themselves: one flat ribbon to a window, turned about its own axis
// to face the eye, so it has no edge to show from any gallery. Everything that
// varies is worked out at a hundred vertices; a pixel costs one texture sample.
// Looking along a shaft, or standing in it, there is nothing to see.
function lightRibbons(beams,front,inside,shared){
  const at=[], bay=[], index=[], bounds=new T.Box3();
  const across=6, along=18;
  for(const b of beams){
    const first=at.length/3;
    for(let j=0;j<=along;j++)for(let i=0;i<=across;i++){
      at.push(2*i/across-1,j/along,0); bay.push(b.x,b.y,b.w,b.h);
    }
    for(let j=0;j<along;j++)for(let i=0;i<across;i++){
      const a=first+j*(across+1)+i, c=a+across+1;
      index.push(a,a+1,c+1,a,c+1,c);
    }
  }
  // The vertices are placed in the shader and the light turns all day. Give
  // the culling everything the beams can ever sweep: from the glass to where
  // they are stopped (WALLS), with half an opening to spare on each side.
  const wide=Math.max(...beams.map(b=>b.w)), tall=Math.max(...beams.map(b=>b.h));
  bounds.min.set(-WALLS.side-wide,WALLS.floor-tall,front-2*tall);
  bounds.max.set(WALLS.side+wide,Math.max(...beams.map(b=>b.y))+tall,WALLS.rear+2*tall);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(at,3));
  geometry.setAttribute('bay',new T.Float32BufferAttribute(bay,4));
  geometry.setIndex(index);
  geometry.boundingBox=bounds;
  geometry.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
  const uniforms={ ...shared, shaft:{value:shaftTexture()}, gain:{value:0}, tint:{value:new T.Color()} };
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, toneMapped:false,
    // Light adds to colour only. Alpha belongs to the cached view outside.
    blending:T.CustomBlending, blendSrc:T.OneFactor, blendDst:T.OneFactor,
    blendSrcAlpha:T.ZeroFactor, blendDstAlpha:T.OneFactor,
    vertexShader:inside+`
      uniform sampler2D clouds;
      uniform vec4 weather;
      uniform float seconds;
      attribute vec4 bay;
      varying vec2 vShaft;
      varying float vFade;
      // The clouds of the sky outside, passing across the opening: the same
      // field and the same wind (cloudSky in vista.js) at two broad scales.
      // breath() below repeats these lines for the light of the whole room.
      float breathing(vec2 at){
        vec2 wind=vec2(${WIND.join()})*(seconds+1.6*weather.w);
        float mass=.62*textureLod(clouds,at*.07+wind,5.).r+.38*textureLod(clouds,at*.18+wind*1.7,6.).r;
        return mix(1.10,.72,smoothstep(.38,.82,mass));
      }
      void main(){
        vec3 centre=vec3(bay.xy,${front.toFixed(5)}), eye=cameraPosition-centre;
        vec3 off=eye-uDrop*dot(eye,uDrop);
        float away=length(off);
        vec3 face=off/max(away,.001), side=cross(uDrop,face);
        // How far this vertex lies from the axis: the half-width of the opening
        // as it is seen from here. The ribbon starts in the plane of the glass,
        // whichever way it is turned: slide each step across it back into that
        // plane along the light, and measure it there against the outline.
        vec2 aperture=side.xy-uDrop.xy*side.z/uDrop.z;
        float over=position.x/max(.001,length(aperture/bay.zw));
        float reach=reached(bay.xy), s=position.y*reach;
        vec3 p=centre+side*over+uDrop*(s-side.z*over/uDrop.z);
        vec3 v=p-cameraPosition;
        float range=length(v);
        v/=max(range,.001);
        vShaft=vec2(.5+.5*position.x,position.y);
        // The air itself is never quite even: a slow swell travels down the
        // beam in half a minute. Slow enough for the picture kept at rest.
        float air=1.+.035*sin(${(2*PI/26).toFixed(5)}*seconds-.7*s+1.9*bay.x);
        vFade=carried(s,reach)*(.5+.5*towards(v))*pow(abs(dot(face,v)),1.4)
          *breathing(bay.xy+aperture*over)*air
          *smoothstep(.9,3.,away)*smoothstep(1.3,4.6,range)
          // It melts before it meets the shelves: no line where they cut it.
          *(1.-smoothstep(5.4,6.25,abs(p.x)));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      uniform sampler2D shaft;
      uniform float gain;
      uniform vec3 tint;
      varying vec2 vShaft;
      varying float vFade;
      void main(){
        float light=gain*vFade*texture2D(shaft,vShaft).r;
        // A slope this gentle would show its steps of grey. Break them up.
        float grain=fract(52.98292*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
        gl_FragColor=vec4(max(vec3(0.),light*tint+grain*.0039*min(1.,light*90.)),0.);
      }`
  }));
  mesh.name='Shafts of light';
  mesh.renderOrder=2;
  mesh.visible=false;
  return mesh;
}

// The sun behind each south window, and the moon on a clear night. The outline
// of a beam is an ellipse in the plane of the glass, carried along the light
// of the moment. The motes (motes.js) drift through the same beams.
const LEDGE=.9; // the end gallery stops the light entering below this height
// What stops a beam: the cases of either side gallery, the air just above the
// reading tables, the rear wall over the desk.
const WALLS={side:6.25,floor:-2.5,rear:4.2};
// The wind that moves the clouds outside (cloudSky in vista.js), in their field.
const WIND=[-.0058,.00074];
function sunbeams(scene,front,view){
  const n=v=>v.toFixed(5);
  const beams=BAYS.map(([x,r,h])=>({x, y:(LEDGE+h+r)/2, w:r, h:(h+r-LEDGE)/2}));
  // Where the light goes. One value for the ribbons and the motes (see aim).
  const drop=new T.Vector3(-.45,-.53,.72).normalize(), uDrop={value:drop};
  // Position across a beam in units of its outline, then metres along it.
  const inside=`
    uniform vec3 uDrop;
    vec3 inBeam(vec3 p,vec4 bay) {
      float s=(p.z-(${n(front)}))/uDrop.z;
      return vec3((p.xy-uDrop.xy*s-bay.xy)/bay.zw,s);
    }
    // How far the light from this point of the glass goes before it meets a
    // side gallery, the tables or the rear wall, whichever comes first.
    float reached(vec2 at) {
      float turn=uDrop.x<0. ? -1. : 1.;
      vec3 room=vec3(${n(WALLS.side)}-turn*at.x,at.y-(${n(WALLS.floor)}),${n(WALLS.rear-front)});
      vec3 far=room/max(vec3(1e-4),vec3(abs(uDrop.x),-uDrop.y,uDrop.z));
      return min(far.x,min(far.y,far.z));
    }
    // The light spreads and pales on its way into the room, and is gone by
    // the time it gets there: the last third of the way fades to nothing.
    float carried(float s,float reach) {
      return smoothstep(-.2,2.6,s)*exp2(-.085*s)*(1.-smoothstep(.67*reach,reach,s));
    }
    // Dust scatters forward: brightest when we look towards the sun.
    float towards(vec3 v) { return .58+.95*pow(max(0.,-dot(v,uDrop)),4.); }
  `;
  const uniforms={ uDrop, strength:{value:0}, tint:{value:new T.Color(1,.8,.55)} };
  const {clouds,weather,seconds}=view;
  const ribbons=lightRibbons(beams,front,inside,{uDrop,clouds,weather,seconds}), {gain,tint}=ribbons.material.uniforms;
  scene.add(ribbons);
  const silver=new T.Color(.56,.74,1);

  // The clouds as breathing() above sees them: levels 5 and 6 of the same map.
  const field=(cells=>{
    const {data,width}=clouds.value.image, k=width/cells, out=new Float32Array(cells*cells);
    for(let y=0;y<width;y++)for(let x=0;x<width;x++)out[Math.floor(y/k)*cells+Math.floor(x/k)]+=data[4*(y*width+x)]/(255*k*k);
    return out;
  });
  const coarse=[16,8].map(cells=>({cells,mass:field(cells)}));
  const massAt=({cells,mass},u,v)=>{
    const wrap=i=>(i%cells+cells)%cells, x=(u-Math.floor(u))*cells-.5, y=(v-Math.floor(v))*cells-.5;
    const i=Math.floor(x), j=Math.floor(y), s=x-i, t=y-j, at=(a,b)=>mass[wrap(b)*cells+wrap(a)];
    return (at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t;
  };
  return {
    uniforms, beams, inside, drop, front, walls:WALLS, ribbons,
    // Whose light it is: the sun and the moon never share the sky here.
    moonlit:false,
    // How much sun the clouds let through the middle window now: 1 in a gap,
    // -1 under the thickest of them. The shafts breathe by the same clouds, so
    // the light of the room follows them (tintLight in room.js).
    breath(){
      const [,{x,y}]=beams, t=seconds.value+1.6*weather.value.w, [u,v]=WIND;
      const mass=.62*massAt(coarse[0],x*.07+u*t,y*.07+v*t)+.38*massAt(coarse[1],x*.18+1.7*u*t,y*.18+1.7*v*t);
      return 1-2*T.MathUtils.smoothstep(mass,.38,.82);
    },
    // Strongest while the sun is low, still there on a clear noon, and the
    // moon in deep night. Exactly nothing in twilight, while the light passes
    // from one to the other (directLight in sun.js), in a full storm or while a
    // film runs, so neither the shafts nor the motes are drawn at all. `warm`
    // draws them once under the loading screen, with nothing in them.
    update(sky,storm,film,warm=false){
      const elevation=sky?.elev ?? -12, ease=T.MathUtils.smoothstep, clear=(1-storm)*(1-film);
      const solar=ease(elevation,.5,3)*(sky?.rays ?? 0)*clear*(.18+.82*(1-ease(elevation,9,32)));
      const moon=(1-ease(elevation,-8.5,-4.5))*clear;
      this.moonlit=elevation<-4;
      uniforms.strength.value=.17*solar+.046*moon;
      // The shaders work in display space, like the light of the projector.
      if(this.moonlit)uniforms.tint.value.copy(silver);
      else if(sky)uniforms.tint.value.copy(sky.sunColor).convertLinearToSRGB();
      tint.value.copy(uniforms.tint.value);
      gain.value=.60*solar+.17*moon;
      ribbons.visible=warm || gain.value>.002;
      return uniforms.strength.value;
    }
  };
}

// The shadow map of the hall holds the whole of it, from the reading tables to
// the ridge, wherever the light comes from. Its frame is as tight as the hall
// allows from there, in steps of 25 cm, and its texels keep their place in the
// room: an edge of light only ever moves because the sun does.
const PAD=.2;
function fitShadow(light,S,middle,half){
  const {camera,mapSize}=light.shadow, origin=light.target.position;
  // The axes of the light, exactly as three.js turns its camera.
  const X=new T.Vector3(0,1,0).cross(S).normalize(), Y=S.clone().cross(X);
  const frame=(axis,texels)=>{
    const reach=half.x*Math.abs(axis.x)+half.y*Math.abs(axis.y)+half.z*Math.abs(axis.z)+PAD;
    const size=Math.ceil(8*reach)/8, texel=2*size/texels;
    const centre=Math.round(middle.dot(axis)/texel)*texel-origin.dot(axis);
    return [centre-size,centre+size];
  };
  [camera.left,camera.right]=frame(X,mapSize.x);
  [camera.bottom,camera.top]=frame(Y,mapSize.y);
  camera.updateProjectionMatrix();
}

export function buildLoggia(scene,{front,back,top,railX,fabric,vista,walnut,renderer,vaultMaps}){
  // Warm rich smoked walnut in one cohesive family with the library joinery & upper bookcases (zero cold chalk shift)
  for (const [m,r,g,b] of [[wood,1.04,.98,.93],[trim,1.10,1.03,.96],[dark,.64,.60,.56]]) {
    m.map = walnut.map;
    m.normalMap = walnut.normalMap;
    m.normalScale.setScalar(.86);
    m.roughnessMap = walnut.roughnessMap;
    m.color.setRGB(walnut.color.r * r, walnut.color.g * g, walnut.color.b * b);
    m.metalness = 0;
    m.roughness = .65;
  }
  silk=fabric;
  const B=builder(scene,front,back);
  const outside = windowView(scene,front,vista,back,top,RISE,BAYS,renderer);
  const {uniforms:view, setVista} = outside;
  windows(B,front,top);
  const vaultU = roof(scene,B,back,front,top,fabric,outside.skyGlass,vaultMaps);
  const {halo,spill}=lighting(scene,B,front,railX);
  B.finish();
  const sunset=new T.Color(0xffbf91), moon=new T.Color(0x9ec6f8);
  const skyNight=new T.Color(.26,.41,.76), skyDay=new T.Color(.76,.85,.98), winDay=new T.Color(.96,.90,.80), winNight=new T.Color(.12,.22,.44);
  const bounceDay=new T.Color(1.0,.74,.48), bounceNight=new T.Color(.52,.31,.16), opalCol=new T.Color(1.0,.49,.16);
  const key=new T.DirectionalLight(0xffd5a6,1);
  const centre=(front+back)*.5;
  key.target.position.set(0,-.5,centre);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{near:.5,far:38});
  key.shadow.mapSize.setScalar(2048);
  key.shadow.normalBias=.009;key.shadow.bias=-.00023;
  key.shadow.autoUpdate=false;
  scene.add(key,key.target);
  const beams=sunbeams(scene,front,view);
  // The hall from its lower floor, five metres down, to the crown of the vault.
  const floor=-5, crown=top+RISE;
  const middle=new T.Vector3(0,(floor+crown)/2,centre), half=new T.Vector3(SPAN,(crown-floor)/2,(back-front)/2);
  // Turn everything that is lit from outside towards S, the way to the sun or
  // the moon (lightDirection in sun.js). The map of the shadows is due after it.
  let lastState = { day: 1, level: 1, cinema: 0, lamps: 0, sky: null, storm: 0 };
  const updateVaultLight = () => {
    const { day, level, cinema, lamps, sky, storm } = lastState;
    const k = 1 - .88 * cinema, electric = lamps * k, sx = view.sunDir.value.x;
    const clear = day * (1 - storm);
    // Cool skylight overhead (quiet silvery-blue moonlight at night, cool sky by day),
    // with east/west tilt following solar azimuth and collapsing naturally under overcast.
    const skyBase = skyNight.clone().lerp(skyDay, day);
    if (sky?.sunColor) skyBase.lerp(sky.sunColor, .14 * clear * (1 - T.MathUtils.smoothstep(sky.elev ?? 12, 8, 28)));
    const skyPower = T.MathUtils.lerp(1.12, 11.4, day) * (1 - .18 * storm) * k;
    const sideSky = .28 * sx * clear;
    vaultU.uSkyEast.value.copy(skyBase).multiplyScalar(skyPower * (1 - sideSky));
    vaultU.uSkyWest.value.copy(skyBase).multiplyScalar(skyPower * (1 + sideSky));
    vaultU.uNightSilver.value = .22 * (1 - T.MathUtils.smoothstep(day, .02, .42)) * (1 - .45 * storm) * k;
    // South arched windows + lunettes: directional daylight streaming down the hall.
    const winCol = winNight.clone().lerp(winDay, day);
    if (sky?.sunColor) winCol.lerp(sky.sunColor, .24 * clear);
    vaultU.uWinLight.value.copy(winCol).multiplyScalar(T.MathUtils.lerp(.12, 4.4, day) * (1 - .16 * storm) * k);
    // Warm timber & parquet bounce reflected upward from the reading hall below.
    const nb = electric * (.06 + .10 * level);
    vaultU.uBounce.value.copy(bounceDay).multiplyScalar((.08 + 1.24 * day) * (1 - .22 * storm) * k);
    vaultU.uBounce.value.r += bounceNight.r * nb;
    vaultU.uBounce.value.g += bounceNight.g * nb;
    vaultU.uBounce.value.b += bounceNight.b * nb;
    vaultU.uSideBias.value = .44 * sx * clear;
    // Localized hushed warm amber glow from the opal gallery & window globes at night.
    vaultU.uOpal.value.copy(opalCol).multiplyScalar(electric * (2.2 + 4.4 * level));
  };
  const aim=S=>{
    key.position.copy(key.target.position).addScaledVector(S,20);
    beams.drop.copy(S).negate();
    view.sunDir.value.copy(S);
    fitShadow(key,S,middle,half);
    key.shadow.needsUpdate=true;
    updateVaultLight();
  };
  aim(beams.drop.clone().negate());
  return {key,setVista,outside,beams,aim,roof:(x,gap)=>vaultY(x,top)-gap,
    setStorm(storm){ lastState.storm = storm; updateVaultLight(); },
    lighting(day,level,cinema,lamps,sky,storm=lastState.storm){
      const k=1-.88*cinema;
      const elevation=sky?.elev ?? -12;
      view.day.value=T.MathUtils.smoothstep(elevation,-10,9);
      view.dusk.value=T.MathUtils.smoothstep(elevation,-9,.5)*(1-T.MathUtils.smoothstep(elevation,.5,11));
      view.dawn.value=sky?.dawn ?? 0;
      view.sunElev.value=elevation;
      view.dim.value=k;
      roofSky.value=(.05+.95*view.day.value)*k;
      key.color.set(0xffeddb).lerp(sunset,view.dusk.value*.64)
        .lerp(moon,1-T.MathUtils.smoothstep(day,0,.24));
      // Nothing at all while the light passes between the sun and the moon.
      key.intensity=(.08+day*2.565+.22*(1-day)**5)*k*directLight(elevation);
      const electric=lamps*k;
      // How bright the hall stands in its own dark windows. Zero by day.
      view.interior.value=electric*(.5+.5*Math.min(1,level));
      halo.opacity=electric*(.36+level*.264);
      milk.emissiveIntensity=electric*(1+level*.945);
      honey.emissiveIntensity=electric*(.062+level*.118);
      for(const light of spill)light.intensity=electric*(.85+level*2.45);
      lastState = { day, level, cinema, lamps, sky, storm };
      updateVaultLight();
    }
  };
}
