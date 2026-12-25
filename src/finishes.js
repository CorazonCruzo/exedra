import { ShaderChunk, BufferAttribute, Color, DataTexture, SRGBColorSpace, Vector3, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter } from 'three';

const fineMetal = mat => mat.name === 'Reglas' || mat.name === 'Tuercas';

// Material.clone() leaves the shader hook and its key behind. Carry them over.
export function cloneHooked(mat) {
  const c = mat.clone();
  c.onBeforeCompile = mat.onBeforeCompile;
  c.customProgramCacheKey = mat.customProgramCacheKey;
  if (mat.defines) c.defines = { ...mat.defines };
  return c;
}

// Add to a material on top of whatever its shader already does. The name
// joins the program key: the same steps in the same order share a program.
export function patch(mat, name, change) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = function(sh, renderer) {
    before.call(this, sh, renderer);
    change(sh);
  };
  mat.customProgramCacheKey = () => key + '|' + name;
  mat.needsUpdate = true;
  return mat;
}

// The room under the gallery. By day all its light comes in through the open
// side, cool and level from the hall, and dies away towards the screen wall.
// `day` fades it out for the evening and for the projector. The contact
// shadows stay, softer, by lamplight: these lamps cast none of their own.
// `ends` are the two ends of the rear wall, where the cabinets begin.
// Place and facing come from the vertices, so relief doesn't stir this light.
export function daylightUnder(mat, day, { rail, wall, floor, pilasters, ends }) {
  const n = v => v.toFixed(3), vary = 'varying vec3 vNookPos, vNookNorm;\n';
  return patch(mat, 'nook', sh => {
    sh.uniforms.nookDay = day;
    sh.vertexShader = vary + sh.vertexShader.replace('#include <fog_vertex>', `
      #include <fog_vertex>
      vNookPos = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
      vNookNorm = (vec4(transformedNormal, 0.) * viewMatrix).xyz;`);
    sh.fragmentShader = 'uniform float nookDay;\n' + vary + sh.fragmentShader.replace('#include <lights_fragment_end>', `
      {
        vec3 spot = vNookPos, out_ = normalize(vNookNorm);
        #ifdef DOUBLE_SIDED
          out_ *= faceDirection;
        #endif
        float into = spot.z - (${n(rail)}), upright = 1. - smoothstep(.35, .8, abs(out_.y));
        // The parquet of the open hall is the same mesh: nothing to do there.
        if (into > -1. || upright > 0.) {
          vec3 gain = vec3(1.);
          if (nookDay > .001) {
            float deep = smoothstep(.1, 6.2, into);
            // How much of the bright opening the surface faces.
            float facing = .5 + .5 * dot(out_, vec3(0., .12, -.993));
            vec3 opening = mix(vec3(1.25, 1.30, 1.37), vec3(.72, .635, .535), deep);
            opening *= mix(.68, 1.18, facing) * mix(1.06, .84, deep * smoothstep(-3.4, -.8, spot.y));
            gain = mix(gain, opening, nookDay * smoothstep(-1., .9, into));
          }

          float rear = smoothstep(${n(wall - .17)}, ${n(wall - .06)}, spot.z) * upright;
          float side = smoothstep(6.80, 6.93, abs(spot.x)) * upright, walls = max(rear, side);
          float shaft = max(0., abs(abs(spot.x) - ${n(pilasters)}) - .102);
          // Distances from the cornice, the floor, a pilaster and a corner, each
          // in units of its own falloff; then from the wall along the parquet.
          // (1 + p + p*p/2 + p*p*p/6)^-4 at p = d/4 stays within .0016 of exp(-d).
          vec4 p = .25 * max(vec4(0.), vec4(-.74 - spot.y, spot.y - (${n(floor)}), shaft,
            min(spot.x - (${n(ends[0])}), ${n(ends[1])} - spot.x)) / vec4(.24, .22, .085, .30));
          p = 1. / (1. + p * (1. + p * (.5 + p * .16667)));
          p *= p; p *= p;
          float foot = max(0., ${n(wall)} - spot.z) * ${n(.25 / .38)};
          foot = 1. / (1. + foot * (1. + foot * (.5 + foot * .16667)));
          foot *= foot; foot *= foot;
          // Below the cornice and at the foot of the wall.
          float occlusion = walls * (.44 * p.x * step(spot.y, -.70) + .20 * p.y);
          // Beside the pilasters, on the plane of the wall only (continuous falloff from pilaster edge — zero bright strip).
          occlusion += .34 * p.z * upright
            * smoothstep(${n(wall - .055)}, ${n(wall - .02)}, spot.z) * step(${n(floor + 1.06)}, spot.y);
          // Into the corners, and along the wall on the parquet.
          occlusion += .34 * rear * p.w;
          occlusion += .30 * (1. - upright) * step(spot.y, ${n(floor + .1)}) * foot * step(0., into);
          // The sides of the beams darken towards the coffers.
          occlusion += .40 * upright * smoothstep(-.66, -.45, spot.y) * (1. - rear) * (1. - side);
          gain *= 1. - min(.62, occlusion) * mix(.62, 1., nookDay);
          // Ground the parquet floor gently inside the screening alcove so warm club upholstery
          // and dark walnut dado sit in an intimate salon rather than on bright pale flooring.
          float floorNook = smoothstep(-.45, 1.25, into) * smoothstep(.55, .92, out_.y);
          gain *= mix(vec3(1.), vec3(.75, .74, .76), floorNook);

          irradiance *= gain;
          iblIrradiance *= gain;
          radiance *= mix(1., dot(gain, vec3(.2126, .7152, .0722)), .7);
        }
      }
      #include <lights_fragment_end>`);
  });
}

// Orient additive lamp/sconce halos perpendicular to the view ray rather than
// the camera plane, and pull them gently towards the eye so a turn never swells
// a halo towards the screen edges or slices it through the pilaster behind it.
export const sphericalHalo = (mat, pull = .12) => patch(mat, 'spherical-halo', sh => {
  sh.uniforms.haloPull = { value: pull };
  sh.vertexShader = 'uniform float haloPull;\n' + sh.vertexShader.replace(
    'mvPosition.xy += rotatedPosition;',
    `vec3 _c = mvPosition.xyz;
     float _d = max(length(_c), .001);
     vec3 _fwd = -_c / _d;
     vec3 _ref = abs(_fwd.y) < .99 ? vec3(0., 1., 0.) : vec3(1., 0., 0.);
     vec3 _right = normalize(cross(_ref, _fwd));
     vec3 _up = cross(_fwd, _right);
     mvPosition.xyz = _c + _right * rotatedPosition.x + _up * rotatedPosition.y + _fwd * min(haloPull, _d * .4);`
  );
});

// Hand-troweled mineral lime plaster inside the cinema ceiling coffers: subtle
// world-space limewash tonal clouds and matte roughness variation that never stir on camera turns.
export function cofferPlaster(mat) {
  return patch(mat, 'coffer-plaster', sh => {
    withPatina(sh);
    sh.vertexShader = 'varying vec2 vCofferXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vCofferXZ = (modelMatrix * vec4(transformed, 1.)).xz;`);
    sh.fragmentShader = 'uniform sampler2D patina;\nvarying vec2 vCofferXZ;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        vec2 cAt = vCofferXZ;
        float cDrift = texture2D(patina, cAt * .14 + vec2(.17, .41)).g * 2. - 1.;
        float cFine = texture2D(patina, cAt * .52 + vec2(.63, .19)).b * 2. - 1.;
        vec3 cTint = mix(vec3(.86, .87, .85), vec3(1.04, 1.02, .98), .5 + .38 * cDrift + .22 * cFine);
        diffuseColor.rgb *= cTint;`)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + .06 * cDrift - .05 * cFine, .82, .99);`);
  });
}

// Slow unevenness, computed once into a small tile: tarnish of the brass in
// red, drift of the floor wax in green, the skin of forged bronze in blue.
// Whole numbers of waves cross the tile each way, so it repeats without a
// seam. The mip levels average the finest marks as they approach the size of
// a pixel.
const TILE = { brass: 5.12, wax: 15.36, scale: 5.12, casting: 1.08 }, patina = { value: null };

// Blue: soft clouds of oxide, a few to the tile and finer ones inside them,
// with the shallow dents of a planishing hammer between. A lattice of random
// knots that closes on itself, eased from knot to knot. 0…1 around a half.
function castSkin(N) {
  const skin = new Float32Array(N * N), { floor, hypot, exp } = Math;
  let seed = 1889;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 8) / 16777216, ease = t => t * t * (3 - 2 * t);
  for (const [cells, amount] of [[7, .30], [13, .34], [29, .17]]) {
    const knots = Float32Array.from({ length: cells * cells }, random), at = (i, j) => knots[j % cells * cells + i % cells];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = i * cells / N, v = j * cells / N, a = floor(u), b = floor(v), s = ease(u - a), t = ease(v - b);
      skin[j * N + i] += amount * ((at(a, b) * (1 - s) + at(a + 1, b) * s) * (1 - t) + (at(a, b + 1) * (1 - s) + at(a + 1, b + 1) * s) * t - .5);
    }
  }
  const blows = Array.from({ length: 70 }, () => [N * random(), N * random(), 4 + 4 * random()]);
  for (const [x, y, r] of blows) for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
    const p = floor(x) + i, q = floor(y) + j, d = hypot(p - x, q - y) / r;
    skin[(q + N) % N * N + (p + N) % N] -= .13 * exp(-d * d * 1.6);
  }
  const mean = skin.reduce((sum, v) => sum + v, 0) / skin.length;
  return skin.map(v => Math.min(1, Math.max(0, .5 + 1.25 * (v - mean))));
}

function bakePatina() {
  const N = 128, data = new Uint8Array(N * N * 4), { sin, PI } = Math, skin = castSkin(N);
  for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i += 4) {
    const x = 2 * PI * (k + .5) / N, z = 2 * PI * (j + .5) / N;
    const tide = sin(4 * x + 2 * sin(z)) * sin(4 * z + 1.7 * sin(4 * x));
    const breath = sin(19 * x + 1.6 * sin(25 * z)) * sin(22 * z + 1.3 * sin(15 * x));
    const drift = sin(5 * x + 2.3 * sin(2 * z)) * sin(4 * z + 1.9 * sin(2 * x + 1.3));
    data[i] = Math.round(255 * Math.min(1, Math.max(0, .5 + .38 * tide + .20 * breath)));
    data[i + 1] = Math.round(255 * (.5 + .5 * drift));
    data[i + 2] = Math.round(255 * skin[j * N + k]);
    data[i + 3] = 255;
  }
  const t = new DataTexture(data, N, N);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}
const withPatina = sh => { patina.value ??= bakePatina(); sh.uniforms.patina = patina; };

// Library brass, polished now and then but never everywhere: slow tides of
// tarnish over half a metre and more, with a finer breath of it that fades
// out well before it could come down to the size of a pixel. Measured in the
// object's own metres, so it travels with whatever turns or slides. Height
// leans into both axes of the tile: no face of a box is streaked along it.
export const aged = mat => patch(mat, 'aged', sh => {
  withPatina(sh);
  sh.vertexShader = 'varying vec2 vAged;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vAged = (position.xz + position.y * vec2(.52, .60)) * ${(1 / TILE.brass).toFixed(6)};`);
  sh.fragmentShader = 'uniform sampler2D patina;\nvarying vec2 vAged;\n' + sh.fragmentShader.replace('#include <metalnessmap_fragment>', `
    #include <metalnessmap_fragment>
    {
      float tarnish = texture2D(patina, vAged).r;
      roughnessFactor = mix(.30, .52, tarnish);
      diffuseColor.rgb *= mix(vec3(1.07, 1.05, 1.01), vec3(.80, .77, .73), tarnish);
    }`);
});

// Bronze of the glazing, blackened in the fire and rubbed bright again where it
// stands out. The section of each bar says where (aForge, written by loft() in
// loggia.js): x is the wear, 0 in a rebate, 1 on a bevelled edge or a boss; y
// is the light left in a corner or a joint. Between them lie three states of
// one metal: the dull oxide of the recesses, the brown-black body and the worn
// shoulders. Over all of it the skin of the casting, 4 % in tone: slow clouds
// half a metre long and a fine grain, which is let go while its marks are
// still several pixels wide, so a thin bar far away has nothing to glitter with.
export function forged(mat) {
  const tone = hex => `vec3(${new Color(hex).toArray().map(v => v.toFixed(5)).join(', ')})`;
  mat.color.set(0x493b30); mat.metalness = .72; mat.roughness = .51;
  mat.defines = { ...mat.defines, FORGED: '' };
  return patch(mat, 'forged', sh => {
    withPatina(sh);
    const vary = 'varying vec2 vForge;\nvarying vec3 vForgeAt;\n';
    sh.vertexShader = 'attribute vec2 aForge;\n' + vary + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vForge = aForge;
      vForgeAt = position;`);
    sh.fragmentShader = 'uniform sampler2D patina;\n' + vary + sh.fragmentShader.replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      {
        vec2 at = vForgeAt.xz + vForgeAt.y * vec2(.52, .60);
        float metres = max(length(dFdx(at)), length(dFdy(at)));
        float clouds = texture2D(patina, at * ${(1 / TILE.scale).toFixed(6)}).b * 2. - 1.;
        float grain = texture2D(patina, at.yx * ${(1 / TILE.casting).toFixed(6)} + .37).b * 2. - 1.;
        grain *= 1. - smoothstep(.009, .028, metres);
        float rubbed = smoothstep(.20, 1., vForge.x), hollow = (1. - vForge.x) * (1. - smoothstep(.84, .97, vForge.y));
        // A5 (Matyushin Tables 19 & 30-2): subtle ~7% cool verdigris trace in recessed bronze hollows (0x2d302c), keeping bronze base & rubbed edges untouched.
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, ${tone(0x2d302c)}, hollow), ${tone(0x896642)}, rubbed);
        metalnessFactor = mix(mix(metalnessFactor, .60, hollow), .80, rubbed);
        roughnessFactor = mix(mix(roughnessFactor, .58, hollow), .355, rubbed);
        diffuseColor.rgb *= vForge.y * (1. + .04 * clamp(1.1 * clouds + .7 * grain, -1., 1.));
        roughnessFactor += .035 * clamp(.8 * clouds - 1.1 * grain, -1., 1.);
      }`);
  });
}

// Old waxed parquet. Pale staves took a higher polish than dark ones, the
// wax lies unevenly over a few steps, and the walks between the furniture
// are burnished by shoes. The scan supplies the staves, so its mip levels
// merge them in the distance; everything else changes over metres.
// `lane` is GLSL for the walked strip, 0…1, at the point `at` (x and z).
export const waxed = (mat, name, lane) => patch(mat, 'wax-' + name, sh => {
  withPatina(sh);
  // The gallery parquet already carries its place on the floor.
  const vary = sh.vertexShader.includes('varying vec2 floorXZ') ? '' : 'varying vec2 floorXZ;\n';
  if (vary) sh.vertexShader = vary + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    floorXZ = (modelMatrix * vec4(transformed, 1.)).xz;`);
  sh.fragmentShader = 'uniform sampler2D patina;\n' + vary + sh.fragmentShader.replace('#include <roughnessmap_fragment>', `
    #include <roughnessmap_fragment>
    {
      vec2 at = floorXZ;
      float stave = clamp((texelRoughness.g - .098) * 52., -2., 2.);
      float drift = texture2D(patina, at * ${(1 / TILE.wax).toFixed(6)}).g * 2. - 1.;
      roughnessFactor = clamp(.58 + .05 * stave + .05 * drift - .09 * ${lane}, .44, .74);
    }`);
});

// Fibres standing up from a surface (velvet, silk, pile) return light where
// the eye looks along it. Take the light already gathered here, whatever
// lamp or window it came from, and divide out the colour of the material.
// `lustre` is GLSL for the added reflectance; it may use graze and soft.
// `where` may declare what decides whether there is anything to add at all.
const nap = (lustre, where = '', lit = 'true') => sh => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `
    #include <lights_fragment_end>
    {
      ${where}
      if (${lit}) {
        vec3 arriving = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(.002));
        // Half of the relief: enough for folds, too little to glitter.
        vec3 soft = normalize(mix(nonPerturbedNormal, normal, .5));
        float graze = 1. - clamp(dot(soft, geometryViewDir), 0., 1.);
        ${lustre}
      }
    }`);
};

// Worn oxblood hide: a dry, dusty rim that lifts the chairs off the panelling.
export const worn = mat => patch(mat, 'hide', nap(`
      reflectedLight.indirectDiffuse += arriving * vec3(.150, .062, .054) * graze * graze * graze;`));

// Short-pile brushed Prussian-slate club velvet (ZorvedCore #395976): masked by vertex attribute `_velvet`
// (1.0 on fabric, 0.0 on bent walnut & antique-brass sabots) so sheen lifts only the velvet bolster and never metal/wood.
export const velvet = mat => patch(mat, 'club-velvet', sh => {
  sh.vertexShader = 'attribute float _velvet;\nvarying float vVelvet;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vVelvet = _velvet;`);
  sh.fragmentShader = 'varying float vVelvet;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `
    #include <lights_fragment_end>
    if (vVelvet > .01) {
      vec3 arriving = min((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(material.diffuseColor, vec3(.002)), vec3(3.5));
      vec3 soft = normalize(mix(nonPerturbedNormal, normal, .45));
      float graze = 1. - clamp(dot(soft, geometryViewDir), 0., 1.);
      reflectedLight.indirectDiffuse += arriving * vec3(.040, .058, .072) * (graze * graze * graze) * vVelvet;
    }`);
});

// Wool pile leans away from the window: pale along the light, deep against it.
export const pile = mat => patch(mat, 'pile', nap(`
      vec3 combed = (viewMatrix * vec4(.16, 0., -.987, 0.)).xyz;
      float along = .5 + .5 * dot(combed, geometryViewDir);
      reflectedLight.indirectDiffuse += arriving * vec3(.080, .058, .050) * graze * graze * (.35 + .9 * along);`));

// Jacquard: the satin figure of the damask shines, its ribbed ground does not.
// The warp runs up the wall and spreads the light of the windows opposite
// into a broad level band, which moves with the eye. The scan is palest on
// the figure; without the scan there is no figure to light. From across the
// hall the mip levels leave only .68 to .75 of the scan: the edge of the satin
// lies inside that range, so the figure stays whole at any distance.
const silken = nap(`
      vec3 warp = viewMatrix[1].xyz, windows = normalize(nonPerturbedNormal + .40 * warp);
      float along = dot(warp, normalize(windows + geometryViewDir));
      float band = exp2(-11. * along * along) * clamp(dot(soft, windows), 0., 1.);
      // A1 (Matyushin Tables 20 & 30-2): shift silk sheen slightly cooler/neutral (.024, .024, .019) over the warm olive ground.
      reflectedLight.indirectDiffuse += arriving * vec3(.024, .024, .019)
        * satin * satin * (.62 * band + 1.1 * graze * graze * graze);`, `
      float satin = 0.;
      #ifdef USE_ROUGHNESSMAP
        satin = smoothstep(.66, .78, texelRoughness.g);
      #endif`, 'satin > 0.');
export const jacquard = mat => patch(mat, 'silk', sh => {
  silken(sh);
  sh.vertexShader = 'attribute float aTuck;\nvarying float vTuck;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vTuck = aTuck;`);
  sh.fragmentShader = 'varying float vTuck;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
    #include <map_fragment>
    {
      float tuck = clamp(vTuck, 0., 1.);
      diffuseColor.rgb = (.80 * diffuseColor.rgb + .045 * diffuse)
        * (1. - .12 * tuck * tuck * (3. - 2. * tuck));
    }`);
});

// The cloth goes up behind the woodwork: a soft shadow, 14 cm deep, under the
// lower edge of the cornice at height `edge`. The attribute is 1 there and
// falls evenly, on below zero, so two rows of vertices are enough for a wall.
// Without an edge there is none (the nook has its own, see daylightUnder).
export function tucked(geometry, edge = null) {
  const p = geometry.attributes.position, shade = new Float32Array(p.count);
  if (edge !== null) for (let i = 0; i < p.count; i++) shade[i] = 1 - (edge - p.getY(i)) / .14;
  return geometry.setAttribute('aTuck', new BufferAttribute(shade, 1));
}

// Leaves. No two parts of a plant are quite the same green: a slow pattern
// over the directions in which they grow, up to 8 % either way, the paler ones
// yellower. A leaf is thin enough for the sun to shine through it. THIN_LEAF
// is how much gets through (see lights_fragment_begin in room.js), from .19
// for a bird's-nest fern to .10 for a rubber fig; for that its shadow has to be
// looked up from the lit side of the leaf, also when we see the other one, or
// every leaf would stand in its own shadow. The red of the roughness map says
// where a leaf is thin: its ribs hold the light back, stems and soil stop it.
// What comes through is green-gold, or `glow` for a petal. The underside has no
// wax: silver-sage and duller (`sage` is how much, 0 leaves the colour alone).
// Some begonias are another colour below: `under` is that colour, sRGB, 0…1.
export function leafy(mat, transmission = .22, { glow = null, sage = 1, under = null } = {}) {
  const vec = list => `vec3( ${list.map(v => v.toFixed(4)).join(', ')} )`;
  mat.defines = { ...mat.defines, THIN_LEAF: transmission.toFixed(3), LEAF_SAGE: sage.toFixed(3) };
  if (glow) mat.defines.LEAF_GLOW = vec(glow);
  if (under) mat.defines.LEAF_UNDER = vec(new Color().setRGB(...under, SRGBColorSpace).toArray());
  return patch(mat, 'leaf', sh => {
    sh.vertexShader = 'varying float vFrond;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      {
        vec3 grows = normalize(position - vec3(0., .24, 0.));
        vec2 plant = modelMatrix[3].xz;
        vFrond = sin(9. * grows.x + 2.6 * sin(7. * grows.z + plant.x)) * sin(8. * grows.z + 2.2 * sin(6. * grows.x + plant.y) + 5. * grows.y);
      }`)
      .replace('#include <shadowmap_vertex>', ShaderChunk.shadowmap_vertex.replace(
        /vec4\( shadowWorldNormal \* directionalLightShadows\[ i \]\.shadowNormalBias, 0 \)/, `vec4( leafSide( shadowWorldNormal,
          directionalShadowMatrix[ i ] ) * directionalLightShadows[ i ].shadowNormalBias, 0 )`))
      .replace('void main() {', `
      // The normal on the side of the light, and a touch towards the light itself.
      vec3 leafSide(vec3 n, mat4 shadow) {
        vec3 light = -normalize(vec3(shadow[0].z, shadow[1].z, shadow[2].z));
        return (dot(n, light) < 0. ? -n : n) + .6 * light;
      }
      void main() {`);
    sh.fragmentShader = 'varying float vFrond;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      diffuseColor.rgb *= 1. + .08 * vFrond * vec3(1., .8, -.3);`)
      .replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float leafThin = 1.;
      #ifdef USE_ROUGHNESSMAP
        leafThin = texelRoughness.r;
      #endif
      if (!gl_FrontFacing) {
        float pale = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        #ifdef LEAF_UNDER
          // The pattern of the upper side only shows through faintly. Stalks and soil keep their colour.
          diffuseColor.rgb = mix(diffuseColor.rgb, LEAF_UNDER * (.80 + 2.6 * pale), .86 * smoothstep(.2, .45, leafThin));
        #else
          diffuseColor.rgb = mix(diffuseColor.rgb, pale * vec3(1.04, 1.12, .96) + vec3(.017, .021, .016), .46 * LEAF_SAGE);
        #endif
        roughnessFactor = min(1., roughnessFactor + .15);
      }`);
  });
}

// The exposed faces of the railing are 12–15 mm wide. On a grazing
// face one pixel can cover the whole width, even at arm's length.
// Compress only the specular peak there, leaving diffuse light alone.
export function finishRailing(mat) {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 dx = dFdx(vViewPosition), dy = dFdy(vViewPosition);
      float footprint = max(dot(dx, dx), dot(dy, dy));
      float thin = smoothstep(.006 * .006, .018 * .018, footprint);
      float glint = max(totalSpecular.r, max(totalSpecular.g, totalSpecular.b));
      outgoingLight = totalDiffuse + totalEmissiveRadiance
        + totalSpecular / (1. + thin * 10. * max(0., glint - .035));
      #include <opaque_fragment>`);
  };
}

// Average the relief and polish over a slightly wider footprint, keeping the
// colour map at full detail. A shortened mip normal indicates unresolved
// slopes. Measure it before normalScale and normalization, so small camera
// moves don't switch the estimate between neighbouring 2x2 pixel groups.
export function filterHighlights(mat, surface = 'wood') {
  if (!mat.normalMap) return;
  const guide = fineMetal(mat);
  const original = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.customProgramCacheKey = () => key + '|gloss-' + surface + (guide ? '-guide' : '');
  mat.onBeforeCompile = function(sh, renderer) {
    original.call(this, sh, renderer);
    // The leather desktop already has a separate grain filter.
    const amount = surface === 'desk' ? '1. - smoothstep(.90, .965, vTable.y)' : '1.';
    // The thin sides of drawer mouldings reflect a concentrated strip
    // of lamp light. Broaden it at grazing angles, away from the leather.
    const width = surface === 'desk'
      ? '.0081 + .043 * (1. - smoothstep(.4, .78, abs(dot(nonPerturbedNormal, normalize(vViewPosition)))))'
      : surface === 'metal' ? '.0046' : '.0081';
    // finishWalnut adds the burnish of the flutes, panels and loggia walnut at this include later.
    const polish = surface === 'pilaster' || surface === 'loggia' || surface === 'panel' ? '#include <roughnessmap_fragment>' :
      ShaderChunk.roughnessmap_fragment.replace('vRoughnessMapUv )', 'vRoughnessMapUv, .55 * glossFilter )');
    const relief = ShaderChunk.normal_fragment_maps
      .replaceAll('vNormalMapUv )', 'vNormalMapUv, .75 * glossFilter )')
      .replace('mapN.xy *= normalScale;', `
        // The 8-bit neutral normal can already be about .016 short in
        // squared length. Ignore this quantization floor.
        float slopeSpread = max(0., .978 - dot(mapN, mapN));
        float ggxWidth = roughnessFactor * roughnessFactor;
        float filteredWidth = ggxWidth * ggxWidth + ${width} + min(.05, .28 * slopeSpread);
        roughnessFactor = mix(roughnessFactor, min(1., sqrt(sqrt(filteredWidth))), glossFilter);
        mapN.xy *= normalScale;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `float glossFilter = ${amount};\n${polish}`)
      .replace('#include <normal_fragment_maps>', relief);
    if (surface === 'pilaster' || surface === 'panel') {
      // The colour encodes the stain across a flute or bevelled panel. At a silhouette the
      // pixel centre may lie outside its narrow face, extrapolating the
      // stain to negative values. Sample it inside the covered triangle.
      for (const stage of ['vertex', 'fragment']) {
        const chunk = 'color_pars_' + stage;
        sh[stage + 'Shader'] = sh[stage + 'Shader'].replace('#include <' + chunk + '>',
          ShaderChunk[chunk].replaceAll('varying ', 'centroid varying '));
      }
    }
    if (guide) {
      // These meshes are triangle lists. The fastest change of a barycentric
      // coordinate measures the inverse of the projected triangle's shortest
      // altitude. Roll off the brightest glints as facets approach pixel size.
      const varying = 'varying vec2 vCorner;\n';
      sh.vertexShader = varying + sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        int corner = gl_VertexID % 3;
        vCorner = vec2(corner == 0, corner == 1);`);
      sh.fragmentShader = varying + sh.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 footprint = fwidth(vec3(vCorner, 1. - vCorner.x - vCorner.y));
        float sliver = smoothstep(.12, 1.32, max(max(footprint.x, footprint.y), footprint.z));
        float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        float excess = max(0., peak - .045);
        outgoingLight /= 1. + 8. * excess * sliver;
        #include <opaque_fragment>`);
    }
  };
  mat.needsUpdate = true;
}

// What the windows send to the desk: the sky by day (1 at noon) and the moon
// at night (1 in the dark). Set together with the light of the hall.
const skyExposure = { value: 1 }, moonGlow = { value: 0 };

// How much of the three south arches a polished surface mirrors. They stand
// fourteen metres away and low, so only what leans towards them catches any.
const southWindows = `
  float southern(vec3 n,vec3 v) {
    vec3 r=(vec4(reflect(-v,n),0.)*viewMatrix).xyz;
    vec2 q=r.xy/max(.12,-r.z);
    // The piers between the bays break a flat plate into three soft panes.
    float bay=q.x*2.5, pier=smoothstep(.27,.47,abs(fract(bay+.5)-.5));
    pier=mix(pier,.35,smoothstep(.12,.6,fwidth(bay)));
    return (1.-smoothstep(.30,.72,abs(q.x)))*smoothstep(-.16,.10,q.y)
      *(1.-smoothstep(.42,1.05,q.y))*smoothstep(.08,.42,-r.z)*(1.-.72*pier);
  }
  // Fine relief at the size of a pixel would turn an added light into sparks.
  float calmed(vec3 n) { vec3 d=fwidth(n); return 1.-smoothstep(.10,.55,dot(d,d)); }
`;

// The room's environment probe predates the roof light. Add its reflection
// only to polished desk surfaces. Width follows roughness and viewing angle.
const roofReflection = `
  uniform float skyExposure;
  vec3 skylight(vec3 n,vec3 v,float blur) {
    vec3 r=(vec4(reflect(-v,n),0.)*viewMatrix).xyz;
    vec2 p=r.xz/max(.05,r.y);
    float edge=1.-smoothstep(.41-blur,.41+blur,abs(p.x));
    edge*=1.-smoothstep(1.1-blur,1.1+blur,abs(p.y+.69));
    // Suppress subpixel reflection bars on rounded surfaces.
    vec2 pitch=p*vec2(9.8,3.5);
    vec2 coverage=smoothstep(vec2(.06),vec2(.48),fwidth(pitch));
    vec2 panes=mix(smoothstep(vec2(0.),vec2(.16),abs(fract(pitch+.5)-.5)),vec2(.86),coverage);
    float window=edge*smoothstep(.13,.37,r.y)*(.74+.26*panes.x*panes.y);
    // Soft, narrower reflection of the high panes behind the writer.
    vec2 back=r.xy/max(.05,r.z);
    float band=smoothstep(.43-blur,.43+blur,back.y)*(1.-smoothstep(.77-blur,.77+blur,back.y));
    float pane=.78+.22*smoothstep(.018,.096+blur,abs(fract(back.x*5.+.5)-.5));
    window+=.38*band*pane*smoothstep(.35,.74,r.z);
    float rim=pow(1.-clamp(dot(n,v),0.,1.),3.);
    return vec3(.91,.88,.78)*(window*(.39+rim)*skyExposure+rim*.13);
  }
`;

// Bronze of the glazed roof. Its bars and ribs stand between us and the sky, and
// a turned shoulder or the flank of a bar mirrors the glass behind it. Broad,
// as wide as this polish makes it, and wider still where the metal is only a
// few pixels across: a gleam along the curve and never a row of sparks.
// `sky` is how bright it stands behind the panes now, 1 at noon.
export const skylit = (mat, sky) => patch(mat, 'roof-bronze', sh => {
  sh.uniforms.roofSky = sky;
  sh.fragmentShader = 'uniform float roofSky;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
    if (roofSky > .002) {
      vec3 eye_ = normalize(vViewPosition);
      vec3 r = (vec4(reflect(-eye_, normal), 0.) * viewMatrix).xyz;
      vec3 turn = fwidth(normal);
      float wide = .5 * roughnessFactor + min(.6, length(turn));
      float glass = smoothstep(.30 - wide, .62 + wide, r.y);
      float rim = 1. - clamp(dot(normal, eye_), 0., 1.);
      rim *= rim * rim;
      float open_ = 1.;
      #ifdef FORGED
        // A web between two shoulders sees little of the sky, a worn edge all of it.
        open_ = mix(.42, 1., vForge.x) * vForge.y;
      #endif
      outgoingLight += vec3(.84, .92, 1.) * glass * mix(material.specularColor, vec3(1.), .62 * rim)
        * .52 * open_ * roofSky * (1. - .55 * smoothstep(.10, .75, dot(turn, turn)));
    }
    #include <opaque_fragment>`);
});

// Outer green casing and inner milk glass share a single mesh. Classify
// them by the direction of the surface in the original shade coordinates.
function opaline(sh) {
  const vary = 'varying vec3 vShade; varying float vOutside;\n';
  sh.vertexShader = vary+sh.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    vShade=position;
    vec3 axis=vec3(clamp(position.x,-.44,.44),.71,.29);
    vOutside=smoothstep(-.05,.08,dot(position-axis,normal));`);
  sh.fragmentShader = vary+'uniform float uOn;\n'+roofReflection+sh.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      float height=vShade.y-.44-.27*(vShade.z-.08);
      float rolled=1.-smoothstep(.002,.012,height);
      float jade=vOutside*(1.-rolled);
      // Thickness varies across the rolled lip and the two rounded ends.
      float end=smoothstep(.49,.79,abs(vShade.x));
      float variation=.965+.29*diffuseColor.g;
      diffuseColor.rgb=mix(vec3(.41,.362,.246),vec3(.003,.024,.009)*variation,jade);`)
    .replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      // Light diffused through the milk liner, with deeper green glass at
      // the crown and wider falloff at the socket end of the bulb. The crown
      // is nearly black bottle glass, so the lip below it seems to burn.
      float d=length(vec2(max(0.,abs(vShade.x-.075)-.155),1.48*(height-.135)));
      float pool=1./(1.+12.*d*d);
      float edge=1.-smoothstep(.01,.083,height);
      vec3 lit=mix(vec3(.001,.005,.002),vec3(.018,.118,.032),pool);
      lit*=mix(1.34,.17,smoothstep(.045,.36,height))*(1.-.57*end);
      lit+=vec3(.058,.082,.013)*edge*(.3+pool);
      // The liner is hottest, and palest, right under the bulb.
      vec3 milk=mix(vec3(1.42,.78,.32),vec3(1.58,1.03,.53),pool*pool);
      totalEmissiveRadiance+=mix(milk*(.58+.6*pool),lit*variation,jade)*uOn;`)
    .replace('#include <opaque_fragment>',`
      vec3 glassN=normalize(mix(normal,nonPerturbedNormal,.54));
      vec3 viewDir=normalize(vViewPosition);
      float grazing=1.-clamp(dot(viewDir,glassN),0.,1.);
      // By day the glass mirrors a pale cold sky, deeper green between.
      vec3 cold=mix(vec3(1.),vec3(1.24,1.42,1.72),skyExposure*jade);
      outgoingLight+=skylight(glassN,viewDir,.16)*cold*(.16+.3*grazing)*envMapIntensity;
      // The high windows behind the chair appear as soft broken arcs
      // across the curved glass, following the viewer as the lamp moves.
      vec3 reflected=(vec4(reflect(-viewDir,glassN),0.)*viewMatrix).xyz;
      vec2 q=reflected.xy/max(.24,reflected.z);
      float bay=abs(fract(q.x*2.22+.5)-.5);
      float arch=length(vec2(bay,max(0.,q.y-.52)*2.22));
      float pane=(1.-smoothstep(.33,.51,arch))*smoothstep(.28,.41,q.y);
      pane*=1.-smoothstep(1.12,1.39,abs(q.x));
      outgoingLight+=vec3(.037,.041,.039)*pane*skyExposure*smoothstep(.35,.61,reflected.z)*jade;
      outgoingLight+=vec3(.016,.024,.021)*grazing*grazing;
      #include <opaque_fragment>`);
}

function metal(sh) {
  sh.fragmentShader = 'uniform float moonGlow, uOn;\nuniform vec3 bulbAt;\n'+roofReflection+southWindows+sh.fragmentShader
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor*.85+.065,.18,.66);`)
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      // Keep the scanned finish and the black enamel's cool undertone.
      diffuseColor.rgb=diffuseColor.rgb*1.24+vec3(.013,.016,.02);
      float polished=1.;`)
    .replace('#include <opaque_fragment>',`
      // Compress the hot reflection of the lamp on the platen and ribbon guides.
      float hot=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
      outgoingLight*=.45+.55/(1.+hot*.89);
      outgoingLight+=skylight(normal,normalize(vViewPosition),roughnessFactor*.67)
        *mix(vec3(.04),vec3(.115),metalnessFactor)*envMapIntensity;
      {
        // Two lights draw the machine out of the dark. The moon lies cold on
        // the bevels that look up and towards the windows; the glowing liner
        // of the lamp, a wide source close by, runs along the rounded rims.
        vec3 eye_=normalize(vViewPosition);
        float rim=1.-clamp(dot(normal,eye_),0.,1.), up=(vec4(normal,0.)*viewMatrix).y;
        float still_=calmed(normal)*polished;
        vec3 lamp=(viewMatrix*vec4(bulbAt,1.)).xyz+vViewPosition;
        float near=dot(lamp,lamp), toward=max(0.,dot(normalize(eye_+lamp*inversesqrt(near)),normal));
        toward*=toward*toward; toward*=toward;
        // Where the lamp reaches, its gold covers the moonlight.
        float warm=uOn*toward/(1.+near*3.);
        outgoingLight+=vec3(.030,.043,.063)*moonGlow*still_*southern(normal,eye_)
          *smoothstep(.05,.70,up)*(.42+1.3*rim*rim)*(1.-min(.8,warm*3.2));
        outgoingLight+=vec3(.300,.192,.088)*still_*warm*(.42+rim);
      }
      #include <opaque_fragment>`);
}

// The platen shares a mesh and an atlas with the steel around it. typewriter.js
// marks the roller itself with aPlaten: 0 on steel, 1…2 from end to end of the
// rubber. Hard black rubber gone grey: a broad soft light along the top, and
// duller still where half a century of type has struck it.
function roller(sh) {
  metal(sh);
  sh.vertexShader = 'attribute float aPlaten;\nvarying float vPlaten;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vPlaten = aPlaten;`);
  sh.fragmentShader = 'varying float vPlaten;\n' + sh.fragmentShader
    .replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      float rubber = step(.5, vPlaten);
      float typed = 1. - smoothstep(.60, .88, abs(2. * vPlaten - 3.));
      // Keep a trace of the scan so the roller is not a plain tube.
      float scan = clamp(dot(diffuseColor.rgb, vec3(.33)), 0., .12);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.0070, .0072, .0076), vec3(.0125, .0125, .0128), typed) * (.88 + 2. * scan), rubber);
      roughnessFactor = mix(roughnessFactor, mix(.68, .76, typed), rubber);
      metalnessFactor *= 1. - rubber;
      polished = 1. - .92 * rubber;`)
    // The desk lamp hangs half a metre away. Keep its wide highlight graphite.
    .replace('#include <lights_physical_fragment>', `
      #include <lights_physical_fragment>
      material.specularColor *= 1. - .62 * rubber;`)
    .replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(mix(normal, nonPerturbedNormal, .7 * rubber));`);
}

// The shade overhangs its foot. Measure the base in lamp coordinates
// and carry it through the same transform as the moving lamp.
export function finishTable(desk,lamp,grain,anisotropy,camera,weight,slab) {
  const seen = new Set();
  desk.traverse(o=>{
    const m=o.material;
    if(!o.isMesh || m.name!=='Desk' || seen.has(m))return;
    seen.add(m);
    for(const tex of [m.map,m.normalMap,m.roughnessMap])if(tex){
      tex.anisotropy=Math.min(8,anisotropy);
      tex.needsUpdate=true;
    }
    // The desk lamp is the only shadow-casting spot. Reuse its visibility
    // for the fill light that would otherwise wash out small silhouettes.
    // It is needed on every face, also on those turned away from the bulb.
    const lights = ShaderChunk.lights_fragment_begin.replace(
      /directLight\.color \*= (.*spotShadowMap.*);/,
      (_, test) => `lampVisibility = ${test.replace(' && LIT_SIDE', '')}; directLight.color *= lampVisibility;`);
    m.customProgramCacheKey=()=>'desk-hide';
    m.onBeforeCompile=sh=>{
      sh.uniforms.lampPresent={get value(){return camera.layers.test(lamp.group.layers);}};
      sh.uniforms.weightFrame={value:weight.group.matrixWorld};
      sh.uniforms.weightPresent={get value(){return weight.group.visible && camera.layers.test(weight.group.layers);}};
      sh.uniforms.footTransform={value:lamp.group.matrixWorld};
      sh.uniforms.hideGrain={value:grain};
      sh.uniforms.bulbCenter={value:lamp.light.position};
      sh.uniforms.chainMatrix={value:lamp.chain.matrixWorld};
      sh.uniforms.dropLength=lamp.drop;
      sh.uniforms.lampPower=lamp.uOn;
      sh.uniforms.skyExposure=skyExposure;
      sh.vertexShader='uniform mat4 weightFrame; varying vec3 vSlab; uniform mat4 footTransform,chainMatrix; uniform vec3 bulbCenter; uniform float dropLength; varying vec3 vTable,vFoot; varying vec2 vDrop;\n'+sh.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vTable=(modelMatrix*vec4(transformed,1.)).xyz;
        vSlab=transpose(mat3(weightFrame))*(vTable-weightFrame[3].xyz);
        vFoot=(footTransform*vec4(-.00032,0.,-.03454,1.)).xyz;
        // Project the pull onto the desktop from the centre of the bulb.
        vec3 bulb=(footTransform*vec4(bulbCenter,1.)).xyz;
        vec3 tip=(chainMatrix*vec4(0.,-dropLength+.009,0.,1.)).xyz;
        vec2 axis=normalize(footTransform[0].xz);
        vec2 hit=bulb.xz+(tip.xz-bulb.xz)*(bulb.y-vFoot.y)/max(.06,bulb.y-tip.y);
        vec2 delta=vTable.xz-hit;
        vDrop=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));`);
      sh.fragmentShader='uniform bool weightPresent; varying vec3 vSlab; uniform bool lampPresent; uniform float lampPower; varying vec2 vDrop; uniform sampler2D hideGrain; varying vec3 vTable,vFoot; uniform float skyExposure;\n'+southWindows+sh.fragmentShader
        .replace('#include <lights_fragment_begin>', 'float lampVisibility=1.;\n'+lights)
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          // Soften the large, baked bumps and recover fine calfskin grain.
          float top=smoothstep(.90,.965,vTable.y)*smoothstep(.87,.98,(vec4(nonPerturbedNormal,0.)*viewMatrix).y);
          // Average the finest pores over a slightly larger footprint.
          // Sharp specular peaks otherwise sparkle as the desk moves
          // across the pixel grid during a turn.
          vec2 pores=texture2D(hideGrain,vTable.xz*6.4,.55).rg*2.-1.;
          vec3 small=mat3(viewMatrix)*vec3(pores.x,0.,pores.y);
          normal=normalize(mix(normal,nonPerturbedNormal,.24*top)+small*.29*top);
          roughnessFactor=mix(roughnessFactor,.53+.045*pores.x,top*.44);`)
        .replace('#include <opaque_fragment>', `
          float edge=length(vTable.xz-vFoot.xz)-.101;
          if(top>0.){
            // The hide under the shade glows: a warm pool around the foot,
            // with the light caught on the crests of the grain. It belongs to
            // the lamp, moves with it and goes out with it.
            float pool=lampPresent ? top*lampPower*lampVisibility*(1.-smoothstep(.10,1.05,edge)) : 0.;
            outgoingLight*=1.+.36*pool;
            outgoingLight+=.30*pool*reflectedLight.directSpecular;
            // Outside it, by day, the sky lies on the wax like a cold breath.
            vec3 toEye=normalize(vViewPosition);
            float graze=1.-clamp(dot(normal,toEye),0.,1.);
            outgoingLight+=vec3(.034,.046,.064)*top*max(0.,skyExposure-.085)*(1.-pool)
              *(.30+.70*southern(normal,toEye))*graze*graze*calmed(normal);
          }
          float occlusion=.62*(1.-smoothstep(-.006,.009,edge))+.33*(1.-smoothstep(-.016,.046,edge));
          // Contact with the malachite foot, even in the shade of a mullion.
          // As it lifts, the real cast shadows take over.
          if(weightPresent && top>0. && abs(vSlab.y)<.056){
            float lift=max(0.,-vSlab.y);
            vec2 q=abs(vSlab.xz)-vec2(${slab.w/2},${slab.d/2})+.004;
            float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.004;
            float ao=1.-smoothstep(-.005-lift*.36,.015+lift*.6,d);
            outgoingLight*=1.-top*ao*.71*(1.-smoothstep(.0,.055,lift));
          }
          if(lampPresent && top>0.){
            float fill=1.-smoothstep(.45,1.12,edge);
            outgoingLight*=1.-.39*fill*top*lampPower*(1.-lampVisibility);
            // The small pull intercepts only a fraction of the broad liner.
            vec2 penumbra=vDrop/vec2(.049,.027);
            float soft=.108*lampPower*exp(-dot(penumbra,penumbra));
            outgoingLight*=1.-(occlusion+soft)*top*(1.-smoothstep(.001,.036,abs(vTable.y-vFoot.y)));
          }
          #include <opaque_fragment>`);
    };
    filterHighlights(m, 'desk');
  });
}

// Old brass has a satin finish in the recesses and a paler burnish
// where the raised edges have been handled.
function brass(sh) {
  sh.fragmentShader=roofReflection+southWindows+sh.fragmentShader
    .replace('#include <color_fragment>',`
      #include <color_fragment>
      float wear=smoothstep(.07,.44,diffuseColor.r);
      diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.74,.81,.85),
        diffuseColor.rgb*vec3(1.04,1.1,1.2),wear)+vec3(.011,.007,.003);`)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(.67*roughnessFactor+.19-.072*wear,.28,.56);`)
    .replace('#include <opaque_fragment>',`
      {
        // Handled edges answer the lamp in pale champagne; at the very centre
        // of a highlight old brass has no colour left.
        vec3 shine=reflectedLight.directSpecular;
        float hot=max(shine.r,max(shine.g,shine.b));
        hot/=1.+.55*hot;
        outgoingLight+=vec3(.40,.345,.255)*hot*(.25+.75*wear)*calmed(normal);
        float level=dot(outgoingLight,vec3(.2126,.7152,.0722));
        outgoingLight=mix(outgoingLight,level*vec3(1.14,.98,.76),.42*smoothstep(.22,1.1,hot));
      }
      outgoingLight+=skylight(normal,normalize(vViewPosition),roughnessFactor*.75)
        *vec3(.146,.119,.082)*envMapIntensity;
      #include <opaque_fragment>`);
}

const hardware = new Set(['Base_maquina','Rodillo','Tuercas','Reglas']);
export function finishDesk(environment,lamp,tw) {
  const finishes = new Map(), at = new Vector3();
  // The bulb travels with the lamp.
  const bulbAt = { get value() { return at.setFromMatrixPosition(lamp.light.matrixWorld); } };
  const polish=(mat,k,patch)=>{
    if(finishes.has(mat))return;
    // With an implicit envMap Three uses the scene intensity for all materials.
    // Share the same probe explicitly to control the balance on small objects.
    mat.envMap=environment;
    const original=mat.onBeforeCompile;
    const key=mat.customProgramCacheKey();
    mat.onBeforeCompile=function(sh,renderer){
      original.call(this,sh,renderer);
      sh.uniforms.skyExposure=skyExposure;
      sh.uniforms.uOn=lamp.uOn;
      Object.assign(sh.uniforms,{moonGlow,bulbAt});
      patch(sh);
    };
    mat.customProgramCacheKey=()=>key+patch.name;
    mat.needsUpdate=true;
    finishes.set(mat,k);
  };
  for(const o of lamp.glass){
    const m=o.material;
    m.color.set(0xffffff);
    m.metalness=0; m.roughness=.19;
    m.normalScale.multiplyScalar(.32);
    m.roughnessMap=m.metalnessMap=m.aoMap=null;
    polish(m,.97,opaline);
  }
  lamp.group.traverse(o=>{
    if(!o.isMesh || !o.material.isMeshStandardMaterial || lamp.glass.includes(o))return;
    if(o.name==='defaultMaterial_35'){
      // The little opal bulb shares a texture atlas with the brass socket.
      const bulb=o.material=o.material.clone();
      bulb.emissive.set(0xffdc99);
      bulb.onBeforeCompile=sh=>{
        sh.uniforms.uOn=lamp.uOn;
        sh.fragmentShader='uniform float uOn;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n totalEmissiveRadiance *= 2.8*uOn;');
      };
    }else polish(o.material,1.14,brass);
  });
  const filtered = new Set();
  tw?.group.traverse(o=>{
    const m=o.material;
    if (!o.isMesh) return;
    // gl_VertexID identifies the three corners only in a triangle list.
    if (o.geometry.index && m.normalMap && fineMetal(m)) {
      o.geometry = o.geometry.toNonIndexed();
    }
    if(filtered.has(m) || !(hardware.has(m.name) || m.name==='Teclas'))return;
    filtered.add(m);
    if(hardware.has(m.name))polish(m,m.name==='Base_maquina'?1.93:1.57,m.name==='Rodillo'?roller:metal);
    filterHighlights(m, 'metal');
  });
  return (intensity,day,film=0)=>{
    skyExposure.value=.085+.915*day;
    moonGlow.value=(1-day)**5*(1-.88*film);
    for(const [mat,k] of finishes)mat.envMapIntensity=k*intensity;
  };
}
