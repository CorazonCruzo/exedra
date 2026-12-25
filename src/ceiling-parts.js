// То из ceiling.js, что нужно залу и без старого потолка: наборы росписей и протяжка профиля.
// Отдельно — чтобы вместе с ними не загружались сам потолок и его стёкла (glass.js).
import { t } from './i18n.js';
import * as THREE from 'three';

// Наборы росписей — на выбор (кнопка «убранство»): файлы в assets/art и куски для куполков (от галереи вдаль) — [номер картины, x, y, ширина, высота]
// в долях картины; lunette — кусок для овала под аркой ближнего торца, если нет муралa (по умолчанию — первый кусок куполков).
export const ART_SETS = {
  // Хофман и его учитель Пюви де Шаванн — одна манера и одна гамма (бледная зелень, сливки, охра, как сам зал):
  // 0 — Хофман «Идиллия», 1 — Хофман «Ноктюрн» (снят в раме: куски — внутри рамы), 2 — Пюви «Священная роща», 3 — Пюви «Между искусством и природой».
  // Первым над галереей — летящие музы, дальше художники чередуются.
  hofmann: {
    files: ['hofmann-idyll', 'hofmann-notturno', 'puvis-sacred-grove', 'puvis-inter-artes'],
    cupolas: [[2, .15, .02, .3, .55], [0, .05, 0, .5, .55], [3, .47, .12, .22, .7], [1, .5, .16, .38, .5], [2, .48, .3, .3, .6], [3, .08, .25, .25, .6], [2, 0, .25, .3, .5], [3, .68, .28, .22, .5]],
    title: t('decor.art.hofmann'), lunette: [0, 0, 0, 1, .7],
  },
  // «Русское небо»: Рылов «В голубом просторе» (1918), Куинджи «Облако» и «Облако над горной долиной», Левитан «Озеро».
  russian: {
    title: t('decor.art.russian'),
    files: ['rylov-v-golubom-prostore', 'kuindzhi-oblako', 'kuindzhi-oblako-nad-dolinoj', 'levitan-ozero'],
    cupolas: [[0, 0.055, 0, 0.85, 0.852], [1, 0.025, 0, 0.85, 0.863], [2, 0.2, 0.004, 0.6, 0.653], [3, 0.05, 0, 0.9, 0.876], [0, 0.056, 0.086, 0.527, 0.528], [1, 0.027, 0.132, 0.527, 0.535], [2, 0.154, 0.178, 0.372, 0.405], [3, 0.061, 0.078, 0.558, 0.543]],
  },
};

// Протяжка профиля вдоль пути: profile — точки [n, b] (n — вдоль нормали пути, b — вдоль второй оси), frames — {p, n, b}.
// Каждый отрезок профиля — своя полоса: рёбра профиля остаются чёткими.
// uv — развёртка в метрах: u вдоль пути (вдоль волокон дерева), v — по профилю.
export function sweep(profile, frames, closed = false, uv = false) {
  const pos = [], tex = [], idx = [], fr = closed ? [...frames, frames[0]] : frames, v = new THREE.Vector3();
  let acc = 0; const along = fr.map((f, i) => (acc += i ? f.p.distanceTo(fr[i - 1].p) : 0));
  acc = 0; const across = profile.map((q, j) => (acc += j ? Math.hypot(q[0] - profile[j - 1][0], q[1] - profile[j - 1][1]) : 0));
  for (let j = 0; j < profile.length - 1; j++) {
    const base = pos.length / 3;
    for (const [i, f] of fr.entries()) for (const k of [j, j + 1]) { const [n, b] = profile[k]; v.copy(f.p).addScaledVector(f.n, n).addScaledVector(f.b, b); pos.push(v.x, v.y, v.z); tex.push(along[i], across[k]); }
    for (let i = 0; i < fr.length - 1; i++) { const a = base + i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)); geo.setIndex(idx); geo.computeVertexNormals(); return geo;
}
