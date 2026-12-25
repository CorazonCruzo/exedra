import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { filterHighlights } from './finishes.js';

// Ease the twelve edges, keeping the broad faces flat. Preserve the index
// until the caller unwraps the timber in metres, along its long axis.
export function timber(w,h,d) {
  const g = new T.BoxGeometry(w,h,d,3,3,3);
  const half = [w/2,h/2,d/2], bevel = Math.min(.006,w*.12,h*.12,d*.12);
  const {position:p,normal:n} = g.attributes;
  const v = new T.Vector3(), axis = new T.Vector3();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    axis.set(0,0,0);
    for(let j=0;j<3;j++){
      const x=v.getComponent(j), sign=Math.sign(x);
      if(Math.abs(x)>half[j]*.8) axis.setComponent(j,sign);
      v.setComponent(j,sign*(half[j]-bevel));
    }
    axis.normalize();
    v.addScaledVector(axis,bevel);
    n.setXYZ(i,axis.x,axis.y,axis.z);
    p.setXYZ(i,v.x,v.y,v.z);
  }
  return g;
}

// Aristocratic straight-mitred raised walnut boiserie panels with restrained
// classical bevel relief and natural broad-grain figure (no corner scoops or pale stripes).
export function field(x0,x1,y0,y1,seed) {
  const midX=(x0+x1)/2, midY=(y0+y1)/2, w=x1-x0, h=y1-y0;
  const pos=[], uv=[], rgb=[];
  // Clean 4-ring bevel section: recessed shadow quirk -> angled walnut bevel -> calm flat raised tablet.
  const section=[
    [.004,.001,.68],
    [.014,.002,.76],
    [.044,.014,.94],
    [.056,.014,.90],
  ];
  const matched=seed>.62, horiz=w>h*1.08, skew=.035*Math.sin(seed*13.7);
  const point=([x,y,z,k])=>{
    pos.push(x,y,z);
    if (horiz) {
      const along = matched ? Math.abs(x-midX) : (x-x0);
      uv.push(along*.78+seed*1.3, (y-midY)*(.58+.16*seed)+along*skew+seed*.87);
    } else {
      const cross = matched ? Math.abs(x-midX) : (x-midX);
      uv.push((y-y0)*.82+seed*1.3, cross*(.52+.18*seed)+(y-y0)*skew+seed*.87);
    }
    rgb.push(k,k*.985,k*.96);
  };
  const scale=Math.min(1,Math.min(w,h)/.34);
  let prev;
  for(const [inset,z,k] of section){
    const d=inset*scale;
    const xa=x0+d, xb=x1-d, ya=y0+d, yb=y1-d;
    // CCW loop with midpoints along top/bottom so optional bookmatch seam lies cleanly on centreline.
    const row=[
      [xa,ya,z,k], [midX,ya,z,k], [xb,ya,z,k],
      [xb,yb,z,k], [midX,yb,z,k], [xa,yb,z,k],
    ];
    if(prev) for(let i=0;i<row.length;i++){
      const j=(i+1)%row.length;
      [prev[i],prev[j],row[j],prev[i],row[j],row[i]].forEach(point);
    }
    prev=row;
  }
  // Serene flat central panel field (slight warm tonal lift in the middle, never chalky).
  for(let i=0;i<prev.length;i++){
    point(prev[i]); point(prev[(i+1)%prev.length]); point([midX,midY,.014,.92]);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  return g;
}


// A continuous pilaster at the joint of two bookcases. The shoe and
// cornice wrap around the sides. Intermediate ledges follow the shelf line.
// Last profile coordinate is the baked light falloff in the cuts.
export function pilaster(compact = false) {
  const pos=[], uv=[], rgb=[];
  const point=([x,y,z,k],vertical)=>{
    pos.push(x,y,z);
    if(vertical) uv.push(y*.82+.14,x+Math.sign(x)*Math.max(0,.38-z));
    else uv.push(x+Math.sign(x)*(z-.4),y);
    rgb.push(k,k*.98,k*.94);
  };
  const quad=(a,b,c,d,vertical=false)=>{
    for(const v of [a,b,c,a,c,d])point(v,vertical);
  };
  // Traverse the mouldings from the floor up with smooth curved normals on rounded beads/covings.
  function wrap(profile){
    const nrm = (a, b, c) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l];
    };
    const slopes = [0];
    for (let i = 1; i < profile.length; i++)
      slopes.push((profile[i][2] - profile[i - 1][2]) / Math.max(1e-5, profile[i][0] - profile[i - 1][0]));
    const rings = profile.map(([y, w, z, k]) => {
      const ks = .74 + .23 * Math.min(1.0, k);
      return [[-w, y, .18, ks * .76], [-w, y, z, ks], [w, y, z, ks], [w, y, .18, ks * .76]];
    });
    const emit = (v, n, vertical = false) => {
      point(v, vertical);
      nor.push(...n);
    };
    const emitQ = (a, b, c, d, na, nb, nc, nd, vertical = false) => {
      emit(a, na, vertical); emit(b, nb, vertical); emit(c, nc, vertical);
      emit(a, na, vertical); emit(c, nc, vertical); emit(d, nd, vertical);
    };
    // Bottom cap
    const r0 = rings[0], nb0 = [0, -1, 0];
    emitQ(r0[3], r0[2], r0[1], r0[0], nb0, nb0, nb0, nb0);
    for (let i = 1; i < rings.length; i++) {
      const prev = rings[i - 1], ring = rings[i];
      const sl = slopes[i];
      const smPrev = i > 1 && Math.abs(slopes[i - 1] - sl) < 3.5;
      const smNext = i + 1 < slopes.length && Math.abs(slopes[i + 1] - sl) < 3.5;
      const s0 = smPrev ? .5 * (slopes[i - 1] + sl) : sl;
      const s1 = smNext ? .5 * (sl + slopes[i + 1]) : sl;
      for (let j = 0; j < 3; j++) {
        // Side faces (j=0 left -x, j=2 right +x) vs front face (j=1 +z)
        const dir = j === 0 ? [-1, 0] : j === 1 ? [0, 1] : [1, 0];
        const mkN = s => { const l = Math.hypot(1, s); return [dir[0] / l, -s / l, dir[1] / l]; };
        const nA = mkN(s0), nB = mkN(s1);
        emitQ(prev[j], prev[j + 1], ring[j + 1], ring[j], nA, nA, nB, nB);
      }
    }
    const rLast = rings[rings.length - 1], nt0 = [0, 1, 0];
    emitQ(rLast[0], rLast[1], rLast[2], rLast[3], nt0, nt0, nt0, nt0);
  }
  // Smooth classical recessed-panel walnut pilaster shaft (zero flutes/ribs):
  // clean chamfered outer stiles framing one serene, gently recessed vertical walnut tablet
  // with analytical smooth normals and restrained natural AO.
  function shaft(lo,hi){
    const path=[
      [-.096,.18,.68,-1,0], [-.096,.352,.78,-1,0], [-.096,.384,.88,-.82,.57],
      [-.091,.391,.94,-.32,.95], [-.064,.391,.93,0,1],
      [-.059,.385,.82,.60,.80], [-.054,.384,.85,0,1],
      [0,.384,.88,0,1],
      [.054,.384,.85,0,1], [.059,.385,.82,-.60,.80],
      [.064,.391,.93,0,1], [.091,.391,.94,.32,.95],
      [.096,.384,.88,.82,.57], [.096,.352,.78,1,0], [.096,.18,.68,1,0],
    ];
    let prev;
    for(const [y,shade] of [[lo,.80],[lo+.075,.97],[hi-.085,.98],[hi,.78]]){
      const row=path.map(([x,z,k,nx,nz])=>([x,y,z,k*shade,nx,nz]));
      if(prev) for(let i=1;i<row.length;i++) {
        const a=prev[i-1], b=prev[i], c=row[i], d=row[i-1];
        const na=[a[4],0,a[5]], nb=[b[4],0,b[5]], nc=[c[4],0,c[5]], nd=[d[4],0,d[5]];
        for (const [v,n] of [[a,na],[b,nb],[c,nc],[a,na],[c,nc],[d,nd]]) { point(v,true); nor.push(...n); }
      }
      prev=row;
    }
  }
  const nor=[];
  wrap([[0,.135,.447,.66],[.043,.135,.447,.84],[.052,.132,.444,.94],
    [.063,.125,.431,.90],[.077,.122,.426,.78],[.085,.122,.426,.72],
    [.09,.126,.43,.90],[.103,.126,.43,.95],[.119,.116,.416,.84],
    [.165,.101,.396,.90],[.186,.101,.396,.94],[.19,.096,.39,.72]]);
  shaft(.186,.913);
  wrap([[.906,.096,.39,.72],[.916,.1,.396,.80],[.932,.108,.408,.90],
    [.941,.115,.414,.94],[.954,.121,.426,.90],[.966,.121,.426,.74],
    [.975,.129,.437,.84],[.989,.13,.438,.95],[.999,.126,.432,.84],
    [1.012,.108,.405,.78],[1.028,.106,.403,.92],[1.04,.096,.39,.72]]);
  shaft(1.037,4.167);
  wrap([[4.16,.096,.39,.74],[4.18,.105,.405,.92],[4.196,.105,.405,.84],
    [4.20,.101,.4,.76],[4.223,.104,.405,.82],[4.251,.113,.419,.90],
    [4.274,.132,.441,.94],[4.286,.132,.441,.76],[4.294,.125,.431,.72],
    [4.314,.14,.45,.88],[4.366,.14,.45,.94],[4.382,.136,.445,.84]]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(nor,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  return g.scale(.8,1,1);
}

// A low skirting board and a moulded chair rail. Depth, height and
// occlusion are measured along the profile. UVs follow each turn of
// the cutter and run uninterrupted along the length of the stock.
export function dadoRails(matrix,length,floor,top){
  const pos=[],uv=[],rgb=[];
  function run(base,section){
    let v=base;
    for(let i=1;i<section.length;i++){
      const [d,y]=section[i-1], [depth,h]=section[i];
      const next=v+Math.hypot(depth-d,h-y);
      for(const [x,end] of [[0,0],[length,0],[length,1],[0,0],[length,1],[0,1]]){
        const [z,dy,k]=section[i-1+end];
        pos.push(x,base+dy,z);
        uv.push(x,end?next:v);
        rgb.push(k,k,k);
      }
      // Return the end grain into the wall at exposed ends.
      if(h>y) for(const x of [0,length]){
        const face=[[0,y],[d,y],[depth,h],[0,y],[depth,h],[0,h]];
        if(x===length)face.reverse();
        for(const [z,dy] of face){
          pos.push(x,base+dy,z);
          uv.push(x+z,base+dy);
          rgb.push(.64,.59,.53);
        }
      }
      v=next;
    }
  }
  run(floor,[[.064,0,.58],[.064,.024,.82],[.062,.031,.92],[.056,.036,.84],
    [.050,.038,.72],[.050,.098,.86],[.047,.102,.68],
    [.053,.108,.88],[.053,.116,.94],[.048,.122,.84],
    [.041,.130,.78],[.036,.14,.86],[0,.14,.62]]);
  run(top,[[0,0,.60],[.044,0,.72],[.047,.006,.84],[.052,.012,.88],
    [.060,.016,.92],[.061,.021,.76],[.059,.025,.68],
    [.069,.028,.84],[.074,.034,.94],[.074,.042,.95],[.070,.048,.90],
    [.063,.05,.86],[0,.05,.76]]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  return g.applyMatrix4(matrix);
}

// Profiled classical crown cornice for wall-to-ceiling transitions (nook perimeter & alcoves):
// lower bed bead, shadowed cove frieze, stepped corona and dark ceiling groove.
export function crownCornice(matrix, length, topY) {
  const pos = [], uv = [], rgb = [];
  // [depth_out_from_wall, dy_from_topY, vertex_ao]
  const sec = [
    [0, -.295, .58], [.045, -.295, .72], [.058, -.288, .88], [.062, -.274, .92],
    [.056, -.260, .82], [.046, -.254, .68], [.046, -.246, .72], [.068, -.236, .84],
    [.074, -.226, .92], [.074, -.212, .88], [.064, -.204, .70],
    [.064, -.132, .80], [.078, -.116, .72], [.098, -.096, .82],
    [.116, -.084, .90], [.126, -.074, .94], [.126, -.042, .88],
    [.138, -.034, .93], [.142, -.016, .90], [.136, -.004, .74], [0, -.004, .56],
  ];
  let v = 0;
  for (let i = 1; i < sec.length; i++) {
    const [d0, y0] = sec[i - 1], [d1, y1] = sec[i];
    const next = v + Math.hypot(d1 - d0, y1 - y0);
    for (const [x, end] of [[0, 0], [length, 0], [length, 1], [0, 0], [length, 1], [0, 1]]) {
      const [z, dy, k] = sec[i - 1 + end];
      pos.push(x, topY + dy, z);
      uv.push(x * .86, end ? next : v);
      rgb.push(k, k * .985, k * .96);
    }
    if (y1 > y0) for (const x of [0, length]) {
      const face = [[0, y0], [d0, y0], [d1, y1], [0, y0], [d1, y1], [0, y1]];
      if (x === length) face.reverse();
      for (const [z, dy] of face) {
        pos.push(x, topY + dy, z);
        uv.push(x + z, topY + dy);
        rgb.push(.62, .58, .53);
      }
    }
    v = next;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
  g.computeVertexNormals();
  return g.applyMatrix4(matrix);
}

// Architectural walnut gallery entablature / fascia facing +z in local space (caller rotates as needed).
// Replaces flat plank slabs with stepped upper corona, lower bed moulding, vertical stiles aligned to
// ceiling bays, and recessed framed horizontal panels with baked cove/arris shading and varied board UVs.
export function galleryFascia(length, height, depth, { bays = 6, stiles = null, seed = 1 } = {}) {
  const parts = [];
  let s = seed;
  const board = (w, h, d, x, y, z, grain, kBot, kTop, arrisBoost = .05) => {
    const g = timber(w, h, d).translate(x, y, z).toNonIndexed();
    g.deleteAttribute('uv');
    const p = g.attributes.position, n = g.attributes.normal;
    const uvArr = new Float32Array(p.count * 2);
    const id = s++;
    const ou = ((id * 1.6180339) % 1) * 2.9, ov = ((id * 2.4142135) % 1) * 1.7, flip = (id & 1) ? -1 : 1;
    const rgb = new Float32Array(p.count * 3);
    const y0 = y - h / 2, invH = 1 / Math.max(1e-4, h);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
      let u, v;
      if (grain === 'y') { u = py; v = nx > nz ? pz : px; }
      else { u = nz >= nx ? px : pz; v = ny > .5 ? pz : py; }
      uvArr[i * 2] = u * flip + ou;
      uvArr[i * 2 + 1] = v + ov;
      const t = Math.max(0, Math.min(1, (py - y0) * invH));
      const edge = (Math.abs(n.getY(i)) > .35 && Math.abs(n.getZ(i)) > .35) ? arrisBoost : 0;
      const val = kBot + (kTop - kBot) * t + edge;
      rgb[i * 3] = val; rgb[i * 3 + 1] = val * .985; rgb[i * 3 + 2] = val * .96;
    }
    g.setAttribute('uv', new T.BufferAttribute(uvArr, 2));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    parts.push(g);
  };
  const hy = height / 2, hz = depth / 2;
  // Core structural fascia backing (recessed shadow plane behind the stiles and mouldings).
  board(length, height, depth, 0, 0, 0, 'x', .70, .66, .01);
  // Upper stepped crown / nosing beneath the balustrade curb (projects cleanly forward on +z).
  board(length + .004, .034, .042, 0, hy - .017, hz + .018, 'x', .84, .92, .02);
  board(length + .002, .022, .026, 0, hy - .044, hz + .010, 'x', .72, .82, .015);
  // Lower bed moulding / architrave catching light from the lower hall and framing the coffer beams.
  board(length + .004, .030, .034, 0, -hy + .015, hz + .014, 'x', .82, .90, .02);
  board(length + .002, .018, .020, 0, -hy + .038, hz + .008, 'x', .72, .82, .015);
  // Vertical dividing stiles + sleek single-stepped horizontal frieze panels inside each bay.
  const xs = stiles
    ? [-length / 2, ...stiles.filter(x => x > -length / 2 + .22 && x < length / 2 - .22), length / 2]
    : Array.from({ length: bays + 1 }, (_, i) => -length / 2 + length * i / bays);
  const fTop = hy - .055, fBot = -hy + .047, fH = fTop - fBot, fMid = (fTop + fBot) / 2;
  const sw = .092;
  for (let i = 0; i < xs.length; i++) {
    const cx = Math.max(-length / 2 + sw / 2, Math.min(length / 2 - sw / 2, xs[i]));
    board(sw, fH, .022, cx, fMid, hz + .008, 'y', .82, .88, .02);
  }
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = Math.max(-length / 2 + sw / 2, xs[i]) + sw / 2;
    const x1 = Math.min(length / 2 - sw / 2, xs[i + 1]) - sw / 2;
    const bw = x1 - x0;
    if (bw < .24 || fH < .12) continue;
    const cx = (x0 + x1) / 2;
    // Clean, quiet proud architectural frieze tablet with subtle shadow reveal (no busy nested frames).
    const inW = bw - .052, inH = fH - .052;
    if (inW > .10 && inH > .045) {
      board(inW, inH, .016, cx, fMid, hz + .008, 'x', .84, .91, .025);
    }
  }
  return mergeGeometries(parts);
}

// Sculpted coffered walnut soffit facing -y (underside of side & far gallery walkways,
// replacing bare upside-down herringbone parquet ceilings): outer perimeter border rails,
// transverse cross-ribs aligned to the gallery fascia stiles, recessed shadow grooves,
// and raised beveled walnut coffer panels in a single merged mesh.
export function gallerySoffit(length, width, { bays = 6, seed = 201 } = {}) {
  const parts = [];
  let s = seed;
  const board = (w, h, d, x, y, z, grain, kBot, kTop, arrisBoost = .05) => {
    const g = timber(w, h, d).translate(x, y, z).toNonIndexed();
    g.deleteAttribute('uv');
    const p = g.attributes.position, n = g.attributes.normal;
    const uvArr = new Float32Array(p.count * 2);
    const id = s++;
    const ou = ((id * 1.6180339) % 1) * 3.1, ov = ((id * 2.4142135) % 1) * 1.9, flip = (id & 1) ? -1 : 1;
    const rgb = new Float32Array(p.count * 3);
    const y0 = y - h / 2, invH = 1 / Math.max(1e-4, h);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      const u = grain === 'z' ? pz : px;
      const v = grain === 'z' ? px : pz;
      uvArr[i * 2] = u * flip + ou;
      uvArr[i * 2 + 1] = v + ov;
      const t = Math.max(0, Math.min(1, (py - y0) * invH));
      const edge = n.getY(i) < -.35 ? arrisBoost : 0;
      const val = kBot + (kTop - kBot) * t + edge;
      rgb[i * 3] = val; rgb[i * 3 + 1] = val * .985; rgb[i * 3 + 2] = val * .96;
    }
    g.setAttribute('uv', new T.BufferAttribute(uvArr, 2));
    g.setAttribute('color', new T.BufferAttribute(rgb, 3));
    parts.push(g);
  };
  // Continuous recessed walnut backing slab sealing the underside cleanly.
  board(length, .04, width, 0, .02, 0, 'x', .62, .56, .01);
  // Longitudinal perimeter framing rails along both inner & outer edges.
  const railW = .15;
  board(length, .052, railW, 0, -.026, -width / 2 + railW / 2, 'x', .94, .76, .05);
  board(length, .052, railW, 0, -.026, width / 2 - railW / 2, 'x', .94, .76, .05);
  // Transverse dividing cross-ribs aligned to galleryFascia bays.
  const ribW = .125, innerW = width - 2 * railW;
  for (let i = 0; i <= bays; i++) {
    const cx = -length / 2 + length * i / bays;
    const w = (i === 0 || i === bays) ? ribW * .75 : ribW;
    const px = Math.max(-length / 2 + w / 2, Math.min(length / 2 - w / 2, cx));
    board(w, .056, innerW, px, -.028, 0, 'z', .98, .78, .06);
  }
  // Recessed inner bead moulding + proud beveled walnut coffer tablet in each bay.
  const bayLen = length / bays;
  for (let i = 0; i < bays; i++) {
    const cx = -length / 2 + (i + .5) * bayLen;
    const bw = bayLen - ribW - .036, bd = innerW - .044;
    if (bw < .24 || bd < .20) continue;
    const mW = .032;
    board(bw, .026, mW, cx, -.013, -bd / 2 + mW / 2, 'x', .84, .68, .04);
    board(bw, .026, mW, cx, -.013, bd / 2 - mW / 2, 'x', .84, .68, .04);
    board(mW, .026, bd - 2 * mW, cx - bw / 2 + mW / 2, -.013, 0, 'z', .84, .68, .04);
    board(mW, .026, bd - 2 * mW, cx + bw / 2 - mW / 2, -.013, 0, 'z', .84, .68, .04);
    // Raised central beveled walnut panel catching warm bounce from the reading lamps below.
    const pw = bw - 2 * mW - .038, pd = bd - 2 * mW - .038;
    if (pw > .12 && pd > .10) {
      board(pw, .022, pd, cx, -.011, 0, 'x', .88, .74, .06);
    }
  }
  return mergeGeometries(parts);
}

export function panelled(parts,wood){
  for(const g of parts) if(!g.attributes.color){
    g.setAttribute('color',new T.BufferAttribute(new Float32Array(g.attributes.position.count*3).fill(1),3));
  }
  const m=wood.clone();
  m.defines={...wood.defines};
  m.vertexColors=true;
  return new T.Mesh(mergeGeometries(parts),m);
}

// Whisper-slim smoked-walnut corner astragal bead (22 mm) with vertical wood grain
// so silk damask finishes cleanly into wall corners without heavy boards or foreign colors.
export function bronzeCornerBead(M, lx, y0, y1) {
  const h = y1 - y0;
  const g = timber(.022, h, .022).translate(lx, y0 + h / 2, .011).toNonIndexed();
  const p = g.attributes.position, uv = new Float32Array(p.count * 2), rgb = new Float32Array(p.count * 3);
  const invH = 1 / Math.max(1e-4, h);
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
    uv[i * 2] = py; uv[i * 2 + 1] = px + pz;
    const v = .78 + .10 * Math.max(0, Math.min(1, (py - y0) * invH));
    rgb[i * 3] = v; rgb[i * 3 + 1] = v * .985; rgb[i * 3 + 2] = v * .96;
  }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setAttribute('color', new T.BufferAttribute(rgb, 3));
  return g.applyMatrix4(M);
}

// Sculpted 1920s Parisian / Viennese-Secession hand-rubbed smoked-walnut & burnished
// antique-brass architectural salon pilaster (shared by cinema nook and upper rear wall
// at x = ±3.6): grows seamlessly out of the walnut boiserie pedestal below into the walnut
// crown cornice above with zero foreign wall colors, accented by restrained brass inlays.
export function salonPilaster(M, lx, yBase, yTop, sconceY) {
  const wood = [], brass = [];
  let seed = 17;
  const pushWood = (g, grain = 'y', k0 = .82, k1 = .92, y0 = yBase, y1 = yTop) => {
    const u = g.index ? g.toNonIndexed() : g;
    if (!u.attributes.normal) u.computeVertexNormals();
    const p = u.attributes.position, n = u.attributes.normal;
    const uv = new Float32Array(p.count * 2), rgb = new Float32Array(p.count * 3);
    const s = seed++, ou = ((s * 1.6180339) % 1) * 2.7, ov = ((s * 2.4142135) % 1) * 1.7;
    const invH = 1 / Math.max(1e-4, y1 - y0);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i), py = p.getY(i), pz = p.getZ(i);
      if (grain === 'y') { uv[i * 2] = py + ou; uv[i * 2 + 1] = (px - lx) + pz + ov; }
      else { uv[i * 2] = (px - lx) + pz + ou; uv[i * 2 + 1] = py + ov; }
      const t = Math.max(0, Math.min(1, (py - y0) * invH));
      const arris = (Math.abs(n.getX(i)) > .35 && Math.abs(n.getZ(i)) > .35) ? .03 : 0;
      const v = Math.min(1.0, k0 + (k1 - k0) * t + arris);
      rgb[i * 3] = v; rgb[i * 3 + 1] = v * .985; rgb[i * 3 + 2] = v * .96;
    }
    u.setAttribute('uv', new T.BufferAttribute(uv, 2));
    u.setAttribute('color', new T.BufferAttribute(rgb, 3));
    wood.push(u.applyMatrix4(M));
  };
  const pushBrass = g => {
    const u = g.index ? g.toNonIndexed() : g;
    if (!u.attributes.normal) u.computeVertexNormals();
    u.deleteAttribute('uv');
    u.deleteAttribute('color');
    brass.push(u.applyMatrix4(M));
  };
  const wBlk = (w, h, d, x, y, z, grain, k0, k1) =>
    pushWood(timber(w, h, d).translate(x, y, z), grain, k0, k1, y - h * .5, y + h * .5);
  const bBlk = (w, h, d, x, y, z) =>
    pushBrass(timber(w, h, d).translate(x, y, z));

  // 1. Stepped sculpted walnut plinth shoe seated seamlessly on the dado pedestal + antique-brass collar
  wBlk(.254, .014, .092, lx, yBase + .007, .046, 'x', .74, .84);
  wBlk(.240, .054, .088, lx, yBase + .041, .044, 'x', .78, .88);
  wBlk(.218, .052, .080, lx, yBase + .094, .040, 'x', .80, .90);
  bBlk(.224, .010, .084, lx, yBase + .125, .042);
  wBlk(.206, .046, .074, lx, yBase + .153, .037, 'x', .80, .88);

  // 2. Smooth 2-plane architectural smoked-walnut shaft (zero round-pole flutes, zero foreign color):
  //    recessed chamfered walnut cheek (204 x 58 mm) + proud vertical-grain central pier (136 x 78 mm),
  //    framed cleanly by twin inlaid satin-burnished antique-brass Art Deco cartouche rules.
  const sBot = yBase + .176, sTop = yTop - .315, sH = sTop - sBot, sMid = (sBot + sTop) * .5;
  wBlk(.204, sH, .058, lx, sMid, .029, 'y', .76, .84);
  wBlk(.136, sH, .078, lx, sMid, .039, 'y', .88, .96);
  const rTop = sTop - .036, rBot = sBot + .036, rH = rTop - rBot, rMid = (rBot + rTop) * .5;
  for (const s of [-1, 1]) {
    bBlk(.008, rH, .009, lx + s * .071, rMid, .062);
    bBlk(.018, .008, .009, lx + s * .065, rTop, .062);
    bBlk(.018, .008, .009, lx + s * .065, rBot, .062);
  }
  bBlk(.148, .008, .009, lx, rTop, .076);
  bBlk(.148, .008, .009, lx, rBot, .076);

  // 3. Flush sculpted antique-brass Art Deco sconce medallion uniting the wall sconce to the walnut pier
  bBlk(.084, .142, .009, lx, sconceY, .078);
  wBlk(.068, .122, .009, lx, sconceY, .080, 'y', .76, .84);
  pushBrass(new T.CylinderGeometry(.036, .040, .009, 24).rotateX(Math.PI / 2).translate(lx, sconceY, .081));

  // 4. Sculpted Art Deco / Viennese-Secession flaring walnut & antique-brass capital
  bBlk(.218, .011, .086, lx, sTop + .0055, .043);
  const nBot = sTop + .011, nH = .118, nMid = nBot + nH * .5;
  wBlk(.202, nH, .076, lx, nMid, .038, 'x', .80, .88);
  {
    const sh = new T.Shape()
      .moveTo(0, .034).lineTo(.024, 0).lineTo(0, -.034).lineTo(-.024, 0).closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: .007, bevelEnabled: true, bevelThickness: .002, bevelSize: .002, bevelSegments: 1 });
    pushBrass(g.translate(lx, nMid, .075));
  }
  const c0 = nBot + nH;
  bBlk(.216, .009, .086, lx, c0 + .0045, .043);
  wBlk(.222, .044, .092, lx, c0 + .030, .046, 'x', .82, .92);
  wBlk(.248, .046, .112, lx, c0 + .075, .056, 'x', .84, .94);
  bBlk(.260, .009, .122, lx, c0 + .102, .061);
  wBlk(.276, .042, .134, lx, c0 + .127, .067, 'x', .86, .96);
  const abH = Math.max(.024, yTop - (c0 + .148));
  wBlk(.292, abH, .148, lx, yTop - abH * .5, .074, 'x', .80, .90);

  return { bronze: wood, brass };
}

// How the cabinet has been used, written once into its vertices as aCase.
// x: a hand on its way to a book has rubbed the front lip of every shelf and
// the nose of the counter to satin. y: the light that never gets into the
// recess, 1 in the angle under a shelf, beside an upright or against the back
// board, and 0 a hand's breadth away. The shader squares it, so it runs out
// without a line. All in the model's own metres: x across, h up, d towards us.
// The strips of the back board that stand inside an upright are left out.
const CASE={uprights:[-1.8,-.9,0,.9,1.8],half:.05,back:.102,
  ceilings:[.489,1.033,1.577,2.123,2.667,3.209], under:.14, beside:.10, behind:.12};
export function shelfWear(source){
  const {uprights,half,back,ceilings,under,beside,behind}=CASE;
  const names=['position','normal','tangent','uv'].filter(k=>source.attributes[k]);
  const sizes=names.map(k=>source.attributes[k].itemSize), index=source.index;
  const X=0,H=2; // where they lie in a vertex; the depth is minus the y of the model
  const read=i=>names.flatMap((k,j)=>Array.from({length:sizes[j]},(_,c)=>source.attributes[k].getComponent(i,c)));
  const h=v=>v[H], d=v=>-v[1], span=(t,f)=>Math.max(...t.map(f))-Math.min(...t.map(f));
  // Part a convex piece along one plane. Neighbours that share an edge are
  // always cut by the same planes, so no crack can open between them.
  function part(pieces,f,at){
    const out=[];
    for(const piece of pieces){
      const side=piece.map(v=>f(v)-at);
      if(!side.some(s=>s>1e-5)||!side.some(s=>s<-1e-5)){out.push(piece);continue;}
      for(const sign of [1,-1]){
        const kept=[];
        piece.forEach((v,i)=>{
          const j=(i+1)%piece.length, a=side[i]*sign, b=side[j]*sign;
          if(a>=-1e-5)kept.push(v);
          if(a>1e-5&&b<-1e-5||a<-1e-5&&b>1e-5)kept.push(v.map((x,k)=>x+(piece[j][k]-x)*a/(a-b)));
        });
        if(kept.length>2)out.push(kept);
      }
    }
    return out;
  }
  const fall=(distance,reach)=>Math.max(0,Math.min(1,1-distance/reach));
  const aside=x=>fall(Math.min(...uprights.map(c=>Math.max(0,Math.abs(x-c)-half))),beside);
  // The shelf over this piece of board: a piece never reaches past one.
  const overhead=(y,middle)=>{const c=ceilings.find(c=>middle<=c);return c===undefined?0:fall(c-y,under);};
  const inner=uprights.flatMap(c=>[-1,1].flatMap(s=>[c+s*half,c+s*(half+beside)])).filter(x=>Math.abs(x)<1.8);
  const heights=ceilings.flatMap(c=>[c-under,c]);
  const mean=(piece,f)=>piece.reduce((s,v)=>s+f(v),0)/piece.length;
  const data=names.map(()=>[]), wear=[];
  for(let i=0;i<index.count;i+=3){
    const t=[0,1,2].map(k=>read(index.getX(i+k)));
    const low=Math.min(...t.map(h)), far=Math.max(...t.map(d));
    const board=low>.4&&low<2.7&&t.every(v=>d(v)>.09&&d(v)<.39)&&span(t,h)<.04;
    const rear=t.every(v=>Math.abs(d(v)-back)<.002)&&span(t,h)>1;
    const post=low>-.03&&far<.47&&uprights.some(c=>t.every(v=>Math.abs(v[X]-c)<.12));
    const soffit=t.every(v=>Math.abs(h(v)-ceilings.at(-1))<.001);
    // Which way it faces, from the plane itself: the edges are shaded round.
    const [a,b,c]=t, e=[0,1,2].map(k=>b[k]-a[k]), g=[0,1,2].map(k=>c[k]-a[k]);
    const n=[e[1]*g[2]-e[2]*g[1],e[2]*g[0]-e[0]*g[2],e[0]*g[1]-e[1]*g[0]], size=Math.hypot(...n)||1;
    const down=n[H]/size<-.9, flank=Math.abs(n[X])/size>.9;
    let pieces=[t];
    if(rear)for(const x of inner)pieces=part(pieces,v=>v[X],x);
    if(rear)pieces=pieces.filter(piece=>!uprights.some(c=>Math.abs(mean(piece,v=>v[X])-c)<half));
    if(rear||post)for(const y of heights)pieces=part(pieces,h,y);
    if(post||soffit||board&&down)pieces=part(pieces,d,back+behind);
    else if(board)pieces=part(pieces,d,.335);
    const value=(v,middle)=>{
      const x=v[X], y=h(v), z=d(v), deep=fall(Math.max(0,z-back),behind);
      let lip=0, recess=0;
      if(board)lip=z>.38?1:z>.36?(down?.35:.6):0;
      else if(low>-.15&&y<-.018&&z>.6)lip=y>-.0725?1:.3;
      else if(y>3.15&&z>.419)lip=.35;
      if(rear)recess=Math.max(overhead(y,middle),aside(x));
      else if(soffit||board&&down)recess=deep;
      else if(post&&flank&&y<ceilings.at(-1)+.001)recess=Math.max(deep,(z<.39?1:.5)*overhead(y,middle));
      return [lip,recess];
    };
    for(const piece of pieces){
      const middle=mean(piece,h);
      for(let k=2;k<piece.length;k++)for(const v of [piece[0],piece[k-1],piece[k]]){
        let o=0;
        names.forEach((_,j)=>{for(let c=0;c<sizes[j];c++)data[j].push(v[o++]);});
        wear.push(...value(v,middle));
      }
    }
  }
  const g=new T.BufferGeometry();
  names.forEach((k,j)=>g.setAttribute(k,new T.Float32BufferAttribute(data[j],sizes[j])));
  g.setAttribute('aCase',new T.Float32BufferAttribute(wear,2));
  return mergeVertices(g,1e-5);
}

// Sample the weathered stile of the existing cabinet atlas. The walnut
// scan still supplies the large figure, surface relief and direction.
// The uprights between the shelves are handled more than the panelling, so
// more of the old stile comes through there (userData.shelving).
export function finishWalnut(scene,source,cabinet){
  if(!cabinet)return;
  const seen=new Set();
  scene.traverse(o=>{
    if(!o.isMesh) return;
    for(const m of [].concat(o.material)){
      if(!m.isMeshStandardMaterial || m.map?.source!==source || seen.has(m)) continue;
      seen.add(m);
      const old=m.onBeforeCompile, key=m.customProgramCacheKey(), shelving=Boolean(m.userData.shelving);
      m.customProgramCacheKey=()=>key+(shelving?'-walnut-shelves':'-walnut');
      m.onBeforeCompile=function(shader,renderer){
        old.call(this,shader,renderer);
        shader.uniforms.cabinet={value:cabinet};
        shader.fragmentShader='uniform sampler2D cabinet;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`
            #include <map_fragment>
            // Mirrored repeats within the board. Gradients come from the
            // unwrapped UVs, so the folds don't turn into sharp seams.
            vec2 cut=vMapUv.yx*vec2(5.3,1.53);
            vec2 span=vec2(82.,765.)/1024.;
            vec2 patinaUV=vec2(142.,32.)/1024.+abs(fract(cut*.5)*2.-1.)*span;
            vec3 patina=textureGrad(cabinet,patinaUV,dFdx(cut)*span,dFdy(cut)*span).rgb;
            vec3 age=clamp(patina*vec3(16.,47.,107.),.35,1.85);
            vec3 fibres=sampledDiffuseColor.rgb/vec3(.5,.326,.211);
            float figure=dot(fibres,vec3(.38,.48,.14));
            float pore=dot(age,vec3(.45,.4,.15));
            vec3 stain=mix(vec3(1.),mix(fibres,vec3(figure),.31),.86)*mix(vec3(1.),age,${shelving?'.53':'.47'});
            stain=clamp(stain,.21,2.3);
            #ifdef USE_COLOR
              float wear=smoothstep(1.02,1.18,vColor.r)*smoothstep(.65,1.25,pore);
              stain+=vec3(.045,.035,.022)*wear;
            #endif
            diffuseColor.rgb=diffuse*stain*vec3(.60,.41,.256);`)
          .replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            roughnessFactor=clamp(.82*roughnessFactor+.105+.075*(1.-pore)+.085*(1.-figure),.34,.64);
            #ifdef USE_COLOR
              // A darker residue in the hollows, calm hand-rubbed satin on raised edges (never mirror-gloss shimmer).
              roughnessFactor=clamp(roughnessFactor+.16*(.89-vColor.r),.32,.66);
            #endif`);
      };
      // Specular normal-map & centroid vColor AA across every walnut panel, fascia, soffit and cornice.
      if (!m.customProgramCacheKey().includes('|gloss-')) filterHighlights(m, 'panel');
    }
  });
}
