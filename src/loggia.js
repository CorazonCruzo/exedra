import { timber } from './joinery.js';
// The loggia is built in metres. Batch repeated profiles by material once at startup.
import * as T from 'three';
import { windowView } from './vista.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { radial, metricUV } from './util.js';

const PI = Math.PI;
const standard = (color, metalness = 0, roughness = .68) =>
  new T.MeshStandardMaterial({ color, metalness, roughness });
const brass = standard(0xb89358,.59,.435), bronze = standard(0x62482e,.56,.46);
const wood = standard(0x5b3222,.04,.38), dark = standard(0x302321,.1,.4);
const enamel = standard(0x42251c,.1,.45), trim = standard(0x673822,.12,.34);
// Use the same woven damask on the side walls and the arch spandrels.
let silk;

const gilt = standard(0xb79766,.52,.44);
const milk = standard(0xd8cdb7, 0, .42), honey = standard(0x785332, .35, .52);
milk.emissive.set(0xffac52);
honey.emissive.set(0xffb975);

function builder(scene, frontZ, backZ) {
  const sets = new Map();
  const frontCut = frontZ + 3.0, rearCut = backZ - 2.6;
  function add(mat,geo,x=0,y=0,z=0){
    const g = geo.index ? geo.toNonIndexed() : geo;
    const sourceUV = g.attributes.uv;
    g.deleteAttribute('uv');
    if (mat === wood || mat === trim || mat === dark || mat === enamel) {
      // Profile the grain along the curve of a moulding or the axis of a
      // timber. A small offset per part breaks up the repetition at joints.
      if (geo.type === 'LatheGeometry'){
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
    g.translate(x,y,z);
    if (mat === silk) {
      const pos = g.attributes.position;
      const uv = new T.BufferAttribute(new Float32Array(pos.count * 2), 2);
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i),pos.getY(i));
      g.setAttribute('uv', uv);
    }
    // Partition heavy multi-zone materials into front window wall, central vault
    // and rear wall; keep small trim materials unified to save draw calls.
    let zone = 'all';
    if (mat === wood || mat === trim || mat === dark || mat === bronze || mat === silk) {
      g.computeBoundingBox();
      const cz = (g.boundingBox.min.z + g.boundingBox.max.z) * .5;
      zone = cz < frontCut ? 'front' : cz > rearCut ? 'rear' : 'mid';
    }
    let byZone = sets.get(mat);
    if (!byZone) sets.set(mat, byZone = new Map());
    if (!byZone.has(zone)) byZone.set(zone, []);
    byZone.get(zone).push(g);
  }
  const box=(m,x,y,z,w,h,d,r=0)=>{
    const g=(m===wood||m===trim||m===dark||m===enamel) ? timber(w,h,d) : new T.BoxGeometry(w,h,d);
    add(m,g.rotateZ(r),x,y,z);
  };
  const sphere=(m,x,y,z,w,h=w,d=w)=>add(m,new T.SphereGeometry(1,16,10).scale(w,h,d),x,y,z);
  const arc=(m,x,y,z,r,t,a=0,s=PI)=>add(m,new T.TorusGeometry(r,t,10,Math.max(12,Math.ceil(s*18)),s).rotateZ(a),x,y,z);
  const post=(m,x,y,z,r,h,r2=r,n=16)=>add(m,new T.CylinderGeometry(r,r2,h,n),x,y,z);
  function finish(){
    const sharedAnimated = new Set([milk, honey]);
    for (const [material, byZone] of sets) {
      const cloneZones = byZone.size > 1 && !sharedAnimated.has(material);
      for (const [, parts] of byZone) {
        const merged = mergeGeometries(parts);
        merged.computeBoundingBox();
        merged.computeBoundingSphere();
        const mat = cloneZones ? material.clone() : material;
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

function windows(B,z,top){
  const {box,arc,sphere,add}=B;
  const y0=0;

  const bays=[[-4.3,1.75,4.01],[0,2.21,4.16],[4.3,1.75,4.01]];
  // Arch spandrels cut around openings, with actual depth on the intrados.
  for(const [x,r,h] of bays){
    const sh=new T.Shape().moveTo(-r,h).lineTo(-r,top).lineTo(r,top).lineTo(r,h);
    sh.absarc(0,h,r,0,PI,false);
    add(silk,new T.ExtrudeGeometry(sh,{bevelEnabled:false,depth:.18,curveSegments:26}),x,0,z-.09);
    for(const [m,R,t,d] of [[dark,r,.06,.105],[gilt,r+.025,.014,.161],[trim,r+.113,.061,.09],[brass,r+.178,.012,.15],[bronze,r-.078,.014,.108],[gilt,r*.85,.012,.078],[brass,r*.32,.017,.105],[bronze,r*.23,.017,.11]]){
      arc(m,x,h,z+d,R,t);
      if(R>r*.75 && R<r+.08)for(const s of [-1,1])box(m,x+s*R,(h+y0)/2,z+d,2*t,h-y0,2*t);
    }
    box(wood,x,h,z+.12,2*r,.076,.13);
    box(gilt,x,h+.037,z+.19,2*r,.009,.012);
    for(let k=1;k<12;k++){
      const a=k*PI/12,l=r*(k%2 ? .15:.68),R=r-l*.5;
      box(k%2?brass:bronze,x+R*Math.cos(a),h+R*Math.sin(a),z+.094,l,.018,.023,a);
      sphere(gilt,x+r*.925*Math.cos(a),h+r*.925*Math.sin(a),z+.11,.023,.023,.016);
    }
    // Gilded sunrise above each pair of casements.
    for(let i=1;i<12;i++){
      const a=i*PI/12;
      box(brass,x+.15*r*Math.cos(a),h+.15*r*Math.sin(a),z+.11,r*.15,.012,.016,a);
    }
    // Seat the rosette on the face of the cross rail. The brass bead
    // behind its boss hides the ends of the small radial bars.
    add(bronze,new T.CylinderGeometry(r*.068,r*.068,.059,32).rotateX(PI/2),x,h,z+.209);
    add(gilt,new T.TorusGeometry(r*.062,.008,8,36),x,h,z+.241);
    sphere(brass,x,h,z+.239,r*.053,r*.053,.034);
    for(const dx of [-1/3,1/3])box(bronze,x+dx*r,(h+y0)/2,z+.061,.026,h-y0,.046);
    for(const y of [.48,h-.3])box(bronze,x,y,z+.062,2*r,.023,.034);
    box(dark,x,.23,z+.17,r*2,.12,.36);
    box(trim,x,.298,z+.188,r*2,.03,.396);
    box(brass,x,.285,z+.38,r*2,.013,.02);
    const Y=h+r+.18;
    box(gilt,x,Y,z+.136,.19,.19,.086,PI/4);
    sphere(enamel,x,Y,z+.185,.076,.076,.028);
  }
  for(const s of [-1,1]){
    box(silk,s*6.525,top/2,z,.95,top,.18);
    box(silk,s*2.38,top/2,z,.34,top,.18);
    for(const nx of [2.38,6.24]){
      const x=nx*s;
      // One capital spans both spring heights. The fluting is cut
      // into the shaft itself, with no floating strips on its taper.
      const turn=(mat,profile,flutes=false)=>{
        const segments=flutes?128:40;
        const g=new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),segments);
        const {position:p,uv}=g.attributes;
        for(let i=0;i<p.count;i++){
          const u=uv.getX(i), h=p.getY(i);
          if(flutes){
            const fade=Math.min(1,(h-.37)/.095,(3.835-h)/.095);
            const r=1-.064*fade*(.5+.5*Math.cos(u*32*PI));
            p.setXYZ(i,p.getX(i)*r,h,p.getZ(i)*r);
            uv.setXY(i,h*.69+x,u*1.05);
          }else uv.setXY(i,u*1.45+x,h);
        }
        if(flutes) g.computeVertexNormals();
        add(mat,g.scale(.82,1,.86),x,0,z+.231);
      };
      turn(wood,[[.17,.37],[.17,.465],[.169,.88],[.151,3.74],[.151,3.835]],true);
      turn(dark,[[0,.15],[.237,.15],[.237,.225],[.212,.244],[.21,.283],[.198,.305],[.191,.34],[.171,.355],[.171,.377]]);
      turn(brass,[[.207,.249],[.217,.254],[.217,.271],[.207,.278]]);
      turn(trim,[[.152,3.83],[.174,3.85],[.18,3.88],[.178,3.91],[.188,3.938],[.216,3.971],[.222,3.985],[.222,4.044]]);
      turn(brass,[[.17,3.853],[.183,3.86],[.183,3.878],[.178,3.883]]);
      box(wood,x,4.078,z+.239,.403,.213,.407);
      box(dark,x,3.983,z+.24,.419,.044,.425);
      box(brass,x,4.176,z+.24,.426,.014,.431);
      box(trim,x,4.218,z+.24,.46,.069,.453);
      box(trim,x,(top+4.24)/2,z+.122,.299,top-4.24,.215);
    }
    box(wood,s*6.64,top/2,z+.13,.12,top,.22);
  }
}

// One repeated casting per rail panel. The openings keep the sightline to the lake.
export function railing(width, mobile = false){
  const parts=[];
  const bar=(x,y,w,h,a=0,z=0)=>parts.push(new T.BoxGeometry(w,h,.014).rotateZ(a).translate(x,y,z));
  // Sweep a round iron rod along an ellipse. Scaling a torus also
  // stretched its cross section, giving it a thin, faceted silhouette.
  const curl=(x,y,rx,ry)=>{
    const path=new T.Curve();
    path.getPoint=(t,v=new T.Vector3())=>v.set(
      x+rx*Math.cos(2*PI*t), y+ry*Math.sin(2*PI*t), 0);
    parts.push(new T.TubeGeometry(path,64,mobile ? .0095 : .0085,8,true));
  };
  // Continuous oval ironwork, captured between thin parallel rails.
  bar(width*.5,.50,.014,.92);
  curl(0,.50,width*.36,.322);
  for(const y of [.178,.822])bar(0,y,width,.012);
  for(const y of [.116,.884])bar(0,y,.015,.12);
  return mergeGeometries(parts);
}

// Painted soffit between successive ribs. The dark edges simulate occlusion
// in the recesses without adding real-time shadows to the vault.
function vaultPlaster(bays) {
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const g=c.getContext('2d'), light=g.createLinearGradient(0,0,512,0);
  for(const [t,col] of [[0,'#776655'],[.12,'#eae4d5'],[.65,'#c9c3b7'],[1,'#756d60']])light.addColorStop(t,col);
  g.fillStyle=light;g.fillRect(0,0,512,512);
  // Low relief lime panels. Paint occlusion and grazing highlights
  // into the shared bay texture once, including the mitred corners.
  const border=g.createLinearGradient(0,0,0,512);
  for(const [t,c] of [[0,'#221815bd'],[.04,'#3d271a55'],[.16,'#604a3800'],
    [.84,'#604a3800'],[.96,'#3d271a55'],[1,'#221815bd']])border.addColorStop(t,c);
  g.fillStyle=border;g.fillRect(0,0,512,512);
  const frame=new Path2D('M69 38 H365 Q365 68 394 68 V444 Q365 444 365 474 H69 Q69 444 40 444 V68 Q69 68 69 38 Z');
  for(const [w,dy,color] of [[13,0,'#422d1919'],[9,2,'#fff9df83'],[8,-1,'#4b372b91'],
     [6,0,'#b9ab93'],[3,1,'#ece0cf'],[1,-1,'#816c51']]){
    g.save();g.lineWidth=w;g.strokeStyle=color;g.translate(dy,dy);g.stroke(frame);g.restore();
  }
  // Small variation in the plaster, at several scales. Keep the edges
  // soft so the texture stays quiet in the long view.
  let seed=107;
  for(const size of [12,52,256]){
    const tile=document.createElement('canvas');
    tile.width=tile.height=size;
    const ctx=tile.getContext('2d'), pixels=ctx.createImageData(size,size);
    for(let i=0;i<pixels.data.length;i+=4){
      seed=Math.imul(seed,1664525)+1013904223|0;
      pixels.data.fill(seed>>>24,i,i+3);pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    g.globalAlpha=.048;
    g.drawImage(tile,0,0,512,512);
  }
  const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;map.wrapT=T.RepeatWrapping;map.repeat.y=bays;map.anisotropy=4;
  return new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:1});
}

const RISE=3.1, SPAN=7;
const vaultY=(x,base)=>base+RISE*Math.sqrt(Math.max(0,1-(x/SPAN)**2));
function roof(scene,B,near,far,base,fabric,glass){
  const {box,add}=B, mid=(near+far)/2, length=near-far, bays=5, bay=length/bays;
  const point=(a,z,d=0)=>new T.Vector3((SPAN-d)*Math.sin(a),base+(RISE-d)*Math.cos(a),z);
  const edge=.516;
  const plaster=vaultPlaster(bays);
  function strip(a,b,material){
    const g=new T.PlaneGeometry(1,1,40,1), p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=point(a+(b-a)*(p.getX(i)+.5),mid-p.getY(i)*length);
      p.setXYZ(i,v.x,v.y,v.z);
    }
    g.computeVertexNormals();scene.add(new T.Mesh(g,material));
  }
  // Curved panes between load-bearing ribs, with slim steel glazing bars.
  for(let i=-3;i<=3;i++){
    const p=point(i*edge/4,mid,.025);
    box(bronze,p.x,p.y,p.z,.026,.05,length);
  }
  for(let i=0;i<bays;i++){
    const z=far+bay*(i+.5);
    const rail=new T.CatmullRomCurve3(Array.from({length:25},(_,j)=>point((j/12-1)*edge,z,.032)));
    add(bronze,new T.TubeGeometry(rail,32,.018,6,false));
  }
  strip(-edge,edge,glass);
  for(const s of [-1,1]){
    strip(s*edge,s*PI/2,plaster);
    const z=s<0?far:near;
    const cap=new T.Shape();
    cap.absellipse(0,base,SPAN,RISE,0,PI,false,0);
    const lunette = new T.Mesh(new T.ShapeGeometry(cap,64),glass);
    lunette.position.z=z;
    scene.add(lunette);
    for(let i=-5;i<=5;i++){
      const x=i*1.17, h=vaultY(x,base)-base;
      const w=i%2 ? .037 : .063;
      box(bronze,x,base+h/2,z-s*.06,w,h,.105);
    }
    const arch=new T.CatmullRomCurve3(Array.from({length:49},(_,i)=>point((i/48-.5)*PI,z-s*.06,.245)));
    add(bronze,new T.TubeGeometry(arch,72,.036,8,false));
    for(const [y,h,d,m] of [[base-.14,.28,.33,dark],[base-.28,.032,.38,gilt],[base-.08,.088,.42,trim],[base,.034,.46,brass]]){
      box(m,0,y,z-s*d/2,14,h,d);
      box(m,s*(7-d/2),y,mid,d,h,length);
    }
    for(const [a,r,m] of [[edge,.063,bronze],[edge+.02,.018,gilt],[.57,.025,brass],[1.23,.036,brass],[1.28,.018,bronze]]){
      const p=point(s*a,mid,.012);
      box(m,p.x,p.y,p.z,2*r,2*r,length);
    }
    // Quiet bays above the cases follow the ribs of the vault.
    for(const [y,h,w,m] of [[4.48,.13,.78,dark],[4.56,.045,.82,gilt],[4.64,.13,.68,trim],[4.74,.05,.72,brass]])
      box(m,s*(7-w/2),y,mid,w,h,length);
    const lining = metricUV(new T.PlaneGeometry(length,1.99).rotateY(-s*PI/2));
    const textile = new T.Mesh(lining,fabric);
    textile.position.set(s*6.86,5.68,mid);
    scene.add(textile);
    for(const y of [4.87,6.56])box(gilt,s*6.82,y,mid,.032,.022,length);
    for(let i=1;i<bays;i++){
      const z=far+bay*i;
      box(dark,s*6.814,5.69,z,.153,1.91,.165);
      box(wood,s*6.72,5.69,z,.058,1.81,.103);
      for(const y of [4.835,6.536])box(trim,s*6.758,y,z,.24,.132,.249);
    }
    for(const end of [near,far])box(trim,s*6.79,5.68,end,.22,2,.23);
  }
  for(let i=0;i<=bays;i++){
    const z=far+bay*i;
    for(const [d,r,m] of [[.018,.071,bronze],[.087,.014,gilt]]){
      const line=new T.CatmullRomCurve3(Array.from({length:49},(_,k)=>point((k/48-.5)*PI,z,d)));
      add(m,new T.TubeGeometry(line,64,r,8,false));
    }
  }
  // Continue the rear light down to the line of the bookcases. Set the
  // glass in front of the wall backing but behind the walnut rebates.
  const rear = new T.Mesh(new T.PlaneGeometry(14,base-4.44),glass);
  rear.position.set(0,(4.44+base)/2,near-.055);
  scene.add(rear);
  for(const [y,h,d,m] of [[4.4,.15,.22,dark],[4.51,.07,.32,wood],[4.56,.025,.34,brass],[4.65,.15,.22,trim],[4.75,.055,.3,dark],[5.13,.034,.126,bronze]]){
    box(m,0,y,near-d/2-.065,14,h,d);
  }
  for(let i=-6;i<=6;i++){
    const x=i*1.17;
    if(i%2)box(bronze,x,5.74,near-.123,.052,2,.09);
    else {
      box(wood,x,5.74,near-.169,.145,2.02,.19);
      box(trim,x,5.74,near-.264,.085,1.9,.042);
      for(const y of [4.86,6.6])box(dark,x,y,near-.188,.22,.133,.25);
    }
  }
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
        if(mount==='wall')box(bronze,x,top,z-.12,.046,.045,.28);
        post(bronze,x,(top+y)/2,z,.018,top-y);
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
    const light=new T.PointLight(0xffc589,0,5.75,1.42);
    if(y>0) light.position.set(s*(railX+.22),1.54,far+5.94);
    else light.position.set(s*4.88,-2.25,far+1.31);
    scene.add(light);
    spill.push(light);
    box(honey,s*6.26,y+3.56,far+4.35,.038,.018,7.83);
  }
  return {halo,spill};
}

export function buildLoggia(scene,{front,back,top,railX,fabric,vista,walnut}){
  for (const [m,k] of [[wood,1.12],[trim,1.42],[enamel,.76],[dark,.47]]) {
    m.map = walnut.map;
    m.normalMap = walnut.normalMap;
    m.normalScale.setScalar(.83);
    m.roughnessMap = walnut.roughnessMap;
    m.color.copy(walnut.color).multiplyScalar(k);
    m.metalness = 0;
    m.roughness = .68;
  }
  silk=fabric;
  const B=builder(scene,front,back);
  const outside = windowView(scene,front,vista,back,top,RISE);
  const {uniforms:view, setVista} = outside;
  windows(B,front,top);
  roof(scene,B,back,front,top,fabric,outside.glass);
  const {halo,spill}=lighting(scene,B,front,railX);
  B.finish();
  const sunset=new T.Color(0xffbf91), moon=new T.Color(0xb9cce3);
  const key=new T.DirectionalLight(0xffd5a6,1);
  const centre=(front+back)*.5;
  key.position.set(7.5,8.7,centre-12);key.target.position.set(0,-.5,centre);
  key.castShadow=true;
  Object.assign(key.shadow.camera,{left:-11.6,right:11.6,top:12,bottom:-10,near:.15,far:32});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.setScalar(2048);
  key.shadow.normalBias=.009;key.shadow.bias=-.00025;
  key.shadow.autoUpdate=false;
  key.shadow.needsUpdate=true;
  scene.add(key,key.target);
  return {key,setVista,outside,roof:(x,gap)=>vaultY(x,top)-gap,
    lighting(day,level,cinema,lamps,sky){
      const k=1-.88*cinema;
      const elevation=sky?.elev ?? -12;
      view.day.value=T.MathUtils.smoothstep(elevation,-10,9);
      view.dusk.value=T.MathUtils.smoothstep(elevation,-9,.5)*(1-T.MathUtils.smoothstep(elevation,.5,11));
      view.dawn.value=sky?.dawn ?? 0;
      view.dim.value=k;
      key.color.set(0xffeddb).lerp(sunset,view.dusk.value*.64)
        .lerp(moon,1-T.MathUtils.smoothstep(day,0,.24));
      key.intensity=(.08+day*2.25+.104*(1-day)**5)*k;
      const electric=lamps*k;
      halo.opacity=electric*(.3+level*.21);
      milk.emissiveIntensity=electric*(.84+level*.74);
      honey.emissiveIntensity=electric*(.055+level*.105);
      for(const light of spill)light.intensity=electric*(.65+level*1.59);
    }
  };
}
