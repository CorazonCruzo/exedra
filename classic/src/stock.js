// Бумага — снимок настоящей страницы 1920 года, один на все листы, поэтому заметные приметы страницы оказывались бы на каждом листе
// в одном и том же месте («у нас на бумаге пятнышко всегда в одном месте… как будто нужен рандом и даже не на всякий лист», 2026-11-14).
// Приметы — отдельно от бумаги: это штампы, снятые с прежнего снимка (чистый лист из берлинского Чехова, book-paper.jpg: серое пятнышко
// и рыжие крапины). На лист они ложатся не всегда и где придётся — по числу листа (seed), так что в машинке, на столе, в подшивке и в PDF
// лист один и тот же. MARKS — приметы на том снимке шириной 1024: середина, радиус, откуда взять чистую бумагу взамен, на какой доле
// листов бывает.
const MARKS = [{ x: 338, y: 274, r: 15, from: [44, 30], chance: .3 }, { x: 729, y: 1224, r: 36, from: [-84, -30], chance: .25 }];
// Краска на листе сгущается шейдером (inkPaper), а примета для него — тоже «не бумага»: штамп заранее настолько же бледнее.
const MARK_FADE = .6;
// im — снимок бумаги листов; marks — снимок, с которого берутся приметы (book-paper.jpg). Если это один и тот же снимок, приметы с него
// заодно сняты: на их месте — бумага по соседству.
export function paperStock(im, marks = null) {
  const stamps = [];
  if (!im || !marks) return { paper: im, stamps, stampScale: 1 };
  const k = marks.width / 1024, c = Object.assign(document.createElement('canvas'), { width: marks.width, height: marks.height }), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(marks, 0, 0);
  for (const { x, y, r, from, chance } of MARKS) {
    const R = Math.round(r * k), n = R * 2, x0 = Math.round(x * k) - R, y0 = Math.round(y * k) - R;
    const was = g.getImageData(x0, y0, n, n), src = g.getImageData(x0 + Math.round(from[0] * k), y0 + Math.round(from[1] * k), n, n).data;
    const stamp = Object.assign(document.createElement('canvas'), { width: n, height: n }), sg = stamp.getContext('2d'), mark = sg.createImageData(n, n), d = was.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      // m — насколько точка внутри приметы: середина целиком, к краю круга сходит на нет.
      const t = Math.min(1, Math.max(0, (1 - Math.hypot(i + .5 - R, j + .5 - R) / R) / .35)), m = t * t * (3 - 2 * t), o = (j * n + i) * 4;
      for (let q = 0; q < 3; q++) {
        const clean = d[o + q] * (1 - m) + src[o + q] * m, dark = Math.max(0, 1 - d[o + q] / Math.max(clean, 1) - .04) * m;
        mark.data[o + q] = 255 * Math.pow(1 - dark, MARK_FADE); d[o + q] = clean;
      }
      mark.data[o + 3] = 255;
    }
    g.putImageData(was, x0, y0); sg.putImageData(mark, 0, 0); stamps.push({ stamp, R, chance });
  }
  return { paper: im === marks ? c : im, stamps, stampScale: 1 / marks.width };
}
