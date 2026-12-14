import { timber } from './joinery.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { metricUV } from './util.js';

// A silent-film lantern slide. Draw it once, independently of the video,
// so that it never appears under letterboxing, subtitles or an iframe.
function intervalSlide(panel) {
  const paper = document.createElement('canvas');
  paper.width = 1280; paper.height = 714;
  const g = paper.getContext('2d');
  const map = new T.CanvasTexture(paper);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const screen = new T.Mesh(new T.PlaneGeometry(panel.w,panel.h),
    new T.MeshBasicMaterial({map, toneMapped:false, fog:false}));
  screen.name = 'lantern-slide';
  screen.rotation.y = Math.PI;
  screen.position.copy(panel.c).addScaledVector(panel.normal,.006);
  const font = '500 108px "Cormorant Garamond", serif';
  function expose(){
    let seed = 318;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const sky = g.createRadialGradient(640,420,5,640,404,710);
    sky.addColorStop(0,'#ae9367'); sky.addColorStop(.42,'#414545');
    sky.addColorStop(1,'#111417');
    g.fillStyle = sky; g.fillRect(0,0,1280,714);
    g.fillStyle = '#f3dfb1';
    g.beginPath(); g.arc(640,389,47,0,Math.PI*2); g.fill();
    // Three irregular ridges and their progressively broken reflections.
    for(let i=0;i<3;i++){
      g.fillStyle = ['#575750','#343a36','#1b2423'][i];
      g.beginPath(); g.moveTo(0,481);
      let noise = 0;
      for(let x=0;x<=1280;x+=2){
        noise = noise*.93+(rand()-.5)*(3+i*1.5);
        const a = (x-640)/640;
        const y = 410+i*34-Math.abs(a)*(90+28*Math.sin(a*18+i*2)+38*Math.cos(a*11+i))+noise;
        g.lineTo(x,Math.min(y,481));
      }
      g.lineTo(1280,481);g.fill();
    }
    const water = g.createLinearGradient(0,481,0,714);
    water.addColorStop(0,'#615e50');water.addColorStop(1,'#101617');
    g.fillStyle = water;g.fillRect(0,481,1280,233);
    for(let i=0;i<2300;i++){
      const d = rand(), x = rand()*1280;
      g.fillStyle = Math.abs(x-640)<rand()*(90+d*128) ? '#ebc68170' : '#10181739';
      g.fillRect(x,481+234*d,rand()*(11+d*60),1+rand()*d*3);
    }
    const edge = g.createRadialGradient(640,335,208,640,335,700);
    edge.addColorStop(0,'#090b0c00');edge.addColorStop(1,'#090a0bed');
    g.fillStyle=edge;g.fillRect(0,0,1280,714);
    g.fillStyle='#f5e3bb';g.font=font;g.textAlign='center';
    for(const [i,l] of [...'EXEDRA'].entries())g.fillText(l,640+(i-2.5)*94,238);
    g.strokeStyle='#dfc595a1';
    for(const p of [32,39])g.strokeRect(p+.5,p+.5,1279-2*p,713-2*p);
    map.needsUpdate=true;
  }
  expose();
  document.fonts.load(font,'EXEDRA').then(expose,()=>{});
  return screen;
}

// Continue the wall dado up around the aperture. Fluted jambs, a narrow
// black mask and a deep cornice share the dimensions of the library joinery.
export function theatre(scene, panel, walnut) {
  const {c, w, h} = panel, W = w/2, H = h/2;
  const oak = walnut.clone();
  oak.color.multiplyScalar(1.09);
  const shadow = new T.MeshStandardMaterial({color:0x161417,roughness:.95});
  const bronze = new T.MeshStandardMaterial({color:0x99703d,metalness:.65,roughness:.44});
  const parts = new Map([[oak,[]],[shadow,[]],[bronze,[]]]);
  function rail(m,x,y,z,a,b,d){
    const g = timber(a,b,d).translate(x,y,-z).toNonIndexed();
    g.deleteAttribute('uv');
    parts.get(m).push(metricUV(g,b>a?'y':'x'));
  }
  for(const s of [-1,1]){
    rail(shadow,0,s*(H+.055),.063,w+.22,.11,.06);
    rail(shadow,s*(W+.055),0,.063,.11,h,.06);
    rail(oak,s*(W+.218),0,.074,.215,h+.22,.16);
    for(const dx of [-.078,0,.078])rail(oak,s*(W+.218+dx),0,.163,.039,h+.21,.034);
    rail(bronze,s*(W+.103),0,.112,.012,h+.22,.037);
    rail(bronze,0,s*(H+.103),.114,w+.21,.012,.031);
  }
  for(const [y,a,b,d,m] of [
    [-1.396,.765,.074,.215,oak],[1.423,.718,.124,.18,oak],
    [1.503,.81,.045,.233,oak],[1.536,.853,.019,.248,bronze],
    [1.575,.91,.059,.281,oak]
  ])rail(m,0,y,d/2-.006,w+a,b,d);
  for (const [material,geos] of parts) {
    const mesh = new T.Mesh(mergeGeometries(geos),material);
    mesh.position.copy(c); mesh.receiveShadow=true; scene.add(mesh);
  }
  const slide=intervalSlide(panel);
  scene.add(slide);
  return slide;
}
