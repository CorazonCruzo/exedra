import * as T from 'three';

// Sample the air immediately above the desktop. The lamp can move through
// this volume without dragging the motes along with it.
export function floatingDust(station, deskTop, desk, lamp) {
  let seed = 3189;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const positions = [];
  for (let i = 0; i < 280; i++) {
    positions.push((2*random()-1)*desk.hw, deskTop+.045+.22*random(), (2*random()-1)*desk.hd);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  const uniforms = {
    clock: {value: 0}, ratio: {value: 1}, power: lamp.uOn,
    bulb: {value: new T.Vector3()}, axis: {value: new T.Vector3()}
  };
  const points = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: `
      uniform float clock, ratio, power;
      uniform vec3 bulb, axis;
      varying float intensity;
      void main(){
        float seed = dot(position,vec3(61.8,33.2,91.6));
        float phase = clock*(.065+.018*cos(seed))+seed;
        vec3 p = position + vec3(.021*sin(phase),.016*sin(phase*1.23),.013*cos(phase*.8));
        vec4 world = modelMatrix * vec4(p,1.);
        vec4 view = viewMatrix * world;
        vec3 delta = world.xyz-bulb;
        float beam = smoothstep(.66,.97,dot(normalize(delta),axis));
        float lit = beam*(1.-smoothstep(.22,.54,length(delta)));
        float focus = smoothstep(.22,.5,-view.z)*(1.-smoothstep(1.35,2.25,-view.z));
        intensity = focus * lit * power * (.115+.045*sin(seed*7.+clock*.19));
        gl_PointSize = ratio * clamp(1.55/max(.25,-view.z),1.,2.);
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
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  return (enabled, ratio) => {
    points.visible = enabled && !reduce.matches && lamp.uOn.value > .01;
    if (!points.visible) return;
    uniforms.clock.value = performance.now() * .001;
    uniforms.ratio.value = ratio;
    lamp.light.getWorldPosition(uniforms.bulb.value);
    lamp.light.target.getWorldPosition(uniforms.axis.value).sub(uniforms.bulb.value).normalize();
  };
}
