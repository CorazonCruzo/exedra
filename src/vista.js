import * as T from 'three';
import { weatherAt } from './weather.js';

// Tileable cloud density and a soft offset shadow. Sample two scales of
// this field at different speeds instead of evaluating noise per fragment.
function cloudField() {
  const n=512, field=new Float32Array(n*n);
  let seed=915;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const ease=x=>x*x*(3-2*x);
  for(let f=4,amp=.53;f<=n;f*=2,amp*=.57){
    const lattice=Float32Array.from({length:f*f},random);
    for(let y=0;y<n;y++){
      const v=y*f/n, j=Math.floor(v), t=ease(v-j), a=j*f, b=(j+1)%f*f;
      for(let x=0;x<n;x++){
        const u=x*f/n, i=Math.floor(u), k=(i+1)%f, s=ease(u-i);
        const lo=lattice[a+i]*(1-s)+lattice[a+k]*s;
        const hi=lattice[b+i]*(1-s)+lattice[b+k]*s;
        field[y*n+x]+=amp*((lo*(1-t)+hi*t)-.5);
      }
    }
  }
  const pixels=new Uint8ClampedArray(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x, h=field[i];
    let shade=0;
    for(const dist of [2,5,11,24,46]){
      const ahead=field[((y+dist)%n)*n+(x+dist*2)%n];
      shade+=Math.max(0,ahead-h+.018);
    }
    pixels[i*4]=128+420*h;
    pixels[i*4+1]=246-220*shade;
  }
  // Pack two bands of wave slopes into the unused BA channels. Integer
  // wave vectors tile seamlessly. Bake once instead of evaluating a bank
  // of oscillators at every pixel. The two bands travel independently.
  const sine=Float32Array.from({length:n},(_,i)=>Math.sin(i*2*Math.PI/n));
  for(const band of [0,1]){
    field.fill(0);
    for(let i=0;i<18;i++){
      const kx=Math.round((random()-.5)*(band?22:15));
      const ky=(band?12:6)+Math.floor(random()*(band?10:6));
      const start=Math.floor(random()*n);
      for(let y=0;y<n;y++){
        let phase=start+ky*y;
        for(let x=0;x<n;x++,phase+=kx)field[y*n+x]+=sine[phase&(n-1)];
      }
    }
    for(let i=0;i<field.length;i++)pixels[4*i+2+band]=128+field[i]*15;
  }
  const texture=new T.DataTexture(new Uint8Array(pixels.buffer),n,n);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}


// Distance from the top of the painting to the skyline, in source pixels.
// One small lookup keeps the moving sky behind the mountains (R, G) and the
// valley mist behind the roofs and trees of the near bank (B, A).
function ridgelines() {
  const n=1024, pixels=new Uint8Array(n*4);
  const mountains=[
    [0,224],[170,203],[240,201],[315,192],[394,169],[420,172],[454,155],
    [505,145],[524,137],[555,139],[615,154],[687,143],[746,152],[822,156],
    [860,164],[900,151],[951,131],[1027,138],[1100,102],[1172,90],
    [1248,86],[1353,109],[1417,96],[1472,102],[1516,94],[1568,99],
    [1626,88],[1700,95],[1774,103]
  ];
  const lake=[
    [0,190],[80,185],[100,192],[147,183],[225,212],[267,205],[347,221],
    [384,245],[456,265],[555,257],[646,290],[720,302],[769,297],[833,325],
    [906,342],[1024,347],[1090,361],[1144,358],[1224,339],[1280,340],
    [1340,320],[1360,321],[1412,300],[1436,282],[1460,281],[1517,253],
    [1551,246],[1572,233],[1616,240],[1698,233],[1774,242]
  ];
  // The nearest solid outline below the slopes: the village with its church,
  // and on the lake the wooded point with the villas, then the far waterline.
  // The village is traced on the first rows of slate and masonry, measured in
  // all three seasons. Each chimney keeps the width of its shaft, not of the
  // wider cap: a column of this lookup cannot see the air under the eaves.
  const village=[
    [0,540],[110,538],[172,526],[191,512],[196,498],[202,512],[228,507],
    [243,512],[255,488],[261,471],[267,488],[276,508],[302,507],[331,504],
    [338,499],[346,485],[352,473],[358,460],[363,448],[368,435],[372,425],
    [376,434],[381,446],[386,457],[391,467],[394,470],[399,470],
    [401,481],[413,485],[415,474],[430,464],[447,454],[448,440],[460,440],
    [461,449],[473,450],[474,413],[480,411],[487,413],[488,441],[494,437],
    [516,417],[538,418],[546,412],[562,402],[563,374],[569,371],[584,373],
    [585,395],[594,393],[595,383],[600,381],[613,384],[614,390],[646,386],
    [647,349],[653,347],[672,348],[673,381],[690,388],[708,396],[709,383],
    [714,382],[724,384],[725,396],[744,396],[745,381],[751,379],[761,381],
    [762,396],[773,400],[774,388],[780,385],[791,389],[792,393],[823,360],
    [845,363],[866,366],[899,371],[904,369],[916,356],[917,320],[922,316],
    [941,317],[947,323],[948,331],[964,330],[985,327],[996,324],[1010,324],
    [1030,321],[1053,319],[1068,317],[1069,285],[1075,281],[1083,279],
    [1096,282],[1103,288],[1104,312],[1122,311],[1138,308],[1142,311],
    [1173,349],[1178,352],[1200,350],[1224,347],[1253,344],[1254,292],
    [1258,286],[1278,287],[1287,294],[1288,342],[1334,337],[1335,320],
    [1341,314],[1360,315],[1361,332],[1400,329],[1438,325],[1450,331],
    [1452,322],[1464,319],[1465,229],[1470,217],[1480,211],[1482,172],
    [1492,163],[1498,153],[1501,122],[1504,42],[1507,42],[1510,122],
    [1513,145],[1517,158],[1528,171],[1531,210],[1541,219],[1544,230],
    [1546,315],[1557,325],[1559,344],[1561,359],[1569,357],[1587,346],
    [1611,329],[1629,317],[1645,306],[1666,293],[1667,254],[1673,251],
    [1681,249],[1694,252],[1703,257],[1704,288],[1718,286],[1735,283],
    [1774,280]
  ];
  const point=[
    [0,366],[128,358],[152,368],[204,374],[222,363],[246,379],[291,381],
    [298,334],[316,334],[323,402],[346,400],[361,379],[374,400],[389,424],
    [426,408],[446,416],[470,421],[486,464],[512,486],[522,481],[1774,481]
  ];
  [lake,mountains,village,point].forEach((points,channel)=>{
    let j=1;
    for(let i=0;i<n;i++){
      const x=(i+.5)*1774/n;
      while(x>points[j][0])j++;
      const [a,lo]=points[j-1], [b,hi]=points[j];
      pixels[4*i+channel]=Math.min(255,Math.round((lo+(hi-lo)*(x-a)/(b-a))*.5));
    }
  });
  const map=new T.DataTexture(pixels,n,1);
  // The coarse levels are the same outlines without chimneys and towers.
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// The lit windows across the river, in pixels of the painting: the opening
// itself, then the lines of its bars. Measured on the masonry, which is the
// same in the three seasons. The plaster around them has the colour of
// lamplight, so no rule about colour can tell a pane from the wall beside it.
// `fire`: which of three hearths the room belongs to, `power`: how bright.
const COTTAGES = { x: 768, y: 392, w: 964, h: 216, panes: [
  { x: [832,843], y: [452,477], bars: [838,1.6], cross: [461,470], fire: 0, power: 1 },
  { x: [893,905], y: [519,547], bars: [898,1.6], cross: [528,536], fire: 1, power: .96 },
  { x: [1149,1165], y: [496,524], bars: [1156,1.8], cross: [504], fire: 2, power: 1 },
  { x: [1585,1604], y: [427,461], bars: [1594,2.4], cross: [438,451], fire: 0, power: .94 },
  { x: [1585,1605], y: [520,555], bars: [1594,2.4], cross: [531,544], fire: 1, power: 1 },
  { x: [1686,1706], y: [419,455], bars: [1695,3], cross: [431,444], fire: 2, power: .80 },
  { x: [1085,1098], y: [497,525], bars: [1091.5,1.6], cross: [506,517], fire: 0, power: .84 },
  { x: [1504,1515], y: [526,551], bars: [1509,1.6], cross: [534,543], fire: 2, power: .58 },
  { x: [793,803], y: [455,480], bars: [798,1.6], cross: [464], fire: 0, power: .74 },
] };
// Baked once: R is the light in the panes, with the bars cut out and the lamp
// of the room low behind them; G the glow on the shutters, the sill and the
// snow outside; B the hearth.
function cottageLights() {
  const { x: left, y: top, w, h, panes } = COTTAGES, data = new Uint8Array(w*h*4), { max, min, abs, exp } = Math;
  const cover = (a,b,v) => min(1,max(0,v-a+.5))*min(1,max(0,b-v+.5));
  for (let i=0;i<w*h;i++) data[4*i+3]=255;
  for (const { x:[x0,x1], y:[y0,y1], bars:[mid,wide], cross, fire, power } of panes) {
    const lampX = mid+.16*(x1-x0)*(fire-1), lampY = y0+.63*(y1-y0);
    for (let y=max(0,y0-top-25); y<min(h,y1-top+40); y++) for (let x=max(0,x0-left-25); x<min(w,x1-left+25); x++) {
      const px=x+left+.5, py=y+top+.5, i=4*(y*w+x);
      let light = cover(x0+.25,x1-.25,px)*cover(y0+.25,y1-.25,py);
      light *= 1-.86*cover(mid-wide/2,mid+wide/2,px);
      for (const line of cross) light *= 1-.74*cover(line-.7,line+.7,py);
      // The curtains at both sides stay amber, the lamp behind is nearly cream.
      const u=(px-lampX)/(x1-x0), v=(py-lampY)/(y1-y0);
      light *= power*(.60+.40*exp(-5.2*u*u-4.6*v*v));
      // Out of doors it falls on what stands around the opening, most below.
      const dx=max(0,x0-px,px-x1), dy=max(0,y0-py,(py-y1)*.62), d=Math.sqrt(dx*dx+dy*dy);
      const glow = d>0 ? power*(.72*exp(-d/4.2)+.28*exp(-d/12))*min(1,max(0,(24-d)/12)) : 0;
      if (light*255>data[i]) data[i]=Math.round(255*light);
      if (glow*255>data[i+1]) { data[i+1]=Math.round(255*glow); data[i+2]=Math.round(127.5*fire); }
      if (d===0) data[i+2]=Math.round(127.5*fire);
    }
  }
  const t = new T.DataTexture(data,w,h);
  t.magFilter=T.LinearFilter; t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=t.needsUpdate=true;
  return t;
}

// Which piece of glass a point of the window wall belongs to, in metres.
// The layout follows windows() in loggia.js: two mullions and a gilt line at
// each side below the springing, a fan of bars between three arcs above it.
function casements(bays) {
  const n = n4;
  const [side,middle] = [bays[2],bays[1]];
  const pier = (middle[1]+side[0]-side[1])/2;
  return `
  struct Glazing { vec2 at, id; float rim, sill, bar; };

  Glazing glazing(vec2 at) {
    float bay=step(${n(pier)},abs(at.x))*sign(at.x);
    float r=mix(${n(middle[1])},${n(side[1])},abs(bay));
    float spring=mix(${n(middle[2])},${n(side[2])},abs(bay));
    vec2 p=at-vec2(bay*${n(side[0])},spring);
    float line=.85*r, x=abs(p.x);
    Glazing g;
    g.at=at;
    g.sill=at.y-.313;
    if(p.y<0.) {
      g.id=vec2(sign(p.x)*(step(r/3.,x)+step(line,x)), step(.48,at.y)+step(spring-.3,at.y));
      g.rim=r-.075-x;
      g.bar=min(min(abs(x-r/3.),abs(x-line)),min(min(abs(at.y-.48),abs(at.y-spring+.3)),-p.y));
    } else {
      float ring=length(p), hub=.32*r;
      float part=ring>line ? .2617994 : .5235988;
      float k=atan(p.y,p.x)/part;
      g.id=ring<hub ? vec2(9.,5.) : vec2(floor(k),ring>line ? 4. : 3.);
      g.rim=r-.075-ring;
      float spoke=ring<hub ? 1. : ring*sin(part*min(fract(k),1.-fract(k)));
      g.bar=min(min(spoke,p.y),min(abs(ring-line),abs(ring-hub)));
    }
    g.id+=vec2(bay*31.,0.);
    return g;
  }
`;
}

// The lit hall as the dark windows show it: walnut in the light of the gallery
// lamps, the uprights of the bookcases, the balusters, the lamps with their
// haloes and the painting on the back wall. Painted once for an eye at the
// desk, which stands as far behind the glass as the desk is in front of it.
// Directions are bent, so that the far end of the hall gets most of the map.
const GLASS = { w: 256, h: 128, eye: { y: 1.605, far: 15.86 }, bend: .25, span: [.648, .632], peak: 6.5, lift: 2.2 };
const n4 = v => v.toFixed(4), vec = a => `vec${a.length}(${a.map(n4)})`;
function reflectedHall(windowZ) {
  const { w, h, eye, bend, span, peak, lift } = GLASS, { abs, min, max, sqrt } = Math;
  const data = new Uint8Array(w * h * 4), encode = x => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
  const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const from = [0, eye.y, windowZ - eye.far], fract = x => x - Math.floor(x);
  // The lamps by place, half size and which way their stem runs, then the light
  // each throws around it: how far, how strong. The pair by the window is not
  // here: see pierLamps.
  const lamps = [], glows = [];
  for (const s of [-1, 1]) {
    lamps.push([s * 5.5, 1.37, -8.6, .078, .118, -1], [s * 3.6, 2.78, 4.1, .09, .15, 1]);
    glows.push([s * 5.5, 1.4, -8.6, .43, .43, 1], [s * 3.6, 2.9, 4.1, .56, .7, 1]);
  }
  const picture = [0, 2.72, 4.2, 1.35, .78, 1];
  for (let j = 0, i = 0; j < h; j++) for (let k = 0; k < w; k++, i += 4) {
    const [tx, ty] = [[k, w, span[0]], [j, h, span[1]]].map(([n, size, reach]) => { const u = (2 * (n + .5) / size - 1) * reach; return bend * u / (1 - abs(u)); });
    const l = 1 / sqrt(tx * tx + ty * ty + 1), r = [tx * l, ty * l, l];
    // The angle one texel covers: lamps smaller than that widen and pale.
    const texel = l * sqrt((2 * span[0] / w) * (2 * span[1] / h)) * (bend + abs(tx)) * (bend + abs(ty)) / bend;
    const across = 7 / max(1e-4, abs(r[0])), back = (4.22 - from[2]) / r[2], below = r[1] < 0 ? (from[1] + 5) / -r[1] : Infinity;
    const at = min(across, back, below), [x, y, z] = r.map((v, n) => from[n] + v * at);
    const head = y - 1.55, warm = 2 ** (-.42 * head * head) * (.55 + .45 * 2 ** (-.05 * (z + 8.6) ** 2)), tables = smooth(.4, -3.6, y);
    const shelf = smooth(.36, .5, abs(fract(z * .48 + x * .48) - .5));
    const side = 5.5 / max(1e-4, abs(r[0])), py = from[1] + r[1] * side, pz = from[2] + r[2] * side, blur = texel * side / max(.08, abs(r[0]));
    const fence = smooth(0, .07, py) * (1 - smooth(.90, .97, py)) * (1 - smooth(-2.4, -2, pz)) * (.30 + .45 * Math.cos(pz * 26.18) * 2 ** (-900 * blur * blur));
    let glow = 0, hood = 0, haze = 0, painting = 0;
    const beside = ([X, Y, Z]) => { const d = (X - from[0]) * r[0] + (Y - from[1]) * r[1] + (Z - from[2]) * r[2]; return [d, ((from[0] + r[0] * d - X) * r[2] - (from[2] + r[2] * d - Z) * r[0]) / max(.2, sqrt(r[0] ** 2 + r[2] ** 2)), from[1] + r[1] * d - Y]; };
    for (const lamp of lamps) {
      const [d, mx, my] = beside(lamp), wide = .6 * texel * d, sx = sqrt(lamp[3] ** 2 + wide * wide), sy = sqrt(lamp[4] ** 2 + wide * wide), X = mx / sx, Y = my / sy;
      if (abs(X) > 2 || abs(Y) > 3.2) continue;
      const soft = min(.45, wide / lamp[3]), thin = lamp[3] * lamp[4] / (sx * sy), flare = 1.06 - .52 * smooth(.40, .98, Y);
      // An opal body, round and warmest in its lower half, under a bronze hood.
      glow += thin * (1 - smooth(.05, 1.08 + soft, X * X + (Y + .12) ** 2)) * (1 - .96 * smooth(.30 - soft, .40 + soft, Y)) * (1.22 - .72 * smooth(-.62, .40, Y));
      hood += thin * smooth(.38 - soft, .48 + soft, Y) * (1 - smooth(.84 - soft, 1.02 + soft, Y)) * (1 - smooth(flare - .14 - soft, flare + soft, abs(X))) * (.85 - .45 * smooth(.42, .80, Y));
      hood += thin * .34 * (1 - smooth(.07, .17 + 1.5 * soft, abs(X))) * smooth(.9, 1.05, Y * lamp[5]) * (1 - smooth(1.9, 3.1, Y * lamp[5]));
    }
    const lobe = g => { const [d, mx, my] = beside(g), wide = .6 * texel * d, a = g[3] ** 2 + wide * wide, b = g[4] ** 2 + wide * wide; return g[5] * 2 ** (-mx * mx / a - my * my / b) * g[3] * g[4] / sqrt(a * b); };
    for (const g of glows) haze += lobe(g);
    painting = lobe(picture);
    const upperTier = smooth(-.2, .5, y);
    const lit = [
      [.050 + .018 * upperTier, .205, .47, .80, .90, 1, 1.05],
      [.024 + .015 * upperTier, .099, .225, .40, .58, .60, .55],
      [.0125 + .012 * upperTier, .041, .083, .145, .29, .26, .21],
    ].map(([base, lamp, floor, air, art, opal, bronze]) =>
      [base + lamp * warm + floor * tables, .62 * air * haze + .80 * art * painting + 4.9 * opal * glow + bronze * hood]);
    const plain = 1 - .34 * shelf, grazing = (1 - .60 * shelf) * (1 - fence) * 2.15;
    const light = g => lit.reduce((sum, [wall, lamp], n) => sum + [.2126, .7152, .0722][n] * (wall * g + lamp), 0);
    lit.forEach(([wall, lamp], n) => { data[i + n] = Math.round(min(255, encode(min(1, (wall * plain + lamp) / peak)))); });
    data[i + 3] = Math.round(255 * min(1, light(grazing) / light(plain) / lift));
  }
  const t = new T.DataTexture(data, w, h);
  t.colorSpace = T.SRGBColorSpace;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}

// The season is a constant of the shader, so each one is built without the
// weather, trees and water of the other three.
const season = `
  #ifdef VISTA_WINTER
    const float winter=1., alpine=1., spring=0.;
  #elif defined(VISTA_SPRING)
    const float winter=0., alpine=1., spring=1.;
  #elif defined(VISTA_LAKE)
    const float winter=0., alpine=0., spring=0.;
  #else
    const float winter=0., alpine=1., spring=0.;
  #endif
`;
const seasonOf = url => {
  const name = url.split('/').pop().split('.')[0];
  return ['winter', 'spring', 'lake'].includes(name) ? name : 'autumn';
};
// The same for the sky, which is one shader for all of them.
const climateOf = name => new T.Vector3(...['winter', 'spring', 'lake'].map(one => Number(one === name)));

const celestial = `
  uniform sampler2D clouds;
  uniform vec4 weather; // storm, instantaneous gust, flake size, integrated drift
  uniform float day, dim, dusk, dawn, seconds, grade;

  vec2 hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.xx+q.yz)*q.zy);
  }

  // The moon of the hall (MOON in sun.js).
  const vec3 luna=normalize(vec3(.213,.77,-.71));

  // Clear air at night: velvet overhead, sapphire towards the horizon and a
  // breath of green airglow on the way down.
  vec3 nightAir(float h) {
    float low=1.-h, glow=(h-.17)*6.;
    return mix(vec3(.0022,.0068,.0285),vec3(.030,.058,.132),low*low)
      +vec3(.0006,.0042,.0068)*exp2(-glow*glow);
  }
`;

// The sky without its stars: rgb is the light of the air and the clouds, w how
// much the clouds cover. Stereographic coordinates keep cloud shapes continuous
// where the curved roof meets both end windows, even looking straight up.
// The clouds stand where they do in life: cumulus between 1.65 and 2.65 km and
// cirrus at 8.2, on shells as round as the earth. So they crowd and pale towards
// the horizon, and seen from below their crowns lean out over their bases.
const DECK = { height: 1.95, scale: .24, wind: [-.0058, .00074] }; // km, tiles to a km, tiles a second
const cloudSky = `
  uniform vec3 sunDir;   // the way to the sun, after dark to the moon
  uniform float sunElev; // how high the sun itself stands, in degrees
  uniform vec3 climate;  // winter, spring, summer by the lake; none is autumn

  #ifdef SKY_LIVE
    // Worked out at every pixel: only the base of a cloud and its crown.
    const int SHEETS=2, WHOLE=1;
    const float THICK=2.6;
    const float SHEET[2]=float[2](1.80,2.15);
  #else
    // Four heights in full. Half way between two of them only the broad shape
    // is looked up again, or a small cloud would come apart into a ladder.
    const int SHEETS=7, WHOLE=2;
    const float THICK=1.5;
    const float SHEET[7]=float[7](1.65,1.80,1.95,2.12,2.30,2.47,2.65);
  #endif

  // How far off the shell of air at the height H is, looking up at the sine h.
  float shellDist(float h,float H) {
    float k=H*(2.*6371.+H);
    return k/(sqrt(6371.*6371.*h*h+k)+6371.*h);
  }

  // pixel: the angle that one pixel of the picture covers.
  vec4 cloudSky(vec2 coord,float pixel) {
    float s2=dot(coord,coord), h=clamp((1.-s2)/(1.+s2),0.,1.);
    vec3 dir=vec3(2.*coord.x,1.-s2,2.*coord.y)/(1.+s2);
    float storm=weather.x, snowy=climate.x, vernal=climate.y, lake=climate.z;
    float autumn=1.-snowy-vernal-lake;

    // A slow, wide field gathers the cumulus into fleets with open sky between
    // them. A front closes their ranks.
    vec2 wind=vec2(${DECK.wind.join()})*(seconds+1.6*weather.w);
    float span=shellDist(h,${n4(DECK.height)});
    float fleet=textureLod(clouds,mat2(.80,.60,-.60,.80)*dir.xz*span*.046+wind*.19+vec2(.36,.11),
      max(2.5,log2(max(1.,24.*span*pixel/max(.05,h))))).r;
    float gate=mix(.655-.045*snowy-.025*autumn+.03*lake+.62*(.60-fleet),.34+.30*(.60-fleet),storm);
    float soft=mix(.17,.34,storm);

    // Front to back through the sheets of the deck: what each one lets through,
    // how much of the sun and of the blue it sends down, and how much of it is
    // a thin edge with the light behind it.
    float gap=1., lit=0., shade=0., edge=0., far=0., curl=0., ahead=0.;
    float slant=mix(h,pow(h,.7),smoothstep(.05,.30,h)); // how far a pixel stretches over the deck
    vec2 sun=sunDir.xz/max(.42,sunDir.y);
    for(int i=0;i<SHEETS;i++) {
      float tall=SHEET[i]-1.65, dist=shellDist(h,SHEET[i]);
      vec2 at=dir.xz*dist*${n4(DECK.scale)}+vec2(.25,.59)+wind;
      float level=log2(max(.01,${n4(512*DECK.scale)}*dist*pixel/max(.02,slant)));
      vec2 cloud=textureLod(clouds,at,level).rg;
      if(i%WHOLE==0) {
        curl=textureLod(clouds,at*3.4-wind*.34+.05*tall,level+1.766).r;
        // One step from here towards the light: does more cloud stand in the way?
        ahead=textureLod(clouds,at+sun*(.082-.030*tall),level+1.5).r;
      }
      // Only the heart of a cloud grows tall. A small one is a thin one.
      float base=gate+(.36-.24*storm)*tall, deep=cloud.x*.79+curl*.21-base;
      if(deep<=0.) continue;
      float beam=exp2(-3.6*smoothstep(gate-.04,gate+.34,ahead)*(1.-.55*tall));
      beam*=.6+.4*cloud.y;
      float body=smoothstep(0.,soft,deep), pass=exp2(-THICK*body), some=gap*(1.-pass);
      lit+=some*beam*mix(.70*exp2(-5.*deep),.95,tall);
      shade+=some*mix(exp2(-2.1*deep),1.,.5*tall);
      edge+=some*(1.-body)*beam;
      far+=some*dist;
      gap*=pass;
    }
    float cover=1.-gap, each=1./max(.001,cover), scatter=clamp((.66*lit+.40*shade)*each,0.,1.);

    // Fibres of ice far above, combed by a slower wind that crosses the first.
    float dist=shellDist(h,8.2), level=log2(max(.01,20.*dist*pixel/sqrt(max(.03,h))));
    vec2 up=dir.xz*dist+vec2(-.042,.015)*(seconds+1.6*weather.w);
    vec2 fibre=vec2(dot(up,vec2(.93,.37))*.016,dot(up,vec2(-.37,.93))*.078);
    float comb=textureLod(clouds,fibre+.13,level).r;
    float strand=textureLod(clouds,fibre*vec2(2.3,3.1)+vec2(.09,.34)*(comb-.5)+.4,level+2.1).r;
    float ice=.20*smoothstep(.50,1.,.55*comb+.45*strand)*(1.-storm);

    // The air: deep blue overhead, paler the longer the way through it, each
    // season with a light of its own. Fine dust scatters forward around the sun.
    float solar=smoothstep(-4.,4.,sunElev), high=smoothstep(3.,20.,sunElev);
    float low=1.-h, haze=low*low*(.45+.55*low*low), away=1.-dot(dir,sunDir);
    vec3 zenith=snowy*vec3(.098,.252,.490)+vernal*vec3(.075,.265,.600)+lake*vec3(.040,.190,.560)+autumn*vec3(.085,.245,.500);
    vec3 brim=snowy*vec3(.60,.75,.88)+vernal*vec3(.69,.82,.92)+lake*vec3(.89,.86,.76)+autumn*vec3(.85,.80,.68);
    vec3 noon=snowy*vec3(1.13,1.13,1.13)+vernal*vec3(1.22,1.13,.94)+lake*vec3(1.22,1.19,1.12)+autumn*vec3(1.21,1.09,.88);
    vec3 beams=mix(vec3(1.28,.80,.44)+snowy*vec3(-.08,.17,.34),noon,high);
    vec3 air=mix(zenith,brim,haze)+beams*solar*(.15*exp2(-11.*away)+.25*exp2(-110.*away)+1.2*exp2(-3200.*away));
    vec3 slate=snowy*vec3(.43,.50,.60)+vernal*vec3(.42,.46,.58)+lake*vec3(.47,.53,.64)+autumn*vec3(.42,.43,.51);
    float halo=(.55*exp2(-9.*away)+1.45*exp2(-70.*away))*solar;
    air=mix(air,vec3(.94,.97,1.)+beams*halo*.5,ice);
    vec3 body=slate*.86*shade+beams*(.74*lit+halo*edge);

    // Low sun lights the undersides of the clouds. The gallery faces south, so
    // the warmest part moves from the left to the right; while the sun is up
    // it stands where the sun does.
    float west=.48+dir.x*(.98-1.96*dawn);
    float beside=.5+.5*dot(dir.xz,sunDir.xz)/max(.05,length(sunDir.xz));
    float facing=clamp(mix(west,beside,solar),0.,1.);
    vec3 ember=mix(vec3(1.34,.46,.15)+snowy*vec3(-.10,.03,.10),vec3(1.16,.61,.43)+snowy*vec3(-.05,-.02,.08),dawn);
    vec3 indigo=mix(vec3(.072,.084,.255),vec3(.150,.200,.420),dawn), mauve=mix(vec3(.180,.110,.270),vec3(.200,.220,.400),dawn);
    float line=h-.22;
    vec3 rim=ember*exp2(-80.*line*line)*facing*facing; // light under the clouds, above the ridge
    vec3 band=mix(indigo,ember,low*low*(.35+.65*low)*(.30+.70*facing))+.7*rim;
    air=mix(air,mix(band,ember*1.05,ice*2.2*facing),dusk);
    body=mix(body,mix(mauve*.46,ember,1.25*scatter*scatter*(.32+.68*facing))*cover+(ember*edge*.60+rim*scatter*.6*cover)*facing,dusk);
    // What stands thirty kilometres off is half the colour of the air before it.
    body=mix(air*cover,body,exp2(-far*each*.030));
    vec3 light=air*gap+body;

    // In a front the sky is all cloud: slate scud under a paler lid, thinner
    // where the sun is behind it.
    vec3 lid=mix(vec3(.265,.305,.365),vec3(.50,.515,.52),haze*facing*(.4+.6*solar));
    vec3 front=lid*gap+vec3(.31,.36,.44)*(.17+1.02*scatter)*cover;
    // Low down, rain and snow already hang between the clouds and the slopes.
    front=mix(front,vec3(.300,.335,.385)+snowy*vec3(.05),min(.78,1.7*low*low*low*low));
    light=mix(light,front,storm*.88);

    // By night the same clouds are dim and blue, silver where the moon shines
    // through their edges.
    float veiled=1.-dot(dir,luna), moonlit=1.-smoothstep(-7.5,-4.5,sunElev);
    vec3 night=(nightAir(h)+vec3(.022,.034,.062)*ice)*gap+vec3(.056,.078,.146)*(.20+.80*scatter)*cover
      +vec3(.20,.25,.33)*moonlit*edge*(.45*exp2(-7.*veiled)+1.9*exp2(-46.*veiled));
    return vec4(mix(night*(1.-.48*storm),light,smoothstep(0.,.78,day)),mix(cover,1.,storm*.8));
  }
`;

// Clouds are soft and slow. They are painted into a small map of the whole sky
// about twice a second and drift with the wind between two paintings, so
// nine panes don't each compute them again. The stars and the edge of the moon
// are drawn on top at full resolution. SKY_LIVE computes the clouds in place,
// where the browser cannot render to a half-float texture.
const sky = celestial + `
  #ifdef SKY_LIVE
    ${cloudSky}
  #else
    uniform sampler2D skyMap;
    uniform vec2 skyDrift;

    // The place in the map of what stands at this point of the sky now. Clouds
    // overhead have moved by skyDrift since it was painted. The floor of the
    // deck runs away from us, so lower down they move less and at last not at
    // all: the next painting finds every one of them where it already is.
    vec2 skyPlace(vec2 coord,float h) {
      return .5+.5*(coord+2.*h/(1.+h)*(skyDrift-coord*dot(coord,skyDrift)*(1.+h)));
    }
  #endif

  // What the stars and the moon add to the sky behind the clouds.
  vec3 heavens(vec3 dir,float h,vec2 coord,float skyPixel,float cover) {
    // True astronomical pinpoint stars: Airy PSF tied strictly to pixel footprint so
    // stars read as crisp jewel-like points in deep space rather than large glowing bulbs.
    vec3 added=vec3(0.);
    float horizon=smoothstep(.08,.34,h);

    // Layer 1: Sparse 1st–2nd magnitude navigational stars with realistic Planck colour & quiet scintillation.
    {
      vec2 grid=coord*68.;
      vec2 id=floor(grid);
      vec2 f=fract(grid)-.5-(hash(id+31.7)-.5)*.70;
      vec2 mag=hash(id-17.41);
      if(mag.x>=.942) {
        float power=pow(mag.y,4.0);
        float px=clamp(skyPixel*68./(1.+h),.009,.055);
        float sig=px*(.52+.42*power);
        float d2=dot(f,f);
        float core=exp2(-d2/(sig*sig));
        float bloom=exp2(-d2/(sig*sig*16.))*.026*power*power;
        float tw=.92+.08*sin(seconds*(1.1+2.3*mag.y)+dot(id,vec2(19.7,43.1)));
        vec3 tint=mix(vec3(.70,.83,1.),vec3(.99,.97,.92),smoothstep(.942,.976,mag.x));
        tint=mix(tint,vec3(1.,.80,.56),smoothstep(.982,1.,mag.x));
        added+=tint*(core*(.22+1.25*power)+bloom)*tw*horizon;
      }
    }

    // Layer 2: Medium constellation stars (3rd–5th magnitude) — tight sub-pixel pinpoints.
    {
      vec2 grid=coord*163.;
      vec2 id=floor(grid);
      vec2 f=fract(grid)-.5-(hash(id+11.3)-.5)*.66;
      vec2 mag=hash(id-71.23);
      float px=skyPixel*163./(1.+h);
      if(mag.x>=.905 && px<.38) {
        float power=pow(mag.y,3.2);
        float sig=max(.016,px*(.48+.24*power));
        float core=exp2(-dot(f,f)/(sig*sig));
        vec3 tint=mix(vec3(.74,.84,1.),vec3(1.,.92,.80),smoothstep(.95,1.,mag.x));
        added+=tint*core*(.08+.48*power)*(1.-smoothstep(.24,.38,px))*horizon;
      }
    }

    // River of stars (Milky Way) across the vault, well away from the moon.
    vec3 mRight=normalize(cross(vec3(0.,1.,0.),luna));
    vec3 mUp=cross(luna,mRight);
    vec3 mDiff=dir-luna;
    vec2 mUV=vec2(dot(mDiff,mRight),dot(mDiff,mUp))/.0138;
    float r=length(mUV);
    float bank=dot(dir,vec3(.7982,.2494,-.5487));
    float riverMask=0.;
    if(h>.20 && bank*bank<.14) {
      float knots=textureLod(clouds,coord*1.31+.21,2.5).r, dust=textureLod(clouds,coord*3.7-.33,2.5).r;
      float lane=(bank-.030+.16*(knots-.6))*19.;
      float river=max(0.,exp2(-30.*bank*bank)-.030);
      riverMask=river*(1.-.62*exp2(-lane*lane));
      added+=vec3(.011,.013,.0185)*riverMask*(.32+1.10*smoothstep(.34,.92,.55*knots+.45*dust))
        *smoothstep(.22,.54,h)*(1.-exp2(-.04*r))*(1.-weather.x);
    }

    // Layer 3: Faint unresolved celestial dust pinpoints (clustered gently along the Milky Way).
    {
      vec2 grid=coord*337.;
      vec2 id=floor(grid);
      vec2 rank=hash(id-53.9);
      float px=skyPixel*337./(1.+h);
      float cut=.895-.06*min(1.,riverMask*1.6);
      if(rank.x>=cut && px<.44) {
        vec2 f=fract(grid)-.5-(hash(id+7.3)-.5)*.62;
        float sig=max(.020,px*.54);
        float core=exp2(-dot(f,f)/(sig*sig));
        added+=mix(vec3(.74,.83,1.),vec3(1.,.93,.82),smoothstep(.96,1.,rank.x))
          *(.04+.19*rank.y*rank.y*rank.y)*core*(1.-smoothstep(.26,.44,px))*smoothstep(.12,.42,h);
      }
    }

    // Realistic astronomical Moon: spherical 3D relief with multi-scale dark basalt maria,
    // highland crater grain, waxing-gibbous phase terminator, and subtle earthshine.
    if(r<1.22) {
      float edge=clamp(skyPixel/.0138*1.15,.012,.18);
      float disk=1.-smoothstep(1.-edge,1.+edge,r);
      float mz=sqrt(max(0.,1.-min(1.,r*r)));
      vec3 mN=vec3(mUV,mz);
      vec2 lq=mUV*(.54+.18*(1.-mz));
      float mareMacro=textureLod(clouds,lq*.26+vec2(.18,.54),.6).r;
      float mareMid=textureLod(clouds,lq*.72+vec2(.71,.29),.2).r;
      float craterFine=textureLod(clouds,lq*2.15+vec2(.39,.82),0.).r;
      float mare=smoothstep(.35,.67,mareMacro*.64+mareMid*.36);
      // Natural northern-hemisphere maria distribution (Mare Imbrium / Serenitatis / Tranquillitatis).
      mare=clamp(mare+.15*smoothstep(-.22,.72,mUV.y-.32*mUV.x)-.11*smoothstep(.18,.82,-mUV.y),0.,1.);
      float albedo=mix(.87,.39,mare)*(.90+.20*craterFine);
      // Waxing gibbous (~84% lit) with dusty regolith Hapke falloff and faint blue earthshine on the dark limb.
      vec3 mSun=normalize(vec3(.66,.24,.71));
      float ndl=dot(mN,mSun);
      float phase=smoothstep(-.06,.18,ndl)*pow(max(0.,ndl),.48);
      float limb=1.-.18*(1.-mz);
      vec3 moonRgb=vec3(.92,.905,.875)*albedo*(phase*limb*.90)+vec3(.13,.20,.33)*albedo*.06*(1.-phase);
      added=mix(added,moonRgb-nightAir(h),disk);
    }
    // Delicate Mie atmospheric scatter aureole (soft in clear air, gently blooming in thin cloud veil).
    float silver=(.052*exp(-r*.56)+.022*exp(-r*.135))*(1.+1.25*cover);
    added+=vec3(.55,.69,.91)*silver;
    return mix(added,silver*vec3(.74,.83,.96),cover*.92);
  }

  vec3 skyLight(vec3 dir,float skyPixel) {
    float h=clamp(dir.y,0.,1.);
    vec2 coord=dir.xz/(1.+h);
    #ifdef SKY_LIVE
      vec4 air=cloudSky(coord,skyPixel);
    #else
      vec4 air=textureLod(skyMap,skyPlace(coord,h),0.);
    #endif
    if(day<.78) air.rgb+=heavens(dir,h,coord,skyPixel,air.w)
      *(1.-.48*weather.x)*(1.-smoothstep(0.,.78,day));
    return air.rgb;
  }

  // The canvas shows this view without the tone curve of the room. Ease the
  // brightest clouds and snow into the same range instead of clipping them.
  vec3 settle(vec3 c) {
    float light=day*grade;
    if(light<=0.) return c;
    const float knee=.60;
    float peak=max(c.r,max(c.g,c.b));
    vec3 s=c;
    if(peak>knee) {
      float d=1.-knee, top=1.-d*d/(peak+d-knee);
      s=mix(vec3(top),c*top/peak,1./(1.+.18*(peak-top)));
    }
    s=mix(s,vec3(dot(s,vec3(.2126,.7152,.0722))),.055);
    return mix(c,s,light);
  }
`;

// The room and the idle composite use exactly the same world-space rays.
// The horizontal and vertical field approach the limits of the panorama
// smoothly. Even a grazing ray stays inside the source image.
const weather = `
  uniform sampler2D vista, ridges, hallGlass;
  uniform bool economy;
  uniform float windowZ;
  uniform float interior, wet; // room lamps, damp air after a front
  uniform vec4 deskLamp; // where the lamp on the desk hangs, how bright it is
#ifndef VISTA_LAKE
  uniform sampler2D cottages; // the lit windows across the river
  uniform vec3 hearth; // how brightly their three fires burn, about 1
#endif

  // How far behind the glass each part of the painting stands, in metres: the
  // boughs and the bank below the window, the river, the village, the slopes.
  // The depth turns from one to the next over 40 to 70 pixels of painting and
  // never on an outline: a roof with its chimneys, the whole church and every
  // twig of the fir move as one piece with the air right around them. All in
  // pixels from the top left corner, measured on the paintings.
  float planes(vec2 t) {
    vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.);
    vec2 roofs=textureLod(ridges,vec2(t.x,.5),5.).ba*510.;
    #ifdef VISTA_LAKE
      float shore=.411+.042*smoothstep(.268,.338,t.x);
      float slopes=smoothstep(62.,125.,roofs.y-p.y);
      // Cypresses at both sides, a bush in front of either.
      float left=98.+107.*smoothstep(560.,690.,p.y), right=1568.-110.*smoothstep(700.,810.,p.y);
      float near=max(1.-smoothstep(left,left+60.,p.x),smoothstep(right-62.,right,p.x));
    #else
      float shore=.284-.266*t.x+.073*t.x*t.x;
      // The tower rises far above the roofs. Around it the hills wait.
      float slopes=smoothstep(62.,125.,roofs.x-p.y)*smoothstep(55.,125.,abs(p.x-1505.));
      // The fir reaches furthest at the top and again over the water.
      float left=185.+175.*(1.-smoothstep(150.,330.,p.y))+150.*smoothstep(540.,690.,p.y);
      float near=max(1.-smoothstep(left,left+65.,p.x),
        (1.-smoothstep(.385,.435,t.x+t.y))*smoothstep(560.,620.,p.y));
    #endif
    float river=1.-smoothstep(-.030,.035,t.y-shore);
    return mix(mix(mix(3.5,4.7,slopes),2.4,river),1.8,near);
  }

  vec2 panorama(vec2 slope) {
    // Locate the ray on the glazing first. The river is nearest; the
    // rooftops and hills move farther behind the mullions as we walk.
    vec2 pane=cameraPosition.xy+slope*(cameraPosition.z-windowZ);
    vec2 base=(pane-vec2(.73*(1.-alpine),3.05+.19*alpine))/vec2(15.6,7.8);
    float reach=mix(2.28,3.45,smoothstep(.3,4.2,pane.y));
    vec2 shift=normalize(ray).xy*reach/vec2(15.6,7.8);
    vec2 margin=max(vec2(.001),.49-sign(shift)*base);
    // Ease only the displacement near an edge, preserving the undistorted
    // base projection and a small inset for filtering and the wave crests.
    vec2 t=.5+base+shift*margin*inversesqrt(margin*margin+shift*shift);
    // Then let the planes part. Seen from the chair at the desk the view is
    // composed as painted: there this ray and the one from the chair to the
    // same place on the glass are one, and nothing moves. A step away from it
    // the far slopes follow the eye and the boughs stay behind, by no more
    // than four pixels of the painting. The step is limited before the depth
    // is applied: limited afterwards, it would jump from one end to the other
    // within a pixel where two planes meet, and tear the painting there.
    vec3 chair=normalize(vec3(pane-vec2(0.,${n4(GLASS.eye.y)}),${n4(-GLASS.eye.far)}));
    vec2 part=(normalize(ray).xy-chair.xy)*${n4(1.65*1774/15.6)};
    part*=inversesqrt(1.+dot(part,part)/16.)*clamp((planes(t)-reach)/1.65,-1.,1.);
    return t+part/vec2(1774.,887.);
  }

#ifdef VISTA_WINTER
  // Independent sheets of falling flakes in metres, with depth-dependent
  // parallax. Only the air beyond the glazing contains snow.
  float snowfall(vec2 slope,float depth,float speed,float spacing,float radius,float slopePixel) {
    vec2 p = (cameraPosition.xy + slope*(cameraPosition.z-windowZ+depth)) / spacing;
    p += vec2(-.085*seconds-1.89*weather.w+.31*sin(.62*seconds+depth),
              speed*(seconds+.54*weather.w));
    vec2 id=floor(p), h=hash(id);
    vec2 f=fract(p)-.5-(h-.5)*.73;
    f.x += .073*sin(1.65*seconds+h.y*21.);
    float r=radius*(.63+h.x*.74)*mix(.63,1.65,weather.z);
    // Stretch the exposure along each flake's trajectory in gusts.
    vec2 fall=normalize(vec2(.085+1.89*weather.y,-speed*(1.+.54*weather.y)));
    f-=fall*dot(f,fall)*(.1+.44*weather.x);
    float blur=clamp(slopePixel*(cameraPosition.z-windowZ+depth)/spacing,.002,.056);
    return (1.-smoothstep(0., r+blur, length(f))) * r/(r+blur*.4);
  }
#else
  // Rain streaks are short segments in metres. Widen sub-pixel streaks
  // while dimming them to keep distant rain from sparkling.
  float shower(vec2 slope,float depth,float slopePixel,float spacing,float speed) {
    float distanceToRain=cameraPosition.z-windowZ+depth;
    vec2 pos=cameraPosition.xy+slope*distanceToRain;
    vec2 grid=(pos+vec2(-.30*seconds-1.54*weather.w,speed*seconds))/spacing;
    vec2 seed=hash(floor(grid));
    vec2 p=(fract(grid)-.5-(seed-.5)*.52)*spacing;
    float len=.043+.041*seed.x;
    float width=.0022+.65*min(.026,slopePixel*distanceToRain);
    p.x+=p.y*(.30+1.54*weather.y)/speed;
    float drop=(1.-smoothstep(.0,width,abs(p.x)))*(1.-smoothstep(.0,len,abs(p.y)));
    return drop*(.00285/width)*smoothstep(seed.y-.15,seed.y+.18,weather.x);
  }
#endif

#ifndef VISTA_LAKE
  // A chimney is fixed to the painted roof. As the warm air rises it
  // spreads, curls in the breeze and disappears into the cooler air.
  float smoke(vec2 offset,float phase) {
    float h=offset.y;
    if(h<=0. || h>.155 || abs(offset.x-.24*h)>.046) return 0.;
    float age=seconds*1.26-46.*h+phase;
    float width=.006+.21*h;
    float axis=h*(.09+1.35*h+.12*weather.y+.078*sin(age)+.042*sin(age*2.3));
    float x=(offset.x-axis)/width;
    float vapour=textureLod(clouds,vec2(x*.055+phase,h*4.-seconds*.114),1.).r;
    return exp2(-2.*x*x)*(.36+.76*vapour)*smoothstep(0.,.012,h)*(1.-smoothstep(.018,.155,h));
  }

  // The nearest branches enter from the upper left. Keep the wood near
  // the trunk fixed and let tips flex a little later than the main bough.
  vec2 boughs(vec2 uv) {
    vec2 p=vec2(uv.x,1.-uv.y)*vec2(1774.,887.);
    float reach=1.-smoothstep(336.,414.,p.x+.5*p.y);
    float twig=1.-smoothstep(0.,1.,length((p-vec2(157.,375.))/vec2(173.,76.)));
    float flex=smoothstep(4.,215.,p.x)*max(reach,twig);
    #ifdef VISTA_WINTER
    {
      // Two snow-laden sprays below the skyline. Follow the diagonal
      // of the last one down to the river, stopping before the rocks.
      float middle=1.-smoothstep(145.,201.,p.x);
      middle*=1.-smoothstep(63.,112.,abs(p.y-.36*p.x-442.));
      float lower=1.-smoothstep(39.,68.,abs(p.y-.36*p.x-587.));
      lower*=1.-smoothstep(309.,353.,p.x);
      flex=max(flex,.61*smoothstep(16.,183.,p.x)*max(middle,lower));
    }
    #endif
    float phase=seconds*1.18-.005*p.x+.012*p.y;
    float sway=.56*sin(phase)+.29*sin(1.57*phase)+.15*sin(3.2*phase-.02*p.y);
    // Snow loads the bough. Mostly the tips react to a stronger gust.
    float motion=flex*(1.-.56*spring-winter*(.64-.48*weather.y));
    // Gaps between the fir sprays show the distant ridgeline.
    motion*=1.-(winter+spring)*smoothstep(143.,171.,p.y)*(1.-smoothstep(186.,231.,p.y));
    vec2 offset=vec2(.46*sway+weather.y,.94*sway-.53*weather.y);
    offset+=twig*vec2(.35*sin(phase*2.2),.37*cos(phase*3.1));
    return uv+offset*(2.3+2.5*weather.y)*motion/vec2(1774.,887.);
  }

  // Upper crowns on the opposite bank. Use the same gust as the near
  // bough, with a short delay across the river. Fade out before the trunks.
  vec2 trees(vec2 uv) {
    vec2 p=vec2(uv.x,1.-uv.y)*vec2(1774.,887.);
    vec2 centre, radius;
    if(p.x<478.) {
      centre=vec2(373.,508.);
      radius=vec2(75.,101.);
    } else if(p.x<950.) {
      centre=vec2(649.,483.);
      radius=vec2(157.,105.);
    } else {
      centre=vec2(1302.,454.);
      radius=vec2(151.,140.);
    }
    #ifdef VISTA_AUTUMN
      // Only the fir and the golden tree keep their leaves in autumn. Stop
      // short of the houses beside them.
      if(p.x<478.) { centre=vec2(371.,512.); radius=vec2(44.,100.); }
      else { centre=vec2(622.,478.); radius=vec2(104.,96.); }
    #endif
    vec2 q=(p-centre)/radius;
    float tips=(1.-smoothstep(.43,1.,dot(q,q)))*(1.-smoothstep(.02,.81,q.y));
    if(tips<=0.) return uv;
    float phase=1.22*seconds-.005*centre.x+.78*q.y;
    float gust=.65*sin(phase)+.35*sin(2.21*phase+.6*q.x);
    float flutter=sin(3.1*phase+q.x*4.-q.y*3.);
    float lean=gust+.24*flutter+weather.y*.66;
    vec2 bend=vec2(lean,-.41*q.x*lean+.15*flutter);
    return uv+tips*bend*(.44+.88*weather.y)/vec2(1774.,887.);
  }

#ifdef VISTA_AUTUMN
  // Autumn crowns stand right in front of roofs and plaster. Pick out the
  // dark needles and the yellow leaves by colour: stone, tiles and shutters
  // between them give zero and are never displaced.
  float foliage(vec3 c,vec2 t) {
    float x=t.x*1774.;
    if(x<478.) return (1.-smoothstep(.030,.062,dot(c,vec3(.21,.72,.07))))*(1.-smoothstep(398.,405.,x));
    return smoothstep(.62,.80,(c.r-c.b)/(c.r+.004))*smoothstep(1.30,1.62,c.r/(c.g+.001))
      *smoothstep(.035,.075,c.r)*(1.-smoothstep(702.,714.,x))*smoothstep(.0,.006,.555-t.y);
  }
#endif

  // The far pool and the shallows either side of the rock sill.
  // Local coordinates in the three 1774 x 887 Alpine paintings.
  vec2 bendWater(vec2 p) {
    float right=246.-.49*(p.y-30.);
    float left=mix(100.,48.,spring)+1.43*(p.y-33.);
    float pool=smoothstep(left,left+17.,p.x)*(1.-smoothstep(right-13.,right,p.x));
    pool*=smoothstep(31.,39.,p.y)*(1.-smoothstep(72.,81.,p.y));

    // The spring bushes, autumn stones and overhanging snow cover
    // different parts of the near bank. Keep them clear of the current.
    float edge=mix(148.,128.,spring)+.83*(p.y-98.)+winter*39.;
    // Leave the twig tips in front of the current even at full drift.
    edge+=(1.-winter)*28.*smoothstep(96.,122.,p.y)*(1.-smoothstep(158.,198.,p.y));
    float nearY=mix(174.,202.,spring)+.26*max(p.x-235.,0.);
    float farY=99.+.175*(p.x-180.);
    float chute=smoothstep(edge,edge+19.,p.x)*(1.-smoothstep(nearY-17.,nearY,p.y));
    chute*=smoothstep(farY,farY+15.,p.y);
    return vec2(pool,chute);
  }
#endif

#if defined(VISTA_SPRING) || defined(VISTA_AUTUMN)
  // A light gust crosses the foreground shrub from the anchored stems
  // towards the tips. The last twigs are almost horizontal over the water.
  vec2 shrub(vec2 p) {
    float tip=smoothstep(4.,135.,p.x)*(1.-smoothstep(114.,236.,p.y));
    float reach=1.-smoothstep(0.,32.,p.x-110.-.65*(p.y-52.));
    float phase=1.39*seconds-.012*p.x+.016*p.y;
    float flex=.62*sin(phase)+.27*sin(2.12*phase+.035*p.x)+.11*cos(3.31*phase);
    return vec2(flex-.5*weather.y,.36*flex+.16*sin(phase*1.78))*
           tip*reach*(.91+1.05*weather.y)/vec2(1774.,887.);
  }
#endif

#ifdef VISTA_AUTUMN
  // A few autumn leaves just beyond the glass. Each follows its own
  // rocking motion. Edge-on pieces catch less light and almost vanish.
  vec3 drift(vec3 colour,vec2 slope,float slopePixel) {
    float distanceToTree=cameraPosition.z-windowZ+1.35;
    vec2 world=cameraPosition.xy+slope*distanceToTree;
    vec2 spacing=vec2(2.8,1.85);
    vec2 grid=(world+vec2(-.19*seconds-.55*weather.w,.59*seconds))/spacing;
    vec2 seed=hash(floor(grid));
    vec2 delta=fract(grid)-.5-(seed-.5)*.54;
    if(seed.x>.68 || abs(delta.x)>.21 || abs(delta.y)>.12) return colour;
    float swing=seconds*(1.35+seed.x)+seed.y*31.;
    delta+=vec2(.12*sin(swing)+.039*sin(swing*1.63),.057*cos(2.*swing));
    vec2 p=delta*spacing;
    float size=.039*(.7+.55*seed.y);
    float blur=min(.04,distanceToTree*slopePixel);
    if(dot(p,p)>(size+blur)*(size+blur)) return colour;
    float roll=sin(1.47*swing+seed.x*18.);
    float angle=.75+.95*cos(swing)+.38*roll;
    vec2 axis=vec2(cos(angle),sin(angle));
    vec2 q=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x)));
    float breadth=size*(.14+.48*abs(roll));
    float edge=length(q/(vec2(size,breadth)+blur*.42));
    float alpha=(1.-smoothstep(.52,1.,edge))*breadth/(breadth+blur*.42);
    vec3 leaf=mix(vec3(.34,.087,.021),vec3(.95,.46,.059),seed.y);
    vec3 tint=leaf*(.72+.28*roll);
    return mix(colour,tint*(.075+.96*day),alpha*.94);
  }
#endif

#ifdef VISTA_SPRING
  // Project the hanging linen from the fixed rail down to the free hem.
  // The lower folds lag the upper ones. Where they lift, reveal the
  // shaded window recess and sill, without moving the surrounding masonry.
  vec3 curtain(vec3 base,vec2 p,vec2 dx,vec2 dy) {
    float v=clamp((p.y-6.)/40.,0.,1.);
    float phase=seconds*1.87-2.6*v;
    float swell=sin(phase)+.49*sin(2.36*phase+.7)+.28*sin(.77*seconds);
    float drag=(2.55+weather.y*2.45)*swell*v*v;
    vec2 src=p-vec2(drag,.39*drag+v*v*sin(3.*phase+p.x*.26));
    float u=clamp((src.y-6.)/40.,0.,1.);
    float left=23.-7.*u-8.*u*u*u;
    float right=35.-10.*u*u*u;
    float hem=46.3-.9*sin((src.x-9.)*.19);
    float cloth=smoothstep(left-1.,left+.6,src.x)*(1.-smoothstep(right-.35,right+1.,src.x))
               *(1.-smoothstep(hem-.6,hem+1.,src.y));
    float cover=smoothstep(20.6-7.*v-8.*v*v*v,22.4-7.*v-8.*v*v*v,p.x)
               *(1.-smoothstep(35.-9.*v*v*v,36.5-9.*v*v*v,p.x))*(1.-smoothstep(46.,48.,p.y));
    vec3 recess=mix(vec3(.057,.028,.011),vec3(.245,.15,.085),smoothstep(40.,46.,p.y));
    vec2 sampleUV=vec2(976.+src.x,456.-src.y)/vec2(1774.,887.);
    vec3 linen=textureGrad(vista,sampleUV,dx,dy).rgb;
    linen*=1.+.115*v*sin(phase+src.x*.85);
    return mix(mix(base,recess,cover),linen,cloth);
  }
#endif

#ifndef VISTA_WINTER
  // A distant group of swifts follows the air above the lake.
  float swift(vec2 v,float phase) {
    float x=abs(v.x);
    float lift=.54*sin(phase+1.25*sin(phase*.28));
    float wing=v.y - x*(lift+.9-.81*x);
    return (1.-smoothstep(.015,.15,abs(wing))) * (1.-smoothstep(.63,1.,x));
  }

#endif

  // Slow banks of vapour between the near roofs and the slopes behind them.
  // Two wide layers drift past each other. The outlines in front stay sharp,
  // and the bank keeps its own level: it does not climb over every chimney.
  float roofline(float x) {
    vec2 near=textureLod(ridges,vec2(x,.5),0.).ba;
    return mix(near.y,near.x,alpine)*(510./887.);
  }
  // x is that vapour. y says that something lies behind the outlines here, and
  // z how far: from the first trees over the roofs to the ridge itself.
  vec3 valley(vec2 t,float pixel) {
    // Leave the boughs at the edges of the paintings in front of the vapour.
    float reach=mix(smoothstep(.055,.085,t.x)*(1.-smoothstep(.86,.89,t.x)),
      smoothstep(.13,.235,t.x)*(1.-smoothstep(.955,.985,t.x)),alpine);
    if(reach<=0.) return vec3(0.);
    // Feather the edge over about two pixels, across the steep side of a
    // chimney as well, and let a breath of vapour pass in front of the rim.
    // Through the open crown of the big fir it thins out gradually.
    float fir=alpine*smoothstep(.184,.190,t.x)*(1.-smoothstep(.2205,.2235,t.x));
    float soft=mix(max(.0024,3.5*pixel),.044,fir), aside=max(.00062,.75*pixel);
    vec3 above=vec3(roofline(t.x-aside),roofline(t.x),roofline(t.x+aside))-(1.-t.y);
    float open=dot(smoothstep(-.6*soft,.4*soft,above),vec3(.25,.5,.25));
    if(open<=0.) return vec3(0.);
    vec2 broad=textureLod(ridges,vec2(t.x,.5),7.).ba;
    float up=max(0.,mix(broad.y,broad.x,alpine)*(510./887.)-(1.-t.y));
    vec2 air=open*reach*vec2(1.,smoothstep(.015,.21,up));
    if(up>.36) return vec3(0.,air);
    float level=max(0.,log2(max(.01,512.*pixel*3.)));
    float a=textureLod(clouds,vec2(t.x*.83-.00191*seconds,t.y*2.3+.00023*seconds),level).r;
    float b=textureLod(clouds,vec2(t.x*1.61-.0031*seconds+.37,t.y*3.7),level+.8).r;
    float bank=smoothstep(.33,.71,a*.64+b*.36+.13*exp2(-22.*up));
    // On a clear night the moon picks it out of the dark slopes.
    float amount=dusk*(.40+.24*dawn)+.60*wet+.10+.36*(1.-day)*(1.-dusk)*(1.-weather.x);
    return vec3(min(.62,amount*bank)*open*exp2(-11.*up)*reach,air);
  }

#ifdef VISTA_LAKE
  // Distant lamps on the Italian shore, in pixels of the painting, with the
  // waterline under each. The swell breaks up their long reflections.
  vec3 shoreLight(vec2 p,vec2 lamp,float shoreline,float power,vec2 wave) {
    vec2 d=p-lamp;
    float r2=dot(d,d);
    float glow=exp2(-r2/5.6)+.085*exp2(-r2/110.);
    float down=p.y-shoreline;
    if(down>0. && down<150.) {
      float width=1.7+.036*down;
      float x=(d.x+wave.x*(5.+.21*down)+wave.y*9.)/width;
      float facets=.30+.70*smoothstep(-.10,.16,wave.x+.62*wave.y);
      glow+=.52*exp2(-x*x)*facets*exp2(-down/29.)*smoothstep(0.,3.,down);
    }
    return vec3(1.,.55,.21)*glow*power;
  }

#endif

#ifdef VISTA_WINTER
  // Rime on the coldest glass: it grows from the sill, the piers and the
  // corners, a little along the bars. The middle of every pane stays clear.
  float rime(Glazing g,float metres) {
    float near=min(g.rim,g.sill);
    if(near>.34) return 0.;
    float level=log2(max(1.,512.*metres));
    vec2 slow=textureLod(clouds,g.at*.53+vec2(.17,.41),level-.9).rg;
    // Veins follow the contour lines of a bent density field, finer needles
    // branch between them. Both dissolve into a plain bloom at a distance.
    vec2 q=g.at*mat2(.82,-.57,.57,.82)+.13*(textureLod(clouds,g.at*1.3,level+.4).rg-.5);
    float vein=textureLod(clouds,q*2.7,level+1.43).r;
    float needle=textureLod(clouds,q.yx*8.9+.31,level+3.15).r;
    float crystal=.56*(1.-smoothstep(.0,.075,abs(vein-.5)))+.44*(1.-smoothstep(.0,.11,abs(needle-.47)));
    crystal=mix(crystal,.42,smoothstep(.0022,.0075,metres));
    float reach=.034+.042*slow.x;
    float low=exp2(-max(0.,g.sill)/.62);
    float cold=(.36+.72*low)*exp2(-max(0.,g.rim)/reach)
      +.92*exp2(-max(0.,g.sill)/(reach*1.25))+.16*exp2(-g.bar/.019);
    cold*=smoothstep(.30,.58,slow.x+.16*low);
    float cover=smoothstep(.10,.98,cold*(.66+.68*vein));
    // The corners between sill and pier are the coldest. There the needles
    // stand out by about a quarter more, and further when snow drives at them.
    float corner=exp2(-max(0.,g.sill)/.26-max(0.,g.rim)/.19)*(1.+.35*weather.x);
    return min(1.,cover*(.17+.83*crystal)*(1.+.64*corner*(.25+1.1*crystal)))*(1.-smoothstep(.24,.34,near));
  }

#else
  // Rain on the panes. xy bends the view, z is the glint of the sky, w tells
  // how many times a drop shrinks the picture behind it: its texture level
  // has to follow, or the tiny inverted view sparkles. From a few steps away
  // a bead widens to the pixel and pales by as much. From the desk only broad
  // vertical streaks of wet glass remain.
  vec4 rainfilm(vec2 at,float metres) {
    vec4 film=vec4(0.);
    float level=log2(max(1.,512.*metres*.62));
    float sheet=textureLod(clouds,vec2(at.x*.62,at.y*.045+.011*seconds),level).r
               +textureLod(clouds,vec2(at.x*1.7+.4,at.y*.07+.019*seconds),level+1.45).r-1.;
    film.x=.0009*sheet;
    film.z=.055*sheet;
    float close=1.-smoothstep(.0040,.0115,metres);
    if(close>0.) {
      float soft=min(.5,.10+metres*75.);
      // Beads that cling to the glass, more and heavier towards the foot of a
      // window and of the arch above its transom.
      // Each column starts at its own height, or the drops would stand in rows.
      vec2 grid=at*vec2(21.,18.);
      grid.y+=7.*hash(vec2(floor(grid.x),5.1)).x;
      vec2 id=floor(grid), seed=hash(id+7.3), kind=hash(id+31.9);
      float rise=at.y-(fract(grid.y)-.5)/18.;
      float low=exp2(-max(0.,rise<4.05 ? rise-.40 : rise-4.05)/.55);
      vec2 q=fract(grid)-.5-(kind-.5)*.46;
      float drop=(.075+.165*seed.x*seed.x)*(1.+.25*low), spread=34.*metres;
      float radius=min(.33,sqrt(drop*drop+spread*spread));
      float r=length(q*vec2(1.,.84))/radius;
      float bead=(1.-smoothstep(1.-soft*2.,1.,r))*step(seed.y,.11+.24*weather.x+.30*low);
      bead*=min(1.,drop*drop/(radius*radius));
      // The lens weakens with the pixel too, or a faint drop would still show
      // a full-strength piece of the view.
      film.xy-=close*bead*q/radius*vec2(.034,.075)*min(1.,drop/radius);
      film.w=46.*close*bead;
      film.z+=close*bead*(.34*smoothstep(.35,.95,dot(q/radius,vec2(-.40,.78)))-.05*r*r);
      // A few beads grow heavy and run down in a wandering line.
      float lane=at.x*7.4, column=floor(lane);
      vec2 luck=hash(vec2(column,3.7));
      float fall=at.y*.41+seconds*(.052+.055*luck.x)+luck.y*9.;
      float head=fract(fall);
      vec2 turn=hash(vec2(column,floor(fall)));
      float path=.5+(turn.x-.5)*.44+.085*sin(at.y*9.+turn.y*31.)+.035*sin(at.y*23.+turn.x*17.);
      float fine=.030+.040*exp2(-head*34.), breadth=sqrt(fine*fine+80.*metres*metres);
      float x=(fract(lane)-path)/breadth;
      float trail=exp2(-x*x*1.7)*smoothstep(0.,.012,head)*exp2(-head*4.6)*step(turn.y,.20+.32*weather.x)*fine/breadth;
      film.x-=close*trail*x*.012;
      film.w=max(film.w,9.*close*trail);
      film.z+=close*trail*(.13-.10*x);
    }
    return film*weather.x;
  }
#endif

  // Where the ray passes a thing, across and up as the eye sees it.
  vec2 beside(vec3 from,vec3 r,vec3 thing,float along) {
    vec3 miss=from+r*along-thing;
    return vec2(dot(miss.xz,vec2(r.z,-r.x)),miss.y)/max(.2,length(r.xz));
  }

  // The two lamps on the piers hang half a metre from the glass. In a picture
  // seen from the desk they would wander off as the eye moves, so they are
  // drawn where they are: an opal body taller than wide, warmest in its lower
  // half, under a bronze hood on a stem. Both sides fold into one, and only
  // panes beside a lamp come here.
  vec3 pierLamps(vec3 from,vec3 r,float eye,float pixel) {
    const vec3 lamp=vec3(2.38,1.67,.59);
    vec2 pass=from.xy+r.xy*(lamp.z/max(.0001,r.z)), size=vec2(.100,.158);
    if(max(abs(abs(pass.x)-lamp.x),abs(pass.y-lamp.y))>.8) return vec3(0.);
    if(pass.x<0.) { from.x=-from.x; r.x=-r.x; }
    vec3 thing=vec3(lamp.xy,windowZ+lamp.z);
    float along=dot(thing-from,r), blur=.6*pixel*(eye+along);
    vec2 miss=beside(from,r,thing,along), s=sqrt(size*size+blur*blur), q=miss/s;
    float soft=min(.45,blur/size.x), thin=size.x*size.y/(s.x*s.y);
    // The opal thins out towards its rim, so the body is round, not a disc.
    vec2 b=q+vec2(0.,.12);
    float glow=(1.-smoothstep(.05,1.08+soft,dot(b,b)))*(1.-.96*smoothstep(.30-soft,.40+soft,q.y))*mix(1.22,.50,smoothstep(-.62,.40,q.y));
    float flare=1.06-.52*smoothstep(.40,.98,q.y);
    float cap=smoothstep(.38-soft,.48+soft,q.y)*(1.-smoothstep(.84-soft,1.02+soft,q.y))*(1.-smoothstep(flare-.14-soft,flare+soft,abs(q.x)));
    float stem=(1.-smoothstep(.07,.17+1.5*soft,abs(q.x)))*smoothstep(.9,1.05,q.y)*(1.-smoothstep(1.9,3.1,q.y));
    vec2 halo=miss/vec2(.20,.24);
    return thin*(vec3(1.,.60,.26)*4.9*glow+vec3(1.05,.55,.21)*(cap*mix(.85,.40,smoothstep(.42,.80,q.y))+.34*stem))
      +vec3(.273,.1364,.0494)*exp2(-dot(halo,halo));
  }

  // The banker's lamp from its far side, the only light in the glass that can
  // be moved and put out: the low green arch of its shade, the light escaping
  // along the lower rim and the pool on the leather under it.
  vec3 bankers(vec3 from,vec3 r,float eye,float pixel) {
    vec3 lamp=deskLamp.xyz+vec3(0.,.03,0.);
    float along=dot(lamp-from,r);
    if(along<=0.) return vec3(0.);
    const vec2 size=vec2(.185,.078), spread=vec2(.50,.16);
    float blur=.6*pixel*(eye+along);
    vec2 miss=beside(from,r,lamp,along), s=sqrt(size*size+blur*blur), q=miss/s;
    float soft=.10+min(.5,blur/size.y), thin=size.x*size.y/(s.x*s.y);
    float bend=q.x*q.x;
    float arch=(1.-smoothstep(-soft,soft,q.y-.92+.95*bend))*smoothstep(-.42-soft,-.42+soft,q.y);
    float rim=exp2(-1.7*bend-(q.y+.55)*(q.y+.55)/.10);
    vec2 pool=vec2(miss.x,miss.y+.24)/spread;
    return deskLamp.w*(vec3(.25,.70,.3125)*arch*mix(1.15,.55,smoothstep(-.4,.9,q.y))*thin
      +vec3(1.,.66,.31)*(2.1*rim*thin+.55*exp2(-dot(pool,pool))));
  }

  // The lit hall in the dark glass: a picture painted once (reflectedHall).
  // Follow the mirrored ray to the walls of the hall and look up that place as
  // it is seen from the desk. Each old pane leans its own way, so a reflection
  // breaks gently from one to the next.
  vec3 hallInGlass(vec3 dir,Glazing g,float pixel) {
    vec2 lean=(hash(g.id*3.17+11.3)-.5)*.017;
    vec3 r=vec3(dir.xy-2.*dir.z*lean,-dir.z), from=vec3(g.at,windowZ);
    vec3 walls=(vec3(r.x<0. ? -7. : 7.,-5.,4.22)-from)/vec3(r.x<0. ? min(r.x,-.0001) : max(r.x,.0001),min(r.y,-.0001),max(r.z,.0001));
    vec3 hit=from+r*min(min(walls.x,walls.z),walls.y);
    vec2 t=(hit.xy-vec2(0.,${n4(GLASS.eye.y)}))/(hit.z-windowZ+${n4(GLASS.eye.far)});
    vec4 room=textureLod(hallGlass,.5+.5*t/(${n4(GLASS.bend)}+abs(t))/${vec(GLASS.span)},log2(max(1.,620.*pixel)));
    // Towards a grazing view the hall comes forward, its shelves and
    // balusters stand out: w is how much brighter each place becomes.
    float graze=smoothstep(.03,.42,1.-abs(dir.z));
    vec3 seen=room.rgb*${n4(GLASS.peak)}*mix(1.,room.w*${n4(GLASS.lift)},graze);
    float eye=(cameraPosition.z-windowZ)/max(.02,-dir.z);
    seen+=pierLamps(from,r,eye,pixel);
    if(deskLamp.w>.001 && abs(dir.x)<.35 && dir.y<.15) seen+=bankers(from,r,eye,pixel);
    return seen;
  }

  // Extract local contrast only. Transporting the whole image would
  // carry the reflected windows downstream with the crests.
  float crest(vec2 uv,vec2 dx,vec2 dy) {
    const vec3 luma=vec3(.21,.72,.07);
    float detail=dot(textureGrad(vista,uv,dx,dy).rgb,luma);
    float mean=dot(textureLod(vista,uv,3.).rgb,luma);
    return (detail-mean)/(.072+mean);
  }

  // Evaluate ray derivatives before the opaque-pixel discard. At a
  // window edge a neighbouring fragment can belong to the room: taking
  // derivatives inside the branch can select the coarsest panorama mip.
  vec3 landscape(vec3 dir,vec3 rx,vec3 ry,float skyPixel,float paneY,vec4 film) {
    vec2 slope=ray.xy/max(.001,-ray.z);
    // Water on the glass shifts the whole view behind it.
    vec2 t=clamp(panorama(slope)+film.xy,.002,.998);
    float time=seconds;
    // Follow the sloping banks in the panoramas. Leave the
    // boathouse, sail and foreground trees outside the displacement.
    // There is no water at all above the banks.
    vec2 uv=t;
    float river=0., pool=0., water=0.;
    #ifdef VISTA_LAKE
      float bankY=.411+.042*smoothstep(.268,.338,t.x);
      if(t.y<bankY) {
        water=smoothstep(.068,.12,t.x)*(1.-smoothstep(.854,.912,t.x));
        water*=1.-smoothstep(bankY-.023,bankY,t.y);
        water*=smoothstep(.04,.105,t.y+min(t.x-.12,.847-t.x));
        water*=smoothstep(.017,.036,length((t-vec2(.688,.426))*vec2(1.75,1.)));
      }
    #else
      // The three seasons share the same river and opposite bank.
      float bankY=.284-.266*t.x+.073*t.x*t.x;
      if(t.y<bankY) {
        river=smoothstep(.108,.16,t.x)*(1.-smoothstep(.9,.97,t.x));
        river*=1.-smoothstep(bankY-.026,bankY,t.y);
        // The stones on the near bank jut into the water below the first
        // reflection. Leave a margin for the upstream texture samples too.
        river*=smoothstep(.385,.42,t.x+t.y);
        river*=smoothstep(.046,.074,t.y+.75*max(0.,t.x-.403));
      }
      if(t.x<.30 && t.y<.42) {
        vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.)-vec2(74.,545.);
        vec2 bend=bendWater(p);
        pool=bend.x;
        river=mix(bend.y,river,smoothstep(340.,445.,p.x));
        #ifndef VISTA_WINTER
          if(p.x<270. && p.y>0.)
            uv+=shrub(p)*smoothstep(0.,36.,p.y)*(1.-max(river,pool));
        #endif
      }
      water=max(river,.84*pool);
      if(t.x<.235 && t.y>mix(.48,.10,winter)) uv=boughs(t);
    #endif
    #if defined(VISTA_WINTER) || defined(VISTA_SPRING)
      if(t.x>.165 && t.x<.83 && t.y>.30 && t.y<.68) uv=trees(uv);
    #endif
    vec2 wave=vec2(0.);
    float glint=0.;
    float flow=0.;
    vec3 tex=vec3(0.);
    // Use the footprint of the undisturbed panorama for mip selection.
    vec2 sx=(rx.xy+rx.z*slope)/max(.001,-dir.z);
    vec2 sy=(ry.xy+ry.z*slope)/max(.001,-dir.z);
    float slopePixel=abs(sx.y)+abs(sy.y);
    vec2 dx=(sx*(cameraPosition.z-windowZ)+rx.xy*3.)/vec2(15.6,7.8);
    vec2 dy=(sy*(cameraPosition.z-windowZ)+ry.xy*3.)/vec2(15.6,7.8);
    dx*=1.+film.w; dy*=1.+film.w;
    if(water>.001) {
      // Compress distant crests towards the opposite bank. Mip filtering
      // removes only unresolved wavelengths, so broad swells survive the
      // view from the desk. A breeze shears their fronts into short arcs.
      vec2 pixel=max(abs(dx),abs(dy));
      float freq=5.1+11.*t.y;
      // A reflection belongs under the object casting it. Carry the
      // ripple fronts downstream, leaving the mean reflection in place.
      float mip=log2(max(1.,512.*max(pixel.x*2.8,pixel.y*freq)));
      float wind=textureLod(clouds,t*vec2(1.37,1.14)+vec2(-.009,.003)*time,max(0.,mip-2.4)).r;
      float waveTime=time+.42*weather.w;
      vec2 p=vec2(t.x*2.8,t.y*(5.1+5.5*t.y));
      p.y+=.14*t.x+.021*wind;
      // Let the swell die away near the banks.
      float depth=bankY-t.y;
      // The old quadratic bank only fits the straight run. Use the
      // channel mask for depth where the water turns round the rocks.
      float bend=alpine*(1.-smoothstep(.21,.29,t.x));
      depth=mix(depth,.052*river+.035*pool,bend);
      float deep=smoothstep(.0,.13,depth);
      vec2 current=vec2(-.041,.012)*alpine;
      float swell=textureLod(clouds,p+(current+vec2(-.009,.014))*waveTime,mip).b-.5;
      vec2 cap=vec2(p.x*1.29+.11*wind,p.y*1.07-.35*t.x+.022*swell);
      float ripples=textureLod(clouds,cap+(.84*current+vec2(.014,.011))*waveTime,mip).a-.5;
      wave=vec2(swell,ripples);
      float breeze=water*(.62+.53*wind)*mix(.4,1.,deep)*(1.+.24*weather.y);
      float slopeY=swell+.42*ripples;
      uv.y+=breeze*.0086*slopeY;
      uv.x+=breeze*(.0022*ripples+.0015*swell);
      // Broken glints on short wind ripples, independent of the swell.
      glint=breeze*(.23*slopeY+.19*ripples+.13*smoothstep(.19,.51,ripples-.26*swell));
      float footprint=max(pixel.x*1774.,pixel.y*887.);
      flow=alpine*water*smoothstep(.002,.036,depth)*(1.-smoothstep(4.,8.,footprint));
      if(flow>0.) {
        // The current runs from the bend towards the lower right. Two
        // overlapping stretches of detail let a crest travel, break and
        // reform. Each resets only at zero weight, staggered across depth.
        float phase=fract(.34*waveTime+1.7*t.y+.18*wind);
        vec2 age=fract(vec2(phase,phase+.5))-.5;
        vec2 travel=vec2(1.,-.29+.09*t.x)*(.018+.015*deep)*(.87+.24*wind);
        travel*=1.-.53*pool;
        // Keep fine painted streaks legible through a ripple. The broader
        // reflection underneath them can bend further than the foam.
        vec2 drift=mix(t,uv,.59);
        float a=crest(drift-age.x*travel,dx,dy);
        float b=crest(drift-age.y*travel,dx,dy);
        float blend=smoothstep(0.,.5,abs(age.x));
        float contrast=mix(a,b,blend)*(1.+1.30*blend*(1.-blend));
        // A changing slope breaks the gold path into short moving facets.
        uv.x+=flow*(.011*swell+.009*ripples);
        vec3 reflection=textureLod(vista,uv,3.).rgb;
        tex=max(reflection+contrast*(reflection+.072),vec3(0.));
        glint+=flow*(.35*ripples+.39*smoothstep(.18,.49,ripples-.55*swell));
      }
      #ifndef VISTA_WINTER
      if(weather.x>.001) {
        // Each shower impact spreads into a small foreshortened ring.
        vec2 rainCell=t*vec2(47.,122.);
        vec2 seed=hash(floor(rainCell));
        float age=fract(1.8*time+seed.x*17.);
        vec2 hit=fract(rainCell)-.5-(seed-.5)*.42;
        float ring=abs(length(hit)-.24*age);
        glint+=.24*weather.x*water*(1.-smoothstep(.01,.075,ring))*(1.-age);
      }
      #endif
    }
    if(flow<1.) {
      vec3 paint=textureGrad(vista,uv,dx,dy).rgb;
      #ifdef VISTA_AUTUMN
      if(t.x>.18 && t.x<.41 && t.y>.36 && t.y<.57) {
        // A leaf in either sample shows the moved one. Elsewhere the wall
        // or the roof behind the crown keeps its own pixel.
        vec3 moved=textureGrad(vista,trees(t),dx,dy).rgb;
        paint=mix(paint,moved,max(foliage(paint,t),foliage(moved,t)));
      }
      #endif
      tex=mix(paint,tex,flow);
    }
    #ifdef VISTA_SPRING
    {
      vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.)-vec2(976.,431.);
      if(p.x>0. && p.x<46. && p.y>6. && p.y<52.) tex=curtain(tex,p,dx,dy);
    }
    #endif
    float lum=dot(tex,vec3(.21,.72,.07));
    float sky=0., above=-1.; // how far over the ridge
    if(t.y>.57 || paneY>5.76) {
      vec4 heights=textureLod(ridges,vec2(t.x,.5),0.);
      above=t.y-1.+mix(heights.r,heights.g,alpine)*(510./887.);
      sky=smoothstep(-.007,.026,above);
      // Retain the near silhouettes even where branches cross the skyline.
      float edges=1.-smoothstep(.175,.218,t.x)+smoothstep(.89,.92,t.x);
      sky*=mix(1.,smoothstep(.032,.155,lum),edges);
      float spire=1.-smoothstep(.002,.005,abs(t.x-.8485));
      // After dark the pale air painted around its cross gives way to the sky.
      spire*=1.-(1.-day)*smoothstep(.20,.34,lum);
      sky*=1.-alpine*spire*(1.-smoothstep(.925,.96,t.y));
      // Part of the painting stays under the moving clouds by day. Only its
      // soft colour: painted clouds would show through as a second exposure.
      // Keep clear of the ridge, the boughs and the church by a blur radius.
      float soft=day*smoothstep(.018,.062,above)*(1.-clamp(edges,0.,1.));
      soft*=1.-alpine*(1.-smoothstep(.011,.024,abs(t.x-.8485)))*(1.-smoothstep(.945,.985,t.y));
      if(soft>.002) {
        tex=mix(tex,textureLod(vista,t,3.5).rgb,soft);
        lum=dot(tex,vec3(.21,.72,.07));
      }
    }
    // Let the dark water retain the original colour of the shore.
    vec3 night=vec3(.003,.008,.019)+lum*vec3(.088,.165,.27)+tex*vec3(.022,.054,.081);
    // Moonlight parts what the day has in common: snow and bare rock, pale
    // and without a trace of warmth, turn silver. Woods, slate and the ochre
    // plaster sink into sapphire, so the lit windows have something to burn in.
    // The painted sky just above the ridge is as pale as snow. Leave it dark,
    // and the spire a silhouette.
    float silver=(1.-smoothstep(.05,.25,tex.r-tex.b))*smoothstep(.17,.60,lum)*(1.-smoothstep(-.002,.013,above));
    night*=mix(vec3(.50,.60,.70),mix(vec3(1.42,1.40,1.34),vec3(1.96,1.90,1.78),winter),silver);
    float glow=smoothstep(.32,.60,tex.r)*smoothstep(.19,.5,tex.r-tex.b)*(1.-smoothstep(.46,.62,t.y));
    #ifndef VISTA_LAKE
    // Yellow flowers on the near bank are not lamps.
    glow*=min(1.,6.*water);
    if(t.y>.27) {
      // Above the river only the windows are lit, not the plaster beside them.
      glow=0.;
      vec2 q=(vec2(uv.x,1.-uv.y)*vec2(1774.,887.)-vec2(768.,392.))/vec2(964.,216.);
      if(day<1. && q.x>0. && q.x<1. && q.y>0. && q.y<1.) {
        const vec2 fit=vec2(1774./964.,887./216.);
        vec4 room=textureGrad(cottages,q,dx*fit,dy*fit);
        float burn=mix(mix(hearth.x,hearth.y,min(1.,2.*room.b)),hearth.z,max(0.,2.*room.b-1.));
        night+=room.g*burn*(tex*vec3(1.30,.68,.20)+vec3(.050,.021,.004));
        // Amber at the curtains, cream by the lamp, and never quite white.
        vec3 flame=mix(vec3(1.,.347,.054),vec3(1.,.708,.352),smoothstep(.55,.98,room.r));
        // Keep some of the painted panes: a flower on the sill, a fold.
        night=mix(night,flame*burn*(.70+.26*smoothstep(.04,.40,lum)),smoothstep(0.,.62,room.r)*(.35+.65*room.r));
      }
    }
    #endif
    night=mix(night,tex*vec3(1.2,.82,.58),glow);
    vec3 light=tex*vec3(1.22,1.21,1.19)+vec3(.017,.021,.03);
    // Keep the mountain silhouettes and the fine painted cloud edges.
    // High snow reflects a rose dawn or the amber light of the west.
    float west=mix(t.x,1.-t.x,dawn);
    float ridge=smoothstep(.44,.88,t.y);
    vec3 gold=mix(vec3(1.86,.87,.48),vec3(1.56,.98,.92),dawn);
    vec3 lowSun=mix(vec3(.82,.77,1.14),gold,smoothstep(.06,.91,west));
    light=mix(light,tex*lowSun+vec3(.067,.023,.046)*ridge,dusk);
    light+=gold*ridge*dusk*lum*(.11+.37*west);
    night+=dusk*ridge*lum*vec3(.115,.044,.09);
    vec3 c=mix(night,light,day);
    vec3 reflected=mix(vec3(.51,.74,1.),vec3(1.,.91,.73),day);
    reflected=mix(reflected,gold,dusk*.64);
    c+=glint*c*reflected;
    c+=water*dusk*(.04+.12*west)*gold*(.2+lum);
    if(water>.001) {
      // The same two bands of waves, seen as facets. A crest that leans the
      // right way mirrors the moon or the sun whole; the next one, nothing.
      // It is brightest along its back and thins out to both ends; where the
      // swell lifts it as well, it flashes. The painted streaks of the river
      // break it further, finer than either band of waves.
      float facet=wave.y+.55*wave.x, back=clamp((facet-.17)*3.6,0.,1.);
      float streak=.30+1.05*smoothstep(.045,.15,lum);
      float spark=back*back*streak*(.36+1.35*smoothstep(-.08,.34,wave.x)), warm=0.;
      // The flatter the view, the more the water mirrors: most by the far bank.
      float shallow=water*mix(.42,1.,smoothstep(.02,.24,t.y));
      #ifdef VISTA_LAKE
        spark*=.5; // open water as far as the eye goes: leave it calm
      #else
      if(day<.8) {
        // Under each lit window a long reflection, broken by the swell and
        // wider towards us. Two windows of one house share a wider one.
        float down=(bankY-t.y)*887.;
        float x=t.x*1774.+wave.x*(15.+.36*down)+wave.y*(9.+.12*down);
        vec4 wide=vec4(5.4,6.2,5.4,6.6)+.060*down;
        vec4 a=(x-vec4(837.,899.,1091.,1157.))/wide;
        vec3 b=(x-vec3(798.,1509.,1594.5))/wide.xyw;
        warm=dot(exp2(-a*a),vec4(hearth.x,.95*hearth.y,.72*hearth.x,hearth.z))
          +dot(exp2(-b*b),vec3(.52*hearth.x,.40*hearth.z,1.15*hearth.y));
        warm*=water*(1.-smoothstep(.1,.8,day))*smoothstep(0.,7.,down)*(.80*exp2(-down/38.)+.20*exp2(-down/120.));
        c+=warm*(.08+1.15*streak*smoothstep(-.04,.15,facet)+1.1*spark)*vec3(.62,.285,.075);
      }
      #endif
      // The moon stands to the right of the middle bay. Its path is broad.
      float path=slope.x-.24;
      vec3 shine=vec3(.34,.54,.76)*(1.-day)*(1.-.75*weather.x)*(.34+.66*exp2(-9.*path*path));
      shine+=mix(vec3(.54,.51,.46),gold*.42,dusk)*day*(1.-weather.x);
      // Over a warm reflection the facets carry its colour, not the moon's.
      shine=mix(shine,vec3(.80,.46,.17),glow*(1.-day));
      #ifndef SKY_LIVE
      {
        // The clouds of this very minute lie on the water too. A wave leans the
        // mirror, so they break up and flow with it. Four parts in a hundred at
        // our feet, ten by the far bank. What the painter put there stays, and
        // so do the trails under the lit windows.
        vec3 up=normalize(vec3(dir.x+.42*wave.x,abs(dir.y)+.14+.55*wave.y+.30*wave.x,dir.z));
        up.y=max(up.y,.015);
        vec3 over=textureLod(skyMap,skyPlace(up.xz/(1.+up.y),up.y),0.).rgb;
        c=mix(c,over,.10*shallow*(1.-min(1.,1.6*warm))*(1.-glow*(1.-day)));
      }
      #endif
      c+=spark*shallow*shine*(1.-.85*min(1.,1.6*warm));
      c+=shallow*(1.-day)*vec3(.006,.013,.026)*(1.+1.8*wave.x);
    }
    #ifdef VISTA_LAKE
    if(day<.8) {
      // The windows of both villas and two houses across the lake.
      vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.);
      float late=1.-smoothstep(.12,.8,day);
      c+=shoreLight(p,vec2(207.,447.),507.,1.15*late,wave)+shoreLight(p,vec2(411.,468.),505.,.95*late,wave)
        +shoreLight(p,vec2(932.,468.),482.,.62*late,wave)+shoreLight(p,vec2(1362.,453.),482.,.55*late,wave);
    }
    #endif
    vec3 bank=t.y>.42 && sky<1. ? (1.-sky)*
      valley(t,slopePixel*(cameraPosition.z-windowZ)/15.6) : vec3(0.);
    // Kilometres of clear air. By day it cools the slopes and lifts their
    // darkest woods, more the further they are, and stops at the outline of
    // the roofs: the village keeps its blacks. At night there is no such light.
    float clearAir=day*(1.-weather.x);
    c*=1.+bank.z*clearAir*(1.-.6*dusk)*vec3(-.040,-.004,.034);
    float mist=bank.x+(1.-bank.x)*clearAir*(.045*bank.y+.040*bank.z);
    if(mist>.002) {
      vec3 vapour=mix(vec3(.078,.120,.188)*(1.-.62*weather.x),vec3(.57,.62,.68),day);
      vapour=mix(vapour,(gold*.27+vec3(.17,.15,.21))*(.30+.70*day),dusk*.78);
      c=mix(c,vapour,mist);
    }
    if(weather.x>.001){
      vec3 haze=mix(vec3(.024,.04,.067),vec3(.35,.41,.49),day);
      c*=1.-weather.x*mix(.26,.11,winter);
      c=mix(c,haze,weather.x*(.04+(.28+.17*winter)*smoothstep(.34,.96,t.y)));
    }
    #ifdef VISTA_WINTER
    if(weather.z>=0.) {
      float flakes=.73*snowfall(slope,.67,.59,.71,.014,slopePixel)
                  +.53*snowfall(slope,3.9,.81,.49,.016,slopePixel);
      if(!economy) flakes+=.35*snowfall(slope,8.2,1.04,.39,.016,slopePixel);
      if(weather.x>.001) {
        flakes+=weather.x*.73*snowfall(slope,1.8,.97,.34,.018,slopePixel);
        if(!economy) flakes+=weather.x*.51*snowfall(slope,5.3,1.24,.26,.02,slopePixel);
      }
      c=mix(c,vec3(.94,.92,.86)*(.42+.61*day),min(flakes,.85));
    }
    #else
    {
      float track=fract(.012*time+.135)*1.65-.32;
      vec2 p=(t-vec2(track,.684+.041*sin(time*.23)))*vec2(213.,108.);
      if(abs(p.x)<12. && abs(p.y)<10.) {
        float phase=8.6*time;
        float birds=swift(p,phase)+swift((p+vec2(5.,2.3))*.85,phase+.9)
          +swift((p+vec2(9.,-.88))*.96,phase+2.);
        c*=1.-.72*day*(1.-weather.x)*min(birds,1.);
      }
    }
    #endif
    if(t.y>.57 || paneY>5.76) {
      // Keep some painted cloud colour by day, reveal the moving star
      // field after dusk. Match the same sky as the glazed roof.
      float veil=sky*(1.-.44*day*(1.-.74*dusk)*(1.-weather.x));
      veil=max(veil,smoothstep(5.76,6.6,paneY));
      if(veil>.001) c=mix(c,skyLight(dir,skyPixel),veil);
    }
    #ifndef VISTA_LAKE
      // The wind bends smoke and carries leaves past the glass.
      float plume=smoke(t-vec2(.612,.686),1.7);
      #ifndef VISTA_SPRING
        plume+=.72*smoke(t-vec2(.371,.611),4.1);
      #endif
      float density=mix(mix(.42,.26,spring),.24*(1.-.52*weather.x),winter);
      c=mix(c,vec3(.68,.68,.64)*(.08+.92*day),plume*density);
    #endif
    #ifdef VISTA_AUTUMN
      c=drift(c,slope,slopePixel);
    #endif
    #ifndef VISTA_WINTER
    if(weather.x>.001) {
      float drops=shower(slope,1.24,slopePixel,.415,3.35);
      if(!economy) drops+=.62*shower(slope,4.1,slopePixel,.32,3.85);
      c=mix(c,vec3(.78,.87,.96)*(.22+.78*day),min(.57,drops*.74*weather.x));
    }
    #endif
    return c;
  }

  // The landscape, then what the glass in front of it adds: rain and rime on
  // the panes, and the lit hall reflected in them after dark.
  vec3 outdoors(vec3 dir,vec3 rx,vec3 ry) {
    float skyPixel=max(length(rx),length(ry));
    float reach=(cameraPosition.z-windowZ)/max(.00001,-dir.z);
    float paneY=cameraPosition.y+dir.y*reach;
    if(dir.z>=0. || paneY>6.65) return settle(skyLight(dir,skyPixel))*dim;
    // The panes hang between the bars, a little in front of the opening.
    vec2 at=cameraPosition.xy+dir.xy*max(0.,cameraPosition.z-windowZ-.065)/max(.00001,-dir.z);
    float metres=skyPixel*reach/max(.2,-dir.z);
    vec4 film=vec4(0.);
    #ifndef VISTA_WINTER
      if(weather.x>.001) film=rainfilm(at,metres);
    #endif
    vec3 c=settle(landscape(dir,rx,ry,skyPixel,paneY,film))*dim;
    c+=film.z*(c*.8+vec3(.052,.066,.082)*(.10+.90*day)*dim);
    bool lit=interior>.004;
    float frost=0.;
    #ifdef VISTA_WINTER
      Glazing g=glazing(at);
      frost=rime(g,metres);
      if(frost>.002) {
        // Silver by day. At night it only catches the lamps of the hall.
        vec3 ice=mix(vec3(.030,.043,.066),vec3(.66,.74,.83),day)*dim+vec3(.120,.073,.036)*interior;
        ice=mix(ice,ice*vec3(1.16,.96,.90),dusk);
        c=mix(c,ice,.46*frost);
      }
    #endif
    if(lit) {
      #ifndef VISTA_WINTER
        Glazing g=glazing(at);
      #endif
      float fresnel=.035+.34*pow(1.-abs(dir.z),4.);
      float mirror=fresnel*(1.-.75*frost);
      c=mix(c,c*(1.-mirror)+mirror*hallInGlass(dir,g,skyPixel),interior);
    }
    return max(c,vec3(0.));
  }
`;

const throughGlass = `
  varying vec3 ray;
  void main(){
    vec4 point=modelMatrix*vec4(position,1.);
    ray=point.xyz-cameraPosition;
    gl_Position=projectionMatrix*viewMatrix*point;
  }`;

export function windowView(scene, z, vista, back, top, rise, bays, renderer) {
  const loader = new T.TextureLoader();
  const map = loader.load(vista);
  map.colorSpace = T.SRGBColorSpace;
  const query = new URLSearchParams(location.search), preview = query.get('weather');
  // The clouds by day are brighter than white and by night close to black.
  // Eight bits would clip the one and band the other.
  const live = Boolean(renderer) && !['EXT_color_buffer_float','EXT_color_buffer_half_float'].some(name=>renderer.extensions.has(name));
  const skyTarget = live ? null : new T.WebGLRenderTarget(768,768,{type:T.HalfFloatType,depthBuffer:false});
  // The panes are defined before the code that looks through them.
  const outdoors = 'varying vec3 ray;\n' + season + sky + casements(bays) + weather;
  let shown = seasonOf(vista), lastWeather = 0;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const uniforms = {
    clouds:{value:cloudField()}, vista:{value:map}, ridges:{value:ridgelines()},
    hallGlass:{value:reflectedHall(z)}, skyMap:{value:skyTarget?.texture ?? null}, skyDrift:{value:new T.Vector2()},
    economy:{value:false},
    weather:{value:new T.Vector4(0,0,0,0)},
    winter:{value:Number(shown === 'winter')}, climate:{value:climateOf(shown)}, dawn:{value:0}, windowZ:{value:z},
    // Where the light comes from and how high the sun is (aim and lighting in loggia.js).
    sunDir:{value:new T.Vector3(.45,.53,-.72).normalize()}, sunElev:{value:25},
    day:{value:1}, dim:{value:1}, dusk:{value:0}, seconds:{value:0},
    // The hall in the glass (loggia.js sets the first, room.js the second).
    interior:{value:0}, deskLamp:{value:new T.Vector4()}, wet:{value:0},
    cottages:{value:cottageLights()}, hearth:{value:new T.Vector3(1,1,1)},
    // ?grade=0 leaves the outdoors as painted, like the tone of the room.
    grade:{value:Number(query.get('grade') !== '0')},
    mask:{value:false}
  };
  // Two kinds of glass. Through the south wall one sees the painting, in one
  // season. Over the vault, in both lunettes and in the high rear windows there
  // is only sky: a ray from inside the hall meets none of the landscape there,
  // so they carry none of its code.
  const defines = name => ({['VISTA_'+name.toUpperCase()]:'', ...(live && {SKY_LIVE:''})});
  const southGlass = name => new T.ShaderMaterial({
    uniforms, defines:defines(name), side:T.DoubleSide, toneMapped:false,
    vertexShader:throughGlass,
    fragmentShader:outdoors+`
      uniform bool mask;
      void main(){
        vec3 dir=normalize(ray),rx=dFdx(dir),ry=dFdy(dir);
        if(mask){gl_FragColor=vec4(0.);return;}
        gl_FragColor=vec4(outdoors(dir,rx,ry),1.);
        #include <colorspace_fragment>
      }`
  });
  const mat = southGlass(shown);
  const skyGlass = new T.ShaderMaterial({
    uniforms, defines:live ? {SKY_LIVE:''} : {}, side:T.DoubleSide, toneMapped:false,
    vertexShader:throughGlass,
    fragmentShader:'varying vec3 ray;\n'+sky+`
      uniform bool mask;
      void main(){
        vec3 dir=normalize(ray),rx=dFdx(dir),ry=dFdy(dir);
        if(mask){gl_FragColor=vec4(0.);return;}
        gl_FragColor=vec4(settle(skyLight(dir,max(length(rx),length(ry))))*dim,1.);
        #include <colorspace_fragment>
      }`
  });
  const glass = new T.Mesh(new T.PlaneGeometry(14,top+.04),mat);
  glass.position.set(0,top/2,z-.12);
  scene.add(glass);

  // The map of the sky (see cloudSky): the disc of directions above the
  // horizon, seen from below, south towards the bottom edge.
  const skyPass = live ? null : new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms, toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:`
      varying vec2 at;
      void main(){
        at=position.xy;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:'varying vec2 at;\n'+celestial+cloudSky+`
      void main(){
        float s=dot(at,at), texel=max(abs(dFdx(at.x)),abs(dFdy(at.y)));
        // Nothing ever looks into the corners, below the horizon.
        if(s>1.06){gl_FragColor=vec4(0.);return;}
        gl_FragColor=cloudSky(at,2.*texel/(1.+s));
      }`
  }));
  if (skyPass) skyPass.frustumCulled=false;
  const painted = {light:[], wind:0, at:0};
  // Between two paintings the whole map slides with the wind, so only the slow
  // turning over of the clouds waits for the next one, and half a second of it
  // is less than a pixel. Any change of light repaints the map at once.
  // Out of sight only the convex mirror may still ask for the sky.
  function paintSky(renderer,camera,seen=true,small=false) {
    if (live) return;
    const u = uniforms, w = u.weather.value, now = u.seconds.value, wind = now+1.6*w.w;
    const width = small ? 512 : 768, height = small ? 256 : 768;
    const light = [u.day.value,u.dusk.value,u.dawn.value,w.x,u.winter.value,...u.climate.value,...u.sunDir.value];
    const turned = light.some((v,i)=>!(Math.abs(v-painted.light[i])<=.008));
    if (turned || skyTarget.width!==width || wind!==painted.wind && Math.abs(now-painted.at)>=(seen ? .45 : 2)) {
      skyTarget.setSize(width,height);
      const target = renderer.getRenderTarget();
      renderer.setRenderTarget(skyTarget);
      renderer.render(skyPass,camera);
      renderer.setRenderTarget(target);
      Object.assign(painted,{light,wind,at:now});
    }
    u.skyDrift.value.set(...DECK.wind).multiplyScalar((wind-painted.wind)/(2*DECK.height*DECK.scale));
  }

  // Cache the opaque interior in a single colour buffer when seated. Alpha
  // records the exact opening, including antialiased edges and obstructions.
  // No depth buffer, CPU readback or extra textures per frame.
  const still = {value:null}, toWorld = {value:new T.Matrix4()};
  const stillGlass = name => new T.ShaderMaterial({
    uniforms:{...uniforms,still,toWorld}, defines:defines(name), toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:`
      uniform mat4 toWorld;
      varying vec3 ray;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        ray=(toWorld*gl_Position).xyz;
      }`,
    fragmentShader:outdoors+`
      uniform sampler2D still;
      void main(){
        vec3 dir=normalize(ray),rx=dFdx(dir),ry=dFdy(dir);
        ivec2 px=ivec2(gl_FragCoord.xy), q=(px/2)*2;
        vec4 room=texelFetch(still,px,0);
        // Only skip outdoors() when the entire 2x2 hardware fragment quad is opaque.
        // Divergent per-pixel skipping across thin window bars triggers a Mesa AGX
        // quad-lane texture bug that flickers spoke rims even with a stationary camera.
        if(room.a>=.999
          && texelFetch(still,q,0).a>=.999
          && texelFetch(still,q+ivec2(1,0),0).a>=.999
          && texelFetch(still,q+ivec2(0,1),0).a>=.999
          && texelFetch(still,q+ivec2(1,1),0).a>=.999){
          gl_FragColor=room;
          return;
        }
        gl_FragColor=vec4(outdoors(dir,rx,ry),1.);
        #include <colorspace_fragment>
        gl_FragColor=room.a>=.999 ? room : vec4(room.rgb+gl_FragColor.rgb*(1.-room.a),1.);
      }`
  });
  const composite = new T.Mesh(new T.PlaneGeometry(2,2),stillGlass(shown));
  composite.frustumCulled=false;
  const size = new T.Vector2(), clip = new T.Matrix4(), frustum = new T.Frustum();
  const apertures = [
    new T.Box3(new T.Vector3(-7,0,z-.13), new T.Vector3(7,top+rise,z)),
    new T.Box3(new T.Vector3(-7,4.4,back-.16), new T.Vector3(7,top+rise,back)),
    new T.Box3(new T.Vector3(-4,top+rise*.85,z), new T.Vector3(4,top+rise,back))
  ];
  let cached=false, last=0, request=0, interval=49, weak=false, view=null;
  // Integrate wind velocity once per frame. Multiplying elapsed time by
  // a changing speed would teleport particles each time the wind turns.
  function tickWeather(now) {
    const t = motion.matches ? 0 : now*.001;
    const w = uniforms.weather.value;
    weatherAt(t,shown,preview,w);
    if (motion.matches) w.w = 0;
    else w.w += w.y * Math.min(.25, Math.max(0,t-lastWeather));
    // The air stays damp for a couple of minutes after rain or a blizzard.
    const wet = uniforms.wet;
    wet.value = Math.max(w.x, wet.value * Math.exp(-Math.max(0,t-lastWeather)/75));
    lastWeather = t;
    uniforms.seconds.value=t;
    // Three fires across the river, each breathing by itself within 4 %.
    if (!motion.matches) uniforms.hearth.value.set(...[[.83,2.17,4.9],[.67,1.73,5.7],[1.01,2.63,4.3]].map(([a,b,c],i)=>
      1+.04*(.52*Math.sin(a*t+2*i)+.31*Math.sin(b*t+i)+.17*Math.sin(c*t))));
  }
  // True when a new picture was drawn: the room then adds its drifting dust.
  function animate(renderer,camera,now) {
    if (!cached || motion.matches || now-last<interval) return false;
    tickWeather(now);
    paintSky(renderer,camera,true,weak);
    renderer.render(composite,camera);
    last=now;
    return true;
  }
  // `dusty` — motes will be drawn over the stored room, so store it even when
  // no window is in view. True when this frame is about to be stored.
  function prepare(renderer,camera,idle,level,now,fine,strong=false,dusty=false) {
    const economy = level === 2;
    uniforms.economy.value = economy;
    cached=false;
    view = {renderer,camera};
    tickWeather(now);
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip);
    const seen = apertures.some(box=>frustum.intersectsBox(box));
    // The room and its cached copy both read this one map, painted before them.
    weak = level > 0;
    paintSky(renderer,camera,seen,weak);
    // Rain and driven snow travel too far between ordinary idle frames.
    // Only the cached view of the outdoors gets a higher cadence.
    const storm = uniforms.weather.value.x > .08;
    // A strong desktop in Auto also draws ordinary snowfall at 30 fps.
    // Slower machines keep the cadence they had.
    const falling = storm || uniforms.winter.value > .5 && uniforms.weather.value.z >= 0;
    interval = fine ? (storm ? 32 : 49) : strong ? (falling ? 33 : 49)
      : economy ? 160 : level === 1 ? 115 : storm ? 65 : 82;
    uniforms.mask.value=false;
    // Release obsolete framebuffers even while the camera is moving.
    renderer.getDrawingBufferSize(size);
    if (still.value && (motion.matches || still.value.image.width!==size.x || still.value.image.height!==size.y)) {
      still.value.dispose();
      still.value=null;
    }
    if (motion.matches || !idle) return false;
    if (!dusty && !seen) return false;
    // On low power keep the idle composite below 8 MiB.
    if (size.x*size.y>(economy?2097152:8500000) || size.x<1 || size.y<1) {
      still.value?.dispose(); still.value=null;
      return false;
    }
    if (!still.value) still.value=new T.FramebufferTexture(size.x,size.y);
    uniforms.mask.value=true;
    return true;
  }
  function capture(renderer,camera) {
    if (!uniforms.mask.value) return false;
    uniforms.mask.value=false;
    renderer.copyFramebufferToTexture(still.value);
    toWorld.value.copy(camera.matrixWorld).setPosition(0,0,0).multiply(camera.projectionMatrixInverse);
    cached=true;
    last=lastWeather*1000;
    renderer.render(composite,camera);
    return true;
  }
  // A season is compiled when it is first chosen and stays compiled. These
  // stand-ins build its programs away from the frame loop; the materials in
  // the hall then find them ready, so the change doesn't stall the picture.
  const built = new Map();
  async function build(name) {
    if (!view || name===shown || built.has(name)) return;
    const {renderer,camera} = view, pane = new T.Mesh(glass.geometry,southGlass(name)), sheet = new T.Mesh(composite.geometry,stillGlass(name));
    built.set(name,[pane,sheet]);
    try { await Promise.all([renderer.compileAsync(pane,camera,scene),renderer.compileAsync(sheet,camera)]); }
    catch (error) { console.warn(error); } // then the first frame compiles it
  }
  // Keep only the selected panorama after a change.
  async function setVista(url) {
    const current = ++request, name = seasonOf(url);
    const [next] = await Promise.all([loader.loadAsync(url),build(name)]);
    if (current !== request) { next.dispose(); return false; }
    next.colorSpace = T.SRGBColorSpace;
    uniforms.vista.value.dispose();
    uniforms.vista.value = next;
    if (name !== shown) {
      shown = name;
      uniforms.winter.value = Number(name === 'winter');
      uniforms.climate.value.copy(climateOf(name));
      for (const m of [mat,composite.material]) { m.defines = defines(name); m.needsUpdate = true; }
    }
    return true;
  }
  return { uniforms, glass:mat, skyGlass, setVista, prepare, capture, animate, paintSky };
}
