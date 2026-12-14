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
// One small two-channel lookup keeps the moving sky behind the mountains.
function ridgelines() {
  const n=512, pixels=new Uint8Array(n*2);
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
  [lake,mountains].forEach((points,channel)=>{
    let j=1;
    for(let i=0;i<n;i++){
      const x=(i+.5)*1774/n;
      while(x>points[j][0])j++;
      const [a,lo]=points[j-1], [b,hi]=points[j];
      pixels[2*i+channel]=Math.round((lo+(hi-lo)*(x-a)/(b-a))*.5);
    }
  });
  const map=new T.DataTexture(pixels,n,1,T.RGFormat);
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// The room and the idle composite use exactly the same world-space rays.
// The horizontal and vertical field approach the limits of the panorama
// smoothly. Even a grazing ray stays inside the source image.
const weather = `
  uniform sampler2D vista, clouds, ridges;
  uniform bool economy;
  uniform vec4 weather; // storm, instantaneous gust, flake size, integrated drift
  uniform float day, dim, dusk, dawn, winter, alpine, spring, seconds, windowZ;
  varying vec3 ray;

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
    return .5+base+shift*margin*inversesqrt(margin*margin+shift*shift);
  }

  vec2 hash(vec2 p) {
    vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q+=dot(q,q.yzx+33.33);
    return fract((q.xx+q.yz)*q.zy);
  }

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
    if(winter>.5) {
      // Two snow-laden sprays below the skyline. Follow the diagonal
      // of the last one down to the river, stopping before the rocks.
      float middle=1.-smoothstep(145.,201.,p.x);
      middle*=1.-smoothstep(63.,112.,abs(p.y-.36*p.x-442.));
      float lower=1.-smoothstep(39.,68.,abs(p.y-.36*p.x-587.));
      lower*=1.-smoothstep(309.,353.,p.x);
      flex=max(flex,.61*smoothstep(16.,183.,p.x)*max(middle,lower));
    }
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

  // A distant group of swifts follows the air above the lake.
  float swift(vec2 v,float phase) {
    float x=abs(v.x);
    float lift=.54*sin(phase+1.25*sin(phase*.28));
    float wing=v.y - x*(lift+.9-.81*x);
    return (1.-smoothstep(.015,.15,abs(wing))) * (1.-smoothstep(.63,1.,x));
  }

  // Stereographic coordinates keep cloud shapes continuous where the curved
  // roof meets both end windows, even when looking straight up.
  vec3 skyLight(vec3 dir,float skyPixel){
    float h=clamp(dir.y,0.,1.);
    vec2 coord=dir.xz/(1.+h);
    vec2 wind=vec2(-.0058,.00074)*(seconds+1.6*weather.w);
    vec2 p=coord*vec2(.94,1.22)+vec2(.25,.59);
    float level=log2(max(.01,512.*skyPixel*1.1/(1.+h)));
    vec2 cloud=textureLod(clouds,p+wind,level).rg;
    vec2 detail=textureLod(clouds,p*3.4+wind*2.56,level+1.766).rg;
    float mass=cloud.x*.78+detail.x*.22;
    float cover=smoothstep(.37-.055*winter-.27*weather.x,.64-.20*weather.x,mass);
    cover=mix(cover,1.,weather.x*.8);
    float scatter=.48*cloud.y+.24*detail.y+.28*(1.-mass);
    float horizon=pow(1.-h,2.);
    vec3 blue=mix(vec3(.13,.35,.59),vec3(.85,.79,.65),horizon);
    vec3 air=mix(blue,vec3(.62,.65,.69),winter*.45);
    vec3 vapor=mix(vec3(.33,.44,.53),vec3(1.1,1.03,.89),scatter);
    // Low sun lights the undersides of the clouds. The gallery faces
    // south, so the warmest part moves from the left to the right.
    float facing=clamp(.48+dir.x*(.98-1.96*dawn),0.,1.);
    vec3 ember=mix(vec3(1.38,.39,.105),vec3(1.12,.56,.46),dawn);
    vec3 lilac=mix(vec3(.165,.11,.285),vec3(.19,.24,.45),dawn);
    vec3 band=mix(lilac,ember,horizon*(.42+.58*facing));
    // Light between cloud layers just above the ridgeline.
    float height=h-.24;
    vec3 rim=ember*exp2(-96.*height*height)*facing*facing;
    band+=rim;
    air=mix(air,band,dusk);
    vapor=mix(vapor,mix(lilac*.48,ember,scatter*(.52+.48*facing)) + rim*scatter*.76,dusk);
    vec3 light=mix(air,vapor,cover);
    light=mix(light,vec3(.31,.36,.44)*(.30+.74*scatter),weather.x*.84);
    vec3 night=mix(vec3(.003,.009,.029),vec3(.044,.072,.125),horizon);
    if(day<.78){
      // Stereographic projection is conformal. Keep stars fixed on the
      // celestial sphere and integrate their light over a pixel footprint.
      vec2 grid=coord*103.;
      vec2 id=floor(grid);
      vec2 f=fract(grid)-.5-(hash(id+31.7)-.5)*.68;
      vec2 mag=hash(id-17.41);
      float power=pow(mag.y,5.);
      float radius=(.042+.061*power)/(1.+h);
      float pixel=min(.115,skyPixel*103./(1.+h));
      float variance=radius*radius+.32*pixel*pixel;
      float d2=dot(f,f);
      float core=exp2(-d2/variance)*radius*radius/variance;
      float halo=exp2(-d2/.011)*.038*power;
      vec3 tint=mix(vec3(.65,.78,1.),vec3(1.,.82,.57),smoothstep(.93,1.,mag.x));
      night+=tint*(core*(.24+1.52*power)+halo)*step(.848,mag.x)*smoothstep(.09,.34,h);

      vec3 luna=normalize(vec3(.213,.77,-.71));
      vec3 delta=(dir-luna)/.0185;
      float r=length(delta);
      float edge=clamp(skyPixel/.0185,.01,.21);
      float disk=1.-smoothstep(1.-edge,1.+edge,r);
      float relief=textureLod(clouds,delta.xy*.142+vec2(.14,.65),0.).r;
      float hue=.69+.25*relief-.14*min(1.,r*r)+.10*delta.x;
      night=mix(night,vec3(.96,.96,1.)*hue,disk);
      float silver=.11*exp(-r*.37)+.038*exp(-r*.082);
      night+=vec3(.54,.73,1.)*silver;
      // The same drifting vapour passes in front of the moon and stars.
      night=mix(night,vec3(.067,.092,.155)*scatter+silver*vec3(.75,.85,1.),cover*.94);
    }
    return mix(night*(1.-.48*weather.x),light,smoothstep(0.,.78,day));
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
  vec3 outdoors(vec3 dir,vec3 rx,vec3 ry) {
    float skyPixel=max(length(rx),length(ry));
    float paneY=cameraPosition.y+dir.y*(cameraPosition.z-windowZ)/max(.00001,-dir.z);
    if(dir.z>=0. || paneY>6.65) return skyLight(dir,skyPixel)*dim;
    vec2 slope=ray.xy/max(.001,-ray.z);
    vec2 t=panorama(slope);
    float time=seconds;
    // Follow the sloping banks in the panoramas. Leave the
    // boathouse, sail and foreground trees outside the displacement.
    float riverBank=.284-.266*t.x+.073*t.x*t.x;
    float river=smoothstep(.108,.16,t.x)*(1.-smoothstep(.9,.97,t.x));
    river*=1.-smoothstep(riverBank-.026,riverBank,t.y);
    // The stones on the near bank jut into the water below the first
    // reflection. Leave a margin for the upstream texture samples too.
    river*=smoothstep(.385,.42,t.x+t.y);
    river*=smoothstep(.046,.074,t.y+.75*max(0.,t.x-.403));
    float lake=smoothstep(.068,.12,t.x)*(1.-smoothstep(.854,.912,t.x));
    float shore=.411+.042*smoothstep(.268,.338,t.x);
    lake*=1.-smoothstep(shore-.023,shore,t.y);
    lake*=smoothstep(.04,.105,t.y+min(t.x-.12,.847-t.x));
    lake*=smoothstep(.017,.036,length((t-vec2(.688,.426))*vec2(1.75,1.)));
    // The three seasons share the same river and opposite bank.
    float bankY=mix(shore,riverBank,alpine);
    vec2 uv=t;
    float pool=0.;
    if(alpine>.5 && t.x<.30 && t.y<.42) {
      vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.)-vec2(74.,545.);
      vec2 bend=bendWater(p);
      pool=bend.x;
      river=mix(bend.y,river,smoothstep(340.,445.,p.x));
      if(winter<.5 && p.x<270. && p.y>0.)
        uv+=shrub(p)*smoothstep(0.,36.,p.y)*(1.-max(river,pool));
    }
    float water=mix(lake,max(river,.84*pool),alpine);
    if(alpine>.5 && t.x<.235 && t.y>mix(.48,.10,winter)) uv=boughs(t);
    if((spring+winter)>.5 && t.x>.165 && t.x<.83 && t.y>.30 && t.y<.68) uv=trees(uv);
    float glint=0.;
    float flow=0.;
    vec3 tex=vec3(0.);
    // Use the footprint of the undisturbed panorama for mip selection.
    vec2 sx=(rx.xy+rx.z*slope)/max(.001,-dir.z);
    vec2 sy=(ry.xy+ry.z*slope)/max(.001,-dir.z);
    float slopePixel=abs(sx.y)+abs(sy.y);
    vec2 dx=(sx*(cameraPosition.z-windowZ)+rx.xy*3.)/vec2(15.6,7.8);
    vec2 dy=(sy*(cameraPosition.z-windowZ)+ry.xy*3.)/vec2(15.6,7.8);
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
      if(weather.x>.001 && winter<.5) {
        // Each shower impact spreads into a small foreshortened ring.
        vec2 rainCell=t*vec2(47.,122.);
        vec2 seed=hash(floor(rainCell));
        float age=fract(1.8*time+seed.x*17.);
        vec2 hit=fract(rainCell)-.5-(seed-.5)*.42;
        float ring=abs(length(hit)-.24*age);
        glint+=.24*weather.x*water*(1.-smoothstep(.01,.075,ring))*(1.-age);
      }
    }
    if(flow<1.) tex=mix(textureGrad(vista,uv,dx,dy).rgb,tex,flow);
    if(spring>.5) {
      vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.)-vec2(976.,431.);
      if(p.x>0. && p.x<46. && p.y>6. && p.y<52.) tex=curtain(tex,p,dx,dy);
    }
    float lum=dot(tex,vec3(.21,.72,.07));
    // Let the dark water retain the original colour of the shore.
    vec3 night=vec3(.003,.008,.019)+lum*vec3(.088,.165,.27)+tex*vec3(.022,.054,.081);
    float glow=smoothstep(.32,.60,tex.r)*smoothstep(.19,.5,tex.r-tex.b)*(1.-smoothstep(.46,.62,t.y));
    if(day<1. && alpine>.5 && t.y>.27 && t.y<.565) {
      // The plaster is the same ochre as the lamplight. Only the panes
      // behind the shutters should stay bright after sundown.
      vec2 p=vec2(t.x,1.-t.y)*vec2(1774.,887.);
      vec2 centre=p.x<870. ? vec2(837.,466.) :
        p.x<1040. ? vec2(899.,534.) :
        p.x<1350. ? vec2(1158.,515.) :
        vec2(1595.,p.y<490. ? 445. : 536.);
      vec2 d=abs(p-centre)/vec2(10.,16.);
      float pane=1.-smoothstep(.75,1.15,max(d.x,d.y));
      glow=pane*smoothstep(.09,.41,tex.r-tex.b);
      night+=vec3(.063,.025,.006)*exp2(-.48*dot(d,d));
    }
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
    if(weather.x>.001){
      vec3 haze=mix(vec3(.024,.04,.067),vec3(.35,.41,.49),day);
      c*=1.-weather.x*mix(.26,.11,winter);
      c=mix(c,haze,weather.x*(.04+(.28+.17*winter)*smoothstep(.34,.96,t.y)));
    }
    if(winter>.5 && weather.z>=0.) {
      float flakes=.73*snowfall(slope,.67,.59,.71,.014,slopePixel)
                  +.53*snowfall(slope,3.9,.81,.49,.016,slopePixel);
      if(!economy) flakes+=.35*snowfall(slope,8.2,1.04,.39,.016,slopePixel);
      if(weather.x>.001) {
        flakes+=weather.x*.73*snowfall(slope,1.8,.97,.34,.018,slopePixel);
        if(!economy) flakes+=weather.x*.51*snowfall(slope,5.3,1.24,.26,.02,slopePixel);
      }
      c=mix(c,vec3(.94,.92,.86)*(.42+.61*day),min(flakes,.85));
    } else if(winter<.5) {
      float track=fract(.012*time+.135)*1.65-.32;
      vec2 p=(t-vec2(track,.684+.041*sin(time*.23)))*vec2(213.,108.);
      if(abs(p.x)<12. && abs(p.y)<10.) {
        float phase=8.6*time;
        float birds=swift(p,phase)+swift((p+vec2(5.,2.3))*.85,phase+.9)
          +swift((p+vec2(9.,-.88))*.96,phase+2.);
        c*=1.-.72*day*(1.-weather.x)*min(birds,1.);
      }
    }
    if(t.y>.57 || paneY>5.76) {
      vec2 heights=textureLod(ridges,vec2(t.x,.5),0.).rg;
      float above=t.y-1.+mix(heights.r,heights.g,alpine)*(510./887.);
      float sky=smoothstep(-.007,.026,above);
      // Retain the near silhouettes even where branches cross the skyline.
      float edges=1.-smoothstep(.175,.218,t.x)+smoothstep(.89,.92,t.x);
      sky*=mix(1.,smoothstep(.032,.155,lum),edges);
      float spire=1.-smoothstep(.002,.005,abs(t.x-.8485));
      sky*=1.-alpine*spire*(1.-smoothstep(.925,.96,t.y));
      // Keep some painted cloud colour by day, reveal the moving star
      // field after dusk. Match the same sky as the glazed roof.
      float veil=sky*(1.-.44*day*(1.-.74*dusk)*(1.-weather.x));
      veil=max(veil,smoothstep(5.76,6.6,paneY));
      if(veil>.001) c=mix(c,skyLight(dir,skyPixel),veil);
    }
    if(alpine>.5) {
      // The wind bends smoke and carries leaves past the glass.
      float plume=smoke(t-vec2(.612,.686),1.7);
      if(spring<.5) plume+=.72*smoke(t-vec2(.371,.611),4.1);
      float density=mix(.42,.26,spring);
      if(winter>.5) density=.24*(1.-.52*weather.x);
      c=mix(c,vec3(.68,.68,.64)*(.08+.92*day),plume*density);
      if(spring<.5 && winter<.5) c=drift(c,slope,slopePixel);
    }
    if(winter<.5 && weather.x>.001) {
      float drops=shower(slope,1.24,slopePixel,.415,3.35);
      if(!economy) drops+=.62*shower(slope,4.1,slopePixel,.32,3.85);
      c=mix(c,vec3(.78,.87,.96)*(.22+.78*day),min(.57,drops*.74*weather.x));
    }
    return c*dim;
  }
`;

export function windowView(scene, z, vista, back, top, rise) {
  const loader = new T.TextureLoader();
  const map = loader.load(vista);
  map.colorSpace = T.SRGBColorSpace;
  const preview = new URLSearchParams(location.search).get('weather');
  let season, lastWeather = 0;
  function landscape(url) {
    season = url.split('/').pop().split('.')[0];
    uniforms.winter.value = Number(season === 'winter');
    uniforms.alpine.value = Number(season !== 'lake');
    uniforms.spring.value = Number(season === 'spring');
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const uniforms = {
    clouds:{value:cloudField()}, vista:{value:map}, ridges:{value:ridgelines()},
    economy:{value:false},
    weather:{value:new T.Vector4(0,0,0,0)},
    winter:{value:0}, alpine:{value:0}, spring:{value:0}, dawn:{value:0}, windowZ:{value:z},
    day:{value:1}, dim:{value:1}, dusk:{value:0}, seconds:{value:0},
    mask:{value:false}
  };
  landscape(vista);
  const mat = new T.ShaderMaterial({
    uniforms, side:T.DoubleSide, toneMapped:false,
    vertexShader:`
      varying vec3 ray;
      void main(){
        vec4 point=modelMatrix*vec4(position,1.);
        ray=point.xyz-cameraPosition;
        gl_Position=projectionMatrix*viewMatrix*point;
      }`,
    fragmentShader:weather+`
      uniform bool mask;
      void main(){
        vec3 dir=normalize(ray),rx=dFdx(dir),ry=dFdy(dir);
        if(mask){gl_FragColor=vec4(0.);return;}
        gl_FragColor=vec4(outdoors(dir,rx,ry),1.);
        #include <colorspace_fragment>
      }`
  });
  const glass = new T.Mesh(new T.PlaneGeometry(14,top+.04),mat);
  glass.position.set(0,top/2,z-.12);
  scene.add(glass);

  // Cache the opaque interior in a single colour buffer when seated. Alpha
  // records the exact opening, including antialiased edges and obstructions.
  // No depth buffer, CPU readback or extra textures per frame.
  const still = {value:null}, toWorld = {value:new T.Matrix4()};
  const composite = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{...uniforms,still,toWorld}, toneMapped:false,depthWrite:false,depthTest:false,
    vertexShader:`
      uniform mat4 toWorld;
      varying vec3 ray;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        ray=(toWorld*gl_Position).xyz;
      }`,
    fragmentShader:weather+`
      uniform sampler2D still;
      void main(){
        vec3 dir=normalize(ray),rx=dFdx(dir),ry=dFdy(dir);
        vec4 room=texelFetch(still,ivec2(gl_FragCoord.xy),0);
        if(room.a>=.999){gl_FragColor=room;return;}
        gl_FragColor=vec4(outdoors(dir,rx,ry),1.);
        #include <colorspace_fragment>
        gl_FragColor=vec4(room.rgb+gl_FragColor.rgb*(1.-room.a),1.);
      }`
  }));
  composite.frustumCulled=false;
  const size = new T.Vector2(), clip = new T.Matrix4(), frustum = new T.Frustum();
  const apertures = [
    new T.Box3(new T.Vector3(-7,0,z-.13), new T.Vector3(7,top+rise,z)),
    new T.Box3(new T.Vector3(-7,4.4,back-.16), new T.Vector3(7,top+rise,back)),
    new T.Box3(new T.Vector3(-4,top+rise-.55,z), new T.Vector3(4,top+rise,back))
  ];
  let cached=false, last=0, request=0, interval=49;
  // Integrate wind velocity once per frame. Multiplying elapsed time by
  // a changing speed would teleport particles each time the wind turns.
  function tickWeather(now) {
    const t = motion.matches ? 0 : now*.001;
    const w = uniforms.weather.value;
    weatherAt(t,season,preview,w);
    if (motion.matches) w.w = 0;
    else w.w += w.y * Math.min(.25, Math.max(0,t-lastWeather));
    lastWeather = t;
    uniforms.seconds.value=t;
  }
  function animate(renderer,camera,now) {
    if (!cached || motion.matches || now-last<interval) return;
    tickWeather(now);
    renderer.render(composite,camera);
    last=now;
  }
  function prepare(renderer,camera,idle,level,now,fine) {
    const economy = level === 2;
    uniforms.economy.value = economy;
    cached=false;
    tickWeather(now);
    // Rain and driven snow travel too far between ordinary idle frames.
    // Only the cached view of the outdoors gets a higher cadence.
    const storm = uniforms.weather.value.x > .08;
    interval = fine ? (storm ? 32 : 49) : economy ? 160 : level === 1 ? 115 : storm ? 65 : 82;
    uniforms.mask.value=false;
    // Release obsolete framebuffers even while the camera is moving.
    renderer.getDrawingBufferSize(size);
    if (still.value && (motion.matches || still.value.image.width!==size.x || still.value.image.height!==size.y)) {
      still.value.dispose();
      still.value=null;
    }
    if (motion.matches || !idle) return;
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip);
    if (!apertures.some(box=>frustum.intersectsBox(box))) return;
    // On low power keep the idle composite below 8 MiB.
    if (size.x*size.y>(economy?2097152:8500000) || size.x<1 || size.y<1) {
      still.value?.dispose(); still.value=null;
      return;
    }
    if (!still.value) still.value=new T.FramebufferTexture(size.x,size.y);
    uniforms.mask.value=true;
  }
  function capture(renderer,camera) {
    if (!uniforms.mask.value) return;
    uniforms.mask.value=false;
    renderer.copyFramebufferToTexture(still.value);
    toWorld.value.copy(camera.matrixWorld).setPosition(0,0,0).multiply(camera.projectionMatrixInverse);
    cached=true;
    last=lastWeather*1000;
    renderer.render(composite,camera);
  }
  // Keep only the selected panorama after a change.
  async function setVista(url) {
    const current = ++request;
    const next = await loader.loadAsync(url);
    if (current !== request) { next.dispose(); return false; }
    next.colorSpace = T.SRGBColorSpace;
    uniforms.vista.value.dispose();
    uniforms.vista.value = next;
    landscape(url);
    return true;
  }
  return { uniforms, glass:mat, setVista, prepare, capture, animate };
}
