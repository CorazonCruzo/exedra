import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

// Raised, bookmatched panels with a small inset bead. The corners
// return into the field in a quarter circle like the cabinet doors.
export function field(x0,x1,y0,y1,seed) {
  const mid=(x0+x1)/2, pos=[], uv=[], rgb=[];
  const section=[
    [.044,.001,.3],[.056,.002,.27],[.063,.004,.53],
    [.076,.013,1.03],[.08,.015,1.27],[.084,.015,.83],
    [.087,.011,.48],[.092,.011,.51],[.096,.015,1.13],
    [.101,.017,1.07],[.107,.017,.67],[.132,.017,.96]
  ];
  // Open selected pairs of veneer leaves down the centre. The remaining
  // boards span the whole field, so the same chevron doesn't repeat.
  const matched=seed>.59, skew=.06*Math.sin(seed*13.7);
  const point=([x,y,z,k])=>{
    pos.push(x,y,z);
    const cross=matched?Math.abs(x-mid):x-mid;
    uv.push((y-y0)*.84+seed,cross*(.49+.21*seed)+(y-y0)*skew+seed*.87);
    rgb.push(k,k,k);
  };
  const width=Math.min(x1-x0,y1-y0), scale=Math.min(1,width/.36);
  const radius=.049*scale;
  const arcSteps=10;
  let prev;
  for(const [inset,z,k] of section){
    const d=(.044+(inset-.044)*.78)*scale;
    const row=[];
    for(const [sx,sy] of [[1,-1],[1,1],[-1,1],[-1,-1]]){
      const x=sx>0?x1-d:x0+d, y=sy>0?y1-d:y0+d;
      if(sx!==sy)row.push([mid,y,z,k]);
      for(let j=0;j<=arcSteps;j++){
        const theta=(sx===sy?arcSteps-j:j)*Math.PI/(2*arcSteps);
        row.push([x-sx*radius*Math.cos(theta),y-sy*radius*Math.sin(theta),z,k]);
      }
    }
    if(prev) for(let i=0;i<row.length;i++){
      const j=(i+1)%row.length;
      [prev[i],prev[j],row[j],prev[i],row[j],row[i]].forEach(point);
    }
    prev=row;
  }
  for(let i=0;i<prev.length;i++){
    point(prev[i]);point(prev[(i+1)%prev.length]);point([mid,(y0+y1)/2,.017,1.08]);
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
  // Traverse the mouldings from the floor up.
  function wrap(profile){
    let prev;
    for(const [y,w,z,k] of profile){
      const ring=[[-w,y,.18,k*.61],[-w,y,z,k],[w,y,z,k],[w,y,.18,k*.61]];
      if(prev) for(let i=0;i<3;i++)quad(prev[i],prev[i+1],ring[i+1],ring[i]);
      else quad(ring[3],ring[2],ring[1],ring[0]);
      prev=ring;
    }
    quad(...prev);
  }
  // Extruded cross section. The dark parts of the flutes have physical
  // depth as well as a patina. Fade the shafts into their sockets.
  function shaft(lo,hi,flutes){
    const path=[[-.096,.18,.23],[-.096,.344,.44],[-.096,.38,.82],[-.093,.389,.98],[-.089,.391,1.08]];
    // Broader, shallower channels keep a stable silhouette on small screens.
    if (compact) flutes = 2;
    const radius=.079/flutes;
    for(let i=0;i<flutes;i++){
      const x=-.079+(2*i+1)*radius;
      if (compact) {
        for (const [a,z,k] of [[-1,.391,.95],[-.7,.39,.99],[0,.385,.58],[.7,.39,.99]])
          path.push([x+radius*a,z,k]);
        continue;
      }
      for(const [a,z,k] of [[-1,.391,1],[-.78,.388,1.14],[-.56,.38,.6],
        [0,.376,.23],[.56,.38,.6],[.78,.388,1.14]])path.push([x+radius*a,z,k]);
    }
    path.push([.079,.391,1],[.089,.391,1.08],[.093,.389,.98],[.096,.38,.82],[.096,.344,.44],[.096,.18,.23]);
    let prev;
    for(const [y,shade] of [[lo,.36],[lo+.084,.98],[hi-.105,1],[hi,.29]]){
      const row=path.map(([x,z,k])=>[x,y,z,k*shade]);
      if(prev) for(let i=1;i<row.length;i++)quad(prev[i-1],prev[i],row[i],row[i-1],true);
      prev=row;
    }
  }
  wrap([[0,.135,.447,.31],[.043,.135,.447,.78],[.052,.132,.444,1],
    [.063,.125,.431,.94],[.077,.122,.426,.67],[.085,.122,.426,.48],
    [.09,.126,.43,1],[.103,.126,.43,1.11],[.119,.116,.416,.8],
    [.165,.101,.396,.93],[.186,.101,.396,1],[.19,.096,.39,.39]]);
  shaft(.186,.913,3);
  wrap([[.906,.096,.39,.39],[.916,.1,.396,.67],[.932,.108,.408,.96],
    [.941,.115,.414,1.06],[.954,.121,.426,.94],[.966,.121,.426,.51],
    [.975,.129,.437,.77],[.989,.13,.438,1.13],[.999,.126,.432,.75],
    [1.012,.108,.405,.66],[1.028,.106,.403,1],[1.04,.096,.39,.42]]);
  shaft(1.037,4.167,4);
  wrap([[4.16,.096,.39,.53],[4.18,.105,.405,1],[4.196,.105,.405,.78],
    [4.20,.101,.4,.58],[4.223,.104,.405,.74],[4.251,.113,.419,.95],
    [4.274,.132,.441,1],[4.286,.132,.441,.56],[4.294,.125,.431,.48],
    [4.314,.14,.45,.92],[4.366,.14,.45,1.05],[4.382,.136,.445,.78]]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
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
  run(floor,[[.068,0,.24],[.068,.024,.82],[.066,.031,1.18],[.06,.036,.93],
    [.052,.038,.59],[.052,.044,.71],[.052,.095,.91],[.049,.098,.45],
    [.049,.104,.49],[.055,.108,.98],[.055,.116,1.16],[.052,.12,1],
    [.046,.122,.81],[.041,.127,.7],[.04,.136,1.05],[.036,.14,.83],[0,.14,.34]]);
  run(top,[[0,0,.36],[.045,0,.53],[.047,.006,.83],[.052,.012,.91],
    [.061,.015,1.15],[.064,.019,.83],[.061,.022,.48],[.061,.026,.52],
    [.072,.027,.81],[.077,.032,1.1],[.078,.041,1.17],[.074,.048,1.05],
    [.067,.05,.99],[0,.05,.76]]);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  g.computeVertexNormals();
  return g.applyMatrix4(matrix);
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

// Sample the weathered stile of the existing cabinet atlas. The walnut
// scan still supplies the large figure, surface relief and direction.
export function finishWalnut(scene,source,cabinet){
  if(!cabinet)return;
  const seen=new Set();
  scene.traverse(o=>{
    if(!o.isMesh) return;
    for(const m of [].concat(o.material)){
      if(!m.isMeshStandardMaterial || m.map?.source!==source || seen.has(m)) continue;
      seen.add(m);
      const old=m.onBeforeCompile, key=m.customProgramCacheKey();
      m.customProgramCacheKey=()=>key+'-walnut';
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
            vec3 stain=mix(vec3(1.),mix(fibres,vec3(figure),.31),.86)*mix(vec3(1.),age,.47);
            stain=clamp(stain,.21,2.3);
            #ifdef USE_COLOR
              float wear=smoothstep(1.01,1.25,vColor.r)*smoothstep(.53,1.29,pore);
              stain+=vec3(.48,.57,.43)*wear;
            #endif
            diffuseColor.rgb=diffuse*stain*vec3(.60,.41,.256);`)
          .replace('#include <roughnessmap_fragment>',`
            #include <roughnessmap_fragment>
            roughnessFactor=clamp(.82*roughnessFactor+.093+.079*(1.-pore)+.095*(1.-figure),.285,.59);
            #ifdef USE_COLOR
              // A darker residue in the hollows, burnished raised edges.
              roughnessFactor=clamp(roughnessFactor+.23*(.89-vColor.r),.21,.61);
            #endif`);
      };
    }
  });
}
