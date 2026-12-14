// Бумага: листы печатаются заново по строкам тем же оттиском, что и в машинке (seed у листа свой).
import * as THREE from 'three';
import { paperRise } from './fold.js';
import { printLine, lineInks } from './typewriter.js';
import { PAGE, paintPaperWith } from './typeink.js';
import { paperStock } from './stock.js';
import { PagePool } from './pagepool.js';

export const A4 = { w: .21, h: .297 };
let paper = null, stamps = [], stampScale = 1;
// Match the blank reference to the typewriter canvas. Sampling two different
// reductions of the scan made the ink slider darken fibres between letters.
function writingStock(scan) {
  const c = document.createElement('canvas');
  c.width = PAGE.W;
  c.height = PAGE.H;
  const g = c.getContext('2d', { alpha: false });
  g.drawImage(scan, 0, 0, c.width, c.height);
  // Keep the ivory tone and uneven fibres of the 1920 Bunin scan.
  g.fillStyle = 'rgba(255,230,198,.44)';
  g.fillRect(0, 0, c.width, c.height);
  // The exposed cuts have yellowed a little deeper than the body of the
  // sheet. Let the stain taper unevenly along each edge and overlap at corners.
  g.globalCompositeOperation = 'multiply';
  const { width: w, height: h } = c;
  function ageCut(x, y, dx, dy) {
    const wash = g.createLinearGradient(x, y, x + dx, y + dy);
    wash.addColorStop(0, 'rgba(159,98,40,.23)');
    wash.addColorStop(.12, 'rgba(159,98,40,.12)');
    wash.addColorStop(.45, 'rgba(159,98,40,.044)');
    wash.addColorStop(1, 'rgba(159,98,40,0)');
    g.fillStyle = wash;
    g.fillRect(0, 0, w, h);
  }
  ageCut(0, 0, 64, .47);
  ageCut(w, h, -88, -.65);
  ageCut(w, 0, -.75, 106);
  ageCut(0, h, .8, -76);
  return c;
}
let fineStock = false;
export function setPaper(im, marks = null, fine = false) {
  dropPool();
  paperTex?.dispose();
  paperTex = null;
  fineStock = fine && !!im;
  if (fineStock) im = writingStock(im);
  ({ paper, stamps, stampScale } = paperStock(im, marks));
}
// Снимок бумаги листов (холст или картинка) — ярлыкам на папках нужен кусок настоящей бумаги.
export const paperSource = () => paper;
// seed — число листа: по нему на бумагу ложатся приметы; без него — чистая бумага (оборот листа).
export function paintPaper(g, W, H, seed = null) { paintPaperWith(g, W, H, seed, paper, stamps, stampScale); }
const size = (c, width) => { c.width = width; c.height = Math.round(width * 1448 / 1024); };
// Keep one shared scan for ink separation. The stock is a property of
// the sheet, applied after the ink has been measured against that scan.
export const STOCKS = {
  ivory:  { color: 0xd9c8a4, tooth: .32 },
  cotton: { color: 0xe9e5da, tooth: .19 },
  linen:  { color: 0xc4beab, tooth: .40 },
  kraft:  { color: 0xbc996c, tooth: .52 },
};
// Finished pages keep their original stock, including discontinued colours.
export const SHEET_STOCKS = {
  ...STOCKS,
  blue:   { color: 0xb8ccd5, tooth: .23 },
  rose:   { color: 0xe0b9aa, tooth: .27 },
};
const ivory = new THREE.Color(STOCKS.ivory.color);
const inverseIvory = new THREE.Color(1 / ivory.r, 1 / ivory.g, 1 / ivory.b);
function stockOf(name) {
  return Object.hasOwn(SHEET_STOCKS, name) ? SHEET_STOCKS[name] : STOCKS.ivory;
}
export function dressPaper(m, name) {
  const stock = stockOf(name);
  m.color.setHex(stock.color).multiply(inverseIvory);
  if (m.emissiveMap) m.emissive.setHex(0xfff4e3).multiply(m.color);
  if (fineStock) m.normalScale.setScalar(stock.tooth * .5);
}
// Thumbnails and PDF export have no material. Match the same colours on
// the blank canvas before printing, leaving the ink itself untouched.
export function tintBlank(g, name) {
  const stock = stockOf(name);
  if (stock === STOCKS.ivory) return;
  g.save();
  const base = STOCKS.ivory.color;
  for (const op of ['multiply', 'screen']) {
    const rgb = [16, 8, 0].map(shift => {
      const a = base >> shift & 255, b = stock.color >> shift & 255;
      return Math.round(255 * (op === 'multiply' ? Math.min(1, b / a) : Math.max(0, (b - a) / (255 - a))));
    });
    g.globalCompositeOperation = op;
    g.fillStyle = 'rgb(' + rgb.join(',') + ')';
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  }
  g.restore();
}
export function drawPage(c, s, width, forMaterial = false) {
  size(c, width);
  const g = c.getContext('2d'), scale = width / 1024; paintPaper(g, c.width, c.height, s.seed);
  if (!forMaterial) tintBlank(g, s.stock);
  s.lines.forEach((l, i) => printLine(g, l, i, { scale, fmt: s.fmt?.[i], seed: s.seed }));
  return c;
}
// Оборот листа: чистая бумага, сквозь неё чуть проступают буквы с лица — зеркально.
// Рисуется так, как его видно, когда лист перевёрнут налево: край у корешка справа.
const inkC = document.createElement('canvas');
export function drawBack(c, s, width) {
  size(c, width);
  const g = c.getContext('2d'), scale = width / 1024; paintPaper(g, c.width, c.height);
  size(inkC, width); const ig = inkC.getContext('2d'); ig.clearRect(0, 0, inkC.width, inkC.height);
  s.lines.forEach((l, i) => printLine(ig, l, i, { scale, fmt: s.fmt?.[i], seed: s.seed }));
  g.save(); g.globalAlpha = .1; g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(inkC, 0, 0); g.restore();
  return c;
}
export function blankPage(width = 512, seed = null) { const c = document.createElement('canvas'); size(c, width); paintPaper(c.getContext('2d'), c.width, c.height, seed); return c; }

// Листы на столе допечатываются по строке, когда браузер свободен: стол открывается сразу.
const queue = [];
let busy = false;
const idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 300 }) : setTimeout(() => { const end = performance.now() + 8; f({ timeRemaining: () => end - performance.now() }); }, 30);
function drain(deadline) {
  try { do queue.shift()?.(); while (queue.length && deadline.timeRemaining() > 2); }
  finally { if (queue.length) idle(drain); else busy = false; }
}
// alive() — лист всё ещё на этом холсте; done() — строка готова.
export function inkLater(s, c, alive, done) {
  const g = c.getContext('2d'), scale = c.width / 1024;
  s.lines.forEach((l, i) => queue.push(() => { if (!alive()) return; printLine(g, l, i, { scale, fmt: s.fmt?.[i], seed: s.seed }); done(); }));
  if (queue.length && !busy) { busy = true; idle(drain); }
}

// Страницы подшивки печатает рабочий поток (`pagepool.js`, `pagework.js`): лист целиком (24 строки — около тысячи знаков, у каждого свой оттиск) стоил 0,3–0,5 с растеризации
// на каждый новый лист (замер 2026-11-21: рисование 20 мс, но холст досчитывался 290 мс, и экран вставал на 400–550 мс; оборот — ещё 240). Подшивка сперва кладёт чистую бумагу,
// а готовая страница (лицо и оборот) подменяет её, когда придёт; видимые страницы печатаются первыми, потом соседние листы вперёд и назад (`pri`).
// Не вышло завести поток (нет OffscreenCanvas, не загрузились шрифты) — запасной путь: те же буквы печатаются в главном потоке понемногу, по кадрам (`inkPages`): не больше
// INKING.glyphs знаков за кадр (каждый — около 0,2–0,3 мс видеокарты); число подстраивается по самому кадру: кадр дольше 17,5 мс — вдвое меньше, короче 9 мс — на один больше.
// Оборот там — зеркальный бледный отпечаток готового лица (одной печати хватает на обе стороны).
export const INKING = { glyphs: 6, min: 4, max: 24, upload: 90, last: 0 };
const pageJobs = new Set();
let pool = null;
// Новая бумага (`setPaper`) — потоки с прежней не нужны.
const dropPool = () => { pool?.close(); pool = null; };
export function pageJob(m, front, back, s) {
  const g = front.getContext('2d'), scale = front.width / 1024, job = { m, front, back, s, g, scale, row: 0, todo: [], pri: 0, dead: false, upAt: 0, dirty: false };
  job.local = () => { if (!job.dead) pageJobs.add(job); };
  job.finish = (fb, bb) => {
    front.getContext('2d').drawImage(fb, 0, 0, front.width, front.height); back.getContext('2d').drawImage(bb, 0, 0, back.width, back.height); fb.close(); bb.close();
    m.map.needsUpdate = true; if (m.userData.back?.value) m.userData.back.value.needsUpdate = true; m.userData.job = null;
  };
  m.userData.job = job;
  (pool ??= new PagePool({ paper, stamps, stampScale })).add(job);
  return job;
}
function jobDone(job) {
  const { back, front, m } = job, g = back.getContext('2d');
  g.save(); g.globalAlpha = .1; g.translate(back.width, 0); g.scale(-1, 1); g.drawImage(front, 0, 0, back.width, back.height); g.restore();
  m.map.needsUpdate = true; if (m.userData.back?.value) m.userData.back.value.needsUpdate = true; pageJobs.delete(job); m.userData.job = null;
}
export function inkPages(now = performance.now()) {
  const dt = INKING.last ? now - INKING.last : 0; INKING.last = now;
  if (!pageJobs.size) return false;
  if (dt > 17.5) INKING.glyphs = Math.max(INKING.min, INKING.glyphs * .5); else if (dt && dt < 9) INKING.glyphs = Math.min(INKING.max, INKING.glyphs + 1);
  let job = null; for (const j of pageJobs) if (!job || j.pri < job.pri) job = j;
  let n = Math.round(INKING.glyphs);
  while (n > 0) {
    if (!job.todo.length) {
      if (job.row >= job.s.lines.length) { jobDone(job); return true; }
      const i = job.row++; job.todo = lineInks(job.g, job.s.lines[i], i, { scale: job.scale, fmt: job.s.fmt?.[i], seed: job.s.seed }).reverse(); continue;
    }
    job.todo.pop()(); job.dirty = true; n--;
  }
  if (job.dirty && now - job.upAt > INKING.upload) { job.upAt = now; job.dirty = false; job.m.map.needsUpdate = true; }
  return true;
}
// Бумага без букв — общая текстура: по ней видно, где на листе краска, а где сама бумага.
let paperTex = null;
function paperTexture() {
  if (paperTex) return paperTex;
  // Скан не загрузился — листы залиты ровным цветом (paintPaper), такой же и «бумага без букв».
  let src = paper;
  if (!src) { src = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }); const g = src.getContext('2d'); g.fillStyle = '#e8dcbc'; g.fillRect(0, 0, 1, 1); }
  paperTex = new THREE.Texture(src); paperTex.colorSpace = THREE.SRGBColorSpace; paperTex.anisotropy = 8; paperTex.needsUpdate = true;
  return paperTex;
}
// Краска на листе. Издалека тонкие штрихи сливаются с бумагой и бледнеют — там её понемногу сгущаем, вблизи всё как напечатано.
// Оборот: свой холст (back), если он есть; иначе чистая бумага, сквозь которую чуть проступают буквы с лица — зеркально и размыто.
// Печатали на одной стороне листа, и с оборота видно лишь это.
// Насколько краска на листе в зале гуще, чем на холсте (и в PDF; задаёт бегунок «краска»); сгущение вдали; с какой яркости бумага начинает сжиматься и сколько ей ещё можно светлеть.
export const INK = { value: new THREE.Vector4(.7, 1.1, .6, .4) };
export function inkPaper(m, size, back = null, stock) {
  const uBack = { value: back }, u = { uPaper: { value: paperTexture() }, uSize: { value: new THREE.Vector2(size.width, size.height) }, uBack, uInk: INK };
  m.userData.back = uBack;
  const fine = fineStock;
  dressPaper(m, stock);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform sampler2D uPaper, uBack;\nuniform vec2 uSize;\nuniform vec4 uInk;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      // inkK — сколько света пропускает краска в этой точке; inkThick — во сколько раз она здесь гуще, чем на холсте.
      vec3 inkK = vec3(1.), inkThick = vec3(1.);
      #ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D(map, vMapUv);
        vec3 pap = texture2D(uPaper, vMapUv).rgb;
        vec3 ink = clamp(sampledDiffuseColor.rgb / max(pap, vec3(.03)), 0., 1.);
        if (gl_FrontFacing) {
          // Насколько лист меньше своей текстуры на экране — по площади: лист под углом (вдоль одной оси) сжат, но не далёк.
          vec2 fw = fwidth(vMapUv) * uSize;
          float far = clamp(log2(max(sqrt(fw.x * fw.y), 1.)), 0., 3.);
          inkThick = pow(max(ink, vec3(1e-4)), vec3(uInk.x + far * uInk.y));
          inkK = ink * inkThick; sampledDiffuseColor.rgb *= inkThick;
        } else {
          ${back ? 'sampledDiffuseColor = texture2D(uBack, vec2(1. - vMapUv.x, vMapUv.y));' : `
          vec3 soft = clamp(texture2D(map, vMapUv, 2.).rgb / max(texture2D(uPaper, vMapUv, 2.).rgb, vec3(.03)), 0., 1.);
          vec3 show = mix(vec3(1.), soft, .14);
          inkThick = show / max(ink, vec3(1e-3)); sampledDiffuseColor.rgb = pap * show;`}
        }
        diffuseColor *= sampledDiffuseColor;
      #endif`).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      // Свечение листа в машинке — от бумаги, а не от букв: краска в нём так же густа, а на обороте её нет.
      #ifdef USE_EMISSIVEMAP
        totalEmissiveRadiance *= inkThick;
      #else
        totalEmissiveRadiance *= diffuseColor.rgb;
      #endif`).replace('#include <opaque_fragment>', `
      ${fine ? `
        // Compress the light before applying the scan and ink. Compressing the
        // finished colour flattens the grain and bleaches the type under the lamp.
        vec3 light = (totalDiffuse + totalEmissiveRadiance) / max(diffuseColor.rgb, vec3(.0001));
        float level = dot(light, vec3(.2126, .7152, .0722));
        float bright = max(level - .52, 0.);
        float exposed = min(level, .52) + .56 * bright / (.56 + bright);
        float adapt = .48 + .41 * smoothstep(.65, 1.8, level);
        vec3 tint = mix(light / max(level, .0001), vec3(1.), adapt);
        outgoingLight = diffuseColor.rgb * tint * exposed + .22 * totalSpecular / (1. + bright);
        #ifdef USE_NORMALMAP_TANGENTSPACE
          // A little of the fine tooth survives even in diffuse light.
          outgoingLight *= 1. + .13 * (mapN.x + mapN.y);
        #endif
        #if NUM_CLIPPING_PLANES > 0
          // Raking skylight picks up the bowed edges and the fibre relief.
          // Use the sheet curvature here. The normal map has already
          // contributed to the diffuse light and the fine relief above.
          vec3 sheetNormal = inverseTransformDirection(normalize(vNormal), viewMatrix);
          if (!gl_FrontFacing) sheetNormal = -sheetNormal;
          float rake = dot(sheetNormal, vec3(.78, .39, 0.)) - .105;
          outgoingLight *= 1. + .65 * clamp(rake, -.34, .28);
          // Narrow cut catching the light, softened at reading distance.
          vec2 edge = min(vMapUv, 1. - vMapUv) * uSize;
          float rim = 1. - smoothstep(0., 1.2, min(edge.x, edge.y));
          outgoingLight *= 1. + rim * .095;
          // The platen shades the base of the exposed sheet as it feeds out.
          float clearance = clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz);
          outgoingLight *= 1. - .52 * exp(-max(clearance - .021, 0.) * 58.);
        #else
          // Grazing light on the narrow cut. Fade it out at a distance.
          vec2 cut = min(vMapUv, 1. - vMapUv) * vec2(210., 297.);
          vec2 footprint = fwidth(vMapUv) * vec2(210., 297.);
          float edge = min(cut.x, cut.y);
          float pixel = max(.08, min(footprint.x, footprint.y));
          float rim = (1. - smoothstep(0., .34 + pixel, edge)) * min(1., .38 / pixel);
          outgoingLight *= 1. + .26 * rim;
        #endif` : `
        float fibreLight = dot(outgoingLight, vec3(.2126, .7152, .0722));
        outgoingLight = mix(outgoingLight, vec3(1.09, 1., .87) * fibreLight, .37);
        float lit = dot(outgoingLight / max(inkK, vec3(.05)), vec3(.2126, .7152, .0722));
        if (lit > uInk.z) outgoingLight *= (uInk.z + uInk.w * (1. - exp(-(lit - uInk.z) / uInk.w))) / lit;`}
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => (back ? 'page2' : 'page1') + (fine ? '-fine' : '');
  m.needsUpdate = true;
  return m;
}
// Какие лампы достают до листов на столе (маски ламп из room.js, lightMasks): новый лист получает их сразу, как остальные листы.
export const PAGE_LIGHTS = {};
// Материал листа: лицо — свой холст, оборот — другой (с проступающим текстом) или посчитанный по лицу. Рельеф волокон общий.
export function pageMaterial(front, back, normalMap, stock) {
  const tf = new THREE.CanvasTexture(front); tf.colorSpace = THREE.SRGBColorSpace; tf.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tf, normalMap, normalScale: new THREE.Vector2(.18, .18), roughness: .89, side: THREE.DoubleSide });
  Object.assign(m.defines, PAGE_LIGHTS);
  let tb = null;
  if (back) { tb = new THREE.CanvasTexture(back); tb.colorSpace = THREE.SRGBColorSpace; tb.anisotropy = 8; }
  return inkPaper(m, front, tb, stock);
}
export function disposeMaterial(m) { const job = m.userData.job; if (job) { pageJobs.delete(job); job.dead = true; m.userData.job = null; } m.map?.dispose(); m.userData.back?.value?.dispose(); m.dispose(); }

// A narrow falloff under the cut edge. The desk shadow map cannot resolve
// the 0.18 mm gap between two sheets. Share a hollow strip, no texture.
let contactStrip;
const contactMat = new THREE.MeshBasicMaterial({
  color: 0x1a0e06, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
});
export function paperContact() {
  if (!contactStrip) {
    const positions = [], colors = [], indices = [];
    // Trace the same perimeter vertices as the loose paper, including
    // the slight curl. A flat strip would cut through the sheet below.
    const edge = [];
    for (let i = 0; i < 16; i++) edge.push([0, 1 - i / 16]);
    for (let i = 0; i < 12; i++) edge.push([i / 12, 0]);
    for (let i = 0; i < 16; i++) edge.push([1, i / 16]);
    for (let i = 0; i < 12; i++) edge.push([1 - i / 12, 1]);
    const n = edge.length;
    for (const [d, alpha] of [[-.00025, .39], [.00035, .27], [.0017, .085], [.005, 0]]) {
      const base = positions.length / 3;
      edge.forEach(([u, v], i) => {
        const rise = paperRise(u, v);
        positions.push((u - .5) * (A4.w + 2*d), rise - .00009, (.5 - v) * (A4.h + 2*d));
        colors.push(1, 1, 1, alpha * (1 - 240 * rise));
        if (!base) return;
        const a = base + i, b = base + (i + 1) % n;
        indices.push(a - n, a, b, a - n, b, b - n);
      });
    }
    contactStrip = new THREE.BufferGeometry();
    contactStrip.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    contactStrip.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    contactStrip.setIndex(indices);
  }
  const contact = new THREE.Mesh(contactStrip, contactMat);
  contact.raycast = () => {};
  return contact;
}
