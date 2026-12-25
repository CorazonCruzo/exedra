// A sheet of paper on its way across the gutter: how far each part of it has
// come, the shape it takes between the two resting pages, and how something so
// thin takes the light. Shared by the book and the folder.
import { ShaderChunk } from 'three';

const { PI, min, max, abs, pow, sin, cos, sqrt } = Math;
const clamp = (x, a, b) => min(b, max(a, x));
const ss = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// ——— The movement ———
// p is the way of the whole sheet, 0 at rest and 1 on the other side; along the
// sheet u runs from the gutter to the fore-edge. The two ends exchange
// the early and late paths p ± p(1-p). A delayed third path, the belly,
// makes the tangent turn twice along the sheet as it crosses the vertical.
// Wind is signed in the direction of the stroke. A riffle must share one
// profile across the fan, independent of the individual flight times.
export const LEAN = .061, LEAN_FAST = .035;
export const HOVER = .15;
export class Stroke {
  set(p, wind = 0) {
    const h = p * (1 - p), roll = 2 * ss((p - .06) / .92) - 1;
    const cushion = (.68 + .30 * wind) * ss((p - .55) / .45);
    this.root = p + h * roll;
    this.edge = p - h * (roll + cushion + .72 * h * wind);
    this.bow = (.045 + .089 * wind) * 16 * h * h;
    return this;
  }
  static bend(u) { return pow(u, 1.55); }
  static arch(u) { return 4 * u * (1 - u); }
  at(bend, arch) { return clamp(this.root + (this.edge - this.root) * bend - this.bow * arch, 0, 1); }
  // Keep some twist on the way down, but release it before contact.
  static give(u, q) { const x = 4 * q * (1 - q); return u * x * sqrt(sqrt(x)); }
}
// The lean of a row: ahead where the sheet is held, behind at the farther corner. Held in the middle it bends half as far, over half the width.
export const lean = (z, held = 1) => (1 - 2 * pow(abs(z - held) / (1 + abs(held)), 1.15)) * (1 + abs(held)) / 2;

// ——— The shape ———
// The two resting places of a sheet, right (R) and left (L), as polylines from
// the gutter outwards: x, y, distance along the paper s, tangent t (an angle,
// growing from right to left). The sheet gets the nodes of both, so at either
// end it lies on them exactly: no step in place, slope or print when it lands.
export class Between {
  constructor(nodes) {
    const n = this.n = 2 * nodes - 2;
    for (const key of ['s', 'u', 'bend', 'arch', 'aR', 'aL', 'lR', 'lL', 'tR', 'tL']) this[key] = new Float64Array(n);
    this.x = [0, 0]; this.y = [0, 0];
  }
  set(R, L) {
    const { n, s } = this, last = R.s.length - 1;
    for (let k = 0, a = 0, b = 1; k < n; k++) s[k] = b >= last || R.s[a] <= L.s[b] ? R.s[a++] : L.s[b++];
    for (let k = 0; k < n; k++) {
      const u = this.u[k] = s[k] / s[n - 1];
      this.bend[k] = Stroke.bend(u); this.arch[k] = Stroke.arch(u);
    }
    this.side(R, last, this.aR, this.lR, this.tR); this.side(L, last, this.aL, this.lL, this.tL);
    this.x[0] = R.x[0]; this.y[0] = R.y[0]; this.x[1] = L.x[0]; this.y[1] = L.y[0];
    return this;
  }
  // Angle and true length of every piece, tangent at every node.
  side(P, last, angle, length, tangent) {
    const { n, s } = this;
    for (let k = 0, i = 0, a = NaN, chord = 0; k < n; k++) {
      while (i < last - 1 && P.s[i + 1] <= s[k]) { i++; a = NaN; }
      const ds = P.s[i + 1] - P.s[i];
      if (a !== a) {
        const dx = P.x[i + 1] - P.x[i], dy = P.y[i + 1] - P.y[i];
        chord = Math.hypot(dx, dy); a = Math.atan2(dy, dx); if (a < -PI / 2) a += 2 * PI;
      }
      const f = ds > 0 ? (s[k] - P.s[i]) / ds : 1;
      tangent[k] = P.t[i] + (P.t[i + 1] - P.t[i]) * f;
      angle[k] = a; length[k] = k < n - 1 && ds > 0 ? chord * (s[k + 1] - s[k]) / ds : 0;
    }
  }
}

// The sheet itself: `rows` rails from head to tail over the nodes of a Between.
export class Sheet {
  constructor(nodes, rows, half) {
    this.n = 2 * nodes - 2; this.rows = rows; this.half = half; this.stroke = new Stroke();
    for (const key of ['w', 'x', 'y', 't', 'nx', 'ny', 'nz']) this[key] = new Float64Array(this.n * rows);
    this.q = new Float64Array(this.n); this.give = new Float64Array(this.n);
    this.u = null;
  }
  // dir: 1 from right to left, −1 back; held: the row by which it is led; tilt: LEAN.
  pose(b, p, dir, held = 1, tilt = LEAN, wind = 0) {
    const { n, rows, q, give, w, x, y, t, nx, ny, nz } = this, way = this.stroke.set(p, wind), dz = 2 * this.half / (rows - 1);
    this.u = b.u;
    for (let k = 0; k < n; k++) { q[k] = way.at(b.bend[k], b.arch[k]); give[k] = Stroke.give(b.u[k], q[k]); }
    for (let r = 0; r < rows; r++) {
      const g = tilt * lean(2 * r / (rows - 1) - 1, held), o = r * n;
      for (let k = 0; k < n; k++) { const v = q[k] + g * give[k]; w[o + k] = dir > 0 ? v : 1 - v; }
      let px = b.x[0] + (b.x[1] - b.x[0]) * w[o], py = b.y[0] + (b.y[1] - b.y[0]) * w[o];
      for (let k = 0; k < n; k++) {
        const v = w[o + k]; x[o + k] = px; y[o + k] = py; t[o + k] = b.tR[k] + (b.tL[k] - b.tR[k]) * v;
        if (k === n - 1) break;
        const m = (v + w[o + k + 1]) / 2, a = b.aR[k] + (b.aL[k] - b.aR[k]) * m, l = b.lR[k] + (b.lL[k] - b.lR[k]) * m;
        px += cos(a) * l; py += sin(a) * l;
      }
    }
    // The normal: across the tangent and across the slope from row to row.
    for (let r = 0; r < rows; r++) {
      const o = r * n, lo = max(r - 1, 0), hi = min(r + 1, rows - 1), d = 1 / ((hi - lo) * dz);
      for (let k = 0; k < n; k++) {
        const c = cos(t[o + k]), s = sin(t[o + k]);
        const a = (x[hi * n + k] - x[lo * n + k]) * d, e = (y[hi * n + k] - y[lo * n + k]) * d, z = a * s - e * c, f = 1 / sqrt(1 + z * z);
        nx[o + k] = -s * f; ny[o + k] = c * f; nz[o + k] = z * f;
      }
    }
    return this;
  }
}

// ——— The light ———
// A sheet has no thickness: both its faces stand in the shadow map at one
// depth, and three.js looks the shadow up from the side of the normal, so the
// face turned away from the lamp would stand in its own shadow and a slanting
// one in stripes. Look it up from the side of the light instead, on either
// face, and as much nearer to the light as the slope needs for the 4 × 4 texels
// of the filter (2.2 of them to a side). The step along the light moves no
// shadow edge, only the depth it is compared with. Near the edge-on position
// the normal gives way smoothly, so nothing jumps when the sheet passes it.
// sheetLag (metres, zero unless set): the map is a frame old, and the sheet
// must not stand in the shadow of itself as it was then (`stale` in book.js).
const BIAS = `
  uniform float sheetLag;
  vec3 sheetBias( vec3 n, vec3 light, float texel, float bias, float lag ) {
    float d = dot( n, light ), b = bias * clamp( 6. * d, - 1., 1. );
    float slack = max( 2.2 * texel * sqrt( max( 1. - d * d, 0. ) ) - abs( b ), 0. ) / max( abs( d ), .02 );
    return n * b + light * ( min( slack, min( 6. * texel, .02 ) ) + lag );
  }
  vec3 sheetSun( mat4 m, vec3 n, float bias, float size ) {
    vec3 across = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x ), away = vec3( m[ 0 ].z, m[ 1 ].z, m[ 2 ].z );
    return sheetBias( n, - normalize( away ), 1. / ( length( across ) * size ), bias, sheetLag );
  }
  // The lamp stands where the planes of equal u and of equal v meet.
  vec3 sheetSpot( mat4 m, vec3 p, vec3 n, float bias, float size ) {
    vec4 q = m * vec4( p, 1. );
    float w = abs( q.w ) < 1e-4 ? 1e-4 : q.w;
    vec3 away = vec3( m[ 0 ].w, m[ 1 ].w, m[ 2 ].w );
    vec3 a = vec3( m[ 0 ].x, m[ 1 ].x, m[ 2 ].x ) - away * q.x / w, b = vec3( m[ 0 ].y, m[ 1 ].y, m[ 2 ].y ) - away * q.y / w;
    vec3 light = normalize( cross( a, b ) );
    if ( dot( light, away ) > 0. ) light = - light;
    return sheetBias( n, light, abs( w ) / ( length( a ) * size ), bias, min( sheetLag, .5 * abs( w ) ) );
  }
`;
const SUN = 'shadowWorldNormal * directionalLightShadows[ i ].shadowNormalBias', SPOT = 'shadowWorldNormal * spotLightShadows[ i ].shadowNormalBias';
export function thinSheet(sh) {
  sh.vertexShader = sh.vertexShader.replace('void main() {', () => BIAS + 'void main() {').replace('#include <shadowmap_vertex>', () => ShaderChunk.shadowmap_vertex
    .replace(SUN, 'sheetSun( directionalShadowMatrix[ i ], shadowWorldNormal, directionalLightShadows[ i ].shadowNormalBias, directionalLightShadows[ i ].shadowMapSize.x )')
    .replace(SPOT, 'sheetSpot( spotLightMatrix[ i ], worldPosition.xyz, shadowWorldNormal, spotLightShadows[ i ].shadowNormalBias, spotLightShadows[ i ].shadowMapSize.x )'));
}
// Paper lets some of the light through: a lamp behind the sheet counts with this
// weight (GLSL) and comes out a little warmer; what the sheet reflects keeps its colour. BACKLIT keeps such lamps, and their shadows, in the sum (LIT_SIDE
// and THROUGH in room.js).
export function translucent(sh, weight) {
  sh.fragmentShader = '#define BACKLIT\n' + sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', () => ShaderChunk.lights_physical_pars_fragment.replace(
    'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tvec3 irradiance = dotNL * directLight.color;',
    `float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tvec3 irradiance = ( dotNL + ${weight} * saturate( dot( - geometryNormal, directLight.direction ) ) * vec3( 1., .955, .86 ) ) * directLight.color;`));
}
