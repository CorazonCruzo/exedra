import { panelled, timber, dadoRails, crownCornice, field, salonPilaster, bronzeCornerBead } from './joinery.js';
import { pile, worn, aged, tucked, cloneHooked, sphericalHalo, patch } from './finishes.js';
// «Уголок под балконом»: гостиная в клубном духе под главной галереей — диван, два кресла, журнальный столик с шахматами, ковёр,
// два торшера, приставной столик с проектором «Патэ-Бэби»; стена в штофе (или в дереве) с панелью штукатурки посередине — под будущую проекцию, бра по бокам;
// кессонный потолок. Мебель стоит на полу нижнего зала (y = −5), стена — под балюстрадой, на z = RAIL_Z + GAL.
// Модуль самостоятельный: зал отдаёт ему свои мелочи (r — см. room.js, `loungeApi`), он ничего не знает о книгах, столе и солнце.
// Свет: настоящих ламп всего две (у торшеров, до первой раздачи ламп — lightMasks), остальное — свечение материалов и ореолы.
import * as THREE from 'three';
import { fit, radial, metricUV } from './util.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Что где стоит: [x, z, поворот] — поворот по y; лицо вещи в модели смотрит в +z (к стене), поэтому face() считает поворот «лицом к точке».
// По z стена проходит за галереей на RAIL_Z + GAL, открытый край совпадает с балюстрадой. Высота потолка уголка — 4,58 м.
const face = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
export const VARIANTS = {
  // a — диван у стены под панелью, кресла по бокам, штоф и шкафы по сторонам: классическая гостиная, смотрят в зал и на стену.
  a: { title: 'диван у стены', wall: 'damask', books: [-1, 1],
    sofa: [0, 2.2, Math.PI], table: [0, .8, 0], chairs: [[-2.05, 1.1, face(-2.05, 1.1, -.1, .25)], [2.05, 1.1, face(2.05, 1.1, .1, .25)]],
    side: [2.7, .15, 0], projector: 'side', chess: 'table', lamps: [[-3.0, 2.3], [3.05, 2.3]], rug: [0, 1.15, 0] },
  // b — диван лицом к стене (спиной к залу): кинозал — стена свободна целиком; всё дерево, по сторонам обшивка. Группа сидит плотно, у стены;
  // проектор — за диваном, на столике повыше (луч идёт над головами к панели); слева в углу — шахматный столик с двумя креслами.
  b: { title: 'диван лицом к стене', wall: 'damask', books: [1],
    // Группа на 0,9 м дальше от экрана, чем была (пользователь 2026-11-21: «перенеси еще всю мебель по центру (включая торшеры и ковер) подальше от экрана»); шахматный угол — на месте.
    sofa: [0, -.6, 0], table: [0, .65, 0], chairs: [[-1.9, .4, face(-1.9, .4, 0, 2.4)], [1.9, .4, face(1.9, .4, 0, 2.4)]],
    side: [1.2, -1.65, 0], sideScale: 1.05, projector: 'side', chess: 'corner', lamps: [[-2.58, .19], [2.58, .19], [-5.9, 1.75]], rug: [0, .25, 0], rugScale: 1.68,
    // Шахматный угол и его торшер — на 0,55 м от стены (пользователь 2026-11-21: «шахматный уголок тоже лучше от стены чуть отодвинуть. как и торшер»).
    // Растение в зелёном горшке (аспидистра, botany.js; до неё стояла пальма) — в углу у шкафов (напротив шахмат); плакат Pathé-Baby — на стене над шахматным углом (выбор пользователя 2026-11-21).
    // Растение правее и дальше от стены; плакат — на боковой стене над шахматами (пользователь 2026-11-21).
    plant: [5.2, 1.45, 1.76],
    // Плакаты: Мозан — Pathé-Baby (1928) — на боковой стене над шахматами; «Театр Опера», выставка радио и кино (Буэнос-Айрес, 1930) — на задней стене, над растением (сначала висел над шахматным креслом; поменяли местами по просьбе пользователя 2026-11-22).
    posters: [{ img: 'poster-pathe-baby.jpg', ratio: 1400 / 1982, side: -1, z: .75, y: 1.75, h: 1 }, { img: 'poster-mauzan-opera-1930.jpg', ratio: 1382 / 2048, x: 5.02, y: 2.51, h: 1.43 },
      // «Истерзанныя души» (Кальмансон, 1917, фильм с Верой Холодной) — симметрично «Театру Опера», над шахматным креслом.
      { img: 'poster-kalmanson-1917.jpg', ratio: 1352 / 2048, x: -5.02, y: 2.51, h: 1.43 }],
    corner: { table: [-4.9, .65], scale: .8, chairs: [[-4.9, -.35, face(-4.9, -.35, -4.9, .65)], [-4.9, 1.65, face(-4.9, 1.65, -4.9, .65)]] } },
  // c — беседа: диван у стены сдвинут влево, кресла напротив, на приставном столике — шахматы, проектор — на журнальном столике.
  c: { title: 'беседа вчетвером', wall: 'damask', books: [],
    sofa: [-1.45, 2.2, Math.PI], table: [.15, .95, .3], chairs: [[1.85, 1.65, face(1.85, 1.65, .15, .95)], [.5, -.25, face(.5, -.25, -.5, 1.4)]],
    side: [2.3, .35, 0], projector: 'table', chess: 'side', lamps: [[-3.15, 2.35], [3.2, 2.35]], rug: [-.1, 1.0, .06] },
};
// ?lounge=a|b|c — вариант; 0 — без уголка (зал как был). По умолчанию — b (выбор пользователя, 2026-11-21).
export const loungeVariant = q => { const k = q.get('lounge'); return k === '0' ? null : VARIANTS[k] ? k : 'b'; };

export const LOUNGE_FILES = {
  sofa: 'assets/models/lounge/sofa.glb?v=4', chair: 'assets/models/lounge/armchair.glb?v=4', table: 'assets/models/lounge/coffee-table.glb', side: 'assets/models/lounge/side-table.glb',
  rug: 'assets/models/lounge/rug.glb', lamp: 'assets/models/lounge/floor-lamp-b.glb', projector: 'assets/models/lounge/projector.glb', chess: 'assets/models/lounge/chess-set.glb',
  reels: 'assets/models/lounge/reels.glb',   // латунные коробки Pathé 9,5 мм с бобиной (timvanderheijden, CC BY 4.0 — тот же автор, что у проектора; масштаб вида ×1,6 запечён)
};
// Размеры: журнальный столик — 0,94 м (модель 1,44), приставной — 0,48 м, проектор — 35 см (модель 22: настоящий Патэ-Бэби именно такой малый).
const SCALE = { table: .65, side: .65, projector: 1.6 };
// Стороны (знак x), где под балконом продолжается ряд нижних шкафов; на остальных — обшивка.
export const nookBooks = key => VARIANTS[key].books;
const FLOOR = -5, SOFFIT = -.42, TOP = -.44, DADO = 1.05, PBW = .09;   // PBW — ширина рамы панели-экрана
// Панель-экран в мире (для проектора, cinema.js): центр на плоскости штукатурки (стена — на WALL, штукатурка выступает на 1 см), размеры внутри рамы; стена смотрит в −z, взгляд из зала на неё — в +z, вправо для него — −x.
export const panelWorld = wall => ({ c: new THREE.Vector3(0, FLOOR + 2.51, wall - .002 - .008), w: 4.48, h: 2.5, right: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0), normal: new THREE.Vector3(0, 0, -1) });

// Геометрия и материалы под потолком, стеной и по сторонам. r — зал: parent (группа всего уголка), RAIL_Z, GAL, HALL, panelling, box, sweep, metricUV, wood (дерево стены, уже с below), damask, plaster, lights.
export function buildNook(r, key) {
  const V = VARIANTS[key], { parent, RAIL_Z, GAL, HALL, panelling, box, sweep, wood, damask, plaster, lime } = r;
  const root = new THREE.Group();
  root.name = 'nookShell';
  parent.add(root);
  const WALL = RAIL_Z + GAL, up = new THREE.Vector3(0, 1, 0), Z3 = new THREE.Vector3(0, 0, 1);
  // Bookcases along side walls stop `reveal` metres short of the rear wall (`GAL - (1.9 + 3.95 / 2)` = 2.385 m),
  // so both rear wall corners and the side return reveal beyond the bookcase get full architectural panelling.
  const reveal = GAL - (1.9 + 3.95 / 2);
  const xl = -(HALL.w / 2 - .015), xr = HALL.w / 2 - .015;
  const woodParts = [], pilBronzeParts = [], pilBrassParts = [];
  let wSeed = 1;
  // Прямоугольный брус в осях стены (x — вдоль, y — вверх, z — от стены в зал) с фаской, сдвигом волокон и AO.
  const flat = (M, along, w, h, d, x, y, z, grain = along, kBot = .90, kTop = .98) => {
    const g = box(w, h, d, x, y, z); g.deleteAttribute('uv'); g.applyMatrix4(M);
    const ng = metricUV(g.toNonIndexed(), grain);
    const uv = ng.attributes.uv, p = ng.attributes.position, n = ng.attributes.normal;
    const s = wSeed++, ou = ((s * 1.6180339) % 1) * 2.7, ov = ((s * 2.4142135) % 1) * 1.7, flip = (s & 1) ? -1 : 1;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * flip + ou, uv.getY(i) + ov);
    const y0 = y - h / 2, invH = 1 / Math.max(1e-4, h), rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = Math.max(0, Math.min(1, (p.getY(i) - y0) * invH));
      const arris = Math.abs(n.getY(i)) > .35 ? .05 : 0;
      const v = kBot + (kTop - kBot) * t + arris;
      rgb[i * 3] = v; rgb[i * 3 + 1] = v * .985; rgb[i * 3 + 2] = v * .96;
    }
    ng.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    return ng;
  };
  // Один участок стены: низ — благородные широкие панели буазери (~1 м), выровненные строго по полуколоннам,
  // выше — хвойно-сланцевый штоф, венчает спокойный профилированный карниз.
  function run(M, len, { pilasters = [], panel = null, upper = V.wall } = {}) {
    const t = new THREE.Vector3().setFromMatrixColumn(M, 0), along = Math.abs(t.x) > .5 ? 'x' : 'z', y0 = FLOOR + DADO, yTop = TOP - .295;
    let xs;
    if (pilasters.length === 2) {
      const [pA, pB] = [...pilasters].sort((a, b) => a - b);
      xs = [
        0, pA / 2, pA,
        pA + (pB - pA) * .25, pA + (pB - pA) * .5, pA + (pB - pA) * .75,
        pB, pB + (len - pB) / 2, len,
      ];
    } else {
      const k = Math.max(1, Math.round(len / 1.50));
      xs = Array.from({ length: k + 1 }, (_, i) => len * i / k);
    }
    woodParts.push(...panelling(M, along, len, FLOOR + .14, y0, .03, xs));
    woodParts.push(dadoRails(M, len, FLOOR, y0));
    woodParts.push(crownCornice(M, len, TOP));
    if (upper === 'wood') {
      // Высокие филёнки по обе стороны панели-экрана; над и под экраном — гладкая доска (чтобы рамки филёнок не легли на раму экрана).
      const cuts = panel ? [panel.x - panel.w / 2 - PBW, panel.x + panel.w / 2 + PBW] : [len, len];
      const part = (x0, x1) => {
        const L = x1 - x0; if (L < .35) return;
        const n = Math.max(1, Math.round(L / 1.4)), xs2 = Array.from({ length: n + 1 }, (_, i) => L * i / n);
        woodParts.push(...panelling(M.clone().multiply(new THREE.Matrix4().makeTranslation(x0, 0, 0)), along, L, y0 + .05, yTop, .03, xs2));
      };
      part(0, cuts[0]); if (panel) part(cuts[1], len);
      if (panel) woodParts.push(flat(M, along, cuts[1] - cuts[0], yTop - y0 - .05, .03, (cuts[0] + cuts[1]) / 2, (y0 + .05 + yTop) / 2, -.015, along, .84, .88));
    } else {
      const h = yTop - y0 - .05, g = new THREE.PlaneGeometry(len, h).translate(len / 2, y0 + .05 + h / 2, .004).applyMatrix4(M);
      const m = new THREE.Mesh(tucked(metricUV(g, along), yTop), damask); m.receiveShadow = true; root.add(m);
      // Whisper-slim 22 mm blackened-bronze corner astragal beads (replacing chunky 9 cm wooden corner boards).
      for (const x of [.011, len - .011]) pilBronzeParts.push(bronzeCornerBead(M, x, y0 + .05, yTop));
    }
    // Скульптурные пилястры из тёмной патинированной бронзы и матовой латуни (ар-деко / венский сецессион,
    // единый ордер с верхней стеной зала, фонарём свода и просцениумом EXEDRA — без «деревянных палок»).
    if (pilasters.length) {
      const yBase = y0 + .05, sconceY = FLOOR + 2.51;
      for (const x of pilasters) {
        // Компактный ореховый пьедестал вровень с панелями буазери
        woodParts.push(
          flat(M, along, .268, yBase - FLOOR, .072, x, (FLOOR + yBase) / 2, .036, 'y', .76, .86),
          flat(M, along, .302, .14, .086, x, FLOOR + .07, .043, 'x', .70, .86),
          flat(M, along, .296, .050, .090, x, yBase - .025, .045, 'x', .82, .92),
        );
        const { bronze, brass } = salonPilaster(M, x, yBase, yTop, sconceY);
        pilBronzeParts.push(...bronze);
        pilBrassParts.push(...brass);
      }
    }
    // Матовая плоскость экрана проекции (обрамление — цельный бронзово-латунный просцениум theatre.js, без лишней деревянной рамы).
    if (panel) {
      const { x, y, w, h } = panel;
      const g = new THREE.PlaneGeometry(w, h).translate(x, y, .008).applyMatrix4(M);
      const m = new THREE.Mesh(metricUV(g, along), plaster); m.receiveShadow = true; root.add(m);
    }
  }
  // Задняя стена: местные оси — как у стены галереи выше (x — к −x мира).
  { const n = new THREE.Vector3(0, 0, -1), t = new THREE.Vector3().crossVectors(up, n), len = xr - xl;
    const M = new THREE.Matrix4().makeBasis(t, up, n).setPosition(new THREE.Vector3(xr, 0, WALL - .002));
    const lx = x => xr - x, size = panelWorld(WALL);
    run(M, len, { pilasters: [lx(-3.6), lx(3.6)], panel: { x: lx(0), y: size.c.y, w: size.w, h: size.h } });
  }
  // Боковые стены: где нет шкафа — на всю глубину уголка; где есть шкаф — продолжаем отделку (филёнки, штоф, карниз) в простенке за шкафом до самой угловой стены!
  for (const s of [-1, 1]) {
    const n = new THREE.Vector3(-s, 0, 0), t = new THREE.Vector3().crossVectors(up, n);
    if (!V.books.includes(s)) {
      const len = GAL - .02;
      const M = new THREE.Matrix4().makeBasis(t, up, n).setPosition(new THREE.Vector3(s * (HALL.w / 2 - .002), 0, s > 0 ? RAIL_Z + .01 : WALL - .01));
      run(M, len);
    } else if (reveal > .2) {
      const M = new THREE.Matrix4().makeBasis(t, up, n).setPosition(new THREE.Vector3(s * (HALL.w / 2 - .012), 0, WALL - (s > 0 ? reveal : 0)));
      run(M, reveal);
    }
  }
  if (pilBronzeParts.length) woodParts.push(...pilBronzeParts);
  { const mesh = panelled(woodParts, wood); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.sunOnly = true; root.add(mesh); }
  if (pilBrassParts.length) {
    const pilBrass = aged(new THREE.MeshStandardMaterial({ color: 0xb69254, metalness: .82, roughness: .36 }));
    if (r.below) r.below(pilBrass);
    const gm = new THREE.Mesh(mergeGeometries(pilBrassParts), pilBrass);
    gm.castShadow = gm.receiveShadow = gm.userData.sunOnly = true; root.add(gm);
  }
  // Architectural two-tier Beaux-Arts coffered ceiling aligned to the rear pilasters (x = ±3.6):
  // primary deep girders land directly on the pilaster capitals, framing a wide hero bay over
  // the EXEDRA screen (no heavy beam slicing the centre!) with shallower secondary ribs,
  // corner-ear tray mouldings, and deep smoked walnut matching the bookcases and wainscot.
  const W = HALL.w, halfW = W / 2;
  const beams = [], coffers = [];
  let bSeed = 1;
  const member = (w, d, h, drop, x, z, grain, kTop, kBot) => {
    const yC = SOFFIT - drop - h / 2;
    const g = timber(w, h, d).translate(x, yC, z).toNonIndexed();
    g.deleteAttribute('uv');
    metricUV(g, grain);
    const uv = g.attributes.uv, p = g.attributes.position, n = g.attributes.normal;
    const s = bSeed++;
    const ou = ((s * 1.6180339) % 1) * 3.1, ov = ((s * 2.4142135) % 1) * 1.9;
    const flip = (s & 1) ? -1 : 1;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * flip + ou, uv.getY(k) + ov);
    const yMin = yC - h / 2, invH = 1 / Math.max(1e-4, h), rgb = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const t = Math.max(0, Math.min(1, (p.getY(k) - yMin) * invH));
      const arris = n.getY(k) < -.35 ? .025 : 0;
      const v = Math.min(.94, kBot + (kTop - kBot) * t + arris);
      rgb[k * 3] = v; rgb[k * 3 + 1] = v * .985; rgb[k * 3 + 2] = v * .96;
    }
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    beams.push(g);
  };
  // 1. Primary longitudinal structural girders at wall ends & directly over the two pilasters (±3.6 m).
  const zMid = RAIL_Z + GAL / 2;
  for (const x of [-halfW, -3.6, 3.6, halfW]) {
    const end = Math.abs(x) > 6.5;
    member(end ? .24 : .26, GAL, .052, 0, x, zMid, 'z', .68, .82);
    member(end ? .17 : .185, GAL, .122, .048, x, zMid, 'z', .76, .95);
    member(end ? .20 : .218, GAL, .028, .168, x, zMid, 'z', .90, 1.04);
    member(end ? .13 : .145, GAL, .016, .194, x, zMid, 'z', .98, 1.08);
  }
  // 2. Perimeter front & rear transverse border girders framing the open alcove cleanly.
  for (const zCross of [RAIL_Z + .08, WALL - .08]) {
    member(W - .16, .24, .052, 0, 0, zCross, 'x', .70, .84);
    member(W - .16, .155, .112, .048, 0, zCross, 'x', .78, .96);
    member(W - .16, .188, .026, .158, 0, zCross, 'x', .92, 1.06);
  }
  // 3. Shallower secondary ribs subdividing the hero bay (-1.55 / +1.55, leaving a wide 3.10 m
  //    grand central coffer over the screen) and a quiet rear/front border band (0.76 m) along Z.
  const zA = RAIL_Z + .76, zB = WALL - .76;
  const bayXs = [
    [-halfW, -3.6],       // left alcove bay (chess corner)
    [-3.6, -1.55],        // central-left flanking coffer
    [-1.55, 1.55],        // grand hero coffer centred over EXEDRA
    [1.55, 3.6],          // central-right flanking coffer
    [3.6, halfW],         // right alcove bay (bookcase & plant corner)
  ];
  for (const xSec of [-1.55, 1.55]) {
    member(.175, GAL - .24, .044, 0, xSec, zMid, 'z', .72, .86);
    member(.118, GAL - .24, .080, .040, xSec, zMid, 'z', .80, .96);
    member(.144, GAL - .24, .020, .118, xSec, zMid, 'z', .94, 1.06);
  }
  for (const [x0, x1] of bayXs) {
    const bw = x1 - x0 - .18, cx = (x0 + x1) / 2;
    for (const zSec of [zA, zB]) {
      member(bw, .175, .044, 0, cx, zSec, 'x', .72, .86);
      member(bw, .118, .080, .040, cx, zSec, 'x', .80, .96);
      member(bw, .144, .020, .118, cx, zSec, 'x', .94, 1.06);
    }
  }
  // 4. Stepped coffer tray mouldings + notched corner ear bosses + baked plaster AO per bay.
  const zSpans = [[RAIL_Z + .08, zA], [zA, zB], [zB, WALL - .08]];
  const addCofferBay = (x0, x1, za, zb, isHero) => {
    const bw = x1 - x0, bd = zb - za, cx = (x0 + x1) / 2, cz = (za + zb) / 2;
    const padX = .195, padZ = .185;
    const ix = bw / 2 - padX, iz = bd / 2 - padZ;
    if (ix > .18 && iz > .14) {
      const mW = .042, mH = .052;
      member(ix * 2 + mW, mW, mH, 0, cx, cz - iz, 'x', .74, .98);
      member(ix * 2 + mW, mW, mH, 0, cx, cz + iz, 'x', .74, .98);
      member(mW, iz * 2 - mW, mH, 0, cx - ix, cz, 'z', .74, .98);
      member(mW, iz * 2 - mW, mH, 0, cx + ix, cz, 'z', .74, .98);
      if (bd > 1.4 && ix > .45) {
        const jx = ix - .14, jz = iz - .14, fW = .028, fH = .036;
        member(jx * 2 + fW, fW, fH, 0, cx, cz - jz, 'x', .78, 1.02);
        member(jx * 2 + fW, fW, fH, 0, cx, cz + jz, 'x', .78, 1.02);
        member(fW, jz * 2 - fW, fH, 0, cx - jx, cz, 'z', .78, 1.02);
        member(fW, jz * 2 - fW, fH, 0, cx + jx, cz, 'z', .78, 1.02);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          member(.11, .11, .042, 0, cx + sx * (jx + .035), cz + sz * (jz + .035), 'x', .76, 1.02);
        }
        if (isHero) {
          const hx = jx - .36, hz = jz - .34;
          member(hx * 2 + .024, .024, .030, 0, cx, cz - hz, 'x', .80, 1.04);
          member(hx * 2 + .024, .024, .030, 0, cx, cz + hz, 'x', .80, 1.04);
          member(.024, hz * 2 - .024, .030, 0, cx - hx, cz, 'z', .80, 1.04);
          member(.024, hz * 2 - .024, .030, 0, cx + hx, cz, 'z', .80, 1.04);
        }
      }
    }
    const g = new THREE.PlaneGeometry(bw, bd, 12, 12).rotateX(Math.PI / 2);
    const p = g.attributes.position, shade = [];
    for (let k = 0; k < p.count; k++) {
      const a = bw / 2 - Math.abs(p.getX(k)), b = bd / 2 - Math.abs(p.getZ(k));
      const v = (1 - .68 * Math.exp(-Math.max(0, a - .12) * 5.2)) * (1 - .68 * Math.exp(-Math.max(0, b - .12) * 5.2));
      shade.push(v, v, v);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    coffers.push(metricUV(g.translate(cx, SOFFIT - .012, cz), 'x'));
  };
  for (let bi = 0; bi < bayXs.length; bi++) {
    const [x0, x1] = bayXs[bi];
    for (let zi = 0; zi < zSpans.length; zi++) {
      addCofferBay(x0, x1, zSpans[zi][0], zSpans[zi][1], bi === 2 && zi === 1);
    }
  }
  const beamWood = wood.clone();
  beamWood.defines = { ...wood.defines };
  beamWood.vertexColors = true;
  beamWood.color.multiplyScalar(.82);
  const bm = new THREE.Mesh(mergeGeometries(beams), beamWood);
  bm.castShadow = bm.receiveShadow = true; bm.userData.sunOnly = true; root.add(bm);
  lime.vertexColors = true;
  const ceil = new THREE.Mesh(mergeGeometries(coffers), lime);
  ceil.receiveShadow = true; root.add(ceil);
  return root;
}

// Модели уголка: имя → сцена или null (не загрузилась — вещи нет, остальное стоит).
export function loadLounge(loadModel, ms = 12000) {
  return Promise.all(Object.entries(LOUNGE_FILES).map(([k, u]) => Promise.race([loadModel(u).catch(e => { console.warn(e); return null; }), new Promise(ok => setTimeout(() => ok(null), ms))]).then(m => [k, m]))).then(Object.fromEntries);
}

// Торшер: абажур — отдельная сетка со свечением (в модели один материал на всё): треугольники выше доли `at` высоты уходят в неё.
function glowShade(lamp, at = .76) {
  lamp.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(lamp), cut = box.min.y + (box.max.y - box.min.y) * at, v = new THREE.Vector3(), add = [];
  lamp.traverse(o => {
    if (!o.isMesh || !o.geometry.index) return;
    const g = o.geometry, P = g.attributes.position, I = g.index.array, low = [], high = [];
    for (let i = 0; i < I.length; i += 3) {
      let y = 0; for (let k = 0; k < 3; k++) y += v.fromBufferAttribute(P, I[i + k]).applyMatrix4(o.matrixWorld).y;
      (y / 3 > cut ? high : low).push(I[i], I[i + 1], I[i + 2]);
    }
    if (!high.length) return;
    const part = idx => { const h = new THREE.BufferGeometry(); for (const n of Object.keys(g.attributes)) h.setAttribute(n, g.attributes[n]); h.setIndex(idx); return h; };
    o.geometry = part(low);
    // Patinate the bright yellow lacquer stem into antique smoked bronze-walnut so floor lamps
    // unify with the dark walnut tables, sconces and antique brass sofa tacks.
    const stem = o.material.clone();
    stem.color.multiply(new THREE.Color(.42, .35, .29));
    stem.roughness = Math.max(stem.roughness ?? .5, .48);
    o.material = stem;
    // Warm aged parchment silk shade (keeping emissiveIntensity === 1.6 sentinel for dim() registration).
    const m = o.material.clone(); m.color.setRGB(.94, .88, .78); m.emissive = new THREE.Color(0xffb668); m.emissiveMap = m.map; m.emissiveIntensity = 1.6; m.side = THREE.DoubleSide;
    const s = new THREE.Mesh(part(high), m); s.matrix.copy(o.matrix); s.matrixAutoUpdate = false; s.position.copy(o.position); s.quaternion.copy(o.quaternion); s.scale.copy(o.scale);
    add.push([o.parent, s]);
  });
  for (const [p, s] of add) { s.matrixAutoUpdate = true; p.add(s); }
  return cut - box.min.y;
}

// Only the screening room needs these originals. Keep the source images for
// the return trip, sharing one reduced canvas across packed glTF maps.
function loungeTextures(models) {
  const sources = new Map();
  let full = true, pending = [];
  function track(texture, maxEdge = 512) {
    const source = texture.source, img = source.data;
    if (!img || Math.max(img.width, img.height) <= maxEdge) return;
    if (!sources.has(source)) {
      const group = { source, maxEdge, textures: new Set() };
      sources.set(source, group);
      if (!full) pending.push(group);
    }
    sources.get(source).textures.add(texture);
  }
  for (const [name, model] of Object.entries(models)) {
    if (name === 'plant') continue; // painted by botany.js, shared with the gallery
    model?.traverse(o => {
      if (!o.isMesh) return;
      for (const mat of [].concat(o.material)) {
        for (const map of Object.values(mat)) if (map?.isTexture) track(map);
      }
    });
  }
  function apply(group) {
    const { source, textures, maxEdge } = group;
    if (!full && !group.small) {
      const img = source.data, scale = maxEdge / Math.max(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      group.small = new THREE.Source(canvas);
    }
    const next = full ? source : group.small;
    for (const texture of textures) {
      if (texture.source === next) continue;
      texture.dispose(); // release the GPU entry under its old source
      texture.source = next;
      texture.needsUpdate = true;
    }
  }
  let first = true;
  function detail(y, mode) {
    const near = mode === 'fine' || (mode !== 'eco' && y < (full ? .1 : -.6));
    if (near !== full) {
      full = near;
      pending = [...sources.values()];
    }
    // Initialise before the warm-up, then spread uploads over the descent.
    let count = first ? pending.length : 2;
    while (pending.length && count-- > 0) apply(pending.pop());
    first = false;
  }
  return { detail, track };
}

// Вещи уголка. r.stand(box, margin) — преграда для хождения, r.below(material) — отражённый свет нижнего зала.
// Вещи стоят в r.parent: зал прячет их целиком, когда их заслоняет пол галереи. Настоящие лампы — прямо в r.scene:
// спрятанная лампа изменила бы их число, шейдеры зала собрались бы заново, а биты lightMasks съехали бы на чужие лампы.
export function placeLounge(r, key, M) {
  const { detail, track } = loungeTextures(M);
  const V = VARIANTS[key], { scene, parent, below } = r, lights = [], FL = FLOOR, shades = [], halos = [], solids = []; let projectorAt = null, lens = null, projector = null;
  const dress = (obj, [x, z, ry], { y = 0, scale = 1, blocks = 0, shade = false } = {}) => {
    const g = new THREE.Group(); g.add(obj); g.scale.setScalar(scale); g.rotation.y = ry; g.position.set(x, FL + y, z);
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.sunOnly = true; for (const m of [].concat(o.material)) below(m); } });
    parent.add(g); g.updateMatrixWorld(true); if (blocks) solids.push(g); if (blocks) r.stand(new THREE.Box3().setFromObject(g, true), blocks); return g;
  };
  // Zorved / Matyushin Tetrad III (Tables 19M, 21B/I, 23M) bespoke vintage salon suite:
  // unify BOTH the tufted Chesterfield sofa AND all 4 tufted club armchairs into ONE deliberate
  // antique oxblood-cordovan club leather suite (zero raw camel-orange vs fuchsia-magenta clash!),
  // anchored against the smoky pine-slate damask (#1f3330), deep smoked walnut boiserie/tables
  // and muted antique Persian madder-indigo rug.
  const tuneTemplate = (template, onMat) => {
    const out = template?.clone(true), seen = new Map();
    out?.traverse(o => {
      if (!o.isMesh) return;
      if (!seen.has(o.material)) {
        const mat = o.material.clone();
        onMat(mat);
        seen.set(o.material, mat);
      }
      o.material = seen.get(o.material);
    });
    return out;
  };
  const sofaModel = tuneTemplate(M.sofa, mat => {
    if (mat.name === 'main_leather') {
      mat.color.setRGB(1, 1, 1);
      mat.roughness = .64;
      patch(mat, 'nook-sofa-hide', sh => {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
          #ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D(map, vMapUv);
            float lum = dot(sampledDiffuseColor.rgb, vec3(.2126, .7152, .0722));
            // Remap raw camel-tan hide into burnished antique oxblood-chestnut (#53241c, Table 19M/21I)
            // preserving 100% of tufting depth, crease shadow and aged leather grain.
            vec3 oxblood = vec3(.086, .0185, .0115) * (lum / .044);
            sampledDiffuseColor.rgb = mix(oxblood, sampledDiffuseColor.rgb * vec3(.86, .42, .68), .16);
            diffuseColor *= sampledDiffuseColor;
          #endif`);
      });
      worn(mat);
    } else if (mat.name === 'second_mat') {
      // Carved sofa plinth/feet unified with the deep smoked walnut boiserie and tables.
      mat.color.setRGB(.44, .38, .34);
      mat.roughness = .58;
    } else if (mat.name === 'metal_pins') {
      // Aged antique brass upholstery tacks matching sconces and floor lamps.
      mat.color.setRGB(1.02, .90, .72);
    }
  });
  const chairs = tuneTemplate(M.chair, mat => {
    // Eliminate the magenta/fuchsia blue-channel cast of M_PROPS2 (B > G in raw texture) and unify
    // all 4 tufted vintage club armchairs with the Chesterfield sofa in deep aged oxblood-cordovan
    // (#4b1f1b, G > B, Matyushin Table 19M/21I), staining their neutral carved legs into dark smoked walnut.
    mat.color.setRGB(1, 1, 1);
    mat.roughness = Math.max(mat.roughness ?? .68, .68);
    patch(mat, 'nook-club-hide', sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec4 sampledDiffuseColor = texture2D(map, vMapUv);
          float hide = smoothstep(.008, .045, sampledDiffuseColor.r - sampledDiffuseColor.g);
          float lum = dot(sampledDiffuseColor.rgb, vec3(.2126, .7152, .0722));
          vec3 oxblood = vec3(.076, .0160, .0108) * (lum / .034);
          vec3 walnutLeg = vec3(.026, .015, .009) * (lum / .50);
          sampledDiffuseColor.rgb = mix(walnutLeg, oxblood, hide);
          diffuseColor *= sampledDiffuseColor;
        #endif`);
    });
    worn(mat);
  });
  const coffeeModel = tuneTemplate(M.table, mat => {
    // Deep hand-rubbed smoked walnut unified with the new dark boiserie and bookcase woodwork.
    mat.color.setRGB(1.26, 1.15, 1.06);
    mat.roughness = .58;
  });
  const sideModel = tuneTemplate(M.side, mat => {
    // Exact same deep smoked walnut workshop as the coffee table and boiserie.
    mat.color.setRGB(.86, .72, .62);
    mat.roughness = .62;
  });
  const copy = k => ({ chair: chairs, sofa: sofaModel, table: coffeeModel, side: sideModel }[k] ?? M[k])?.clone(true);
  if (M.rug) {
    const rug = dress(copy('rug'), V.rug, { y: .008 });
    // Strict uniform X/Z scale (preserves 100% authentic Persian carpet aspect ratio & pattern with zero distortion)
    // while keeping carpet pile thickness at natural y = 1.
    const rs = V.rugScale ?? 1.45;
    rug.scale.set(rs, 1, rs);
    const rugDyes = new Set();
    rug.traverse(o => { if (o.isMesh) rugDyes.add(o.material); });
    // Softly muted antique Persian rug (warm terracotta-madder + deep slate-indigo + aged parchment)
    // framing the oxblood-cordovan suite instead of competing red-on-red.
    for (const m of rugDyes) {
      for (const tex of [m.map, m.normalMap, m.roughnessMap]) if (tex) tex.anisotropy = Math.max(tex.anisotropy || 1, 8);
      if (m.name === 'fringe') m.color.multiply(new THREE.Color(.46, .40, .33));
      else pile(m).color.multiply(new THREE.Color(.34, .29, .26));
    }
  }
  if (M.sofa) dress(copy('sofa'), V.sofa, { blocks: .15 });
  for (const c of V.chairs) if (M.chair) dress(copy('chair'), c, { blocks: .15 });
  if (M.table) dress(copy('table'), V.table, { scale: SCALE.table, blocks: .15 });
  const sideK = V.sideScale ?? SCALE.side;
  if (M.side) dress(copy('side'), V.side, { scale: sideK, blocks: .15 });
  // Угол с шахматами: столик и два кресла друг напротив друга.
  const C = V.corner;
  if (C && M.side) dress(copy('side'), [...C.table, 0], { scale: C.scale, blocks: .15 });
  if (C && M.chair) for (const c of C.chairs) dress(copy('chair'), c, { blocks: .15 });
  // Верхи столиков — по их моделям: высота столика после масштаба.
  const topOf = (k, s) => (M[k] ? new THREE.Box3().setFromObject(M[k]).getSize(new THREE.Vector3()).y * s : 0);
  const [tH, sH] = [topOf('table', SCALE.table), topOf('side', sideK)];
  const on = { table: [V.table[0], V.table[1], tH], side: [V.side[0], V.side[1], sH] };
  if (C) on.corner = [C.table[0], C.table[1], topOf('side', C.scale)];
  if (M.chess) { const [x, z, h] = on[V.chess]; dress(copy('chess'), [x, z, V.chess === 'table' ? V.table[2] + .2 : .9], { y: h, scale: V.chess === 'side' ? .88 : 1 }); }
  if (M.projector) {
    const [x, z, h] = on[V.projector], p = M.projector.clone(true);
    // Объектив — на стену, на середину панели.
    const g = projector = dress(p, [x, z, face(x, z, 0, r.wallZ)], { y: h, scale: SCALE.projector });
    // Стоит ровно на столешнице (наклон вверх топил основание в стол — пользователь 2026-11-22); луч всё равно идёт от объектива к экрану.
    projectorAt = new THREE.Vector3(x, FL + h + .2, z);
    // Объектив — кольцо на лицевой стенке корпуса (в осях модели: x .017, y .15, z .056; найдено по сетке); нажать на проектор — «Проектор» (userData.projector); зона нажатия чуть больше самого проектора.
    g.userData.projector = true; g.updateMatrixWorld(true); lens = g.localToWorld(new THREE.Vector3(.017, .15, .058));
    const px = new THREE.Mesh(new THREE.BoxGeometry(.11, .26, .16), new THREE.MeshBasicMaterial({ visible: false })); px.position.set(.0, .11, .0); px.visible = false; px.userData.proxy = true; g.add(px);
  }
  // Растение уголка (его приносит зал, botany.js) рисовано теми же картами, что растения галереи, но материалы у него свои: below() и раздача
  // ламп помечают материал целиком, и свет нижнего зала иначе доставался бы растениям наверху, а лампы галереи — этому.
  if (M.plant && V.plant) {
    const own = new Map(), plant = copy('plant');
    plant.traverse(o => { if (o.isMesh) o.material = own.get(o.material) ?? own.set(o.material, cloneHooked(o.material)).get(o.material); });
    dress(plant, V.plant, { blocks: .25 });
  }
  // Плакаты (Мозан, общественное достояние) в тонкой раме тёмного дерева: на задней стене уголка (z = 2,7, лицом в зал, `x`) или на боковой (`side` — её знак x, `z`).
  const pictureLights=[], frames=r.walnut.clone();
  frames.color.multiplyScalar(.66);
  for (const P of V.posters ?? []) {
    const { x, y, h, side, z, img, ratio } = P, w = h * ratio, t = new THREE.TextureLoader().load('assets/textures/' + img, tex => track(tex, 768)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const g=new THREE.Group();
    const paper=new THREE.MeshStandardMaterial({map:t,roughness:.9});
    const mat=new THREE.MeshStandardMaterial({color:0xb9a787,roughness:.95});
    const mount=.074, W=w+2*mount, H=h+2*mount;
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(w,h),paper));
    g.add(new THREE.Mesh(new THREE.PlaneGeometry(W,H).translate(0,0,-.003),mat));
    const rails=[];
    for(const s of [-1,1]){
      for(const [a,d,offset] of [[.052,.063,0],[.018,.074,.004]]){
        const x=W/2+offset+a/2, y=H/2+offset+a/2;
        rails.push(metricUV(timber(a,H+2*offset,d).translate(s*x,0,d/2-.038),'y'));
        rails.push(metricUV(timber(W+2*(offset+a),a,d).translate(0,s*y,d/2-.038),'x'));
      }
    }
    g.add(new THREE.Mesh(mergeGeometries(rails),frames));
    if(!side){
      const slit=r.pictureLamp(x,FL+y+H/2+.052,w*.72);
      // Spill is confined to the print and passe-partout. No more real-time
      // lights for the other materials in the library to evaluate.
      for(const m of [paper,mat]){
        m.emissive.set(0xffd394);
        m.onBeforeCompile=sh=>{
          sh.vertexShader='varying vec2 vPrint;\n'+sh.vertexShader.replace('#include <begin_vertex>',
            '#include <begin_vertex>\n vPrint=uv;');
          sh.fragmentShader='varying vec2 vPrint;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',`
            #include <emissivemap_fragment>
            vec2 offset=(vPrint-vec2(.5,1.09))*vec2(1.44,1.75);
            totalEmissiveRadiance*=diffuseColor.rgb*(.07+.59*exp(-dot(offset,offset)*1.45));`);
        };
      }
      pictureLights.push({slit,paper,mat});
    }
    if (side) { g.rotation.y = -side * Math.PI / 2; g.position.set(side * (r.hallW / 2 - .045), FL + y, z); } else { g.rotation.y = Math.PI; g.position.set(x, FL + y, r.wallZ - .045); }
    g.traverse(o => { if (o.isMesh) { o.receiveShadow = true; for (const m of [].concat(o.material)) below(m); } }); parent.add(g);
  }
  // Коробки с бобинами — на том же столике, сбоку от проектора; нажать — фильмотека (userData.reels), зона нажатия чуть больше стопки.
  let reels = null;
  if (M.reels && projectorAt) {
    const [x, z, h] = on[V.projector];
    reels = dress(copy('reels'), [x - .19, z + .04, Math.PI], { y: h });   // крышкой «PATHÉ 9m/m5» — к залу
    reels.userData.reels = true;
    const px = new THREE.Mesh(new THREE.BoxGeometry(.24, .24, .27), new THREE.MeshBasicMaterial({ visible: false })); px.position.set(0, .11, 0); px.visible = false; px.userData.proxy = true; reels.add(px);
  }
  // Торшеры: абажур светится сам (отдельная сетка), вокруг — ореол.
  const glow = radial([[0, 'rgba(255,214,150,.36)'], [.34, 'rgba(255,190,120,.14)'], [1, 'rgba(255,170,90,0)']]);
  for (const [x, z] of V.lamps) {
    if (!M.lamp) break;
    const lamp = copy('lamp'), cut = glowShade(lamp), g = dress(lamp, [x, z, 0], { blocks: .12 }), H = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).y;
    g.traverse(o => { if (o.isMesh && o.material.emissiveIntensity === 1.6) shades.push(o.material); });
    // Centre the soft halo directly on the pleated shade with spherical billboarding
    // and enough view-ray pull (.34 m > shade radius) so it never clips through the fabric.
    const at = new THREE.Vector3(x, FL + cut + (H - cut) * .45, z);
    // Прозрачность холста ореол не трогает: по ней кэш вида за окном узнаёт стекло (vista.js).
    const sp = new THREE.Sprite(sphericalHalo(new THREE.SpriteMaterial({ map: glow, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }), .34));
    sp.position.copy(at); sp.scale.setScalar(1.08); parent.add(sp); halos.push(sp.material);
  }
  // Soft contact at the feet on parquet and rug, without extra shadow maps.
  const contacts=[];
  const stain=(x,z,w,d,ry=0)=>contacts.push(new THREE.PlaneGeometry(w,d)
    .rotateX(-Math.PI/2).rotateY(ry).translate(x,FL+.025,z));
  if(M.sofa) stain(V.sofa[0],V.sofa[1],2.80,1.44,V.sofa[2]);
  if(M.chair) for(const [x,z,a] of [...V.chairs,...(C?.chairs??[])])stain(x,z,1.25,1.30,a);
  if(M.table)stain(V.table[0],V.table[1],1.83,1.15,V.table[2]);
  if(M.side)stain(V.side[0],V.side[1],1.06,.93);
  if(M.lamp)for(const [x,z] of V.lamps)stain(x,z,.63,.63);
  if(contacts.length){
    const map=radial([[0,'#120802d8'],[.31,'#17090498'],[.63,'#1b090338'],[1,'#1b090300']]);
    const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false});
    parent.add(new THREE.Mesh(mergeGeometries(contacts),material));
  }
  // Настоящий свет — две лампы, у двух торшеров около дивана: чуть в сторону зала и выше абажура — так освещены лица дивана и кресел и стена с панелью,
  // а не только стена у торшеров. Люстр в уголке нет (пользователь 2026-11-21).
  for (const [x, z] of V.lamps.slice(0, 2)) { const l = new THREE.PointLight(0xffb164, 0, 7.5, 1.5); l.position.set(x - Math.sign(x) * .3, FL + 1.9, z - 1.2); scene.add(l); r.lights.push({ l, k: 6.1 }); lights.push(l); }
  // Кино: пока проектор светит, торшеры уходят в полсилы (k от 0 до 1): абажуры и ореолы; настоящие лампы приглушает зал (room.js, dimK).
  // Днём абажуры и лампы над плакатами едва теплятся — уголок обжит, но не освещён; у проектора и это гаснет. Вечером всё как прежде.
  const dim = (k, lamps) => {
    const soft = lamps + (1 - lamps) * .2 * (1 - k);
    for (const m of shades) m.emissiveIntensity = 1.03 * soft * (1 - .89 * k);
    for (const m of halos) m.opacity = .56 * soft * (1 - .91 * k);
    for(const {slit,paper,mat} of pictureLights){
      paper.emissiveIntensity=mat.emissiveIntensity=.68*soft*(1-.97*k);
      slit.emissiveIntensity=soft*(1-.95*k);
    }
  };
  return { lights, projectorAt, projector, reels, lens, dim, solids, detail };
}
