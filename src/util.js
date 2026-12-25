// Общие мелочи зала: пружина, подгонка моделей по размеру, короткие звуки.
import * as THREE from 'three';

export const Y = new THREE.Vector3(0, 1, 0);
export const clamp = THREE.MathUtils.clamp;

export const TURN = [155, 23.8], TURN_FAST = [320, 34.5];
export const HOLD_MIN = 115;
export const holdSpring = n => { const u = Math.min(1, n / 10), k = 360 + 1850 * u * u; return [k, 1.9 * Math.sqrt(k)]; };

// После отпускания интегрируем два импульса по времени всего полёта.
// 90x(1−x)⁸ поддевает край, 30x²(1−x)² переносит лист. Площадь каждого
// равна единице. Доля a отведена начальной скорости руки, она затухает
// как (1−x)². В точке касания и скорость, и ускорение равны нулю.
export function turnStep(ts, dt, hold = false) {
  if (!ts.duration) {
    const d = ts.t - ts.v;
    if (!d) { ts.set(ts.t); return; }
    const full = hold ? Math.max(.118, 5 / Math.sqrt(ts.k)) : ts.k === TURN_FAST[0] ? .32 : .536;
    const speed = ts.vel * Math.sign(d);
    // При отпускании вблизи стопки импульс руки не должен вынести лист за цель.
    ts.duration = full * Math.sqrt(Math.abs(d) / Math.PI);
    if (speed > 0) ts.duration = Math.min(ts.duration, 3 * Math.abs(d) / speed);
    ts.distance = d;
    ts.share = ts.vel * ts.duration / (3 * d);
    ts.elapsed = 0;
  }
  const x = (ts.elapsed += dt) / ts.duration;
  if (x >= 1 - 1e-12) { ts.set(ts.t); return; }
  const r = 1 - x, r2 = r * r, r6 = r2 * r2 * r2, a = ts.share;
  const lift = .37 * (1 - a), carry = .63 * (1 - a);
  ts.v = ts.t - ts.distance * r2 * r * (a + lift * r6 * (1 + 9 * x) + carry * (1 + 3 * x + 6 * x * x));
  ts.vel = ts.distance / ts.duration * r2 * (3 * a + 90 * lift * x * r6 + 30 * carry * x * x);
}
export const holdSettled = (ts, hold) => !ts.duration && (ts.resting || (Math.abs(ts.t - ts.v) < (hold ? .06 : .0013) && Math.abs(ts.vel) < (hold ? 4 : .25)));
export class Spring {
  constructor(v, k = 120, c = 16) { this.v = v; this.t = v; this.vel = 0; this.k = k; this.c = c; }
  step(dt) { const n = Math.ceil(dt / .01), h = dt / n; for (let i = 0; i < n; i++) { this.vel += (this.k * (this.t - this.v) - this.c * this.vel) * h; this.v += this.vel * h; } return this.v; }
  set(v) { this.v = this.t = v; this.vel = 0; this.duration = 0; }
  get resting() { return Math.abs(this.t - this.v) < 1e-4 && Math.abs(this.vel) < 1e-4; }
}

// У руки свой отклик, одинаковый при любом темпе кадров. Точное решение
// критически затухающей пружины и следующего за скоростью потока воздуха
// (постоянная времени 1/ω). При остановке пальца парус опадает чуть позже.
export class PageTurn extends Spring {
  constructor() { super(0, ...TURN); this.set(0); }
  set(v) { super.set(v); this.flow = this.residual = 0; }
  start(dir, fast, hold) {
    this.set(dir > 0 ? 0 : Math.PI);
    this.t = dir > 0 ? Math.PI : 0;
    const spring = hold ?? (fast ? TURN_FAST : TURN);
    this.k = spring[0]; this.c = spring[1];
    this.vel = dir * (hold ? 7.5 : fast ? 5.2 : 4.6);
  }
  advance(dt, held, hold) {
    if (held) {
      const w = 19, x = w * dt, decay = Math.exp(-x), d = this.v - this.t, b = this.vel + w * d;
      this.flow = (this.flow + x * (this.vel - .5 * x * b)) * decay;
      this.v = this.t + (d + dt * b) * decay;
      this.vel = (this.vel - x * b) * decay;
      this.residual = this.flow - this.vel;
    } else {
      turnStep(this, dt, hold);
      this.residual *= Math.exp(-19 * dt);
      this.flow = this.vel + this.residual;
    }
  }
  get wind() { return this.flow / Math.sqrt(64 + this.flow * this.flow); }
}

// Модель в метрах: высота h (или ширина w), стоит на y = 0, центр по x и z.
export function fit(obj, { h, w } = {}) {
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = h ? h / size.y : w ? w / size.x : 1;
  const g = new THREE.Group(); obj.position.set(-c.x, -box.min.y, -c.z); g.add(obj); g.scale.setScalar(k); return g;
}
// Развёртка в метрах по нормали грани: у бруса любой длины текстура дерева одного масштаба, а не растянута на всю длину.
// grain — ось волокон ('x', 'y' или 'z'); по умолчанию — вдоль самой длинной стороны. Волокна текстуры идут по u.
export function metricUV(geo, grain) {
  geo.computeBoundingBox(); const s = geo.boundingBox.getSize(new THREE.Vector3());
  grain ??= s.x >= s.y && s.x >= s.z ? 'x' : s.z >= s.y ? 'z' : 'y';
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2), get = (a, i) => a === 'x' ? p.getX(i) : a === 'y' ? p.getY(i) : p.getZ(i);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const axes = ax >= ay && ax >= az ? ['z', 'y'] : ay >= az ? ['x', 'z'] : ['x', 'y'];
    if (axes[1] === grain) axes.reverse();
    uv[i * 2] = get(axes[0], i); uv[i * 2 + 1] = get(axes[1], i);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geo;
}
// Картинки внутри моделей — через обычную <img>, а не ImageBitmapLoader: у того в Chrome декодирование blob иногда срывается,
// и модель (шкаф, машинка) остаётся без текстур. GLTFLoader всё равно переворачивает их как надо (flipY = false).
export function plainImages(loader) {
  return loader.register(parser => { parser.textureLoader = new THREE.TextureLoader(parser.options.manager).setCrossOrigin(parser.options.crossOrigin); return { name: 'reading_room_plain_images' }; });
}
export const shadows = (o, cast = true, receive = true) => o.traverse(m => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } });

export function radial(stops, size = 128) {
  const c = Object.assign(document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export { sfx, fetchSound } from './sound.js';
