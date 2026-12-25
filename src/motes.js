import * as T from 'three';
import { sunAt, lightDirection, MOON } from './sun.js';

// Things that can stand between the eye and a mote, as boxes. Each matrix
// takes the world into the box, where it spans -1 to 1. At rest the motes are
// drawn over a stored picture of the room, without its depth, and this test
// alone keeps them behind the typewriter. It also applies in ordinary frames,
// so nothing appears or vanishes when the room comes to rest.
const BLOCKS = 14;
// An unused box: every point of the world lands far outside it.
const NOWHERE = new T.Matrix4().set(0,0,0,9, 0,0,0,9, 0,0,0,9, 0,0,0,1);
const occlusion = `
  uniform mat4 blocks[${BLOCKS}];
  bool hidden(vec3 p) {
    for(int i=0;i<${BLOCKS};i++) {
      vec3 a=(blocks[i]*vec4(cameraPosition,1.)).xyz;
      vec3 v=(blocks[i]*vec4(p,1.)).xyz-a;
      vec3 k=1./(v+vec3(1e-7));
      vec3 u=(-1.-a)*k, w=(1.-a)*k;
      vec3 lo=min(u,w), hi=max(u,w);
      float enter=max(max(lo.x,lo.y),lo.z), leave=min(min(hi.x,hi.y),hi.z);
      if(leave>max(enter,0.) && enter<1.) return true;
    }
    return false;
  }`;

// How many motes hang in the hall, and how many of them the moon picks out.
// A little under half of them are in a beam at any one time.
const MOTES = 480, MOONLIT = 270;
// Places for them (at) and what makes each its own (trait).
export function strewMotes({ beams, front, walls }, random, count = MOTES) {
  const at = [], trait = [], S = new T.Vector3(), day = new Date(2026, 0, 1);
  while (at.length < 3*count) {
    let low = 1;
    if (random() < .14) S.copy(MOON);
    else {
      const s = sunAt(new Date(day.getTime()+864e5*Math.floor(365*random())+36e5*(4+17*random())));
      if (s.elev < 1) continue;
      lightDirection(s, S);
      low = .18+.82*(1-T.MathUtils.smoothstep(s.elev, 9, 32));
    }
    if (random() > low) continue;
    const pick = random(), b = beams[pick < .29 ? 0 : pick < .71 ? 1 : 2];
    const reach = Math.min((walls.side-Math.sign(-S.x)*b.x)/Math.max(1e-4, Math.abs(S.x)), (b.y-walls.floor)/S.y, (walls.rear-front)/-S.z);
    // Denser towards the axis and the windows, and none against the walls.
    const s = .7+(Math.min(12, .8*reach)-.7)*random(), a = random()*2*Math.PI, r = .88*Math.sqrt(random());
    const x = b.x+b.w*r*Math.cos(a)-S.x*s, y = b.y+b.h*r*Math.sin(a)-S.y*s;
    // Not inside the bookcases, nor down among the reading tables.
    if (s < .7 || y < walls.floor || Math.abs(x) > 6) continue;
    at.push(x, y, front-S.z*s);
    trait.push(random(), random());
  }
  return { at, trait };
}

// Two kinds of motes. Those over the desk are lit by its lamp and can be
// switched off in the menu. Those of the gallery hang in the air before the
// south windows and show in the sun that comes through them (`beams` from
// loggia.js), a few of them in moonlight, and are seen nowhere else.
export function floatingDust({ scene, station, deskTop, desk, lamp, beams }) {
  let seed = 3189;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const clock = {value: 0}, ratio = {value: 1};
  const blocks = {value: Array.from({length: BLOCKS}, () => NOWHERE.clone())};

  // Sample the air immediately above the desktop. The lamp can move through
  // this volume without dragging the motes along with it.
  const positions = [];
  for (let i = 0; i < 280; i++) {
    positions.push((2*random()-1)*desk.hw, deskTop+.045+.22*random(), (2*random()-1)*desk.hd);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const uniforms = {
    clock, ratio, blocks, power: lamp.uOn,
    bulb: {value: new T.Vector3()}, axis: {value: new T.Vector3()}
  };
  const points = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    // The usual blend for colour. Alpha belongs to the cached view outside.
    blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    vertexShader: occlusion + `
      uniform float clock, ratio, power;
      uniform vec3 bulb, axis;
      varying float intensity;
      void main(){
        float seed = dot(position,vec3(61.8,33.2,91.6)), kind = fract(seed*7.31);
        // Still air over a warm lamp: slow, never straight, no two alike.
        float phase = clock*(.058+.021*cos(seed))+seed;
        vec3 p = position + vec3(.026*sin(phase)+.007*sin(2.7*phase),.021*sin(phase*1.23+.6),.017*cos(phase*.8));
        vec4 world = modelMatrix * vec4(p,1.);
        vec4 view = viewMatrix * world;
        vec3 delta = world.xyz-bulb;
        float beam = smoothstep(.66,.97,dot(normalize(delta),axis));
        float lit = beam*(1.-smoothstep(.22,.54,length(delta)));
        float focus = smoothstep(.22,.5,-view.z)*(1.-smoothstep(1.35,2.25,-view.z));
        // Most are barely there, one in ten is worth a look. Each brightens
        // and dims over many seconds as it turns.
        float turn = .5+.5*sin(seed*7.+clock*(.16+.17*kind));
        intensity = focus * lit * power * (.055+.17*kind*kind*kind*kind)*(.62+.62*turn);
        if (intensity > 0. && hidden(world.xyz)) intensity = 0.;
        gl_PointSize = ratio * clamp((1.45+.5*kind)/max(.25,-view.z),1.25,2.5);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float intensity;
      void main(){
        vec2 p = gl_PointCoord-.5;
        float fade = max(0.,1.-4.*dot(p,p));
        gl_FragColor = vec4(1.,.89,.71,intensity*fade*fade);
      }`
  }));
  points.name = 'Lamp dust';
  points.visible = false;
  station.add(points);

  // The motes hang in the air of the hall and stay there. The beams travel
  // through them all day, and each mote shines only while one of them passes.
  // They are strewn where light can come at all: every one is put into a beam
  // of some hour of the year, more often of the low sun, or of the moon.
  const { at, trait } = strewMotes(beams, random);
  const shafts = new T.BufferGeometry();
  shafts.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  shafts.setAttribute('trait', new T.Float32BufferAttribute(trait, 2));
  const shown = {value: 0};
  const sunlit = new T.Points(shafts, new T.ShaderMaterial({
    uniforms: { clock, ratio, blocks, shown, strength: beams.uniforms.strength, tint: beams.uniforms.tint, uDrop: beams.uniforms.uDrop },
    transparent: true, depthWrite: false, toneMapped: false,
    // Light adds to colour only. Alpha belongs to the cached view outside.
    blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    vertexShader: occlusion + beams.inside + `
      const vec4 windows[${beams.beams.length}] = vec4[${beams.beams.length}](${beams.beams.map(b => `vec4(${[b.x, b.y, b.w, b.h].map(v => v.toFixed(5)).join()})`).join()});
      attribute vec2 trait; // two random numbers
      uniform float clock, ratio, shown, strength;
      varying float glint;
      void main(){
        float phase = clock*(.042+.031*trait.x)+6.2832*trait.y;
        vec3 p = position + vec3(.17*sin(phase)+.05*sin(2.3*phase+1.),
          .12*sin(.83*phase+2.)+.04*cos(1.9*phase), .15*cos(.71*phase));
        vec3 v = p-cameraPosition;
        // The windows stand apart and their beams run parallel: at most one of
        // them holds this mote.
        float light = 0.;
        for(int i=0;i<${beams.beams.length};i++) {
          vec3 q = inBeam(p,windows[i]);
          float core = max(0.,1.-dot(q.xy,q.xy));
          if (core > 0.) light += core*core*carried(q.z,reached(windows[i].xy));
        }
        float range = length(v);
        // A flake shows its face, then its edge.
        float turn = .5+.5*sin(clock*(.31+.52*trait.x)+41.*trait.y);
        glint = 13.*strength*shown*light*towards(v/range);
        glint *= (.42+.58*trait.x)*(.3+.7*turn*turn)*smoothstep(.6,1.6,range);
        if (glint > 0. && hidden(p)) glint = 0.;
        // Never smaller than its own soft edge: a mote drifts between pixels
        // without blinking.
        gl_PointSize = ratio*clamp(19./range,2.,4.6)+.9;
        // One in the shade costs nothing further: it is left outside the view.
        gl_Position = glint > 0. ? projectionMatrix*viewMatrix*vec4(p,1.) : vec4(2.,2.,2.,1.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float glint;
      void main(){
        vec2 p = gl_PointCoord-.5;
        float fade = max(0.,1.-4.*dot(p,p));
        gl_FragColor = vec4(mix(tint,vec3(1.),.25),min(.46,glint)*fade*fade);
      }`
  }));
  sunlit.name = 'Sunlit dust';
  sunlit.visible = false;
  scene.add(sunlit);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const lit = [];
  let last = 0;
  function tick(now, goal) {
    // The motes of the gallery come and go gently with a change of place.
    shown.value += (goal-shown.value)*(1-Math.exp(-Math.min(1,Math.max(0,now-last)*.001)/.45));
    last = now;
    clock.value = now*.001;
  }
  let goal = 0;
  return {
    blocks: blocks.value,
    get visible() { return lit.length > 0; },
    // `lampOn`, `sunOn` — where each kind may be seen at all; `warm` draws
    // both once under the loading screen, with nothing in them.
    update({ lampOn, sunOn, pixels, now, warm = false }) {
      const calm = reduce.matches;
      goal = Number(sunOn && !calm);
      tick(now, goal);
      ratio.value = pixels;
      points.visible = warm || lampOn && !calm && lamp.uOn.value > .01;
      sunlit.visible = warm || !calm && beams.uniforms.strength.value > .0004 && (goal > 0 || shown.value > .01);
      lit.length = 0;
      if (points.visible) lit.push(points);
      if (sunlit.visible) lit.push(sunlit);
      // The moon shows far fewer of them than the sun does.
      if (sunlit.visible) shafts.setDrawRange(0, beams.moonlit && !warm ? MOONLIT : Infinity);
      if (!points.visible) return;
      lamp.light.getWorldPosition(uniforms.bulb.value);
      lamp.light.target.getWorldPosition(uniforms.axis.value).sub(uniforms.bulb.value).normalize();
    },
    // Leave the motes out of a picture of the room that is about to be stored.
    hold(on) { for (const p of lit) p.visible = !on; },
    // Then draw them alone, over that picture, as often as the view outside.
    draw(renderer, camera, now) {
      if (!lit.length) return;
      tick(now, goal);
      const clear = renderer.autoClear;
      renderer.autoClear = false;
      for (const p of lit) {
        p.visible = true;
        renderer.render(p, camera);
        p.visible = false;
      }
      renderer.autoClear = clear;
    }
  };
}
