// The living things of the hall: six old plants, collected one by one over the
// decades, each in the pot it happened to come home with. Every leaf is a
// sculpted surface with its own outline. Nothing is cut out of a picture, so
// the leaves are opaque, cover the window exactly and cost no overdraw.
//
// A plant is one group of two to four meshes: `green` (leaves, stems and the
// soil, on one shared sheet of textures), the pot, and for some a stand, brass
// or blooms.
// Metres, y up; the origin is on the floor under the middle of the pot. Towards
// −z is the light the crown leans to, towards +z the room.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { timber } from './joinery.js';
import { metricUV } from './util.js';
import { leafy } from './finishes.js';

const { PI, sin, cos, min, max, abs, pow, sqrt, hypot, floor, ceil, exp, round } = Math;
const clamp = (x, a, b) => min(b, max(a, x)), mix = (a, b, t) => a + (b - a) * t, deg = PI / 180;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const tones = new Map(), hex = c => { let t = tones.get(c); if (!t) tones.set(c, t = [c >> 16 & 255, c >> 8 & 255, c & 255]); return t; };
function seeded(a) {
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// What grows where. `height` includes the pot; `keep` is how far a crown may
// reach over the walk (+z) and towards the glass or the railing (−z), `reach`
// how far to any side: the two to the right of the desk stand close together.
// `under` is the colour of the other side of the leaves, where it is not green.
export const PLANTS = {
  camellia: { species: 'camellia', vessel: 'celadon', height: 1.38, transmission: .13, keep: [-.50, .225] },
  gallery: { species: 'aspidistra', vessel: 'bronze', height: 1.02, transmission: .16, keep: [-.47, .50] },
  rex: { species: 'begonia', vessel: 'slate', height: .70, scale: 1.11, transmission: .12, keep: [-.40, .40], reach: .40, under: [.35, .20, .195] },
  nidus: { species: 'asplenium', vessel: 'terracottaStand', height: 1.40, transmission: .19, keep: [-.54, .54], reach: .54 },
  fig: { species: 'ficus', vessel: 'walnut', height: 2.00, scale: 1.17, transmission: .10, keep: [-.72, .72] },
  lounge: { species: 'aspidistra', vessel: 'bottle', height: 1.18, transmission: .16, keep: [-.60, .60], full: true },
};
// The camellia is the only one that flowers, and only under a winter or a spring sky.
export const inBloom = vista => vista === 'winter' || vista === 'spring';
// True when something appeared or went: the shadows and the mirror are then due.
export function setSeason(plant, vista) {
  const blooms = plant.getObjectByName('blooms'), on = inBloom(vista);
  if (!blooms || blooms.visible === on) return false;
  blooms.visible = on;
  return true;
}

// ——— Textures ———
// Smooth noise on a lattice, 0…1. It repeats after `px` by `py` cells.
function noise(seed) {
  const N = 128, knots = Float32Array.from({ length: N * N }, seeded(seed));
  return (x, y, px = N, py = N) => {
    let i = floor(x), j = floor(y), s = x - i, t = y - j, i1, j1;
    s *= s * (3 - 2 * s); t *= t * (3 - 2 * t);
    if (px === N) { i &= N - 1; i1 = i + 1 & N - 1; } else { i = (i % px + px) % px; i1 = i + 1 === px ? 0 : i + 1; }
    if (py === N) { j &= N - 1; j1 = j + 1 & N - 1; } else { j = (j % py + py) % py; j1 = j + 1 === py ? 0 : j + 1; }
    j *= N; j1 *= N;
    const a = knots[j + i], b = knots[j1 + i], c = a + (knots[j + i1] - a) * s;
    return c + (b + (knots[j1 + i1] - b) * s - c) * t;
  };
}
const n1 = noise(41), n2 = noise(97), n3 = noise(613);
// What a painter leaves in a pixel: colour (sRGB), height in pixels, polish, and
// how much light the place lets through (nothing for wood and soil).
const R = 0, G = 1, B = 2, H = 3, GLOSS = 4, THIN = 5;
const lay = (o, c) => { o[R] = c[0]; o[G] = c[1]; o[B] = c[2]; };
const glaze = (o, c, t) => { o[R] += (c[0] - o[R]) * t; o[G] += (c[1] - o[G]) * t; o[B] += (c[2] - o[B]) * t; };
const line = (d, w) => { d /= w; return d > 3 || d < -3 ? 0 : exp(-d * d); };

// A begonia leaf is lopsided: a great ear on one side of the stalk, a small one on the other. How far the margin is from
// the stalk, every 15° from the tip round to the notch between the ears; the tip is 1. The painter and the sculptor share it.
const GREAT = [1, .81, .71, .665, .64, .62, .60, .575, .54, .495, .435, .33, .11], SMALL = [1, .775, .64, .555, .495, .445, .405, .365, .33, .295, .255, .20, .11];
const EAR = { x0: -.42, x1: 1.03, y0: -.46, y1: .64, veins: [0, 34, 71, 110, 150, -32, -72, -116, -156].map(e => e * deg) };
function oblique(angle) {
  const list = angle < 0 ? SMALL : GREAT, x = min(abs(angle) / PI, 1) * 12, i = min(floor(x), 11), t = x - i, at = q => list[clamp(q, 0, 12)], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

const DEEP = hex(0x293d2b), MOSS = hex(0x34452b), OLIVE = hex(0x435638);
const RIB = hex(0x8d9864), VEIN = hex(0x66774c), WORN = hex(0x7d7440), DRY = hex(0x7b6340);
// u runs from the stalk to the tip, v across from −1 to 1, k is the variant: the later ones are older.
const PAINT = {
  // A leathery camellia leaf: seven pairs of arching veins, each looping into the next before the margin.
  camellia(u, v, k, o) {
    const a = abs(v), lag = .13 * a + .12 * a * a, wander = n1(u * 7 + k * 19, v * 4 + 9) - .5;
    const way = (u - .05 - lag + .016 * wander) * 8 + (v < 0 ? 0 : .5), f = way - floor(way), d = min(f, 1 - f) / 8;
    const live = smooth(-.03, .05, u - lag) * (1 - smooth(.88, .99, u)) * (1 - smooth(.74, .93, a));
    const loop = line(a - .80 + .10 * cos(2 * PI * f), .035) * .5 * smooth(.1, .25, u) * (1 - smooth(.8, .92, u));
    const vein = max(line(d, .0085) * live * (1 - .4 * a), loop), mid = line(v, .070 * (1.06 - .78 * u));
    const cell = n2(u * 58 + k * 31, v * 27), net = 1 - 2 * abs(cell - .5), mottle = n1(u * 5 + k * 11, v * 2.6 + 40) * .65 + n1(u * 15, v * 7 + k * 23) * .35;
    lay(o, DEEP); glaze(o, MOSS, smooth(.25, .75, mottle));
    glaze(o, OLIVE, .22 * smooth(.45, .9, n2(u * 9 + 50, v * 5 + k * 17)));
    glaze(o, [24, 37, 27], .30 * net * net * (1 - vein));
    glaze(o, VEIN, .44 * vein); glaze(o, RIB, .78 * mid);
    const rim = smooth(.90, 1.03, a + .09 * (n1(u * 11 + k * 5, 70 + v) - .5)) * (.18 + .13 * k);
    glaze(o, WORN, rim);
    // An old leaf yellows a little from one side, and collects a few specks.
    if (k > 1) glaze(o, WORN, .16 * (k - 1) * smooth(.45, .9, n1(u * 2.2 + k * 7, v * 1.3 + 30)));
    if (k === 3) glaze(o, DRY, .6 * smooth(.955, .985, n2(u * 34 + 7, v * 17 + 90)));
    o[H] = 5.2 * sqrt(sin(PI * f)) * live + 6 * mid + 1.1 * net - 1.5 * loop;
    o[GLOSS] = clamp(.462 + .055 * (mottle - .5) + .045 * vein + .05 * mid + .025 * k * n3(u * 6, v * 4) + .05 * rim, .43, .57);
    o[THIN] = 1 - .72 * mid - .30 * vein;
  },
  // The rubber fig: one strong olive rib and some thirty fine veins, almost square to it, that only the polish shows.
  ficus(u, v, k, o) {
    const a = abs(v), way = (u - .115 * a - .05 * a * a + .006 * (n1(u * 9, v * 5 + k * 13) - .5)) * 33 + (v < 0 ? 0 : .5), f = way - floor(way), d = min(f, 1 - f) / 33;
    const live = (1 - smooth(.86, .97, a)) * smooth(-.01, .05, u - .1 * a), fine = line(d, .0042) * live * (.55 + .45 * n2(u * 30 + k, v * 3));
    const mid = line(v, .056 * (1.08 - .74 * u)), groove = line(a - .085 * (1.08 - .74 * u), .028);
    const mottle = n1(u * 4 + k * 29, v * 2.4) * .7 + n1(u * 13 + 8, v * 7 + k * 3) * .3, edge = line(a - .945, .018);
    lay(o, DEEP); glaze(o, MOSS, smooth(.3, .8, mottle)); glaze(o, OLIVE, .20 * smooth(.5, .95, n2(u * 7 + k * 9, v * 4 + 33)));
    glaze(o, VEIN, .20 * fine + .16 * edge); glaze(o, [25, 38, 28], .35 * groove);
    glaze(o, k ? hex(0x837252) : hex(0x7c8059), .66 * mid);
    // The rib of a young leaf keeps some of the red of its sheath.
    glaze(o, hex(0x7c4a3a), (k ? .42 : .12) * mid * (1 - smooth(.1, .8, u)));
    glaze(o, WORN, smooth(.93, 1.02, a + .05 * (n1(u * 14, 20 + v) - .5)) * .34);
    if (k) glaze(o, DRY, .5 * smooth(.965, .99, n2(u * 40 + 3, v * 16 + 60)));
    o[H] = 9 * mid - 3.4 * groove + 1.1 * sqrt(sin(PI * f)) * live + 1.4 * n2(u * 22, v * 9 + 5);
    o[GLOSS] = clamp(.385 + .06 * (mottle - .5) + .05 * fine + .06 * mid + .035 * k, .35, .49);
    o[THIN] = 1 - .8 * mid - .22 * fine;
  },
  // Cast-iron plant: the veins run the whole length, gathering towards both ends.
  aspidistra(u, v, k, o) {
    const a = abs(v), bent = v * 15 + .5 * (n1(u * 3 + k * 9, v * 2) - .5), f = bent - floor(bent), d = min(f, 1 - f), main = abs(round(bent)) % 4 === 2 ? 1 : .42;
    const vein = line(d, .10) * main * (1 - smooth(.93, 1, a)), mid = line(v, .045 * (1.1 - .55 * u));
    const streak = n2(u * 5 + k * 3, v * 44 + 7), thread = n3(u * 9 + k, v * 88), mottle = n1(u * 7 + k * 21, v * 2.2 + 11) * .6 + n1(u * 19 + 5, v * 5 + k * 7) * .4;
    lay(o, DEEP); glaze(o, MOSS, smooth(.25, .8, mottle * .6 + streak * .4)); glaze(o, OLIVE, .30 * smooth(.62, .95, streak) * smooth(.3, .7, mottle));
    glaze(o, [25, 38, 27], .28 * smooth(.45, .9, thread));
    glaze(o, VEIN, .30 * vein); glaze(o, RIB, .50 * mid);
    const rim = smooth(.93, 1.02, a + .07 * (n1(u * 26 + k * 5, 50 + v) - .5));
    glaze(o, WORN, rim * (.22 + .2 * k));
    // An old leaf dries from the very tip, with a yellow line before the brown.
    const dead = u + .022 * (streak - .5) - (k ? .955 : 1.02);
    glaze(o, WORN, .7 * smooth(-.03, .0, dead)); glaze(o, DRY, .9 * smooth(-.004, .012, dead));
    o[H] = 2.0 * sqrt(sin(PI * f)) * main + 5.5 * mid + 1.6 * thread + 3.5 * n1(u * 24 + k * 6, v * 3 + 80);
    o[GLOSS] = clamp(.53 + .08 * (mottle - .5) + .035 * vein + .04 * mid + .04 * k + .09 * smooth(-.02, .01, dead), .48, .62);
    o[THIN] = 1 - .6 * mid - .26 * vein;
  },
  // The bird's-nest fern, in the green of its middle ring. Only half a frond is painted, v from the keel to
  // the margin: the two halves take a picture each, so the veins can be twice as fine. They stand close, slant
  // to the tip and leave the keel between shallow folds; the keel is ebony at the heart and pales to the tip.
  asplenium(u, v, k, o) {
    const a = abs(v * .5 + .5), slant = u - .062 * a + .014 * a * a + .0025 * (n1(u * 13 + k * 23, a * 3 + 5) - .5), way = slant * 92, f = way - floor(way), d = min(f, 1 - f);
    const live = smooth(.05, .17, a) * (1 - smooth(.90, .985, a)), vein = line(d, .17) * live * (.45 + .55 * n2(round(way) * .61, k * 7 + 2));
    const fold = .5 + .5 * sin(2 * PI * slant * 21 + 2.6 * (n1(u * 5 + k * 31, 40) - .5)), deep = smooth(.06, .30, a) * (1 - .45 * smooth(.80, 1, a)) * smooth(.02, .16, u) * (1 - smooth(.90, 1, u));
    const mottle = n1(u * 8 + k * 17, a * 1.6 + 4) * .6 + n1(u * 23 + 9, a * 4 + k * 5) * .4, keel = line(a, .105 * (1.12 - .72 * u)), flank = line(a - .17 * (1.1 - .6 * u), .075);
    lay(o, hex(0x465c36)); glaze(o, hex(0x33482b), .75 * smooth(.35, .85, mottle)); glaze(o, hex(0x5a7042), .55 * smooth(.45, .10, mottle));
    glaze(o, hex(0x263a22), .30 * deep * (1 - fold)); glaze(o, hex(0x647a49), .20 * deep * fold + .24 * vein);
    glaze(o, hex(0x74854f), .30 * flank * smooth(.04, .2, u)); glaze(o, hex(0x7c8350), .30 * smooth(.95, 1, a));
    glaze(o, blend(hex(0x1c130e), hex(0x4d4a2b), smooth(.35, .98, u)), .94 * keel * (1 - .45 * smooth(.6, 1, u)));
    glaze(o, hex(0x2a1c14), .85 * (1 - smooth(.0, .10, u)));
    // An older one has browned a little at the margin and at the tip, and carries a few specks.
    if (k) { glaze(o, WORN, .34 * smooth(.88, 1.02, a + .16 * (n1(u * 17, 61) - .5))); glaze(o, DRY, .5 * smooth(.965, .99, n2(u * 46 + 3, a * 9 + 70)) + .55 * smooth(.975, .995, u + .02 * (mottle - .5))); }
    o[H] = 4.4 * keel + 1.0 * vein + 2.6 * deep * fold + .8 * mottle;
    o[GLOSS] = clamp(.44 + .07 * (mottle - .5) - .05 * keel + .035 * vein + .025 * k, .38, .50);
    o[THIN] = 1 - .85 * keel - .22 * vein;
  },
  // The painted-leaf begonia. Its picture is the whole leaf laid flat, the stalk at (0, 0), the tip at (1, 0), so the veins can
  // run from the stalk to all sides: nine of them, each forking on its way. They are sunk, and the leaf swells between them.
  // From the heart outwards: dark green, a ring of old pewter that the veins break up, and dark velvet again, with a thread of wine at the edge.
  begonia(u, v, k, o) {
    const [x, y] = [mix(EAR.x0, EAR.x1, u), mix(EAR.y0, EAR.y1, v * .5 + .5)], r = hypot(x, y), angle = Math.atan2(y, x), t = r / oblique(angle);
    let d = 9;
    for (const ray of EAR.veins) {
      const turn = abs(angle - ray + .05 * sin(9 * t + 5 * ray)), fork = .60 * max(0, t - .44);
      d = min(d, turn * r, abs(turn - fork) * r + .004, abs(turn - .45 * fork) * r + .014 + .06 * max(0, .74 - t));
    }
    const width = .0125 * (1.35 - .65 * min(t, 1)), vein = line(d, width), cell = n2(x * 27 + k * 40, y * 27 + 60), net = 1 - 2 * abs(cell - .5), velvet = n3(x * 60 + 5, y * 60 + 70), slow = n1(x * 5 + k * 13 + 20, y * 5 + 20);
    const s = t + .15 * (slow - .5) + .10 * (n1(x * 17 + 30, y * 17 + k * 9 + 30) - .5) + .05 * (cell - .5), from = k ? .25 : .30, to = k ? .74 : .66;
    const pewter = smooth(from, from + .13, s) * (1 - smooth(to - .10, to + .05, s)) * (.30 + .70 * smooth(.006, .030, d)) * (.66 + .34 * smooth(.25, .65, .6 * cell + .4 * velvet));
    lay(o, hex(0x263a2a)); glaze(o, hex(0x2e4230), 1 - smooth(.12, .40, t)); glaze(o, hex(0x1c2c20), .45 * smooth(.4, .85, .5 * slow + .5 * velvet));
    glaze(o, hex(0x344a35), .35 * smooth(.02, .06, d) * smooth(.62, .85, t));
    glaze(o, hex(0x78826b), .94 * pewter); glaze(o, hex(0x8a9280), .32 * pewter * smooth(.5, .85, velvet));
    // A few drops of pewter have strayed over the edge of the ring.
    glaze(o, hex(0x6d7862), .50 * smooth(.66, .78, n2(x * 34 + 11, y * 34 + k * 21 + 40)) * smooth(to - .04, to + .04, s) * smooth(.95, .84, t));
    glaze(o, hex(0x203023), .74 * vein * smooth(.03, .10, r)); glaze(o, hex(0x56322a), .72 * vein * (1 - smooth(.08, .46, t)) + .62 * (1 - smooth(.012, .085, r)));
    glaze(o, hex(0x57302b), .62 * smooth(.945, .995, t + .02 * (cell - .5)));
    o[H] = 10 * smooth(0, .085, d) - 3 * vein + 1.3 * net * smooth(.01, .05, d) + .4 * velvet;
    o[GLOSS] = clamp(.70 - .045 * pewter + .05 * (velvet - .5) - .03 * vein, .62, .76);
    o[THIN] = 1 - .50 * vein - .16 * pewter;
  },
  // Round stems: v goes once around them, so everything here repeats after it.
  fig(u, v, k, o) {
    const w = v * .5 + .5, cork = n2(w * 16, u * 14, 16), crack = 1 - 2 * abs(n1(w * 9, u * 5 + 7, 9) - .5), warm = n1(w * 4, u * 6 + 20, 4);
    // Lenticels: short pale dashes across the bark.
    const pore = smooth(.70, .82, n3(w * 9, u * 74, 9)) * smooth(.25, .6, n2(w * 6, u * 11 + 50, 6));
    lay(o, hex(0x5d5140)); glaze(o, hex(0x776a54), .6 * cork); glaze(o, hex(0x4c4e34), .5 * smooth(.4, .8, warm)); glaze(o, hex(0x33291e), .60 * pow(crack, 7));
    glaze(o, hex(0x9c8f74), .62 * pore);
    o[H] = 2.6 * cork - 5 * pow(crack, 7) + 1.6 * n3(w * 30, u * 22, 30) + 2.2 * pore; o[GLOSS] = .74 + .14 * cork; o[THIN] = 0;
  },
  twig(u, v, k, o) {
    const w = v * .5 + .5, grain = n2(w * 14, u * 6, 14), patch = n1(w * 5, u * 9, 5);
    lay(o, hex(0x5b4c3c)); glaze(o, hex(0x74675a), .55 * smooth(.42, .85, patch)); glaze(o, hex(0x3b2f24), .60 * grain);
    glaze(o, hex(0x4c5439), .25 * smooth(.6, .9, n1(w * 6, u * 12 + 40, 6)));
    o[H] = 4 * grain + 2 * patch; o[GLOSS] = .72 + .12 * grain; o[THIN] = 0;
  },
  petiole(u, v, k, o) {
    const w = v * .5 + .5, streak = n2(w * 18, u * 4, 18), blot = n1(w * 4, u * 7, 4);
    lay(o, hex(0x3a4a2b)); glaze(o, hex(0x2b3a22), .6 * streak); glaze(o, hex(0x56613e), .30 * smooth(.45, .9, blot)); glaze(o, hex(0x4a4430), .45 * (1 - smooth(0, .22, u)));
    o[H] = 2 * streak; o[GLOSS] = .56 + .08 * blot; o[THIN] = .18;
  },
  // Old potting soil: crumbs of three sizes, darker where it is still damp, some fibre of peat.
  soil(u, v, k, o) {
    const x = u * 26, y = (v * .5 + .5) * 17, crumb = n1(x, y), fine = n2(x * 2.7, y * 2.7), dust = n3(x * 6, y * 6), damp = n1(x * .22 + 9, y * .22 + 4);
    const fibre = pow(1 - 2 * abs(n2(x * .55 + 40 + 2 * crumb, y * 1.5) - .5), 14);
    const h = .55 * crumb + .3 * fine + .15 * dust;
    lay(o, hex(0x231a14)); glaze(o, hex(0x46362a), smooth(.38, .78, h)); glaze(o, hex(0x130e0b), .55 * smooth(.45, .15, h)); glaze(o, hex(0x5c4a38), .5 * smooth(.72, .84, dust));
    glaze(o, hex(0x17110d), .45 * smooth(.45, .7, damp)); glaze(o, hex(0x6b5338), .4 * fibre);
    o[H] = 13 * h + 3 * fibre; o[GLOSS] = .97 - .12 * smooth(.45, .7, damp); o[THIN] = 0;
  },
  // Ivory with a breath of cream, the veins fanning out from the claw.
  petal(u, v, k, o) {
    const fan = v * (9 - 3 * u), f = fan - floor(fan), vein = line(min(f, 1 - f), .10) * (1 - smooth(.55, .95, u)), silk = n2(u * 6 + k * 7, v * 30), blush = n1(u * 4 + k * 23, v * 2);
    lay(o, hex(0xf0e7d3)); glaze(o, hex(0xf8f2e4), .6 * smooth(.3, .8, blush)); glaze(o, hex(0xe3d5b4), .30 * vein + .10 * silk);
    glaze(o, hex(0xe6cf94), .62 * (1 - smooth(.02, .42, u))); glaze(o, hex(0xcdbb90), .28 * smooth(.90, 1.02, max(u, abs(v))) * (.5 + .5 * k));
    o[H] = 2.6 * vein + 1.2 * silk + 5 * n1(u * 5, v * 4 + k * 9); o[GLOSS] = .56 + .06 * silk; o[THIN] = 1 - .2 * vein;
  },
  // Unglazed stoneware for the foot of a glazed pot, burnt dark in the kiln.
  bisque(u, v, k, o) {
    const w = v * .5 + .5, grit = n2(u * 40, w * 40), stain = n1(u * 6, w * 5);
    lay(o, hex(0x766956)); glaze(o, hex(0x594d3e), .5 * smooth(.4, .9, stain)); glaze(o, hex(0x463c30), .5 * smooth(.78, .9, grit));
    o[H] = 1.5 * grit; o[GLOSS] = .86; o[THIN] = 0;
  },
  // Bud scales and the rolled sheath of the fig. The colour comes with the vertices.
  scale(u, v, k, o) {
    const w = v * .5 + .5, rib = n2(w * 20, u * 3, 20), blot = n1(w * 5, u * 5, 5);
    lay(o, hex(0xd8d4c4)); glaze(o, hex(0xa9a48e), .6 * rib); glaze(o, hex(0xf0ecdf), .4 * blot);
    o[H] = 2.4 * rib; o[GLOSS] = .50 + .08 * blot; o[THIN] = .12;
  },
};

// Where everything lies on the shared sheet: x, y, width, height in pixels.
// Around each picture its own colours run on for PAD pixels, for the mip levels.
const SHEET = 1024, PAD = 8;
const row = (n, x, y, w, h, across = n) => Array.from({ length: n }, (_, i) => [x + i % across * w, y + floor(i / across) * h, w, h]);
const TILES = {
  aspidistra: row(2, 0, 0, 1024, 152, 1), ficus: row(2, 0, 304, 512, 200), camellia: row(4, 0, 504, 256, 128),
  begonia: row(2, 0, 632, 256, 184), asplenium: row(2, 512, 632, 512, 56, 1), fig: row(1, 512, 744, 256, 72), twig: row(1, 768, 744, 256, 72),
  soil: row(1, 0, 816, 320, 208), petal: row(2, 320, 816, 240, 208), petiole: row(1, 800, 816, 224, 104), bisque: row(1, 800, 920, 112, 104), scale: row(1, 912, 920, 112, 104),
};
// From a place on a picture (both 0…1) to the sheet.
const spot = ([x, y, w, h], u, v) => [(x + PAD + u * (w - 2 * PAD)) / SHEET, (y + PAD + v * (h - 2 * PAD)) / SHEET];

// The hollows and ridges of `height` as a normal map. at(x, y) reads the height.
function slopes(at, out, o, x, y) {
  const dx = (at(x + 1, y) - at(x - 1, y)) * .5, dy = (at(x, y + 1) - at(x, y - 1)) * .5, k = 127.5 / hypot(dx, dy, 1);
  out[o] = round(127.5 - dx * k); out[o + 1] = round(127.5 - dy * k); out[o + 2] = round(127.5 + k); out[o + 3] = 255;
}
function texture(data, size, srgb, repeat) {
  const t = new T.DataTexture(data, size, size);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}
const blank = size => ({ size, map: new Uint8Array(size * size * 4), normal: new Uint8Array(size * size * 4), rough: new Uint8Array(size * size * 4), height: new Float32Array(size * size) });
function dab(s, i, o) {
  s.map[4 * i] = clamp(o[R], 0, 255); s.map[4 * i + 1] = clamp(o[G], 0, 255); s.map[4 * i + 2] = clamp(o[B], 0, 255); s.map[4 * i + 3] = 255;
  // Red: how thin the place is. Green: roughness. Blue: metal.
  s.rough[4 * i] = 255 * clamp(o[THIN], 0, 1); s.rough[4 * i + 1] = 255 * clamp(o[GLOSS], 0, 1); s.rough[4 * i + 2] = 255 * clamp(o[6], 0, 1); s.rough[4 * i + 3] = 255;
  s.height[i] = o[H];
}
const hang = (s, repeat) => ({ map: texture(s.map, s.size, true, repeat), normalMap: texture(s.normal, s.size, false, repeat), roughnessMap: texture(s.rough, s.size, false, repeat) });

// Both painters stop for breath after every few rows.
function* paintTile(s, [x0, y0, w, h], painter, k) {
  const o = new Float32Array(7), iw = w - 2 * PAD, ih = h - 2 * PAD;
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) { painter((x + .5 - x0 - PAD) / iw, 2 * (y + .5 - y0 - PAD) / ih - 1, k, o); dab(s, y * SHEET + x, o); }
    if (y % 8 === 0) yield;
  }
  const at = (x, y) => s.height[clamp(y, y0, y0 + h - 1) * SHEET + clamp(x, x0, x0 + w - 1)];
  for (let y = y0; y < y0 + h; y++) { for (let x = x0; x < x0 + w; x++) slopes(at, s.normal, 4 * (y * SHEET + x), x, y); if (y % 32 === 0) yield; }
}
function* paintWare(painter, size = 512) {
  const s = blank(size), o = new Float32Array(7), at = (x, y) => s.height[(y + size) % size * size + (x + size) % size];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) { o[6] = 0; o[THIN] = 0; painter((x + .5) / size, (y + .5) / size, o); dab(s, y * size + x, o); }
    if (y % 8 === 0) yield;
  }
  for (let y = 0; y < size; y++) { for (let x = 0; x < size; x++) slopes(at, s.normal, 4 * (y * size + x), x, y); if (y % 32 === 0) yield; }
  return hang(s, true);
}

// Distance to the nearest crack: the border between the cells of a scattering
// of points, in units of a cell. It repeats after `n` cells either way.
function cracks(seed, n) {
  const random = seeded(seed), px = Float32Array.from({ length: n * n }, random), py = Float32Array.from({ length: n * n }, random);
  return (x, y) => {
    const i = floor(x), j = floor(y); let a = 9, b = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const c = ((j + dj) % n + n) % n * n + ((i + di) % n + n) % n, d = hypot(i + di + px[c] - x, j + dj + py[c] - y);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return b - a;
  };
}
const WARES = {
  // Aged, deeply fired clay. v is the height of the pot, foot to lip: subtle
  // brown-grey mineral bloom sits where water stands, and the lip is worn by hands.
  clay(u, v, o) {
    const slow = n1(u * 5, v * 5, 5), mid = n1(u * 14, v * 15, 14), fine = n2(u * 52, v * 58, 52), grit = n3(u * 126, v * 127, 126), pock = smooth(.955, .995, grit) * smooth(.35, .7, mid), wheel = n2(u * 3, v * 96, 3);
    lay(o, hex(0x814634)); glaze(o, hex(0x90533d), .7 * smooth(.35, .85, slow)); glaze(o, hex(0x663626), .5 * smooth(.45, .9, mid)); glaze(o, hex(0x9a624b), .28 * smooth(.55, .9, fine));
    glaze(o, hex(0x4a2a1e), .45 * pock); glaze(o, hex(0x57402e), .28 * smooth(.55, .9, n1(u * 7, v * 4 + 30, 7)) * smooth(.5, 1, v));
    // The upper limit of the mineral bloom wanders, restrained and earthy.
    const tide = .30 + .20 * (n1(u * 6, 12, 6) - .5) + .10 * (n1(u * 17, 44, 17) - .5), lime = smooth(tide + .10, tide - .17, v) * smooth(.30, .72, .5 * mid + .3 * fine + .2 * slow + .10);
    glaze(o, hex(0x9c8e7d), .44 * lime); glaze(o, hex(0x928270), .18 * line(v - tide - .03, .018) * smooth(.4, .7, mid));
    o[H] = 1.3 * wheel + 1.3 * fine + .8 * grit - 2.4 * pock + 1.1 * lime; o[GLOSS] = clamp(.82 + .06 * (fine - .5) + .07 * lime - .06 * smooth(.9, 1, v), .72, .92);
  },
  // A thick old glaze, nearly white here: each pot brings its own green. A
  // wide net of cracks, a finer and fainter one inside it, and slow runs of glaze.
  crackle: (() => {
    const wide = cracks(7, 24), narrow = cracks(19, 52);
    return (u, v, o) => {
      const wx = .9 * (n1(u * 9, v * 9, 9, 9) - .5), wy = .9 * (n1(u * 9 + 3, v * 9 + 5, 9, 9) - .5), run = n2(u * 22, v * 3, 22, 3), cloud = n1(u * 5, v * 4, 5, 4);
      const a = wide(u * 24 + wx, v * 24 + wy), b = narrow(u * 52 + wx, v * 52 + wy), deep = 1 - smooth(.008, .055, a), fine = (1 - smooth(.01, .075, b)) * smooth(.35, .75, cloud);
      const k = 228 + 20 * (run - .5) + 18 * (cloud - .5);
      o[R] = k; o[G] = k + 2; o[B] = k;
      glaze(o, [112, 92, 66], .58 * deep * (.55 + .45 * n2(u * 30, v * 30, 30, 30))); glaze(o, [150, 134, 104], .26 * fine);
      o[H] = -1.6 * deep - .5 * fine + 5 * run + 3 * cloud; o[GLOSS] = .295 + .05 * cloud + .20 * deep + .06 * fine;
    };
  })(),
  // Bronze: the ridges and hollows are toned by the vertices, this is the skin.
  bronze(u, v, o) {
    const slow = n1(u * 6, v * 6, 6, 6), mid = n1(u * 19, v * 19, 19, 19), fine = n2(u * 70, v * 70, 70, 70), brush = n3(u * 8, v * 110, 8, 110), pit = smooth(.955, .995, n2(u * 100 + .5, v * 100, 100, 100)) * smooth(.3, .7, mid);
    const age = smooth(.35, .8, .55 * slow + .45 * mid), k = 206 - 66 * age + 22 * (fine - .5) + 12 * (brush - .5);
    o[R] = k; o[G] = k * .985; o[B] = k * .95; glaze(o, [58, 54, 46], .55 * pit); glaze(o, [98, 124, 104], .34 * age * smooth(.45, .85, mid));
    o[H] = .9 * brush + 1.8 * mid - 1.8 * pit; o[GLOSS] = clamp(.40 + .13 * age + .05 * (fine - .5) + .16 * pit, .34, .66); o[6] = clamp(.88 - .16 * age - .2 * pit, 0, 1);
  },
};

// Everything is painted once, in short steps, so that the splash screen keeps
// moving. Whoever needs a texture sooner has the rest finished on the spot.
const ready = {};
const painting = (function* () {
  const s = blank(SHEET);
  for (const [name, tiles] of Object.entries(TILES)) for (const [k, tile] of tiles.entries()) yield* paintTile(s, tile, PAINT[name], k);
  ready.leaves = hang(s, false);
  for (const [name, painter] of Object.entries(WARES)) ready[name] = yield* paintWare(painter);
})();
export async function prepareBotany() {
  for (;;) {
    const until = performance.now() + 7;
    while (performance.now() < until) if (painting.next().done) return;
    await new Promise(next => setTimeout(next));
  }
}
function skin(name, anisotropy) {
  while (!painting.next().done);
  for (const t of Object.values(ready[name])) t.anisotropy = max(t.anisotropy, anisotropy);
  return ready[name];
}

// ——— Shapes ———
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const UP = [0, 1, 0];
const towards = (az, el) => [cos(el) * cos(az), sin(el), cos(el) * sin(az)];
function bezier(a, b, c, d) {
  return {
    at(t) { const s = 1 - t, p = s * s * s, q = 3 * s * s * t, r = 3 * s * t * t, w = t * t * t; return [0, 1, 2].map(i => a[i] * p + b[i] * q + c[i] * r + d[i] * w); },
    along(t) { const s = 1 - t, p = s * s, q = 2 * s * t, r = t * t; return unit([0, 1, 2].map(i => (b[i] - a[i]) * p + (c[i] - b[i]) * q + (d[i] - c[i]) * r)); },
  };
}
// A shoot or a rib that sets off along `d` and then gives way to its own weight.
const bough = (from, d, length, sag) => bezier(from, add(from, d, length * .34), add(add(from, d, length * .70), UP, -sag * length * .34), add(add(from, d, length), UP, -sag * length));

// One list of vertices for everything of one material. `keep` presses what
// would lean out over the walk or into the glass softly back inside, `reach`
// what would come too far from the middle of the pot to any side.
class Body {
  constructor(keep = null, reach = 0) { this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; this.keep = keep; this.reach = reach; }
  hold(p) {
    if (!this.keep) return p;
    if (this.reach) {
      const room = .05, r = hypot(p[0], p[2]), over = r - this.reach + room;
      if (over > 0) { const k = (this.reach - room * exp(-over / room)) / r; p[0] *= k; p[2] *= k; }
      return p;
    }
    const [lo, hi] = this.keep, room = .075, z = p[2];
    if (z > hi - room) p[2] = hi - room * exp(-(z - hi + room) / room);
    else if (z < lo + room) p[2] = lo + room * exp(-(lo + room - z) / room);
    return p;
  }
  // A net of rows by cols. at(i, j) gives [point, uv, colour]; `round` closes it
  // around. The front looks along (across the columns) x (along the rows).
  net(rows, cols, at, round = false) {
    const first = this.p.length / 3, w = cols + 1, P = [], N = [];
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const [p, uv, c] = at(i, j); P.push(this.hold(p)); N.push([0, 0, 0]);
      this.p.push(...p); this.t.push(...uv); this.c.push(...c);
    }
    const face = (a, b, c) => {
      const n = cross(add(P[b], P[a], -1), add(P[c], P[a], -1));
      if (dot(n, n) < 1e-18) return;
      this.i.push(first + a, first + b, first + c);
      for (const k of [a, b, c]) for (let e = 0; e < 3; e++) N[k][e] += n[e];
    };
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * w + j; face(a, a + 1, a + w); face(a + 1, a + w + 1, a + w); }
    const share = list => { const s = [0, 1, 2].map(e => list.reduce((t, k) => t + N[k][e], 0)); for (const k of list) N[k] = s; };
    if (round) for (let i = 0; i <= rows; i++) share([i * w, i * w + cols]);
    for (const i of [0, rows]) { const list = Array.from({ length: w }, (_, j) => i * w + j); if (list.every(k => hypot(...add(P[k], P[list[0]], -1)) < 1e-6)) share(list); }
    for (const n of N) this.n.push(...(dot(n, n) > 0 ? unit(n) : UP));
    return first;
  }
  normal(k) { return this.n.slice(3 * k, 3 * k + 3); }
  geometry() {
    const g = new T.BufferGeometry(), f = (a, n) => new T.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.t, 2)); g.setAttribute('color', f(this.c, 3));
    g.setIndex(new T.BufferAttribute(new Uint16Array(this.i), 1)); // no body comes near 65 536 vertices
    g.computeBoundingBox(); g.computeBoundingSphere();
    return g;
  }
}

// A leaf. The rib is a curve, carried along with a frame that turns as little
// as it can; across it v goes from −1 to 1:
//   width = W · sin(πu)^taper,  P = rib + side · v · width + normal · width · (cup + ripple)
// The two halves meet in a crease, so each of them takes the light by itself.
// With `halves` either of them has a picture of its own, from the rib to the margin.
function blade(body, o) {
  const { rib, side, W, nu, nv, tile } = o, half = nv / 2, [blunt, sharp] = o.taper, widest = o.widest ?? 1, twist = o.twist ?? 0, lop = o.lop ?? 0;
  const { cup = .1, fold = .6, curl = 0, ripple = 0, waves = 2, saw = 0, crease = .7, flip = false, from = 0, phase = 0 } = o, tone = o.tone, tip = o.tip ?? tone, stalk = o.stalk ?? tone;
  const rows = []; let s = side;
  for (let i = 0; i <= nu; i++) {
    // The outline turns fastest at both ends: put the rows closer there.
    const x = i / nu, u = mix(x, .5 - .5 * cos(PI * x), .45), t = rib.along(u);
    s = unit(add(s, t, -dot(s, t)));
    const n = cross(s, t), a = twist * (u - .3), S = add(s.map(e => e * cos(a)), n, sin(a));
    const m = pow(u, widest), w = i === 0 || i === nu ? (i ? 0 : from * W) : W * pow(sin(PI * m), mix(blunt, sharp, u)) * (saw ? 1 + (i % 2 ? saw : -saw) : 1);
    rows.push({ u, p: rib.at(u), S, N: cross(S, t), w: max(w, from * W * (1 - u * 4)) });
  }
  const sheets = [-1, 1].map(hand => body.net(nu, half, (i, j) => {
    const { u, p, S, N, w } = rows[i], v = hand < 0 ? j / half - 1 : j / half, a = abs(v), breadth = w * (1 + hand * lop);
    const lift = cup * (fold * a + (1 - fold) * a * a) - curl * a ** 4 * smooth(.1, .7, u) + ripple * a * sin(2 * PI * waves * u + phase + (hand > 0 ? 1.9 : 0)) * sin(PI * u);
    const c = blend(blend(tone, stalk, 1 - smooth(0, .22, u)), tip, smooth(.72, 1, u));
    return [add(add(p, S, v * breadth), N, w * lift), o.halves ? spot(o.halves[hand < 0 ? 0 : 1], u, a) : spot(tile, u, (flip ? -v : v) * .5 + .5), c];
  }));
  // Share the crease between the halves, but not all of it.
  for (let i = 0; i <= nu; i++) {
    const k = [sheets[0] + i * (half + 1) + half, sheets[1] + i * (half + 1)], [a, b] = k.map(q => body.normal(q)), m = unit(add(a, b));
    [a, b].forEach((n, h) => { const r = unit(blend(m, n, crease)); for (let e = 0; e < 3; e++) body.n[3 * k[h] + e] = r[e]; });
  }
  return rows;
}
// A frond still unrolling: it sets off at `el` and for the last third winds inwards by `turn`.
function crozier(from, az, el, length, turn) {
  const heading = t => el + turn * pow(smooth(.50, 1.12, t) / smooth(.50, 1.12, 1), 1.25), way = [from], n = 64;
  for (let i = 0; i < n; i++) way.push(add(way[i], towards(az, heading((i + .5) / n)), length / n));
  return { at: t => { const x = clamp(t, 0, 1) * n, i = min(floor(x), n - 1); return blend(way[i], way[i + 1], x - i); }, along: t => towards(az, heading(t)) };
}
// A begonia leaf, spread around the end of its stalk: a net of rings and rays with the outline of `oblique`. `hand` is
// the side of the great ear. The whole leaf bows (`droop`), its flanks hang (`dome`), the margin waves and the tip hooks aside.
function ear(body, { at, along, up, L, hand, tile, droop, dome, wave, hook, phase, rings, rays, tone, inner }) {
  const X = unit(along), N = unit(add(up, X, -dot(up, X))), Y = cross(N, X), last = rings.length - 1;
  body.net(last, rays, (i, j) => {
    // The rays stand closer towards the tip. The edge is scalloped, by turns out and in.
    const q = 1 - 2 * j / rays, angle = PI * Math.sign(q) * pow(abs(q), 1.18), turn = hand * angle, t = rings[i], r = oblique(turn) * t * (i === last ? 1 + (j % 2 ? -.020 : .020) : 1);
    const x = r * cos(turn), y = r * sin(turn), fore = max(0, x), bow = droop * x + .55 * fore ** 3, lift = -dome * y * y + wave * t ** 3 * sin(5 * angle + phase) + .035 * (1 - exp(-r * r / .012));
    const aside = hand * (y - hook * fore * fore), ahead = x * cos(bow / 2) + lift * sin(bow), down = -x * sin(bow / 2) + lift * cos(bow);
    return [add(add(add(at, X, L * ahead), N, L * down), Y, L * aside), spot(tile, (x - EAR.x0) / (EAR.x1 - EAR.x0), (y - EAR.y0) / (EAR.y1 - EAR.y0)), blend(inner, tone, smooth(.05, .75, t))];
  }, true);
}
// A stem: `thick` is its radius along the way. `rows` is how many rings it has, or
// the places of the rings themselves; `tone` may change along the way, too.
function stem(body, way, thick, sides, rows, tile, tone, { from = 0, to = 1, shade = tone } = {}) {
  let s = unit(cross(way.along(0), abs(way.along(0)[1]) > .9 ? [1, 0, 0] : UP));
  const places = Array.isArray(rows) ? rows : Array.from({ length: rows + 1 }, (_, i) => i / rows);
  const ring = places.map(u => { const t = way.along(u); s = unit(add(s, t, -dot(s, t))); return { p: way.at(u), s, b: cross(t, s), r: thick(u), c: typeof tone === 'function' ? tone(u) : blend(shade, tone, smooth(0, .5, u)) }; });
  body.net(places.length - 1, sides, (i, j) => {
    const { p, s, b, r, c } = ring[i], a = 2 * PI * j / sides;
    return [add(add(p, s, r * cos(a)), b, r * sin(a)), spot(tile, mix(from, to, places[i]), j / sides), c];
  }, true);
}
// Old wood is never straight: the same way, but wandering aside by about `by`
// metres. It starts where it did, so a fork stays on its branch.
function gnarled(way, by, turn) {
  const at = t => { const k = by * smooth(0, .22, t); return add(way.at(t), [k * sin(9.5 * t + turn), 0, k * sin(7.5 * t + 2.1 * turn + 1)]); };
  return { at, along: t => unit(add(at(min(1, t + .01)), at(max(0, t - .01)), -1)) };
}
// Leaves make room for each other. `outline` is fifteen points of a leaf to be, and
// `roomFor` the least distance from them to what has grown already, squared, in units of `need`.
const outline = (p, out, across, size, W) => [.2, .4, .6, .8, 1].flatMap(t => [-1, 0, 1].map(v => add(add(p, out, size * t), across, v * W * sin(PI * min(.9, t)))));
function roomFor(points, crowd, need, reach) {
  const [mx, my, mz] = points[7]; let m = 81;
  for (const list of crowd) {
    const q = list[list.length >> 1], a = mx - q[0], b = my - q[1], c = mz - q[2];
    if (a * a + b * b + c * c > reach * reach) continue;
    for (const [x, y, z] of points) for (const c of list) { const a = x - c[0], b = y - c[1], d = z - c[2]; m = min(m, (a * a + b * b + d * d) / (need * need)); }
  }
  return m;
}
// Turned on the wheel. The profile goes up the outside, [radius, height, tone];
// an edge sharper than 38° stays an edge. `flute` may change the radius around.
function turned(body, profile, sides, { uv, tone, flute = null }) {
  const lean = i => Math.atan2(profile[i + 1][1] - profile[i][1], profile[i + 1][0] - profile[i][0]);
  let way = [0]; for (let i = 1; i < profile.length; i++) way.push(way[i - 1] + hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  for (let a = 0; a < profile.length - 1;) {
    let b = a + 1;
    while (b < profile.length - 1) { let d = abs(lean(b) - lean(b - 1)); if (d > PI) d = 2 * PI - d; if (d > 38 * deg) break; b++; }
    const start = a;
    body.net(b - a, sides, (i, j) => {
      const q = profile[start + i], angle = 2 * PI * j / sides, r = q[0] * (flute ? flute(angle, q[1]) : 1);
      return [[r * sin(angle), q[1], r * cos(angle)], uv(j / sides, way[start + i], q), tone(q, angle)];
    }, true);
    a = b;
  }
}
const lip = (x, y, r, from, to, n, k) => Array.from({ length: n + 1 }, (_, i) => { const a = mix(from, to, i / n) * deg; return [x + r * cos(a), y + r * sin(a), k]; });

// A swelling wall: a smooth curve through a few points of the profile. Its n
// steps are shorter where it turns, so that the outline shows no corners.
function swell(points, n) {
  const at = (i, e) => points[clamp(i, 0, points.length - 1)][e], fine = Array.from({ length: 121 }, (_, q) => {
    const x = q / 120 * (points.length - 1), i = min(floor(x), points.length - 2), t = x - i;
    return [0, 1, 2].map(e => { const a = at(i - 1, e), b = at(i, e), c = at(i + 1, e), d = at(i + 2, e); return b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); });
  });
  const heading = i => Math.atan2(fine[i + 1][1] - fine[i][1], fine[i + 1][0] - fine[i][0]), cost = [0];
  for (let i = 1; i < fine.length; i++) cost.push(cost[i - 1] + 5 * hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]) + (i > 1 ? abs(heading(i - 1) - heading(i - 2)) : 0));
  return Array.from({ length: n + 1 }, (_, q) => {
    const c = q / n * cost.at(-1); let i = 1; while (i < 120 && cost[i] < c) i++;
    return blend(fine[i - 1], fine[i], clamp((c - cost[i - 1]) / (cost[i] - cost[i - 1]), 0, 1));
  });
}

// ——— Plants ———
// Each takes the body to grow in, the height of the soil and its own chance.
// Azimuths go from +x (0°) over the room (90°) to −x; −90° is the light.
const grey = k => [k, k, k];
// Young leaves are paler and yellower, old ones darker; no two are quite alike.
function age(t, random, spread = .10) {
  const k = mix(1.20, .90, t) * (1 + spread * (random() - .5) * 2), warm = mix(.05, -.02, t) + .05 * (random() - .5);
  return [k * (1 + warm), k, k * (1 - 1.7 * warm)];
}
const dim = (c, k) => c.map(e => e * k), times = (a, b) => a.map((e, i) => e * b[i]);
// The pictures of stalks and of bark are as dark as the aspidistra and the camellia
// need them. This brings them back to the lighter stalks and chips of the others.
const STALK = [2.29, 2.04, 1.98], CHIP = [2.07, 2.27, 2.27];
// What turns the green of a picture (FROND is that of the fern) into another one.
const FROND = 0x435935, tint = (wanted, painted) => { const b = srgb(painted); return srgb(wanted).map((e, i) => e / b[i]); };

const SPECIES = {
  asplenium(body, soil, random) {
    // A bird's nest: broad fronds without stalks stand round a dark fibrous heart, in three ages. Azimuth, elevation, length, sag,
    // half of the width. The old ones arch over the lip of the urn, and one of them reaches out to the desk; the crown leans to the light.
    const rings = [
      { out: .050, up: .014, green: 0x30452b, nu: 18, cup: [.16, .24], ripple: [.095, .140], fronds: [
        [-93, 38, .655, .64, .0770], [-51, 33, .625, .58, .0720], [-9, 42, .600, .76, .0680], [31, 35, .580, .66, .0730], [69, 43, .550, .74, .0650],
        [108, 36, .545, .66, .0700], [147, 44, .590, .80, .0640], [184, 34, .665, .50, .0775], [-135, 40, .625, .70, .0710]] },
      { out: .032, up: .034, green: 0x496039, nu: 17, cup: [.22, .32], ripple: [.070, .110], fronds: [
        [-113, 62, .680, .26, .0610], [-70, 51, .700, .30, .0660], [-29, 65, .665, .24, .0580], [13, 47, .640, .30, .0640],
        [53, 60, .620, .26, .0590], [92, 49, .585, .30, .0610], [133, 63, .635, .25, .0570], [203, 54, .665, .28, .0640]] },
      { out: .014, up: .050, green: 0x718348, nu: 15, cup: [.34, .44], ripple: [.045, .070], fronds: [
        [-98, 77, .640, .05, .0460], [-22, 73, .600, .07, .0440], [158, 80, .610, .04, .0430],
        // The last two are still unrolling.
        [62, 84, .500, 0, .0370, 190 * deg], [-160, 86, .400, 0, .0350, 265 * deg]] },
    ];
    body.net(3, 14, (i, j) => {
      const k = i / 3, a = 2 * PI * j / 14, r = .100 * k * (1 + .09 * sin(3 * a + 1)), x = r * cos(a), z = r * sin(a);
      return [[x, soil + .058 * (1 - k * k) - .005 + (i % 3 ? .010 * (n1(x * 60 + 40, z * 60 + 40) - .5) : 0), z], spot(TILES.soil[0], .3 + x * 1.9, .5 + z * 2.4), blend([.42, .33, .26], [.62, .52, .44], k)];
    }, true);
    // Withered scales overlap round the heart.
    for (let k = 0; k < 20; k++) {
      const a = k * 2.39996, x = sqrt((k + .5) / 20), out = towards(a, mix(74, 24, x) * deg), size = mix(.030, .046, random());
      blade(body, { rib: bough([.080 * x * cos(a), soil + .050 * (1 - x * x) - .004, .080 * x * sin(a)], out, size, .15), side: [-sin(a), 0, cos(a)], W: size * .26, nu: 2, nv: 2, tile: TILES.scale[0], taper: [.5, .8], from: .7, cup: .5, crease: .8, tone: dim([.115, .070, .042], .7 + .6 * random()) });
    }
    for (const [age, { out, up, green, nu, cup, ripple, fronds }] of rings.entries()) for (const [az, el, length, sag, W, turn = 0] of fronds) {
      const a = az * deg, start = [out * cos(a), soil + up, out * sin(a)], hand = random() < .5 ? -1 : 1, k = .93 + .14 * random(), warm = .05 * (random() - .5);
      const tone = times(tint(green, FROND), [k * (1 + warm), k, k * (1 - 1.6 * warm)]), old = () => TILES.asplenium[age < 2 && random() < [.70, .25][age] ? 1 : 0];
      blade(body, {
        rib: turn ? crozier(start, a, el * deg, length, turn) : bough(start, towards(a, el * deg), length, sag), side: unit([-sin(a), .16 * (random() - .5), cos(a)]), W, nu, nv: 6, halves: [old(), old()], taper: [.86, .72], widest: 1.14, from: .15,
        twist: hand * mix(4, 13, random()) * deg, lop: hand * mix(.01, .04, random()), cup: mix(...cup, random()), fold: .72, curl: .10 * random() * (2 - age), ripple: mix(...ripple, random()), waves: mix(2.5, 3.5, random()), phase: 6 * random(), crease: .6,
        tone, tip: times(tone, [[1.10, 1.02, .92], [1.08, 1.05, .98], [1.06, 1.05, 1]][age]), stalk: times(tone, [.70, .56, .50]),
      });
    }
  },

  begonia(body, soil, random) {
    // A creeping rootstock, and on it short hairy stalks that nobody sees: the leaves lie over each other like tiles, the lowest over the lip of the pot.
    for (const [az, l] of [[-70, .085], [55, .095], [170, .080]]) stem(body, bough([-.02 * cos(az * deg), soil + .006, -.02 * sin(az * deg)], towards(az * deg, .10), l, .12), u => .0085 * (1 - .45 * u ** 3), 5, 3, TILES.twig[0], [1.5, .78, .62], { shade: [.9, .5, .4] });
    // Azimuth, how far out and how high over the soil the stalk ends, pitch, length from there to the tip, bow
    const tiers = [
      { inner: .80, leaves: [[-97, .188, .160, -14, .178, .60], [-51, .174, .134, -23, .174, .52], [-7, .190, .166, -13, .177, .64], [39, .176, .138, -22, .178, .50], [84, .187, .162, -15, .172, .62], [129, .173, .132, -24, .177, .54], [174, .189, .164, -14, .174, .60], [218, .176, .140, -21, .176, .52]] },
      { inner: .86, leaves: [[-74, .114, .304, -15, .176, .54], [-14, .124, .276, -21, .170, .60], [46, .111, .312, -13, .175, .52], [107, .122, .280, -20, .168, .58], [166, .112, .308, -16, .177, .54], [227, .121, .284, -19, .169, .56]] },
      { inner: .95, leaves: [[-124, .040, .396, -15, .172, .66], [-34, .036, .408, -7, .160, .60], [58, .044, .388, -18, .174, .68], [148, .030, .420, 4, .146, .54]] },
    ];
    let n = 0;
    for (const [tier, { inner, leaves }] of tiers.entries()) for (const [az, out, up, pitch, L, droop] of leaves) {
      // The great ears take turns; the midrib gives way to them, so that the whole leaf looks outwards.
      const a = az * deg, hand = n++ % 2 ? -1 : 1, at = [out * cos(a), soil + up, out * sin(a)], along = towards(a + hand * 14 * deg, pitch * deg), above = unit(add(UP, [-sin(a), 0, cos(a)], .30 * (random() - .5)));
      const k = .94 + .12 * random(), warm = .04 * (random() - .5), tone = [k * (1 + warm), k, k * (1 - warm)], root = a + .5 * (random() - .5), foot = [mix(.052, .018, tier / 2) * cos(root), soil + .004, mix(.052, .018, tier / 2) * sin(root)];
      ear(body, { at, along, up: above, L, hand, tile: TILES.begonia[random() < .5 ? 1 : 0], droop, dome: mix(.50, .85, random()), wave: mix(.030, .055, random()), hook: mix(.08, .20, random()), phase: 6 * random(), rings: tier < 2 ? [0, .24, .50, .74, .91, 1] : [0, .28, .60, .86, 1], rays: 24, tone, inner: dim(tone, inner) });
      const normal = unit(add(above, along, -dot(above, along)));
      stem(body, bezier(foot, add(foot, UP, up * .55), add(add(at, normal, -.040), along, -.022), add(at, normal, .001)), u => mix(.0050, .0034, u), 5, 3, TILES.scale[0], [.175, .062, .046], { shade: [.10, .050, .036] });
    }
  },

  camellia(body, soil, random, blooms) {
    // An old shrub, kept round by the shears: leafy almost from the lip of the pot.
    // Azimuth, elevation, length and sag of the five stems out of the ground, where their
    // leaves begin, how many there are, and the forks: place, turn, number of leaves
    const stems = [
      [-64, 87, 1.075, .01, .32, 8, [[.20, 158, 5], [.33, -72, 5], [.46, 118, 5], [.60, -116, 5], [.71, 56, 4], [.80, -170, 3]]], [-174, 74, .89, -.03, .28, 8, [[.20, 74, 5], [.36, -82, 5], [.51, 104, 5], [.66, -130, 4]]],
      [2, 73, .86, -.03, .28, 8, [[.19, -66, 5], [.34, 84, 5], [.50, -82, 5], [.66, 132, 4]]], [-118, 70, .64, -.08, .30, 6, [[.28, 92, 4], [.52, -84, 3]]], [76, 78, .50, -.05, .28, 6, [[.26, -98, 4], [.46, 88, 3]]],
    ], shoots = [];
    const wood = (from, d, length, sag, r, rows, sides, k, by) => {
      const way = gnarled(bough(from, d, length, sag), by, 6 * random());
      stem(body, way, u => r * (1.08 - .58 * u + .30 * line(u, .05)) * (1 - .65 * smooth(.86, 1, u)), sides, rows, TILES.twig[0], grey(k), { from: .1 * random(), to: min(1, .15 + length * .9), shade: grey(k * .55) }); return way;
    };
    stems.forEach(([az, el, length, sag, from, n, forks], i) => {
      const root = [.035 * cos(i * 2.2), soil - .02, .030 * sin(i * 2.2) - .02], way = wood(root, towards(az * deg, el * deg), length, sag, .0112 - .0009 * i, 11, 6, 1, .013);
      shoots.push({ way, from, n, crown: 1 });
      for (const [u, turn, leaves] of forks) shoots.push({ way: wood(way.at(u), towards((az + turn + 20 * (random() - .5)) * deg, mix(34, 56, u) * deg), .245 - .13 * u + .03 * random(), -.16, .0050, 4, 5, .96, .005), from: .30, n: leaves, crown: mix(.35, 1, u) });
    });
    // Four open flowers turn to the desk, two large ones and two smaller, each at its own height; four buds are about to follow.
    // Each stands on a short stalk of its own, from the shoot nearest to where it should be.
    const perch = (want, d, reach) => {
      const spots = shoots.flatMap(({ way }) => [.62, .74, .86, .97].map(u => ({ p: way.at(u), d: way.along(u) }))), far = s => hypot(...add(add(s.p, d, reach), want, -1));
      const { p, d: along } = spots.reduce((a, b) => far(b) < far(a) ? b : a), end = add(p, unit(add(d, along, .5)), reach);
      stem(blooms, bezier(p, add(p, along, reach * .4), add(end, d, -reach * .45), end), u => .0027 - .0005 * u, 5, 3, TILES.twig[0], grey(.9), { from: .1, to: .3 });
      return end;
    };
    // What is open keeps the leaves away, also from in front of it.
    const open = [[[-.10, 1.02, .10], [-.30, .26, 1], .0455, 0], [[.10, .86, .12], [.10, .20, 1], .0440, 1.3], [[.09, 1.16, .05], [.06, .42, 1], .0385, 2.4], [[-.19, .77, .09], [-.42, .16, 1], .0370, 4.1]].map(([want, d, radius, turn]) => {
      const face = unit(d), at = add(perch(want, face, .046), face, .012); flower(blooms, at, face, radius, turn, random); return [0, .03, .075].map(e => add(at, face, e));
    });
    for (const [want, d, size] of [[[-.03, 1.25, .04], [-.2, 1, .8], .027], [[-.26, .95, .04], [-.7, .7, .9], .025], [[.22, 1.01, .05], [.6, .8, .8], .024], [[.02, .72, .13], [.1, .7, 1], .023]]) { const way = unit(d); bud(blooms, perch(want, way, .022), way, size, size * .45, [.46, .52, .32], [1.02, .99, .88], 8, 5); }
    const grown = []; // the leaves that are already there
    for (const { way, from, n, crown } of shoots) for (let k = 0; k < n; k++) {
      // Leaves stand round the shoot by the golden angle, the last ones close to its bud.
      const x = (k + .3) / n, u = mix(from, 1, pow(x, .8)), p = way.at(u), d = way.along(u), old = 1 - x, S = unit(cross(d, [.3, .2, 1])), Bn = cross(d, S), size = mix(.164, .124, x * x) * (.92 + .16 * random());
      // The glossy side looks up, and out of the shrub to where the light comes from: all around it the crown shows its leaves, not their edges.
      const lookUp = unit(add(add(UP, d, .4), unit([p[0], 0, p[2] + .05]), mix(.45, 1.05, random())));
      // Where another leaf or a flower is in its way, it turns aside to where it has the most room.
      let out, spread, room = -1;
      for (let q = 0; q < 12; q++) {
        const a = k * 2.39996 + from * 9 + crown * 5 + (q % 2 ? 1 : -1) * ceil(q / 2) * .5, radial = add(S.map(e => e * cos(a)), Bn, sin(a));
        const o = unit(add(add(d.map(e => e * mix(.34, .95, x)), radial, .92), UP, mix(.10, .30, x) + (radial[1] < -.4 ? .20 : 0))), across = unit(cross(o, lookUp));
        const points = outline(p, o, across, size, size * .24), free = min(roomFor(points, grown, .024, .20), roomFor(points, open, .046, .24));
        if (free > room) { room = free; out = o; spread = points; }
        if (room > 1) break;
      }
      grown.push(spread);
      const stalk = .010, base = add(p, out, stalk), rib = bough(base, out, size, mix(.36, .10, x) + .12 * random());
      stem(body, bough(p, out, stalk + .004, 0), () => .0014, 3, 1, TILES.petiole[0], dim(STALK, 1.05), { from: .5, to: .6 });
      blade(body, {
        rib, side: unit(cross(out, lookUp)), W: size * mix(.288, .256, random()), nu: 8, nv: 4, tile: TILES.camellia[clamp(floor(old * 2.6 + 1.5 * random()), 0, 3)], taper: [.70, .98], widest: .95,
        twist: (random() < .5 ? -1 : 1) * mix(6, 17, random()) * deg, lop: mix(.015, .045, random()) * (k % 2 ? 1 : -1), cup: .30, fold: .75, curl: .20 * old * random(), ripple: .06, waves: 1.5, saw: .022, phase: 6 * random(),
        flip: random() < .5, tone: dim(age(old * .9, random, .09), mix(.80, 1, smooth(.2, .8, crown))), stalk: [1.1, 1.08, .9],
      });
    }
    // Next year's buds, shut tight, at the ends of some shoots in every season.
    const ends = shoots.filter((_, i) => i % 3 === 1);
    for (const { way } of ends) bud(body, way.at(.985), unit(add(way.along(1), UP, .3)), .0125, .0052, [.40, .47, .27], [.52, .56, .34], 6, 4);
  },

  aspidistra(body, soil, random, _, { full, height }) {
    const n = full ? 24 : 19, tall = height - soil;
    for (let i = 0; i < n; i++) {
      // The youngest leaves stand in the middle; every next one opens further. They crowd out of one creeping root, each stalk against the next.
      const old = i / (n - 1), az = (i * 137.5 + 40 + 24 * (random() - .5)) * deg - (full ? .9 : 0), start = add([0, soil - .012, 0], towards(az + .5, 0), mix(.008, .060, sqrt(old)));
      const el = mix(84, 42, pow(old, .95)) * deg + (random() - .5) * .08, stalk = tall * mix(.31, .16, old) * (.90 + .20 * random()), size = clamp(tall * mix(.80, .62, old) * (.92 + .18 * random()), .34, .64);
      const d = towards(az, el), foot = bough(start, unit(add(d, UP, .35)), stalk, -.02), base = foot.at(1), t = foot.along(1);
      const heavy = mix(.12, .84, pow(old, 1.05)) + .12 * random(), rib = bough(base, unit(add(t, towards(az, 0), .10 + .22 * old)), size, heavy), tone = age(mix(.12, 1, old), random, .08);
      stem(body, foot, u => mix(.0056, .0030, u), 5, 3, TILES.petiole[0], dim(tone, .95), { shade: [.68, .62, .55] });
      blade(body, {
        rib, side: [-sin(az), 0, cos(az)], W: size * mix(.135, .158, random()), nu: 16, nv: 6, tile: TILES.aspidistra[old > .45 && random() < .75 ? 1 : 0], taper: [1.12, 1.02], widest: .90, from: .055,
        twist: (random() < .5 ? -1 : 1) * mix(6, 19, random()) * deg, lop: mix(.015, .045, random()) * (random() < .5 ? -1 : 1), cup: mix(.46, .20, old), fold: .55, curl: .16 * old * random(), ripple: .070 + .055 * random(), waves: 1.6 + 1.3 * random(), phase: 6 * random(), crease: .55,
        flip: random() < .5, tone, stalk: dim(tone, .92),
      });
    }
  },

  ficus(body, soil, random) {
    const climb = (...knots) => {
      const curve = new T.CatmullRomCurve3(knots.map(p => new T.Vector3(...p)), false, 'centripetal'), v = new T.Vector3();
      return { at: u => curve.getPointAt(clamp(u, 0, 1), v).toArray(), along: u => curve.getTangentAt(clamp(u, 0, 1), v).toArray() };
    };
    // The trunk sways to one side and comes back over the pot, leaning to the light of the hall;
    // low on it a branch has left to the other side, to keep the balance. The hall looks at the
    // corner along x, so both of them bend along z, where it can be seen.
    const trunk = climb([.004, soil - .02, -.012], [-.002, .55, .042], [-.018, .78, .048], [-.030, 1.05, -.012], [-.044, 1.29, -.068], [-.062, 1.495, -.062]), fork = trunk.at(.125);
    const branch = climb(fork, add(fork, [-.010, .085, .058]), add(fork, [-.034, .215, .128]), add(fork, [-.042, .355, .168]), add(fork, [-.032, .490, .174]));
    const grown = [], stems = [
      // way, leaves, where the first one stands, scars below it, radius at the foot and at the top, size of the leaves, turn, length of the sheath
      [trunk, 17, .165, [.035, .075, .120], .0160, .0058, 1, 205, .115], [branch, 11, .20, [.10], .0104, .0052, .86, 65, .092],
    ];
    for (const [way, n, first, scars, r0, r1, big, turn, tip] of stems) {
      const nodes = Array.from({ length: n }, (_, i) => mix(first, .985, pow(i / (n - 1), .90))), joints = [...scars, ...nodes];
      // It swells towards every leaf and draws in behind it; below them are the scars of those that fell.
      const r = u => mix(r0, r1, pow(u, .8)) * (1 + .15 * joints.reduce((s, q) => max(s, line(u - q, .009)), 0) + .28 * line(u, .03));
      const rings = [0, ...joints.flatMap(q => [q, q + .014]).filter(q => q < .995), 1];
      // Grey cork at the foot, green under the youngest leaves, a dark line at every scar.
      stem(body, way, r, 7, rings, TILES.fig[0], u => dim(blend(grey(mix(.56, 1, smooth(0, .30, u))), [.66, .92, .58], smooth(.55, 1, u)), 1 - .46 * joints.reduce((s, q) => max(s, line(u - q, .008)), 0)));
      nodes.forEach((u, i) => {
        const x = i / (n - 1), old = 1 - x, el = mix(20, 64, pow(x, 1.1)) * deg + (random() - .5) * .16, at = way.at(u);
        const size = big * (.172 + .142 * sin(PI * pow(mix(.08, .74, old), .75))) * (.95 + .10 * random()), W = size * mix(.315, .360, random()), stalk = mix(.030, .056, old), roll = .85 * (random() - .5);
        // By turns around the stem, but a leaf gives way to those of the other stem.
        let az = 0, spread, room = -1;
        for (let q = 0; q < 9; q++) {
          const a = (i * 137.5 + turn) * deg + (q % 2 ? 1 : -1) * ceil(q / 2) * .22, out = towards(a, el), points = outline(add(at, out, stalk), out, [-sin(a), 0, cos(a)], size, W), free = roomFor(points, grown, .034, .55);
          if (free > room) { room = free; az = a; spread = points; }
          if (room > 1) break;
        }
        grown.push(spread);
        const foot = bough(add(at, towards(az, 0), r(u) * .7), unit(add(towards(az, el + .35), UP, .1)), stalk, 0), out = towards(az + (random() - .5) * .30, el), tone = age(old, random, .07);
        stem(body, foot, () => mix(.0024, .0032, old), 5, 2, TILES.petiole[0], times(STALK, [.90, .76, .60]), { from: .4, to: .7 });
        blade(body, {
          rib: bough(foot.at(1), out, size, mix(.05, .54, pow(old, .85)) + .10 * random()), side: unit([-sin(az), roll, cos(az)]), W, nu: 12, nv: 6, tile: TILES.ficus[random() < .30 + .35 * x ? 1 : 0], taper: [.66, .84], widest: .97,
          twist: (random() < .5 ? -1 : 1) * mix(6, 14, random()) * deg, lop: mix(.015, .035, random()) * (i % 2 ? 1 : -1), cup: mix(.30, .17, old), fold: .5, curl: .16 * old * random(), ripple: .035, waves: 1.4, phase: 6 * random(), crease: .6,
          flip: random() < .5, tone, stalk: dim(tone, 1.04),
        });
      });
      // The next leaf, still rolled in its wine-red sheath.
      stem(body, bough(way.at(1), unit(add(way.along(1), UP, .8)), tip, -.02), u => tip * .055 * pow(sin(PI * mix(.30, 1, u)), .8) + .0004, 7, 6, TILES.scale[0], [.44, .15, .13], { shade: [.42, .30, .20] });
    }
  },
};
// A pointed bud: a green calyx passing into whatever is folded inside.
function bud(body, p, d, length, r, green, inside, sides, rows) {
  const way = bough(add(p, d, -.002), d, length, 0);
  stem(body, way, u => max(.0003, r * pow(sin(PI * mix(.10, .985, pow(u, .85))), .85)), sides, rows, TILES.scale[0], inside, { shade: green });
}
// A formal double: petals follow one another by the golden angle, the outer
// ones flat and wide, the inner ones ever smaller and still closed over the heart.
function flower(body, p, axis, radius, turn, random, petals = 24) {
  const X = unit(cross(axis, abs(axis[1]) > .8 ? [1, 0, 0] : UP)), Y = cross(axis, X);
  for (let k = 0; k < petals; k++) {
    const t = k / (petals - 1), a = k * 2.39996 + turn, out = add(X.map(e => e * cos(a)), Y, sin(a)), side = cross(out, axis), rows = t < .3 ? 3 : 4, cols = t < .3 ? 2 : 4;
    const length = radius * mix(.42, 1.08, pow(t, .72)) * (.97 + .06 * random()), W = length * mix(.52, .50, t), open = mix(10, 74, pow(t, .85)) * deg, roll = mix(-34, 26, t) * deg, lean = .10 * (random() - .5);
    const c = blend([1.03, .93, .70], [1, .99, .955], smooth(.0, .55, t)).map(e => e * mix(.90, 1, smooth(.0, .5, t)) * (.985 + .03 * random()));
    // The petal bends outwards all along: add up its small steps.
    const steps = [[0, 0]]; for (let i = 1; i <= 24; i++) { const g = open * .55 + (open * .45 + roll) * i / 24, [x, y] = steps[i - 1]; steps.push([x + sin(g) * length / 24, y + cos(g) * length / 24]); }
    const row = i => { const u = i / rows, q = steps[round(u * 24)], g = open * .55 + (open * .45 + roll) * u; return { u, q, tangent: [sin(g), cos(g)] }; };
    body.net(rows, cols, (i, j) => {
      const { u, q, tangent } = row(i), v = 2 * j / cols - 1, w = W * max(.10, pow(u, .52)) * sqrt(1 - .66 * pow(u, 5)), notch = 1 - .05 * u ** 4 * (1 - abs(v)) * (.4 + t) - .20 * u ** 3 * v * v;
      const inward = [-tangent[1], tangent[0]], cup = w * mix(.52, .20, t) * v * v + .0012 * sin(5 * v + k) * u * t;
      const x = q[0] * notch + inward[0] * cup + .0016 * (1 - t), y = q[1] * notch + inward[1] * cup - .010 * t + .0004 * (petals - k) * .3;
      // Down in the cup less light arrives.
      const deep = mix(.74, 1, smooth(.10, .65, u)), shade = [c[0] * mix(1, deep, .85), c[1] * deep, c[2] * deep * deep];
      return [add(add(add(p, out, x), axis, y), side, v * w * (1 + lean * v)), spot(TILES.petal[k % 2], u, v * .5 + .5), shade];
    });
  }
  // The green cup behind it.
  stem(body, bough(add(p, axis, -.0135), axis, .012, 0), u => .0035 + .0085 * u, 8, 2, TILES.scale[0], [.48, .53, .33]);
}

// Soil with its crumbs and chips of bark. `edge(angle)` is the wall of the pot.
function earth(body, y, edge, random, sides = 20) {
  const rings = [0, .30, .60, .86, 1];
  body.net(4, sides, (i, j) => {
    const k = rings[i], a = 2 * PI * j / sides, r = edge(a) * k, x = r * cos(a), z = r * sin(a), h = i && i < 4 ? .009 * (n1(x * 40 + 60, z * 40 + 60) - .5) : 0;
    const s = .62; return [[x, y + .011 * (1 - k * k) + h - (i < 4 ? 0 : .002), z], spot(TILES.soil[0], .5 + x * s / .32, .5 + z * s / .21), grey(mix(1, .42, smooth(.70, 1, k)))];
  }, true);
  for (let k = 0; k < 13; k++) {
    // Slivers of bark: a flat, crooked octahedron each.
    const a = random() * 2 * PI, r = edge(a) * (.30 + .60 * random()), c = [r * cos(a), y + .010 * (1 - (r / edge(a)) ** 2) + .002, r * sin(a)], turn = random() * PI, l = mix(.006, .014, random()), w = l * mix(.35, .7, random()), h = .0022 + .003 * random();
    const e = [cos(turn), .25 * (random() - .5), sin(turn)], f = [-sin(turn), .25 * (random() - .5), cos(turn)], ring = [add(c, e, l), add(add(c, f, w), e, .3 * l), add(c, e, -l * .9), add(add(c, f, -w), e, -.2 * l)], top = add(add(c, UP, h), e, .2 * l);
    const tone = times(CHIP, random() < .25 ? [1.05, .98, .85] : [.62, .47, .36].map(q => q * mix(.8, 1.3, random())));
    for (let q = 0; q < 4; q++) body.net(1, 1, (i, j) => [[...(i ? [top, top] : [ring[(q + 1) % 4], ring[q]])[j]], spot(TILES.twig[0], .2 + .1 * q + .05 * i, .3 + .3 * j), tone]);
  }
}

// ——— Pots ———
// Each returns its meshes, the height of its rim, its half-width and what the soil touches.
const ware = (name, o, anisotropy) => new T.MeshStandardMaterial({ ...skin(name, anisotropy), vertexColors: true, roughness: 1, metalness: 0, ...o });
const srgb = c => new T.Color(c).toArray();
const joiner = make => { const m = make?.() ?? new T.MeshStandardMaterial({ color: 0x483730, roughness: .5 }); m.vertexColors = true; return m; };
const founder = make => make?.() ?? new T.MeshStandardMaterial({ color: 0xb08d4f, metalness: .85, roughness: .34 });
const TABOURET_H = .34;
const VESSELS = {
  // The urn on a low turned stand of walnut, a tabouret of the eighties, with two rings of brass let into it.
  terracottaStand(green, o) {
    const { meshes: [urn], soil, edge } = VESSELS.terracotta(green, o), wood = new Body(), inlay = new Body();
    urn.geometry.translate(0, TABOURET_H, 0);
    // The grain runs up the turned parts. Round the axis the veneer goes out and comes back, so it has no seam;
    // both folds lie where the desk sees the outline. Flat faces show the board itself.
    const fold = 30 * deg, upright = r0 => (u, s) => { const w = abs(((u * 2 * PI - fold) / PI % 2 + 2) % 2 - 1); return [s * 1.02 + r0, w * PI * r0]; };
    const flat = (u, _, [r]) => [r * sin(2 * PI * u) + .31, r * cos(2 * PI * u) + .18], tone = q => grey(q[2]);
    // A stepped plinth, broad and heavy, the lowest edge in the dark of the floor.
    turned(wood, [[.1915, 0, .34], [.195, .003, .58], [.195, .0215, 1.02], ...lip(.1920, .0220, .0030, 8, 84, 1, 1.17)], 36, { tone, uv: upright(.195) });
    turned(wood, [[.1923, .0250, 1.0], [.1765, .0252, .55]], 36, { tone, uv: flat });
    turned(wood, [[.1765, .0252, .52], [.1772, .0320, 1.0], [.1680, .0425, 1.14], [.1500, .0465, .74]], 36, { tone, uv: upright(.17) });
    // The baluster: a hollow, a bead, the belly low down, a drawn neck with its collar, and the bell that carries the top.
    turned(wood, [[.1500, .0465, .60], [.1410, .0475, .50], [.1410, .0545, .56], [.1360, .0565, 1.08], ...swell([[.120, .0590, .90], [.092, .0700, .80], [.0790, .0880, .84], [.0760, .0990, .62]], 4)], 24, { tone, uv: upright(.10) });
    turned(wood, [[.0760, .0990, .55], ...lip(.0790, .1065, .0068, -78, 78, 3, 1.15), [.0740, .1145, .60], ...swell([[.0680, .1190, .66], [.0800, .1370, .98], [.0880, .1610, 1.08], [.0800, .1890, 1.0], [.0610, .2170, .92], [.0530, .2360, .72]], 8)], 24, { tone, uv: upright(.10) });
    turned(wood, [[.0530, .2360, .58], ...lip(.0580, .2430, .0062, -76, 76, 3, 1.15), [.0560, .2500, .56]], 24, { tone, uv: upright(.10) });
    turned(wood, [[.0560, .2500, .56], ...swell([[.0570, .2540, .70], [.0660, .2700, .84], [.0960, .2860, .88], [.1330, .2935, .74]], 4), [.1340, .2955, .50], [.1340, .3035, .50], [.1700, .3120, .46]], 36, { tone, uv: upright(.10) });
    // The top, 28 mm: an ogee under a rounded nose, a fillet, and the board, dark under the saucer.
    turned(wood, [[.1700, .3120, .46], [.2030, .3122, .70], [.2075, .3150, .96], [.2110, .3190, .84], ...lip(.2130, .3275, .0070, -62, 74, 3, 1.16), [.2130, .3352, .62], [.2122, .3388, .95], [.2105, .3400, 1.16]], 36, { tone, uv: upright(.22) });
    turned(wood, [[.2105, .3400, 1.10], [.1690, .3400, .52], [.1080, .3400, .30]], 36, { tone, uv: flat });
    // Each ring stands a hair proud of its groove, as old inlay does.
    for (const [r, y] of [[.1410, .0495], [.1340, .2980]]) turned(inlay, [[r - .0010, y, .55], [r + .0007, y + .0004, 1], [r + .0007, y + .0026, 1], [r - .0010, y + .0030, .55]], 36, { tone, uv: (u, s) => [u, .5 + s] });
    const brass = founder(o.brass); brass.vertexColors = true;
    return { meshes: [urn, new T.Mesh(wood.geometry(), joiner(o.walnut)), new T.Mesh(inlay.geometry(), brass)], soil: soil + TABOURET_H, edge };
  },
  // A Tuscan urn, sixteen shallow flutes between the foot and the neck, on its own saucer.
  terracotta(_, { anisotropy }) {
    const body = new Body(), flute = (a, y) => 1 - .062 * smooth(.088, .135, y) * (1 - smooth(.300, .338, y)) * (.5 + .5 * cos(16 * a));
    const urn = [[.108, .014, .5], [.116, .019, .8], [.117, .037, 1], [.108, .043, .8], ...swell([[.096, .052, .7], [.093, .072, .85], [.112, .118, 1], [.142, .184, 1], [.160, .254, 1], [.1605, .318, .96], [.156, .345, .8]], 9),
      ...lip(.1575, .3545, .0085, -72, 82, 3, 1.04), [.157, .368, .78], [.164, .383, .86], ...lip(.1860, .4155, .0140, -78, 186, 5, 1.04), [.166, .394, .62]];
    turned(body, urn, 64, { flute, tone: q => grey(q[2]), uv: (u, s) => [u * 2, min(.985, .012 + s * 1.62)] });
    const dish = [[.118, 0, .6], [.150, .001, .8], [.163, .012, 1], ...lip(.1680, .0300, .0050, -20, 190, 3, 1.05), [.156, .017, .75], [.112, .015, .45]];
    turned(body, dish, 40, { tone: q => grey(q[2]), uv: (u, s) => [u * 2 + .31, .05 + s * 1.3] });
    return { meshes: [new T.Mesh(body.geometry(), ware('clay', { normalScale: new T.Vector2(.36, .36) }, anisotropy))], soil: .400, edge: () => .1665 };
  },
  // A round-shouldered cachepot under grey-green celadon.
  celadon: (green, o) => glazed(green, o, 0x728675, .124,
    [...swell([[.121, .0085, .62], [.136, .024, .78], [.158, .072, .92], [.1755, .134, 1], [.1795, .196, 1.02], [.1675, .254, 1.01], [.1535, .288, .86]], 9), ...lip(.1565, .3015, .0085, -62, 176, 5, 1.12), [.147, .288, .84], [.146, .262, .55]], .281, .1475, .28),
  // Its elder brother downstairs, in deep bottle green that stays rich over the lip: a taller body with a drawn neck.
  bottle: (green, o) => glazed(green, o, 0x2c4a37, .112,
    [...swell([[.109, .0085, .55], [.124, .026, .70], [.151, .078, .89], [.178, .148, .99], [.1885, .216, 1.05], [.178, .272, 1.03], [.156, .309, .74]], 10), ...lip(.1635, .3305, .0095, -84, 176, 5, 1.08), [.153, .316, .8], [.151, .288, .5]], .310, .1535, .16, .62),
  // A4 (Matyushin Table 30-2): smoked slate-blue crackle glaze (#4d5b61) separates the pot cleanly from dark parquet.
  slate: (green, o) => glazed(green, o, 0x4d5b61, .108,
    [...swell([[.105, .0085, .50], [.125, .021, .66], [.153, .055, .86], [.1715, .098, .98], [.1745, .137, 1.03], [.1645, .176, 1.02], [.1475, .203, .90]], 10), ...lip(.1490, .2165, .0085, -62, 176, 5, 1.08), [.140, .203, .82], [.139, .184, .50]], .205, .1405, .18, .58, 0x273132),
  // Bronze: a swollen belly between two moulded collars and a stepped foot.
  bronze(_, { anisotropy }) {
    const body = new Body(), dark = srgb(0x2c261d), mid = srgb(0x6b5638), rubbed = srgb(0xa98750);
    const pot = [[.128, 0, .1], [.139, .001, .5], ...lip(.1395, .0085, .0060, -60, 70, 2, .9), [.130, .017, .15], [.129, .024, .5], [.121, .028, .7], ...swell([[.106, .040, .08], [.114, .054, .22], [.150, .088, .42], [.186, .132, .52], [.2025, .180, .68], [.186, .233, .22]], 11),
      ...lip(.1840, .2385, .0050, -60, 70, 2, 1), [.183, .2465, .05], [.182, .257, .12], ...lip(.1825, .2620, .0045, -60, 70, 2, 1), [.184, .2685, .08], [.196, .2775, .5], ...lip(.2055, .2850, .0045, -50, 170, 3, 1), [.190, .276, .3], [.180, .255, .04]];
    // Rubbed bright where a sleeve would touch it, dark in every hollow.
    turned(body, pot, 48, { tone: (q, a) => { const k = q[2] * (1 + .10 * sin(3 * a + 1) + .07 * sin(7 * a)); return k < .5 ? blend(dark, mid, smooth(0, .5, k)) : blend(mid, rubbed, smooth(.5, 1, k)); }, uv: (u, s) => [u * 4, s / .32] });
    const skinned = ware('bronze', { metalness: 1, normalScale: new T.Vector2(.30, .30) }, anisotropy); skinned.metalnessMap = skinned.roughnessMap;
    return { meshes: [new T.Mesh(body.geometry(), skinned)], soil: .260, edge: () => .1805 };
  },
  // A Versailles planter: stiles, rails and a moulded panel on each side, in the walnut of the hall.
  walnut(_, { walnut, brass }) {
    // The sides of a board that its neighbours cover are left out: +x −x +y −y +z −z, 0…5.
    const parts = [], half = .21, post = .054, put = (w, h, d, x, y, z, grain, hidden) => {
      const g = metricUV(timber(w, h, d).translate(x, y, z), grain), side = g.index.count / 6;
      g.setIndex([...g.index.array].filter((_, i) => !hidden.includes(floor(i / side)))); parts.push(g.toNonIndexed());
    };
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      put(post, .352, post, x * (half - post / 2), .034 + .176, z * (half - post / 2), 'y', [3]);
      put(.043, .037, .043, x * (half - post / 2), .0185, z * (half - post / 2), 'y', [2, 3]);
    }
    const span = 2 * (half - post), inner = half - post;
    for (const s of [-1, 1]) {
      const back = s > 0 ? 1 : 0; // the side turned to the soil: −x or −z for the positive pair
      for (const [y, h, low] of [[.350, .046, 0], [.079, .052, 1]]) { put(span + .004, h, .028, 0, y, s * (half - .021), 'x', low ? [0, 1, 3, 4 + back] : [0, 1, 2, 4 + back]); put(.028, h, span + .004, s * (half - .021), y, 0, 'z', low ? [4, 5, 3, back] : [4, 5, 2, back]); }
      put(span + .01, .012, .040, 0, .3795, s * (half - .020), 'x', [0, 1]); put(.040, .012, span + .01, s * (half - .020), .3795, 0, 'z', [4, 5]);
    }
    for (const p of parts) p.setAttribute('color', new T.BufferAttribute(new Float32Array(p.attributes.position.count * 3).fill(1), 3));
    for (let k = 0; k < 4; k++) parts.push(panel(inner, .105, .327, half - .021).rotateY(k * PI / 2));
    // The inside of the boards, above the soil.
    for (let k = 0; k < 4; k++) { const g = metricUV(new T.PlaneGeometry(2 * (half - .034), .09).translate(0, .345, -(half - .0335)), 'x').toNonIndexed(); g.setAttribute('color', new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(.42), 3)); parts.push(g.rotateY(k * PI / 2)); }
    const wood = joiner(walnut), finial = new Body();
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const at = new Body(); turned(at, [[.0165, .3845], [.0165, .3885], [.0085, .3915], [.0070, .3965], ...lip(.0001, .4125, .0130, -56, 89, 5)], 9, { tone: () => grey(1), uv: u => [u, .5] });
      const base = finial.p.length / 3; for (let i = 0; i < at.p.length; i += 3) finial.p.push(at.p[i] + x * (half - post / 2), at.p[i + 1], at.p[i + 2] + z * (half - post / 2));
      finial.n.push(...at.n); finial.t.push(...at.t); finial.c.push(...at.c); finial.i.push(...at.i.map(i => i + base));
    }
    const box = new T.Mesh(mergeGeometries(parts), wood); box.geometry.computeBoundingBox(); box.geometry.computeBoundingSphere();
    const wall = half - .035;
    return { meshes: [box, new T.Mesh(finial.geometry(), founder(brass))], soil: .354, edge: a => wall / max(abs(cos(a)), abs(sin(a))) };
  },
};
// `rimThin` is how much of the pale clay shows through where the glaze is thinnest,
// `burnt` tones the bare foot: under a dark glaze it has to be darker, or it draws a line on the floor.
// `pool` is the colour of the glaze where it lies thick, if that is more than a darker shade.
function glazed(green, { anisotropy }, colour, foot, profile, soil, edge, rimThin, burnt = 1, pool = null) {
  const body = new Body(), tint = srgb(colour), thick = pool === null ? tint.map(e => e * .52) : srgb(pool), thin = blend(tint, srgb(0xc7c4a6), rimThin);
  // The glaze ran down before it set: thick and dark above the foot, thin on the lip and over the shoulder.
  turned(body, profile, 48, { tone: (q, a) => { const k = q[2] + (q[2] < .95 ? .06 * sin(9 * a + 2 * sin(4 * a)) : .025 * sin(5 * a)); return k < 1 ? blend(thick, tint, smooth(.45, 1, k)) : blend(tint, thin, smooth(1, 1.25, k)); }, uv: (u, s) => [u * 4, s / .30] });
  // The bare ring it stood on in the kiln, darkest where it meets the floor.
  turned(green, [[foot - .012, 0], [foot - .003, 0], [foot, .003], [foot - .001, .0095]], 40, { tone: q => grey(burnt * mix(.55, .86, q[1] / .0095)), uv: (u, s) => spot(TILES.bisque[0], .5 + .45 * sin(2 * PI * u), clamp(s * 30, .05, .95)) });
  return { meshes: [new T.Mesh(body.geometry(), ware('crackle', { normalScale: new T.Vector2(.16, .16) }, anisotropy))], soil, edge: () => edge };
}
// A raised field inside a moulded frame, mitred at the corners. Flat facets keep the arrises crisp.
function panel(w, y0, y1, face) {
  const pos = [], uv = [], rgb = [], profile = [[0, -.001, .55], [.004, -.004, 1.12], [.010, -.006, .92], [.014, -.013, .50], [.020, -.0145, .62], [.044, -.0075, 1.06], [.047, -.0070, 1.12]];
  const corner = ([d, z], k) => [[-w + d, y0 + d], [w - d, y0 + d], [w - d, y1 - d], [-w + d, y1 - d]][k % 4].concat(face + z);
  const quad = (...q) => { for (const k of [0, 1, 2, 0, 2, 3]) { const [p, c] = q[k]; pos.push(...p); uv.push(p[1] * 1.02 + .37, p[0] + .2); rgb.push(c, c, c); } };
  for (let i = 1; i < profile.length; i++) for (let k = 0; k < 4; k++) quad([corner(profile[i - 1], k), profile[i - 1][2]], [corner(profile[i - 1], k + 1), profile[i - 1][2]], [corner(profile[i], k + 1), profile[i][2]], [corner(profile[i], k), profile[i][2]]);
  quad(...[0, 1, 2, 3].map(k => [corner(profile.at(-1), k), 1]));
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3)); g.computeVertexNormals();
  return g;
}

// ——— A plant in its pot ———
// `walnut` and `brass` make the materials of the hall for the pot that needs them.
// Every plant has materials of its own (the textures are shared): the lamps are
// dealt out by material, and the six stand in six different lights.
export function growPlant(name, { walnut = null, brass = null, anisotropy = 4, vista = 'winter' } = {}) {
  const { species, vessel, height, scale = 1, transmission, keep, reach, full, under } = PLANTS[name], random = seeded([...name].reduce((s, c) => Math.imul(s, 31) + c.charCodeAt(0) | 0, 7));
  const localKeep = keep ? keep.map(v => v / scale) : null, localReach = reach ? reach / scale : null;
  const root = new T.Group(), green = new Body(localKeep, localReach), petals = new Body(localKeep, localReach), leaves = skin('leaves', anisotropy); root.name = 'plant-' + name;
  const pot = VESSELS[vessel](green, { walnut, brass, anisotropy });
  earth(green, pot.soil, pot.edge, random); SPECIES[species](green, pot.soil, random, petals, { full, height: height / scale });
  const foliage = (body, relief) => new T.Mesh(body.geometry(), new T.MeshStandardMaterial({ ...leaves, normalScale: new T.Vector2(relief, relief), vertexColors: true, roughness: 1, metalness: 0, side: T.DoubleSide }));
  const crown = foliage(green, { camellia: .24, aspidistra: .20, ficus: .20, asplenium: .22, begonia: .28 }[species]); crown.name = 'green';
  leafy(crown.material, transmission, { under }); root.add(crown, ...pot.meshes);
  if (petals.i.length) {
    // Petals let more light through than leaves, and it comes out the colour of cream.
    const mesh = foliage(petals, .16), blooms = new T.Group(); blooms.name = 'blooms'; leafy(mesh.material, .30, { glow: [1, .93, .76], sage: 0 }); blooms.add(mesh); root.add(blooms);
  }
  root.traverse(o => {
    if (!o.isMesh) return;
    if (scale !== 1) { o.geometry.scale(scale, scale, scale); o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
    o.castShadow = o.receiveShadow = o.userData.sunOnly = true;
  });
  setSeason(root, vista);
  return root;
}
