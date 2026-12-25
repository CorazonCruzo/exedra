// "Ночная корректура" — Color Lithograph & Mezzotint Chiaroscuro Loader for Exedra II.
// Built on true central 3D perspective of the real reading hall (SPAN=7 m, TOP=7 m, RISE=4.3 m,
// EDGE=0.516 rad, 3 south arched windows) and Mikhail Matyushin's 1932 colour harmony
// (Tables 17, 23, 25, 26, 28-1, 30: deep Prussian-indigo night air B, cool window depth &
// real bottle-emerald glass #297138 I, warm honey-amber tungsten #ECA140 & cotton rag #E7C59F M).
// Zero dependencies, zero external files: runs on the page and inside an OffscreenCanvas worker.

const { PI, abs, asin, cos, exp, floor, hypot, max, min, pow, round, sin } = Math, TAU = 2 * PI;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const seg = (t, a, b) => clamp((t - a) / (b - a));
const smoothstep = x => { const c = clamp(x); return c * c * (3 - 2 * c); };
const easeOutCubic = x => 1 - pow(1 - clamp(x), 3);
const easeInOutCubic = x => { const c = clamp(x); return c < 0.5 ? 4 * c * c * c : 1 - pow(-2 * c + 2, 3) / 2; };

// Exact architectural vault proportions synced with src/loggia.js (verified in tools/loader.test.mjs).
export const VAULT_SPAN = 7;
export const VAULT_RISE = 4.3;
export const VAULT_EDGE = 0.516;
export const VAULT_RATIO = VAULT_RISE / VAULT_SPAN;
const HALL_TOP = 7;
const VAULT_PITCH = (VAULT_SPAN * sin(VAULT_EDGE)) / 3;
const SOUTH_BAYS = [[-4.3, 1.75, 4.01], [0.0, 2.21, 4.16], [4.3, 1.75, 4.01]];

// ——— VKhUTEMAS / Matyushin Three-Tier Nocturnal Palette (verified with ZorvedCore) ———
export const PALETTE = {
  // Tier 1: Nocturnal air & sky (Table 17 adapted to Exedra's night renders)
  nightDeep: '#0d1320',
  hallAir: '#141727',
  nightPlum: '#12101a',
  skyWindow: '#1f335d',
  skyZenith: '#253b68',
  plasterCool: '#303848',
  plasterWarm: '#3d2c1e',
  // Tier 2: Glass, walnut & bronze (Tables 7, 23, 30)
  walnutDeep: '#24191b',
  leatherLit: '#5d3015',
  emeraldShadow: '#0c291f',
  emeraldBody: '#297138',
  emeraldInner: '#42794d',
  bronzeLink: '#655434',
  // Tier 3: Metal, tungsten & cotton rag paper (Tables 17, 25, 26, 28-1)
  amberRgb: '236, 161, 64',
  deepAmberRgb: '198, 102, 30',
  tungstenRgb: '255, 206, 122',
  emeraldRgb: '41, 113, 56',
  brassMuted: '#ac8f51',
  brassBright: '#d7ad6b',
  paperRight: [216, 182, 145],
  paperMid: [231, 197, 159],
  paperLeft: [237, 208, 170],
  paperDark: [25, 31, 46],
};

// ——— Visitor context (read-only, zero content leakage) ———

export function sceneFrom(search = '', raw = null) {
  const q = new URLSearchParams(search);
  let desk = null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === 'object' && !Array.isArray(v)) desk = v;
  } catch { /* a damaged desk is room.js's concern */ }
  const lines = desk?.draft?.lines;
  const books = Array.isArray(desk?.books) ? desk.books : desk?.book ? [desk.book] : [];
  const some = list => Array.isArray(list) && list.length > 0;
  const hasDraft = Array.isArray(lines) && lines.some(l => typeof l === 'string' && l.trim() !== '');
  const hasOpenBook = q.get('book') !== '0' && books.some(b => b?.pose === 'open' && b.drawer == null);
  return {
    hasDraft,
    hasOpenBook,
    returning: Boolean(desk && (hasDraft || hasOpenBook || some(desk.sheets) || some(desk.binders))),
  };
}

// Minimum stay (runs in parallel with Three.js / room.js loading):
// distant lamps -> towering vault wakes -> chain tug & foreground chiaroscuro -> brisk touch-typing.
export const dwell = scene => scene?.returning ? 1.65 : 2.05;

// ——— Curated atmospheric phrase pools across all 9 Exedra languages ———

export const LOADER_PHRASES = {
  ru: [
    'подготавливаем свежую бумагу…',
    'заправляем ленту в каретку…',
    'протираем стёкла верхнего фонаря…',
    'расставляем тома по корешкам…',
    'собираем тишину со всех полок…',
    'разглаживаем чистый лист на сукне…',
    'прогреваем нить в зелёном плафоне…',
    'выравниваем поля перед первой строкой…',
    'приоткрываем ставни вечернего света…',
    'настраиваем фокус внимания…',
    'перебираем закладки в старых книгах…',
    'раскладываем листы по порядку…',
    'проверяем ход каретки и звонок…',
    'убираем лишний шум за порог…',
    'подкручиваем валик до чистого края…',
    'рассеиваем пылинки в тёплом луче…',
    'возвращаем книгам их тихие места…',
    'пробуждаем лампы вдоль галереи…',
    'приносим стопку хлопковой бумаги…',
    'готовим стол к долгому разговору…',
    'приглушаем мир за высокими окнами…',
    'выставляем свет над зелёным сукном…',
    'ищем верную паузу между словами…',
    'смахиваем пыль с латунных ободков…',
    'натягиваем свежую шёлковую ленту…',
    'укладываем пресс-папье на край стола…',
    'подбираем тихий ритм для чтения…',
    'оставляем снаружи суету и спешку…',
    'сохраняем тепло в каждом абажуре…',
    'открываем зал для ясной мысли…',
    'перелистываем воздух перед началом…',
    'проверяем чернила и чистоту шрифта…',
    'вслушиваемся в тишину под сводом…',
    'приближаем свет к чистой странице…',
    'прячем лишнее в глубину шкафов…',
    'внизу, в полумраке, ждёт кинолента…',
  ],
  en: [
    'preparing a fresh cotton sheet…',
    'threading a clean ribbon into the carriage…',
    'wiping the glass of the upper skylight…',
    'aligning the volumes along the walnut shelves…',
    'gathering quiet from every gallery…',
    'smoothing a crisp page on the green baize…',
    'warming the filament beneath the emerald shade…',
    'setting the margins before the first line…',
    'parting the shutters to the evening sky…',
    'tuning the room for unbroken concentration…',
    'checking the silk bookmarks in older books…',
    'stacking fresh sheets in quiet order…',
    'testing the carriage escapement and bell…',
    'leaving the noise outside the oak door…',
    'rolling the platen to a clean white edge…',
    'letting warm dust settle in the lamplight…',
    'returning each book to its quiet alcove…',
    'waking the reading lamps down the hall…',
    'bringing a fresh ream of rag paper…',
    'preparing the desk for unhurried thought…',
    'quieting the city beyond the tall windows…',
    'measuring amber light across the blotter…',
    'finding the still pause between two words…',
    'polishing the brass rims of the keys…',
    'drawing taut a freshly inked silk ribbon…',
    'resting the paperweight near the margin…',
    'setting a calm tempo for evening reading…',
    'putting haste away on the far landing…',
    'holding soft warmth beneath each shade…',
    'opening the reading room for clear thought…',
    'turning the still air before chapter one…',
    'inspecting the ink and crispness of type…',
    'listening to the hush beneath the vault…',
    'bringing warm light closer to the page…',
    'tucking distractions into the shadows…',
    'downstairs, in the dusk, a reel awaits…',
  ],
  es: [
    'preparando una hoja nueva de algodón…',
    'colocando una cinta limpia en la máquina…',
    'ordenando los tomos en las estanterías…',
    'reuniendo silencio bajo la bóveda…',
    'ajustando los márgenes antes de escribir…',
    'despertando las lámparas de la galería…',
    'templando la luz sobre el tapete verde…',
    'dejando el ruido tras la puerta de roble…',
    'buscando la calma para la primera línea…',
    'abajo, en la penumbra, espera una película…',
  ],
  de: [
    'ein frisches Blatt wird eingespannt…',
    'das Farbband richtet sich in der Führung…',
    'die Bände ruhen still in den Regalen…',
    'Ruhe sammelt sich unter dem Gewölbe…',
    'die Ränder richten sich vor der ersten Zeile…',
    'entlang der Galerie erwachen die Lampen…',
    'warmes Licht legt sich über den Schreibtisch…',
    'der Lärm bleibt vor der Eichentür zurück…',
    'Konzentration kehrt in den Lesesaal ein…',
    'unten im Halbdunkel wartet eine Filmrolle…',
  ],
  fr: [
    'une feuille fraîche glisse sous le rouleau…',
    'le ruban d’encre se tend en silence…',
    'les volumes s’alignent le long des rayons…',
    'le calme descend sous la haute verrière…',
    'les marges s’ajustent avant la première ligne…',
    'les lampes s’éveillent le long de la galerie…',
    'la lumière ambrée effleure le sous-main…',
    'le tumulte reste derrière la porte de chêne…',
    'la salle s’apprête pour une lecture attentive…',
    'en bas, dans la pénombre, une bobine attend…',
  ],
  pt: [
    'preparando uma folha nova de algodão…',
    'ajustando a fita limpa no carro…',
    'alinhando os volumes pelas prateleiras…',
    'reunindo silêncio sob a abóbada…',
    'acertando as margens antes da primeira linha…',
    'as lâmpadas despertam ao longo da galeria…',
    'a luz morna alcança o feltro da mesa…',
    'deixando a pressa do lado de fora…',
    'preparando o foco para uma longa leitura…',
    'lá embaixo, na penumbra, um filme espera…',
  ],
  el: [
    'ετοιμάζουμε ένα καθαρό φύλλο χαρτιού…',
    'τεντώνουμε τη μελανοταινία στη γραφομηχανή…',
    'τακτοποιούμε τους τόμους στα ράφια…',
    'μαζεύουμε ησυχία κάτω από τον θόλο…',
    'ανάβουν οι λάμπες κατά μήκος της αίθουσας…',
    'αφήνουμε τον θόρυβο έξω από την πόρτα…',
    'ζεσταίνουμε το φως πάνω στο πράσινο τσόχινο…',
    'κάτω, στο μισοσκόταδο, περιμένει μια μπομπίνα…',
  ],
  ja: [
    'ランプを灯しています…',
    '新しい紙を整えています…',
    'ホールの灯りがともります…',
    '静かな読書の支度をしています…',
    '下の暗がりで、フィルムが待っている…',
  ],
  zh: [
    '正在点亮台灯…',
    '正在铺平一张新纸…',
    '大厅里的灯一盏盏亮起…',
    '正在整理书架与静谧…',
    '楼下，一部影片正等着…',
  ],
};

export const LOADER_TEXT = {
  en: { first: LOADER_PHRASES.en[0], draft: 'your sheet is still waiting in the carriage…', book: 'the book lies open on the desk…', slow1: 'lamps wake down the hall…', slow2: 'downstairs, in the dusk, a reel awaits…', fail: 'The room failed to load. Reload the page with Shift: Cmd + Shift + R (or Ctrl + Shift + R).' },
  es: { first: LOADER_PHRASES.es[0], draft: 'tu hoja sigue esperando en la máquina…', book: 'el libro quedó abierto sobre el escritorio…', slow1: 'las lámparas despiertan en la sala…', slow2: 'abajo, en la penumbra, espera una película…', fail: 'La sala no se cargó. Recarga la página con Shift: Cmd + Shift + R (o Ctrl + Shift + R).' },
  de: { first: LOADER_PHRASES.de[0], draft: 'dein Blatt wartet noch in der Schreibmaschine…', book: 'das Buch liegt aufgeschlagen auf dem Tisch…', slow1: 'im Saal erwachen die Lampen…', slow2: 'unten im Halbdunkel wartet eine Filmrolle…', fail: 'Der Saal konnte nicht geladen werden. Lade die Seite mit Shift neu: Cmd + Shift + R (oder Strg + Shift + R).' },
  fr: { first: LOADER_PHRASES.fr[0], draft: 'votre feuille attend encore dans la machine…', book: 'le livre est resté ouvert sur le bureau…', slow1: 'les lampes s’éveillent dans la salle…', slow2: 'en bas, dans la pénombre, une bobine attend…', fail: 'La salle n’a pas pu se charger. Rechargez la page avec Maj : Cmd + Maj + R (ou Ctrl + Maj + R).' },
  pt: { first: LOADER_PHRASES.pt[0], draft: 'sua folha ainda espera na máquina…', book: 'o livro ficou aberto sobre a mesa…', slow1: 'as lâmpadas despertam pelo salão…', slow2: 'lá embaixo, na penumbra, um filme espera…', fail: 'A sala não carregou. Recarregue a página com Shift: Cmd + Shift + R (ou Ctrl + Shift + R).' },
  ja: { first: LOADER_PHRASES.ja[0], draft: '書きかけの紙は、まだタイプライターに…', book: '本は机の上で開いたまま…', slow1: 'ホールの灯りがともります…', slow2: '下の暗がりで、フィルムが待っている…', fail: 'ホールを読み込めませんでした。Shift を押しながら再読み込みしてください: Cmd + Shift + R（または Ctrl + Shift + R）。' },
  zh: { first: LOADER_PHRASES.zh[0], draft: '您的纸还在打字机里…', book: '书还摊开在桌上…', slow1: '大厅里的灯一盏盏亮起…', slow2: '楼下，一部影片正等着…', fail: '大厅未能加载。请按住 Shift 刷新页面：Cmd + Shift + R（或 Ctrl + Shift + R）。' },
  el: { first: LOADER_PHRASES.el[0], draft: 'το φύλλο σας περιμένει ακόμη στη γραφομηχανή…', book: 'το βιβλίο έμεινε ανοιχτό στο γραφείο…', slow1: 'ανάβουν οι λάμπες στην αίθουσα…', slow2: 'κάτω, στο μισοσκόταδο, περιμένει μια μπομπίνα…', fail: 'Η αίθουσα δεν φορτώθηκε. Ανανεώστε τη σελίδα με Shift: Cmd + Shift + R (ή Ctrl + Shift + R).' },
  ru: { first: LOADER_PHRASES.ru[0], draft: 'ваш лист всё ещё ждёт в машинке…', book: 'книга осталась раскрытой на столе…', slow1: 'в зале зажигаются лампы…', slow2: 'внизу, в полумраке, ждёт кинолента…', fail: 'Зал не загрузился. Обновите страницу с Shift: Cmd + Shift + R (или Ctrl + Shift + R).' },
};

/** Select a sequence of 3 phrases for a visit (deterministic when seed is provided). */
export function whispers(scene, lang, seed = null) {
  const code = Object.hasOwn(LOADER_TEXT, lang ?? '') ? lang : 'en';
  const words = LOADER_TEXT[code];
  const pool = LOADER_PHRASES[code] ?? LOADER_PHRASES.en;
  const pickIdx = seed == null ? 0 : ((floor(abs(seed)) % pool.length) + pool.length) % pool.length;
  const primary = scene?.hasDraft ? words.draft : scene?.hasOpenBook ? words.book : pool[pickIdx];
  const second = pool[(pickIdx + 7) % pool.length] === primary ? words.slow1 : pool[(pickIdx + 7) % pool.length];
  const third = pool[(pickIdx + 17) % pool.length] === second ? words.slow2 : pool[(pickIdx + 17) % pool.length];
  return [primary, second, third];
}

// ——— Progress helpers ———

export const raise = (target, progress) => Number.isFinite(progress) ? max(target, clamp(progress)) : target;
export function approach(shown, target, dt) {
  if (!(dt > 0)) return shown;
  const next = shown + (target - shown) * (1 - exp(-dt / 0.28));
  return target >= 1 && next > 0.998 ? 1 : next;
}

// ——— Exact 4-row physical keyboard mapping (matching src/typekeys.js) ———

const KEY_COUNTS = [12, 12, 11, 10];
const KB_RU = ['1234567890-=', 'йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю.'];
const KB_EN = ['1234567890-=', 'qwertyuiop[]', 'asdfghjkl;\'', 'zxcvbnm,./'];
const KB_RU_SHIFT = { '!': [0, 0], '"': [0, 1], '№': [0, 2], ';': [0, 3], '%': [0, 4], ':': [0, 5], '?': [0, 6], '*': [0, 7], '(': [0, 8], ')': [0, 9], '—': [0, 10], '+': [0, 11], ',': [3, 9] };
const KB_EN_SHIFT = { '!': [0, 0], '@': [0, 1], '#': [0, 2], '$': [0, 3], '%': [0, 4], '^': [0, 5], '&': [0, 6], '*': [0, 7], '(': [0, 8], ')': [0, 9], '_': [0, 10], '+': [0, 11], ':': [2, 9], '"': [2, 10], '?': [3, 9], '—': [0, 10] };
const EL_TO_EN = { α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'h', θ: 'u', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'j', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 'w', τ: 't', υ: 'y', φ: 'f', χ: 'x', ψ: 'c', ω: 'v' };

function buildCharMap(rows) {
  const m = new Map();
  for (let r = 0; r < rows.length; r++) for (let c = 0; c < rows[r].length; c++) m.set(rows[r][c], [r, c]);
  return m;
}
const MAP_RU = buildCharMap(KB_RU);
const MAP_EN = buildCharMap(KB_EN);

/** Map any display character to its exact physical key `[row, col]`, shift side, and comb-drum slot. */
export function charToKey(ch, lang = 'ru') {
  if (!ch || ch === ' ' || ch === '\u00a0') return { space: true, row: -1, col: -1, shift: 0, slot: -1, hand: 0 };
  if (ch === '…' || ch === '。') return { space: false, row: 3, col: lang === 'ru' ? 9 : 8, shift: 0, slot: 19, hand: 1 };
  if (ch === '’' || ch === '‘') return { space: false, row: 2, col: 10, shift: 0, slot: 20, hand: 1 };
  if (ch === 'ё' || ch === 'Ё') return { space: false, row: 0, col: 0, shift: ch === 'Ё' ? 1 : 0, slot: 2, hand: -1 };

  const low = ch.toLowerCase();
  const isUpper = low !== ch;
  const isCyr = /[а-яё]/i.test(ch) || (lang === 'ru' && ch in KB_RU_SHIFT);

  let pos = null, shifted = isUpper;
  if (isCyr) {
    pos = MAP_RU.get(low) ?? null;
    if (!pos && ch in KB_RU_SHIFT) { pos = KB_RU_SHIFT[ch]; shifted = true; }
  }
  if (!pos) {
    const norm = low.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const mapped = EL_TO_EN[norm] ?? norm;
    pos = MAP_EN.get(mapped) ?? null;
    if (!pos && ch in KB_EN_SHIFT) { pos = KB_EN_SHIFT[ch]; shifted = true; }
  }
  if (!pos) {
    const code = ch.codePointAt(0) ?? 0;
    const r = 1 + (code % 3);
    const c = (code * 7) % KEY_COUNTS[r];
    pos = [r, c];
  }
  const [row, col] = pos;
  const mid = (KEY_COUNTS[row] - 1) * 0.5;
  const hand = col <= mid ? -1 : 1;
  const shift = shifted ? -hand : 0;
  const slot = clamp(round((col / (KEY_COUNTS[row] - 1)) * 18) + 2, 2, 20);
  return { space: false, row, col, shift, slot, hand };
}

// ——— Fast touch-typing choreography & synchronized caption timeline ———

const CHOREO = {
  startsL: [0.08, 0.22, 0.36, 0.50],
  startsR: [0.10, 0.24, 0.38, 0.52],
  domeRange: [0.22, 0.72],
  chainRange: [0.72, 0.94],
  lampRange: [0.84, 1.12],
  typeStart: 0.96,
};

const KEY_HIT_OFFSET = 0.022;
const KEY_TOTAL_DUR = 0.098;
const CARRIAGE_HOME = 24.0;
const CARRIAGE_SPAN = 48.0;
const PAPER_MAX_COLS = 29;
const PAPER_PITCH = CARRIAGE_SPAN / PAPER_MAX_COLS; // constant ~1.655 u/char -> ~10% margins on full-width A4 sheet
const DRAFT_PREFIX_TEXT = {
  ru: ['тихий вечер над залом', 'бумага ждёт первую строку'],
  en: ['quiet evening above the hall', 'fresh cotton sheet ready'],
};

/** Wrap a phrase cleanly at word boundaries to fit a fixed-pitch typewriter line (`PAPER_MAX_COLS`). */
function wrapPaperLines(chars, maxCols = PAPER_MAX_COLS) {
  if (chars.length <= maxCols) return [{ start: 0, len: chars.length }];
  const segs = [];
  let pos = 0;
  while (pos < chars.length) {
    while (pos < chars.length && chars[pos] === ' ') pos++;
    if (pos >= chars.length) break;
    let end = min(chars.length, pos + maxCols);
    if (end < chars.length) {
      let brk = end;
      while (brk > pos && chars[brk] !== ' ') brk--;
      if (brk > pos + Math.floor(maxCols * 0.45)) end = brk;
    }
    segs.push({ start: pos, len: end - pos });
    pos = end;
  }
  return segs.length ? segs : [{ start: 0, len: chars.length }];
}

/** Build a deterministic fast touch-typing schedule (~75-90 WPM) shared by Worker canvas & DOM caption. */
export function buildTypingPlan(phrases, lang = 'ru') {
  const list = Array.isArray(phrases) && phrases.length ? phrases : [LOADER_PHRASES.ru[0]];
  const items = [];
  let cursorT = CHOREO.typeStart;

  for (let p = 0; p < list.length; p++) {
    const text = String(list[p]);
    const chars = Array.from(text);
    const wrapped = wrapPaperLines(chars, PAPER_MAX_COLS);
    const events = [];
    const wraps = [];
    const stepX = PAPER_PITCH;
    let prevHand = 0, prevCol = -1;

    for (let li = 0; li < wrapped.length; li++) {
      const segInfo = wrapped[li];
      if (li > 0) {
        const wStart = cursorT + 0.04;
        const wEnd = wStart + 0.24;
        wraps.push({ fromCols: wrapped[li - 1].len, lineIndex: li, start: wStart, end: wEnd });
        cursorT = wEnd + 0.04;
      }
      for (let col = 0; col < segInfo.len; col++) {
        const i = segInfo.start + col;
        const ch = chars[i];
        const k = charToKey(ch, lang);
        let dt;
        if (k.space) dt = 0.072 + ((p * 5 + i * 3) % 3) * 0.008;
        else if (ch === '…' || ch === ',' || ch === '—' || ch === '.') dt = 0.105 + ((i * 7) % 3) * 0.010;
        else if (prevHand !== 0 && k.hand !== prevHand) dt = 0.056 + ((p * 3 + i * 5) % 4) * 0.005;
        else if (k.col === prevCol) dt = 0.088 + ((i * 3) % 3) * 0.006;
        else dt = 0.068 + ((p * 7 + i * 3) % 4) * 0.006;

        const t0 = cursorT, tHit = t0 + KEY_HIT_OFFSET;
        events.push({
          i, ch, t0, tHit, lineIdx: li, col,
          space: k.space, row: k.row, colKey: k.col, shift: k.shift, slot: k.slot,
          glyph: k.space ? -1 : ((ch.codePointAt(0) ?? i) % 6),
        });
        prevHand = k.hand;
        prevCol = k.col;
        cursorT += dt;
      }
    }

    const lastLineCols = wrapped[wrapped.length - 1].len;
    const doneAt = cursorT + 0.04;
    const retStart = doneAt + 0.85;
    const retEnd = retStart + 0.34;
    items.push({ index: p, text, chars, events, wraps, lineCount: wrapped.length, lastLineCols, stepX, startAt: events[0]?.t0 ?? cursorT, doneAt, retStart, retEnd });
    cursorT = retEnd + 0.18;
  }

  return { items, lang, start: CHOREO.typeStart, cycleEnd: cursorT };
}

/** Exact caption state at time `t`, synchronized millisecond-for-millisecond with physical keystrokes. */
export function captionState(plan, t, calm = false) {
  if (!plan?.items?.length) return { text: '', visible: false, opacity: 0, phraseIndex: 0 };
  if (calm) return { text: plan.items[0].text, visible: true, opacity: 1, phraseIndex: 0 };
  if (t < plan.start + KEY_HIT_OFFSET) return { text: '', visible: false, opacity: 0, phraseIndex: 0 };

  const loopSpan = max(0.5, plan.cycleEnd - plan.start);
  const localT = plan.start + ((t - plan.start) % loopSpan);

  let active = plan.items[plan.items.length - 1];
  for (const item of plan.items) {
    if (localT < item.retEnd + 0.18) { active = item; break; }
  }

  let shown = 0;
  for (const ev of active.events) {
    if (localT >= ev.tHit) shown = ev.i + 1;
    else break;
  }
  let opacity = shown > 0 ? 1 : 0;
  if (localT >= active.retStart) opacity = 1 - smoothstep(seg(localT, active.retStart, active.retStart + 0.24));
  return { text: active.chars.slice(0, shown).join(''), visible: shown > 0 && opacity > 0.01, opacity, phraseIndex: active.index };
}

/** Pure kinematic state of the typewriter at time `t`. */
export function typingState(t, hasDraft = false, calm = false, plan = null) {
  const activePlan = plan ?? DEFAULT_PLAN;
  const time = calm ? 1.85 : t;
  const draftTexts = DRAFT_PREFIX_TEXT[activePlan.lang] ?? DRAFT_PREFIX_TEXT.en;
  const baseLines = hasDraft
    ? draftTexts.map((txt, idx) => {
      const arr = Array.from(txt).slice(0, PAPER_MAX_COLS);
      return {
        absLine: idx, stepX: PAPER_PITCH, text: txt,
        chars: arr.map((ch, i) => ch === ' ' ? null : { col: i, ch, glyph: (ch.codePointAt(0) ?? i) % 6, fresh: 0 }).filter(Boolean),
      };
    })
    : [];

  if (calm) {
    const first = activePlan.items[0];
    const count = min(first.events.length, 24);
    const byLine = new Map();
    let curLine = 0, curCols = 0;
    for (let i = 0; i < count; i++) {
      const ev = first.events[i];
      curLine = ev.lineIdx ?? 0;
      curCols = (ev.col ?? i) + 1;
      if (!byLine.has(curLine)) byLine.set(curLine, []);
      if (!ev.space) byLine.get(curLine).push({ col: ev.col ?? i, ch: ev.ch, glyph: ev.glyph, fresh: 0 });
    }
    const calmLines = [...baseLines];
    for (const [li, chs] of byLine.entries()) calmLines.push({ absLine: baseLines.length + li, stepX: first.stepX, chars: chs });
    return {
      carriageX: CARRIAGE_HOME - curCols * first.stepX,
      paperRoll: (hasDraft ? 2 : 0) + curLine,
      feedShift: 0,
      pressedKeys: [],
      activeKey: null,
      spaceDip: 0,
      shiftDip: { left: 0, right: 0 },
      combGlow: null,
      lines: calmLines,
      activeAbsLine: baseLines.length + curLine,
      returning: false,
    };
  }

  if (time < activePlan.start) {
    return {
      carriageX: CARRIAGE_HOME,
      paperRoll: hasDraft ? 2 : 0,
      feedShift: 0,
      pressedKeys: [],
      activeKey: null,
      spaceDip: 0,
      shiftDip: { left: 0, right: 0 },
      combGlow: null,
      lines: baseLines,
      activeAbsLine: baseLines.length,
      returning: false,
    };
  }

  const loopSpan = max(0.5, activePlan.cycleEnd - activePlan.start);
  const elapsed = time - activePlan.start;
  const cycleIdx = floor(elapsed / loopSpan);
  const localT = activePlan.start + (elapsed - cycleIdx * loopSpan);
  const linesPerCycle = activePlan.items.reduce((acc, it) => acc + (it.lineCount ?? 1), 0);

  let active = activePlan.items[activePlan.items.length - 1];
  let doneLinesBeforeActive = 0;
  for (const item of activePlan.items) {
    if (localT < item.retEnd + 0.18) { active = item; break; }
    doneLinesBeforeActive += item.lineCount ?? 1;
  }

  const pressedKeys = [];
  let spaceDip = 0, shiftL = 0, shiftR = 0, combGlow = null;
  const activeLineBuckets = new Map();

  for (const ev of active.events) {
    if (localT >= ev.tHit && !ev.space) {
      const sinceHit = localT - ev.tHit;
      const li = ev.lineIdx ?? 0;
      if (!activeLineBuckets.has(li)) activeLineBuckets.set(li, []);
      activeLineBuckets.get(li).push({ col: ev.col ?? ev.i, ch: ev.ch, glyph: ev.glyph, fresh: clamp(1 - sinceHit / 0.12) });
    }
    const age = localT - ev.t0;
    if (age >= 0 && age <= KEY_TOTAL_DUR) {
      const dip = age < KEY_HIT_OFFSET
        ? easeOutCubic(age / KEY_HIT_OFFSET)
        : 1 - smoothstep((age - KEY_HIT_OFFSET) / (KEY_TOTAL_DUR - KEY_HIT_OFFSET));
      if (ev.space) spaceDip = max(spaceDip, dip);
      else {
        pressedKeys.push({ row: ev.row, col: ev.colKey ?? ev.col, dip, ch: ev.ch });
        if (ev.shift < 0) shiftL = max(shiftL, dip * 0.9);
        if (ev.shift > 0) shiftR = max(shiftR, dip * 0.9);
        if (!combGlow || dip > combGlow.strength) combGlow = { slot: ev.slot, strength: dip, flash: age >= KEY_HIT_OFFSET * 0.45 && age <= KEY_HIT_OFFSET + 0.036 ? dip : 0 };
      }
    }
  }

  // Determine active wrapped line inside the current phrase & smooth carriage return between wrapped lines
  let curSubLine = 0, activeWrap = null;
  for (const w of active.wraps ?? []) {
    if (localT >= w.end) curSubLine = w.lineIndex;
    else if (localT >= w.start) { activeWrap = w; break; }
  }

  let carriageX = CARRIAGE_HOME, extraFeed = 0, returning = false;
  if (activeWrap) {
    returning = true;
    const u = easeInOutCubic(seg(localT, activeWrap.start, activeWrap.end));
    carriageX = lerp(CARRIAGE_HOME - activeWrap.fromCols * active.stepX, CARRIAGE_HOME, u);
    extraFeed = smoothstep(seg(localT, activeWrap.start + 0.02, activeWrap.end - 0.02));
  } else if (localT >= active.retStart && localT < active.retEnd) {
    returning = true;
    const u = easeInOutCubic(seg(localT, active.retStart, active.retEnd));
    carriageX = lerp(CARRIAGE_HOME - (active.lastLineCols ?? active.chars.length) * active.stepX, CARRIAGE_HOME, u);
    extraFeed = smoothstep(seg(localT, active.retStart + 0.03, active.retStart + 0.24));
  } else if (localT >= active.retEnd) {
    carriageX = CARRIAGE_HOME;
    extraFeed = 1;
  } else {
    let smoothSteps = 0;
    for (const ev of active.events) {
      if ((ev.lineIdx ?? 0) !== curSubLine) continue;
      if (localT >= ev.tHit) smoothSteps += easeOutCubic(seg(localT, ev.tHit, ev.tHit + 0.042));
      else break;
    }
    carriageX = CARRIAGE_HOME - smoothSteps * active.stepX;
  }

  const baseLineStart = baseLines.length + cycleIdx * linesPerCycle;
  const lines = [];
  if (cycleIdx === 0) {
    for (const b of baseLines) lines.push(b);
  } else {
    // Carry the previous cycle's trailing lines seamlessly so a long load never resets to blank paper mid-sheet.
    let prevCursor = baseLineStart - linesPerCycle;
    for (const it of activePlan.items) {
      const lc = it.lineCount ?? 1;
      for (let li = 0; li < lc; li++) {
        lines.push({
          absLine: prevCursor++, stepX: it.stepX,
          chars: it.events.filter(e => !e.space && (e.lineIdx ?? 0) === li).map(e => ({ col: e.col ?? e.i, ch: e.ch, glyph: e.glyph, fresh: 0 })),
        });
      }
    }
  }
  let absCursor = baseLineStart;
  for (let p = 0; p < active.index; p++) {
    const it = activePlan.items[p];
    const lc = it.lineCount ?? 1;
    for (let li = 0; li < lc; li++) {
      lines.push({
        absLine: absCursor++, stepX: it.stepX,
        chars: it.events.filter(e => !e.space && (e.lineIdx ?? 0) === li).map(e => ({ col: e.col ?? e.i, ch: e.ch, glyph: e.glyph, fresh: 0 })),
      });
    }
  }
  const activeStartAbs = absCursor;
  for (let li = 0; li <= curSubLine; li++) {
    lines.push({ absLine: activeStartAbs + li, stepX: active.stepX, chars: activeLineBuckets.get(li) ?? [] });
  }
  const activeAbsLine = activeStartAbs + curSubLine;

  const activeKey = pressedKeys.length ? pressedKeys.reduce((a, b) => (b.dip > a.dip ? b : a)) : null;

  return {
    carriageX,
    paperRoll: baseLineStart + doneLinesBeforeActive + curSubLine + (returning ? extraFeed : 0),
    feedShift: returning ? extraFeed : 0,
    pressedKeys,
    activeKey,
    spaceDip,
    shiftDip: { left: shiftL, right: shiftR },
    combGlow,
    lines: lines.slice(-6),
    activeAbsLine,
    returning,
  };
}

const DEFAULT_PLAN = buildTypingPlan(whispers({ hasDraft: false, hasOpenBook: false }, 'ru', 0), 'ru');

// ——— Layout & true central 3D perspective camera (real Exedra hall geometry) ———

export function layout(w, h, dpr = 1) {
  const portrait = w < 700 && w < h;
  const cx = w * 0.5;
  // Unified vanishing point & focal length:
  // Desktop (1440x900): horizon at 40% height (y=360), focal = 460 px -> far lunette crown at y=70, springing at y=196,
  // near vault arches soar cleanly past the top corners!
  // Portrait (390x844): taller independent vertical framing so vault crowns at ~12% and desk anchors at ~78%.
  const horizon = h * (portrait ? 0.445 : 0.405);
  const focal = portrait ? min(w * 0.86, h * 0.435) : min(h * 0.515, w * 0.345);
  const eye = 1.45;
  const scale = max(0.34, portrait ? min(w / 320, h / 600) : min(w / 920, h / 560));
  return { w, h, dpr, portrait, cx, cy: horizon, horizon, focal, eye, scale };
}

function project3D(L, x, y, dist) {
  const k = L.focal / max(0.5, dist);
  return [L.cx + x * k, L.horizon - (y - L.eye) * k, k];
}

function vault3D(L, angle, dist) {
  return project3D(L, VAULT_SPAN * sin(angle), HALL_TOP + VAULT_RISE * cos(angle), dist);
}

// ——— Static procedural mezzotint / dark cotton-rag paper texture (generated ONCE, zero flicker!) ———

let grainPatternCache = null;
function getMezzotintPattern(ctx) {
  if (grainPatternCache !== null) return grainPatternCache;
  try {
    const size = 96;
    let c = null;
    if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(size, size);
    else if (typeof document !== 'undefined') c = Object.assign(document.createElement('canvas'), { width: size, height: size });
    if (!c) { grainPatternCache = false; return false; }
    const g = c.getContext('2d');
    if (!g?.createImageData) { grainPatternCache = false; return false; }
    const img = g.createImageData(size, size);
    const d = img.data;
    // Deterministic PRNG (Mulberry32) so mezzotint grain is 100% static like real printed rag paper.
    let s = 0x6d2b79f5;
    const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let y = 0; y < size; y++) {
      const rowWave = sin(y * 0.25) * 0.24 + cos(y * 0.09) * 0.18;
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const n = (rnd() - 0.5) * 0.85 + (rnd() - 0.5) * 0.45 + rowWave * 0.18 * sin(x * 0.17);
        const bright = n > 0;
        const mag = clamp(abs(n) * 32, 0, 24);
        d[idx] = bright ? 218 : 10;
        d[idx + 1] = bright ? 204 : 12;
        d[idx + 2] = bright ? 186 : 22;
        d[idx + 3] = round(mag);
      }
    }
    g.putImageData(img, 0, 0);
    g.strokeStyle = 'rgba(225, 210, 186, 0.045)';
    g.lineWidth = 0.6;
    for (let i = 0; i < 10; i++) {
      const x = rnd() * size, y = rnd() * size, len = 5 + rnd() * 11, ang = (rnd() - 0.5) * 0.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + cos(ang) * len, y + sin(ang) * len); g.stroke();
    }
    grainPatternCache = ctx.createPattern(c, 'repeat') || false;
  } catch {
    grainPatternCache = false;
  }
  return grainPatternCache;
}

// Offscreen layer cache: pre-bakes static rag-grain + vignette, static 3D architecture,
// and the full steady lit backdrop (t >= 1.18 s) so typing frames touch only the moving region.
let layerCache = null;
function makeBuffer(pw, ph) {
  try {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(pw, ph);
    if (typeof document !== 'undefined') return Object.assign(document.createElement('canvas'), { width: pw, height: ph });
  } catch { /* mock / headless node canvas */ }
  return null;
}
function getLayerCache(ctx, L, soft = false) {
  // Only cache when ctx supports real drawImage on offscreen buffers (skip in Node unit-test mock proxies).
  if (typeof OffscreenCanvas === 'undefined' && typeof document === 'undefined') return null;
  const pw = max(1, round(L.w * L.dpr)), ph = max(1, round(L.h * L.dpr));
  if (layerCache && layerCache.pw === pw && layerCache.ph === ph && layerCache.dpr === L.dpr && layerCache.soft === soft) return layerCache;
  const darkBg = makeBuffer(pw, ph);
  const overlay = makeBuffer(pw, ph);
  const arch = makeBuffer(pw, ph);
  const steady = makeBuffer(pw, ph);
  if (!darkBg || !overlay || !arch || !steady) return null;
  const opts = soft ? { willReadFrequently: true } : undefined;
  const oc = overlay.getContext('2d', opts);
  if (!oc?.createRadialGradient) return null;
  const bc = darkBg.getContext('2d', opts);
  bc.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  const bg = bc.createLinearGradient(0, 0, 0, L.h);
  bg.addColorStop(0, PALETTE.nightDeep);
  bg.addColorStop(0.46, PALETTE.hallAir);
  bg.addColorStop(1, PALETTE.nightPlum);
  bc.fillStyle = bg;
  bc.fillRect(0, 0, L.w, L.h);

  oc.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  const grain = getMezzotintPattern(oc);
  if (grain) { oc.fillStyle = grain; oc.fillRect(0, 0, L.w, L.h); }
  const vig = oc.createRadialGradient(L.cx, L.h * 0.48, min(L.w, L.h) * 0.36, L.cx, L.h * 0.50, hypot(L.w, L.h) * 0.62);
  vig.addColorStop(0, 'rgba(8, 10, 18, 0)');
  vig.addColorStop(0.75, 'rgba(8, 10, 18, 0.22)');
  vig.addColorStop(1, 'rgba(6, 7, 14, 0.56)');
  oc.fillStyle = vig;
  oc.fillRect(0, 0, L.w, L.h);

  const ac = arch.getContext('2d', opts);
  ac.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  drawArchitecture(ac, L, 1, 0.72, 0.6);

  layerCache = { pw, ph, dpr: L.dpr, soft, darkBg, overlay, arch, steady, steadyStep: 0, steadyReady: false };
  return layerCache;
}

function rgbMix(a, b, t) {
  const u = clamp(t);
  return `${round(lerp(a[0], b[0], u))}, ${round(lerp(a[1], b[1], u))}, ${round(lerp(a[2], b[2], u))}`;
}

function microBreath(t, seed = 0) {
  return sin(t * 1.3 + seed) * 0.018 + sin(t * 2.6 + seed * 1.7) * 0.008;
}

function drawLightPool(ctx, x, y, rx, ry, intensity = 1, rgb = PALETTE.amberRgb) {
  if (intensity <= 0.004 || rx <= 0.5 || ry <= 0.5) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.02, 0, 0, rx);
  g.addColorStop(0, `rgba(${rgb}, ${(0.42 * intensity).toFixed(3)})`);
  g.addColorStop(0.28, `rgba(${rgb}, ${(0.22 * intensity).toFixed(3)})`);
  g.addColorStop(0.62, `rgba(${rgb}, ${(0.07 * intensity).toFixed(3)})`);
  g.addColorStop(0.88, `rgba(${rgb}, ${(0.018 * intensity).toFixed(3)})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// ——— Plane 4 & 3: True-Perspective Towering Reading Hall, Three South Arched Windows & 4.3/7.0 Vault ———

const VAULT_DISTS = [15.6, 11.848, 8.096, 4.344];

function drawArchitecture(ctx, L, domeVis, hallGlow, lampGlow) {
  const vis = clamp(domeVis);
  const dFar = VAULT_DISTS[0], dMid = VAULT_DISTS[1], dNear = VAULT_DISTS[2], dFront = VAULT_DISTS[3];
  const [fxL, fyTop] = project3D(L, -VAULT_SPAN, HALL_TOP, dFar);
  const [fxR] = project3D(L, VAULT_SPAN, HALL_TOP, dFar);
  const [, fyCrown] = vault3D(L, 0, dFar);
  const [, fySill] = project3D(L, 0, 0.35, dFar);

  ctx.save();

  // 1. Far night sky behind the soaring 4.3/7.0 south lunette & overhead skylight (lithographic blue-indigo field)
  if (vis > 0.004) {
    // High skylight corridor overhead (between -VAULT_EDGE and +VAULT_EDGE from far lunette sweeping past top of screen!)
    ctx.save();
    ctx.beginPath();
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const a = lerp(-VAULT_EDGE, VAULT_EDGE, i / steps);
      const [x, y] = vault3D(L, a, dFront);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    for (let i = steps; i >= 0; i--) {
      const a = lerp(-VAULT_EDGE, VAULT_EDGE, i / steps);
      const [x, y] = vault3D(L, a, dFar);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const skyCorr = ctx.createLinearGradient(0, -L.h * 0.08, 0, fyTop);
    skyCorr.addColorStop(0, `rgba(40, 64, 112, ${(0.56 * vis).toFixed(3)})`);
    skyCorr.addColorStop(0.55, `rgba(31, 51, 93, ${(0.48 * vis).toFixed(3)})`);
    skyCorr.addColorStop(1, `rgba(24, 38, 72, ${(0.34 * vis).toFixed(3)})`);
    ctx.fillStyle = skyCorr;
    ctx.fill();
    ctx.restore();

    // Far south lunette glass (exact 4.3 / 7.0 semi-ellipse at d = 15.6 m)
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = lerp(-PI * 0.5, PI * 0.5, i / 48);
      const [x, y] = vault3D(L, a, dFar);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const lunGrad = ctx.createRadialGradient(L.cx, fyCrown + (fyTop - fyCrown) * 0.58, 12, L.cx, fyTop, (fxR - fxL) * 0.65);
    lunGrad.addColorStop(0, `rgba(48, 74, 126, ${(0.52 * vis).toFixed(3)})`);
    lunGrad.addColorStop(0.65, `rgba(30, 48, 86, ${(0.42 * vis).toFixed(3)})`);
    lunGrad.addColorStop(1, `rgba(20, 30, 56, ${(0.24 * vis).toFixed(3)})`);
    ctx.fillStyle = lunGrad;
    ctx.fill();
    ctx.restore();

    // Three tall nocturnal arched south windows at d = 15.6 m (exact loggia.js BAYS proportions!)
    for (const [bx, br, bh] of SOUTH_BAYS) {
      ctx.save();
      ctx.beginPath();
      const [xl, yBot] = project3D(L, bx - br, 0.35, dFar);
      const [xr] = project3D(L, bx + br, 0.35, dFar);
      ctx.moveTo(xl, yBot);
      for (let i = 0; i <= 24; i++) {
        const ang = lerp(PI, 0, i / 24);
        const [px, py] = project3D(L, bx + br * cos(ang), bh + br * sin(ang), dFar);
        ctx.lineTo(px, py);
      }
      ctx.lineTo(xr, yBot);
      ctx.closePath();
      const wGrad = ctx.createLinearGradient(0, fyTop, 0, yBot);
      wGrad.addColorStop(0, `rgba(36, 56, 98, ${(0.44 * vis).toFixed(3)})`);
      wGrad.addColorStop(0.68, `rgba(28, 44, 78, ${(0.30 * vis).toFixed(3)})`);
      wGrad.addColorStop(1, `rgba(18, 26, 48, ${(0.08 * vis).toFixed(3)})`);
      ctx.fillStyle = wGrad;
      ctx.fill();

      // Subtle dark-bronze silhouetted window mullions & radial sunrise fanlight
      ctx.strokeStyle = `rgba(12, 16, 28, ${(0.72 * vis).toFixed(3)})`;
      ctx.lineWidth = max(0.7, L.scale * 0.65);
      for (const frac of [-1 / 3, 1 / 3]) {
        const [mx, my0] = project3D(L, bx + frac * br, 0.35, dFar);
        const [, my1] = project3D(L, bx + frac * br, bh + br * 0.94, dFar);
        ctx.beginPath(); ctx.moveTo(mx, my0); ctx.lineTo(mx, my1); ctx.stroke();
      }
      const [tx0, tyH] = project3D(L, bx - br, bh, dFar);
      const [tx1] = project3D(L, bx + br, bh, dFar);
      ctx.beginPath(); ctx.moveTo(tx0, tyH); ctx.lineTo(tx1, tyH); ctx.stroke();
      // Subtle radial sunrise fanlight spokes
      const [cxW, cyW] = project3D(L, bx, bh, dFar);
      for (let k = 2; k <= 10; k += 2) {
        const a = (k * PI) / 12;
        const [sx, sy] = project3D(L, bx + br * cos(a), bh + br * sin(a), dFar);
        ctx.beginPath(); ctx.moveTo(cxW, cyW); ctx.lineTo(sx, sy); ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Sculpted tonal lime-plaster vault shoulders (left & right of skylight, catching cold moon-silver above & warm amber below!)
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.beginPath();
      const sSteps = 24;
      for (let i = 0; i <= sSteps; i++) {
        const a = side * lerp(VAULT_EDGE, PI * 0.5, i / sSteps);
        const [x, y] = vault3D(L, a, dFront);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let i = sSteps; i >= 0; i--) {
        const a = side * lerp(VAULT_EDGE, PI * 0.5, i / sSteps);
        const [x, y] = vault3D(L, a, dFar);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const [cX, cY] = vault3D(L, side * VAULT_EDGE, dMid);
      const [spX, spY] = vault3D(L, side * PI * 0.5, dMid);
      const shGrad = ctx.createLinearGradient(cX, cY, spX, spY);
      const warmL = clamp(hallGlow * 0.72 + lampGlow * 0.25);
      // Cool silver-slate edge facing the night skylight -> velvety plum-warm plaster toward cornice!
      shGrad.addColorStop(0, `rgba(68, 78, 102, ${(0.34 * vis).toFixed(3)})`);
      shGrad.addColorStop(0.42, `rgba(${rgbMix([38, 42, 60], [64, 48, 38], warmL)}, ${(0.36 * vis).toFixed(3)})`);
      shGrad.addColorStop(1, `rgba(${rgbMix([22, 24, 38], [52, 36, 26], warmL)}, ${(0.32 * vis).toFixed(3)})`);
      ctx.fillStyle = shGrad;
      ctx.fill();
      ctx.restore();
    }

    // 3. Dark silhouetted architectural ribs, skylight mullions & receding cornice (cut cleanly across the moonlit glass!)
    ctx.save();
    // Skylight longitudinal bars (exact Exedra PITCH: k = -2..2) + curbs (±VAULT_EDGE)
    for (let k = -3; k <= 3; k++) {
      const a = k === -3 ? -VAULT_EDGE : k === 3 ? VAULT_EDGE : asin(clamp((k * VAULT_PITCH) / VAULT_SPAN, -0.99, 0.99));
      const isCurb = abs(k) === 3;
      const [x0, y0] = vault3D(L, a, dFar);
      const [x1, y1] = vault3D(L, a, dFront);
      ctx.strokeStyle = isCurb
        ? `rgba(11, 13, 22, ${(0.88 * vis).toFixed(3)})`
        : `rgba(14, 18, 32, ${(0.62 * vis).toFixed(3)})`;
      ctx.lineWidth = isCurb ? max(2.2, L.scale * 2.1) : max(0.8, L.scale * 0.75);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();

      // Whisper drypoint moon-silver edge along the skylight curb facing the night glass
      if (isCurb) {
        ctx.strokeStyle = `rgba(126, 136, 168, ${(0.28 * vis).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath(); ctx.moveTo(x0, y0 + 0.8); ctx.lineTo(x1, y1 + 1.2); ctx.stroke();
      }
    }

    // Far lunette vertical mullions (exact PITCH, i = -5..5)
    for (let i = -5; i <= 5; i++) {
      const xW = i * VAULT_PITCH;
      const yMax = HALL_TOP + VAULT_RISE * Math.sqrt(max(0, 1 - (xW / VAULT_SPAN) ** 2));
      const [px0, py0] = project3D(L, xW, HALL_TOP, dFar);
      const [px1, py1] = project3D(L, xW, yMax, dFar);
      ctx.strokeStyle = `rgba(13, 17, 30, ${(0.66 * vis).toFixed(3)})`;
      ctx.lineWidth = i % 2 === 0 ? max(0.9, L.scale * 0.8) : max(0.6, L.scale * 0.55);
      ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px1, py1); ctx.stroke();
    }

    // Transverse barrel-vault arch ribs (dFar, dMid, dNear) — dark walnut silhouette + delicate moonlit rim
    for (let b = 0; b < 3; b++) {
      const dist = VAULT_DISTS[b];
      const lw = b === 0 ? 1.8 : b === 1 ? 2.8 : 4.2;
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = lerp(-PI * 0.5, PI * 0.5, i / 64);
        const [x, y] = vault3D(L, a, dist);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(11, 12, 20, ${(0.88 * vis).toFixed(3)})`;
      ctx.lineWidth = max(1.1, L.scale * lw * 0.78);
      ctx.stroke();

      // Subtle drypoint silver/warm catchlight along the inner edge of the arch
      ctx.strokeStyle = `rgba(${rgbMix([124, 132, 164], [186, 152, 114], hallGlow * 0.48)}, ${((b === 0 ? 0.34 : b === 1 ? 0.28 : 0.22) * vis).toFixed(3)})`;
      ctx.lineWidth = b === 0 ? 0.75 : 0.9;
      ctx.stroke();
    }

    // Main horizontal cornice bar at y = 7 m (far wall + receding side cornices)
    ctx.strokeStyle = `rgba(11, 12, 20, ${(0.90 * vis).toFixed(3)})`;
    ctx.lineWidth = max(2.2, L.scale * 2.2);
    ctx.beginPath(); ctx.moveTo(fxL, fyTop); ctx.lineTo(fxR, fyTop); ctx.stroke();
    ctx.strokeStyle = `rgba(${rgbMix([118, 124, 152], [184, 146, 98], hallGlow * 0.55)}, ${(0.30 * vis).toFixed(3)})`;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(fxL, fyTop + 1.2); ctx.lineTo(fxR, fyTop + 1.2); ctx.stroke();

    for (const side of [-1, 1]) {
      const [cx0, cy0] = project3D(L, side * VAULT_SPAN, HALL_TOP, dFar);
      const [cx1, cy1] = project3D(L, side * VAULT_SPAN, HALL_TOP, dFront);
      ctx.strokeStyle = `rgba(10, 11, 18, ${(0.92 * vis).toFixed(3)})`;
      ctx.lineWidth = max(2.6, L.scale * 2.6);
      ctx.beginPath(); ctx.moveTo(cx0, cy0); ctx.lineTo(cx1, cy1); ctx.stroke();
      ctx.strokeStyle = `rgba(${rgbMix([102, 108, 136], [176, 138, 92], hallGlow * 0.5)}, ${(0.24 * vis).toFixed(3)})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.moveTo(cx0, cy0 + 1.2); ctx.lineTo(cx1, cy1 + 1.6); ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Towering dark lithographic side bookcase walls & gallery balustrade hints (giving real middle-ground mass!)
  for (const side of [-1, 1]) {
    const [wxFar, wyTopFar] = project3D(L, side * VAULT_SPAN, HALL_TOP, dFar);
    const [, wyBotFar] = project3D(L, side * VAULT_SPAN, -3.2, dFar);
    const [wxNear, wyTopNear] = project3D(L, side * VAULT_SPAN, HALL_TOP, dFront);
    const [, wyBotNear] = project3D(L, side * VAULT_SPAN, -3.2, dFront);
    ctx.fillStyle = '#0b0e18';
    ctx.beginPath();
    ctx.moveTo(wxFar, wyTopFar);
    ctx.lineTo(wxNear, wyTopNear);
    ctx.lineTo(wxNear, wyBotNear);
    ctx.lineTo(wxFar, wyBotFar);
    ctx.closePath();
    ctx.fill();

    // Whisper-faint drypoint vertical bookcase pilasters & horizontal gallery rail emerging as distant lamps light!
    if (hallGlow > 0.02) {
      const aG = clamp(hallGlow * 0.32);
      ctx.strokeStyle = `rgba(164, 126, 82, ${(aG * 0.34).toFixed(3)})`;
      ctx.lineWidth = 0.7;
      for (const dPil of [13.8, 11.2, 8.6, 6.2]) {
        const [px, py0] = project3D(L, side * 6.75, 4.7, dPil);
        const [, py1] = project3D(L, side * 6.75, 0.2, dPil);
        ctx.beginPath(); ctx.moveTo(px, py0); ctx.lineTo(px, py1); ctx.stroke();
      }
      // Subtle upper gallery bookshelf rail whisper cleanly above the lower reading hall
      const [rx0, ry0] = project3D(L, side * 6.55, 0.35, dFar);
      const [rx1, ry1] = project3D(L, side * 6.55, 0.35, 5.2);
      const rGrad = ctx.createLinearGradient(rx0, ry0, rx1, ry1);
      rGrad.addColorStop(0, `rgba(148, 114, 78, ${(aG * 0.06).toFixed(3)})`);
      rGrad.addColorStop(0.55, `rgba(164, 126, 84, ${(aG * 0.16).toFixed(3)})`);
      rGrad.addColorStop(1, `rgba(132, 100, 68, ${(aG * 0.05).toFixed(3)})`);
      ctx.strokeStyle = rGrad;
      ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.moveTo(rx0, ry0); ctx.lineTo(rx1, ry1); ctx.stroke();
    }
  }

  // Soft nocturnal haze veil anchoring the far south wall smoothly down into the lower reading hall
  if (vis > 0.01) {
    const hazeBot = max(fySill + 180, L.h * 0.68);
    const haze = ctx.createLinearGradient(0, fySill - 60, 0, hazeBot);
    haze.addColorStop(0, 'rgba(18, 22, 38, 0)');
    haze.addColorStop(0.40, 'rgba(15, 18, 32, 0.54)');
    haze.addColorStop(0.75, 'rgba(14, 16, 28, 0.82)');
    haze.addColorStop(1, 'rgba(13, 15, 25, 0)');
    ctx.fillStyle = haze;
    ctx.fillRect(fxL - 30, fySill - 60, (fxR - fxL) + 60, hazeBot - (fySill - 60));
  }

  ctx.restore();
}

// ——— Plane 2: True-Perspective Lower Reading-Hall Tables & Banker's Lamps ———
// Two symmetrical receding columns of long reading tables down in the lower hall (matching src/room.js),
// converging cleanly to the same vanishing point as the barrel vault and foreground writer's desk.

const DISTANT_LAMP_Z = [14.8, 12.2, 10.0, 8.2];
const LOWER_LAMP_X = 1.85;
const LOWER_LAMP_Y = -1.05;
const LOWER_TABLE_Y = -1.32;

function drawDistantLamp(ctx, x, y, s, glow = 1, bloom = 0) {
  if (glow <= 0.004) return;
  const g = clamp(glow), b = clamp(bloom), halo = 1 + b * 0.24;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);

  // Warm amber pool spilling across the lower green-baize reading table directly beneath the lamp
  drawLightPool(ctx, 0, 14.5, 44 * halo, 11.5 * halo, g * (0.76 + b * 0.20), PALETTE.amberRgb);
  drawLightPool(ctx, 0, 13.0, 18 * halo, 5.2 * halo, g * (0.54 + b * 0.30), PALETTE.tungstenRgb);
  drawLightPool(ctx, 0, -1.5, 17 * halo, 7.5 * halo, g * (0.38 + b * 0.14), PALETTE.emeraldRgb);

  // Miniature concave brass pedestal resting solidly on the reading table
  ctx.fillStyle = `rgba(186, 146, 82, ${(0.58 * g).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(0, 13.4, 4.2, 1.15, 0, 0, TAU); ctx.fill();

  // Slender tapered brass stem
  ctx.strokeStyle = `rgba(204, 164, 96, ${(0.52 * g).toFixed(3)})`;
  ctx.lineWidth = 1.05;
  ctx.beginPath(); ctx.moveTo(0, 1.6); ctx.lineTo(0, 13.0); ctx.stroke();

  // Sleek miniature flat-topped emerald glass visor (echoing the foreground banker's lamp!)
  ctx.save();
  ctx.globalAlpha *= smoothstep(g * 1.15);
  const wT = 8.8, wB = 10.4, topY = -4.0, botY = 1.6;
  const cap = ctx.createLinearGradient(0, topY, 0, botY);
  cap.addColorStop(0, PALETTE.emeraldShadow);
  cap.addColorStop(0.42, PALETTE.emeraldBody);
  cap.addColorStop(0.88, PALETTE.emeraldInner);
  cap.addColorStop(1, '#103520');
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.moveTo(-wT, topY);
  ctx.quadraticCurveTo(0, topY - 0.65, wT, topY);
  ctx.quadraticCurveTo(wB + 0.35, topY + 0.9, wB, botY);
  ctx.quadraticCurveTo(0, botY + 0.45, -wB, botY);
  ctx.quadraticCurveTo(-wB - 0.35, topY + 0.9, -wT, topY);
  ctx.closePath();
  ctx.fill();

  // Subtle warm inner glass rim glow
  ctx.strokeStyle = `rgba(255, 224, 152, ${(0.58 * g).toFixed(3)})`;
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(-wB + 1.4, botY + 0.15); ctx.quadraticCurveTo(0, botY + 0.5, wB - 1.4, botY + 0.15); ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawLowerHall(ctx, L, spots, avgHallGlow, shimmer = 1) {
  const g = clamp(avgHallGlow);

  // Soft warm atmospheric glow rising gently out of the lower reading hall
  if (g > 0.008) {
    drawLightPool(ctx, L.cx, L.horizon + 96 * L.scale, 195 * L.scale, 58 * L.scale, g * 0.24, PALETTE.amberRgb);
  }

  // Four receding rows of individual dark-walnut & green-baize reading tables (left & right of the central aisle),
  // each bearing its slender emerald banker's lamp in exact 3D perspective (matching src/room.js).
  for (let row = 0; row < DISTANT_LAMP_Z.length; row++) {
    const dist = DISTANT_LAMP_Z[row];
    const atten = lerp(0.56, 1.0, row / (DISTANT_LAMP_Z.length - 1));
    const sp = spots[row];
    const dBack = dist + 0.58, dFront = dist - 0.58;

    for (const side of [-1, 1]) {
      const lampGlow = (side < 0 ? sp.gL : sp.gR) * atten * shimmer;
      const lampBloom = (side < 0 ? sp.bL : sp.bR) * atten;
      if (lampGlow > 0.006) {
        const xIn = side * 1.02, xOut = side * 3.15;
        const [biX, biY] = project3D(L, xIn, LOWER_TABLE_Y, dBack);
        const [boX, boY] = project3D(L, xOut, LOWER_TABLE_Y, dBack);
        const [fiX, fiY] = project3D(L, xIn, LOWER_TABLE_Y, dFront);
        const [foX, foY] = project3D(L, xOut, LOWER_TABLE_Y, dFront);

        // Dark green-baize & walnut individual reading tabletop in true perspective
        ctx.fillStyle = `rgba(18, 24, 26, ${(0.84 * clamp(lampGlow * 1.35)).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(biX, biY); ctx.lineTo(boX, boY);
        ctx.lineTo(foX, foY); ctx.lineTo(fiX, fiY);
        ctx.closePath();
        ctx.fill();

        // Warm drypoint catchlight along the front walnut edge & aisle corner facing the viewer
        const frontGrad = ctx.createLinearGradient(fiX, fiY, foX, foY);
        frontGrad.addColorStop(0, `rgba(208, 158, 94, ${(0.22 * lampGlow).toFixed(3)})`);
        frontGrad.addColorStop(0.45, `rgba(224, 174, 108, ${(0.34 * lampGlow).toFixed(3)})`);
        frontGrad.addColorStop(1, `rgba(148, 108, 66, ${(0.08 * lampGlow).toFixed(3)})`);
        ctx.strokeStyle = frontGrad;
        ctx.lineWidth = lerp(0.65, 1.05, row / (DISTANT_LAMP_Z.length - 1));
        ctx.beginPath(); ctx.moveTo(fiX, fiY); ctx.lineTo(foX, foY); ctx.stroke();
      }

      const [lx, ly, k] = project3D(L, side * LOWER_LAMP_X, LOWER_LAMP_Y, dist);
      const lampScale = (k / 76) * (L.portrait ? 1.12 : 1.0);
      drawDistantLamp(ctx, lx, ly, lampScale, lampGlow, lampBloom);
    }
  }
}

// ——— Plane 1: Heavy Perspective Foreground Writer's Desk (same vanishing point, real thickness & cast shadows!) ———

function drawForegroundDesk(ctx, L, geom, hallGlow, lampGlow, chainPull, chainSway) {
  const g = clamp(lampGlow);
  const { rearY, frontY, rearHalfW, frontHalfW, fasciaH, lampX, lampBaseY, twX, twBaseY, objScale } = geom;

  ctx.save();

  // 1. Subtle nocturnal floor shadow & recessed desk pedestals directly under the compact study desk
  const apronGrad = ctx.createLinearGradient(0, frontY + fasciaH, 0, L.h);
  apronGrad.addColorStop(0, 'rgba(8, 9, 16, 0.94)');
  apronGrad.addColorStop(0.58, 'rgba(9, 10, 18, 0.88)');
  apronGrad.addColorStop(1, 'rgba(11, 12, 20, 0.96)');
  ctx.fillStyle = apronGrad;
  ctx.fillRect(0, frontY + fasciaH - 1, L.w, L.h - (frontY + fasciaH) + 3);

  // Dark nocturnal room-side shadow outside the desk flanks (letting the slimmer desk silhouette breathe!)
  const flankGrad = ctx.createLinearGradient(0, rearY, 0, frontY + fasciaH);
  flankGrad.addColorStop(0, 'rgba(10, 12, 22, 0)');
  flankGrad.addColorStop(0.42, 'rgba(9, 10, 18, 0.56)');
  flankGrad.addColorStop(1, 'rgba(8, 9, 16, 0.90)');
  ctx.fillStyle = flankGrad;
  ctx.fillRect(0, rearY, L.w, frontY + fasciaH - rearY + 2);

  // Subtle shadowed desk side-pedestal verticals beneath the compact front corners (real study desk!)
  const pedInset = min(22, frontHalfW * 0.045);
  const pedW = frontHalfW * 0.36;
  const underY = frontY + fasciaH;
  const underH = max(0, L.h - underY);
  if (underH > 4) {
    const knee = ctx.createLinearGradient(0, underY, 0, L.h);
    knee.addColorStop(0, 'rgba(5, 5, 10, 0.86)');
    knee.addColorStop(0.5, 'rgba(7, 7, 13, 0.60)');
    knee.addColorStop(1, 'rgba(9, 10, 18, 0)');
    ctx.fillStyle = knee;
    ctx.fillRect(L.cx - frontHalfW + pedInset, underY, (frontHalfW - pedInset) * 2, underH);

    // Left & right drawer-pedestal fronts catching a whisper of warm lamp falloff
    for (const s of [-1, 1]) {
      const px = s < 0 ? L.cx - frontHalfW + pedInset : L.cx + frontHalfW - pedInset - pedW;
      const pGrad = ctx.createLinearGradient(0, underY, 0, underY + min(underH, 90));
      pGrad.addColorStop(0, g > 0.01 ? `rgba(${rgbMix([14, 15, 24], [30, 18, 15], g * (s < 0 ? 0.85 : 0.45))}, 0.92)` : 'rgba(13, 14, 22, 0.92)');
      pGrad.addColorStop(1, 'rgba(9, 10, 18, 0)');
      ctx.fillStyle = pGrad;
      ctx.fillRect(px, underY, pedW, min(underH, 90));
      // Subtle recessed drawer-frame seam
      ctx.strokeStyle = `rgba(${rgbMix([60, 64, 86], [128, 94, 56], g * (s < 0 ? 0.55 : 0.25))}, 0.16)`;
      ctx.lineWidth = 0.75;
      ctx.strokeRect(px + 10, underY + 8, max(0, pedW - 20), min(underH - 14, 56));
    }
  }

  // 2. Heavy perspective walnut desktop trapezoid (expanding dramatically from vanishing point!)
  const traceDesk = () => {
    ctx.beginPath();
    ctx.moveTo(L.cx - rearHalfW, rearY);
    ctx.lineTo(L.cx + rearHalfW, rearY);
    ctx.lineTo(L.cx + frontHalfW, frontY);
    ctx.lineTo(L.cx - frontHalfW, frontY);
    ctx.closePath();
  };

  // Unlit nocturnal lithographic mass of the walnut desk
  traceDesk();
  const darkTop = ctx.createLinearGradient(0, rearY, 0, frontY);
  darkTop.addColorStop(0, '#10121f');
  darkTop.addColorStop(0.5, '#0d0e18');
  darkTop.addColorStop(1, '#090a12');
  ctx.fillStyle = darkTop;
  ctx.fill();

  // Whisper cool twilight drypoint rim along the rear desk edge while in shadow
  const rearRimA = lerp(0.14 + hallGlow * 0.22, 0.08, g);
  const rearGrad = ctx.createLinearGradient(L.cx - rearHalfW, rearY, L.cx + rearHalfW, rearY);
  rearGrad.addColorStop(0, 'rgba(116, 124, 156, 0)');
  rearGrad.addColorStop(0.22, `rgba(116, 124, 156, ${rearRimA.toFixed(3)})`);
  rearGrad.addColorStop(0.78, `rgba(116, 124, 156, ${(rearRimA * 0.85).toFixed(3)})`);
  rearGrad.addColorStop(1, 'rgba(116, 124, 156, 0)');
  ctx.strokeStyle = rearGrad;
  ctx.lineWidth = 0.85;
  ctx.beginPath(); ctx.moveTo(L.cx - rearHalfW, rearY); ctx.lineTo(L.cx + rearHalfW, rearY); ctx.stroke();

  // 3. Perspective leather blotter & walnut grain illuminated by ONE unified lamp light pool!
  ctx.save();
  traceDesk();
  ctx.clip();

  if (g > 0.004) {
    const surf = smoothstep(g);
    const fx = lampX + 42 * objScale, fy = lampBaseY + 6 * objScale;
    const rad = 370 * objScale;

    // Warm waxed-walnut desktop lit asymmetrically from the banker's lamp, melting into deep plum-walnut shadow on the right!
    const wLit = ctx.createRadialGradient(fx, fy, 12 * objScale, fx + 38 * objScale, fy + 8 * objScale, rad);
    wLit.addColorStop(0, `rgba(98, 52, 24, ${(0.96 * surf).toFixed(3)})`);
    wLit.addColorStop(0.32, `rgba(68, 36, 19, ${(0.90 * surf).toFixed(3)})`);
    wLit.addColorStop(0.66, `rgba(34, 21, 22, ${(0.66 * surf).toFixed(3)})`);
    wLit.addColorStop(1, 'rgba(16, 15, 25, 0)');
    ctx.fillStyle = wLit;
    ctx.fillRect(0, rearY - 2, L.w, frontY - rearY + 4);

    // Subtle perspective walnut wood grain strokes running cleanly toward the vanishing point (left & right wings)
    ctx.strokeStyle = `rgba(26, 14, 11, ${(0.28 * surf).toFixed(3)})`;
    ctx.lineWidth = 0.85;
    for (let i = -8; i <= 8; i++) {
      if (abs(i) < 5) continue;
      const f = i / 8.5;
      ctx.beginPath();
      ctx.moveTo(L.cx + rearHalfW * f, rearY);
      ctx.lineTo(L.cx + frontHalfW * f, frontY);
      ctx.stroke();
    }

    // Inset perspective tooled-leather blotter (same vanishing point, real leather tone #5D3015 -> deep plum shadow)
    const bTopY = lerp(rearY, frontY, 0.11);
    const bBotY = lerp(rearY, frontY, 0.89);
    const bTopHW = lerp(rearHalfW, frontHalfW, 0.11) * 0.72;
    const bBotHW = lerp(rearHalfW, frontHalfW, 0.89) * 0.72;
    const bLit = ctx.createRadialGradient(fx - 12 * objScale, fy - 4 * objScale, 10 * objScale, fx + 28 * objScale, fy + 6 * objScale, rad * 0.84);
    bLit.addColorStop(0, `rgba(93, 48, 21, ${(0.98 * surf).toFixed(3)})`);
    bLit.addColorStop(0.36, `rgba(60, 32, 18, ${(0.94 * surf).toFixed(3)})`);
    bLit.addColorStop(0.74, `rgba(27, 18, 22, ${(0.82 * surf).toFixed(3)})`);
    bLit.addColorStop(1, 'rgba(14, 14, 23, 0.78)');
    ctx.fillStyle = bLit;
    ctx.beginPath();
    ctx.moveTo(L.cx - bTopHW, bTopY); ctx.lineTo(L.cx + bTopHW, bTopY);
    ctx.lineTo(L.cx + bBotHW, bBotY); ctx.lineTo(L.cx - bBotHW, bBotY);
    ctx.closePath();
    ctx.fill();

    // ONE unified honey-amber crescent of direct lamplight on the leather around the base & sweeping toward the typewriter
    drawLightPool(ctx, lampX + 46 * objScale, lampBaseY + 2 * objScale, 195 * objScale, 54 * objScale, g * 0.78, PALETTE.amberRgb);
    drawLightPool(ctx, lampX + 12 * objScale, lampBaseY - 4 * objScale, 88 * objScale, 28 * objScale, g * 0.62, PALETTE.tungstenRgb);

    // Broken drypoint gilt blind-tooling around the leather blotter (glinting ONLY where the lamp hits!)
    const toolGrad = ctx.createRadialGradient(lampX + 26 * objScale, lampBaseY, 16 * objScale, lampX + 42 * objScale, lampBaseY, 260 * objScale);
    toolGrad.addColorStop(0, `rgba(215, 173, 107, ${(0.34 * surf).toFixed(3)})`);
    toolGrad.addColorStop(0.55, `rgba(172, 143, 81, ${(0.16 * surf).toFixed(3)})`);
    toolGrad.addColorStop(1, 'rgba(90, 72, 48, 0)');
    ctx.strokeStyle = toolGrad;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(L.cx - bTopHW, bTopY); ctx.lineTo(L.cx + bTopHW, bTopY);
    ctx.lineTo(L.cx + bBotHW, bBotY); ctx.lineTo(L.cx - bBotHW, bBotY);
    ctx.closePath();
    ctx.stroke();

    // REAL CAST SHADOW 1: Elongated shadow of the Victorian typewriter falling diagonally rightward across the blotter!
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(twX - 42 * objScale, twBaseY - 8 * objScale);
    ctx.lineTo(twX + 46 * objScale, twBaseY - 12 * objScale);
    ctx.lineTo(twX + 158 * objScale, twBaseY + 18 * objScale);
    ctx.lineTo(twX + 86 * objScale, twBaseY + 34 * objScale);
    ctx.lineTo(twX - 44 * objScale, twBaseY + 4 * objScale);
    ctx.closePath();
    const twSh = ctx.createLinearGradient(twX - 20 * objScale, twBaseY, twX + 150 * objScale, twBaseY + 24 * objScale);
    twSh.addColorStop(0, `rgba(6, 6, 13, ${(0.82 * surf).toFixed(3)})`);
    twSh.addColorStop(0.55, `rgba(8, 8, 16, ${(0.48 * surf).toFixed(3)})`);
    twSh.addColorStop(1, 'rgba(10, 10, 18, 0)');
    ctx.fillStyle = twSh;
    ctx.fill();
    ctx.restore();

    // REAL CAST SHADOW 2: Subtle moving shadow of the brass pull-chain finial projected onto the lit leather!
    const shX = lampX + (26 + chainSway * 2.4) * objScale;
    const shY = lampBaseY + (4 + chainPull * 3.5) * objScale;
    ctx.save();
    ctx.fillStyle = `rgba(10, 7, 10, ${(0.34 * surf).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(shX, shY, 4.2 * objScale, 1.8 * objScale, 0.25, 0, TAU);
    ctx.fill();
    ctx.restore();

    // Warm drypoint catchlight along the rear mahogany bevel right behind the lamp
    const rBevel = ctx.createRadialGradient(lampX + 18 * objScale, rearY, 10 * objScale, lampX + 36 * objScale, rearY, 240 * objScale);
    rBevel.addColorStop(0, `rgba(215, 164, 92, ${(0.42 * surf).toFixed(3)})`);
    rBevel.addColorStop(0.6, `rgba(148, 100, 48, ${(0.16 * surf).toFixed(3)})`);
    rBevel.addColorStop(1, 'rgba(60, 42, 30, 0)');
    ctx.strokeStyle = rBevel;
    ctx.lineWidth = 1.0;
    ctx.beginPath(); ctx.moveTo(L.cx - rearHalfW, rearY + 0.6); ctx.lineTo(L.cx + rearHalfW, rearY + 0.6); ctx.stroke();
  }
  ctx.restore();

  // Subtle chamfered walnut side-edge highlights along the receding left & right flanks of the compact desk
  for (const s of [-1, 1]) {
    const sGrad = ctx.createLinearGradient(L.cx + s * rearHalfW, rearY, L.cx + s * frontHalfW, frontY);
    const warmSide = s < 0 ? g * 0.72 : g * 0.24;
    sGrad.addColorStop(0, `rgba(${rgbMix([92, 98, 128], [182, 134, 76], warmSide)}, ${lerp(0.10, 0.28, warmSide).toFixed(3)})`);
    sGrad.addColorStop(0.55, `rgba(${rgbMix([82, 88, 118], [166, 120, 68], warmSide)}, ${lerp(0.08, 0.22, warmSide).toFixed(3)})`);
    sGrad.addColorStop(1, `rgba(${rgbMix([74, 80, 108], [126, 92, 54], warmSide)}, ${lerp(0.06, 0.14, warmSide).toFixed(3)})`);
    ctx.strokeStyle = sGrad;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(L.cx + s * rearHalfW, rearY);
    ctx.lineTo(L.cx + s * frontHalfW, frontY);
    ctx.stroke();
  }

  // 4. Solid moulded front walnut desk fascia (real physical edge thickness, clean finished corners)
  const fGrad = ctx.createLinearGradient(0, frontY, 0, frontY + fasciaH);
  fGrad.addColorStop(0, g > 0.01 ? `rgb(${rgbMix([18, 19, 30], [50, 29, 20], g)})` : '#11121e');
  fGrad.addColorStop(0.45, g > 0.01 ? `rgb(${rgbMix([12, 13, 21], [28, 17, 15], g)})` : '#0c0d16');
  fGrad.addColorStop(1, '#080910');
  ctx.fillStyle = fGrad;
  ctx.fillRect(L.cx - frontHalfW, frontY, frontHalfW * 2, fasciaH);

  // Subtle vertical corner shading on the exposed left/right front fascia ends
  for (const s of [-1, 1]) {
    const cxEdge = L.cx + s * frontHalfW;
    ctx.strokeStyle = `rgba(${rgbMix([68, 72, 96], [134, 98, 58], s < 0 ? g * 0.55 : g * 0.22)}, 0.24)`;
    ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.moveTo(cxEdge, frontY); ctx.lineTo(cxEdge, frontY + fasciaH); ctx.stroke();
  }

  // Narrow waxed-walnut highlight along the moulded front edge bevel (catching warm lamp glow on left, cool sky on right)
  const edgeGrad = ctx.createLinearGradient(L.cx - frontHalfW, frontY, L.cx + frontHalfW, frontY);
  edgeGrad.addColorStop(0, 'rgba(104, 102, 130, 0)');
  edgeGrad.addColorStop(0.24, `rgba(${rgbMix([108, 114, 144], [218, 168, 96], g)}, ${lerp(0.14, 0.44, g).toFixed(3)})`);
  edgeGrad.addColorStop(0.52, `rgba(${rgbMix([98, 104, 134], [186, 138, 78], g)}, ${lerp(0.12, 0.30, g).toFixed(3)})`);
  edgeGrad.addColorStop(0.84, `rgba(116, 110, 138, ${(0.12 + g * 0.08).toFixed(3)})`);
  edgeGrad.addColorStop(1, 'rgba(104, 102, 130, 0)');
  ctx.strokeStyle = edgeGrad;
  ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(L.cx - frontHalfW, frontY + 0.6); ctx.lineTo(L.cx + frontHalfW, frontY + 0.6); ctx.stroke();

  ctx.restore();
}

// ——— Slender Classical Banker's Lamp (matching real media/desk.jpg: shallow sleek emerald glass visor,
// continuously tapered antique-brass shaft with zero chunky collars, low concave bell foot & fine pull-chain) ———

function drawLampChain(ctx, x, baseY, scale, glow, { hallGlow = 0, chainPull = 0, chainSway = 0 } = {}) {
  const g = clamp(glow);
  const hoodBot = -72.5;
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  const chainX = 20.5, chainStart = hoodBot + 0.6;
  const pull = clamp(chainPull);
  const chainLen = 30 + pull * 9.5;
  const chainAlpha = lerp(0.40 + hallGlow * 0.20, 0.92, g);
  const tug = pull * 0.65;

  ctx.translate(chainX, chainStart);
  ctx.rotate(chainSway * 0.032);

  ctx.strokeStyle = `rgba(${rgbMix([124, 130, 156], [202, 166, 98], clamp(g + tug * 0.6))}, ${(chainAlpha * 0.68).toFixed(3)})`;
  ctx.lineWidth = 0.52;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, chainLen); ctx.stroke();

  ctx.fillStyle = `rgba(${rgbMix([150, 156, 182], [234, 198, 122], clamp(g + tug * 0.85))}, ${chainAlpha.toFixed(3)})`;
  for (let i = 1; i <= 11; i++) {
    ctx.beginPath(); ctx.arc(0, (chainLen * i) / 11.6, 0.64, 0, TAU); ctx.fill();
  }

  const acornY = chainLen + 2.8;
  const acGrad = ctx.createRadialGradient(-0.5, acornY - 0.9, 0.25, 0, acornY, 3.0);
  acGrad.addColorStop(0, `rgba(${rgbMix([188, 192, 214], [250, 224, 162], clamp(g + tug))}, ${min(1, chainAlpha + 0.14).toFixed(3)})`);
  acGrad.addColorStop(1, `rgba(${rgbMix([76, 80, 102], [116, 84, 40], clamp(g + tug * 0.5))}, ${chainAlpha.toFixed(3)})`);
  ctx.fillStyle = acGrad;
  ctx.beginPath(); ctx.ellipse(0, acornY, 1.45, 2.9, 0, 0, TAU); ctx.fill();

  if (pull > 0.14) drawLightPool(ctx, 0, acornY, 8.5, 8.5, pull * 0.42, PALETTE.tungstenRgb);
  ctx.restore();
}

function drawBankerLamp(ctx, x, baseY, scale, glow, { hallGlow = 0, chainPull = 0, chainSway = 0, withChain = true } = {}) {
  const g = clamp(glow);
  const coolRim = clamp(0.22 + hallGlow * 0.22) * (1 - g * 0.55);

  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  // Sleek, shallow emerald glass visor matching real media/desk.jpg (width ~77, height ~20.5 -> crisp 3.75:1 trough!)
  const hoodBot = -72.5, hoodTop = -93.0, hwCrown = 31.8, hwShoulder = 35.8, hwLip = 38.6;

  // Soft downward optical glow from beneath the slim glass visor
  if (g > 0.004) {
    drawLightPool(ctx, 10, hoodBot + 24, 78, 36, g * 0.52, PALETTE.amberRgb);
    drawLightPool(ctx, 4, hoodBot + 10, 44, 15, g * 0.62, PALETTE.tungstenRgb);
    drawLightPool(ctx, 0, hoodBot - 10, 56, 20, g * 0.32, PALETTE.emeraldRgb);
  }

  // Tight dark contact shadow directly under the low cast-brass bell base
  ctx.save();
  ctx.translate(2.5, 1.5);
  ctx.scale(1, 5.2 / 24);
  const sh = ctx.createRadialGradient(0, 0, 8, 0, 0, 24);
  sh.addColorStop(0, 'rgba(3, 3, 8, 0.94)');
  sh.addColorStop(0.72, 'rgba(3, 3, 8, 0.50)');
  sh.addColorStop(1, 'rgba(3, 3, 8, 0)');
  ctx.fillStyle = sh;
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, TAU); ctx.fill();
  ctx.restore();

  const bShad = rgbMix([11, 13, 22], [22, 16, 14], g);
  const bMid = rgbMix([20, 23, 36], [106, 80, 42], g);
  const bLit = rgbMix([46, 52, 74], [214, 172, 106], g);
  const bSpec = rgbMix([72, 80, 108], [244, 214, 148], g);

  // Low, graceful concave bell/trumpet brass pedestal (smooth continuous classical turning — no clunky stacked tiers!)
  const footGrad = ctx.createLinearGradient(-20.5, 0, 20.5, 0);
  footGrad.addColorStop(0, `rgb(${bShad})`);
  footGrad.addColorStop(0.24, `rgb(${bMid})`);
  footGrad.addColorStop(0.40, `rgb(${bLit})`);
  footGrad.addColorStop(0.48, `rgb(${bSpec})`);
  footGrad.addColorStop(0.62, `rgb(${bMid})`);
  footGrad.addColorStop(0.86, `rgb(${bShad})`);
  footGrad.addColorStop(1, `rgb(${bShad})`);

  // Thin turned lower plinth disc
  ctx.fillStyle = footGrad;
  ctx.beginPath(); ctx.ellipse(0, -1.0, 20.5, 4.1, 0, 0, TAU); ctx.fill();

  // Smooth concave sweeping bell rising seamlessly into the slender tapered column
  ctx.beginPath();
  ctx.moveTo(-18.8, -1.6);
  ctx.bezierCurveTo(-14.8, -4.4, -4.6, -6.2, -2.15, -13.2);
  ctx.lineTo(2.15, -13.2);
  ctx.bezierCurveTo(4.6, -6.2, 14.8, -4.4, 18.8, -1.6);
  ctx.quadraticCurveTo(0, 1.4, -18.8, -1.6);
  ctx.closePath();
  ctx.fill();

  if (g > 0.04) {
    // Whisper fine turned highlight rings on the low concave bell (never chunky steps!)
    for (const [ry, radX, radY, a] of [[-1.0, 20.2, 4.0, 0.56], [-4.2, 12.6, 2.4, 0.36]]) {
      const aGrad = ctx.createLinearGradient(-radX * 0.7, ry, radX * 0.5, ry);
      aGrad.addColorStop(0, 'rgba(244, 214, 148, 0)');
      aGrad.addColorStop(0.42, `rgba(244, 214, 148, ${(a * g).toFixed(3)})`);
      aGrad.addColorStop(1, 'rgba(244, 214, 148, 0)');
      ctx.strokeStyle = aGrad;
      ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.ellipse(0, ry, radX, radY, 0, PI * 1.12, PI * 1.72); ctx.stroke();
    }
  }

  // Slender, uninterrupted continuously tapered antique-brass stem (ZERO horizontal donuts!)
  const stemGrad = ctx.createLinearGradient(-2.4, 0, 2.4, 0);
  stemGrad.addColorStop(0, `rgb(${bShad})`);
  stemGrad.addColorStop(0.28, `rgb(${bLit})`);
  stemGrad.addColorStop(0.46, `rgb(${bSpec})`);
  stemGrad.addColorStop(0.72, `rgb(${bMid})`);
  stemGrad.addColorStop(1, `rgb(${bShad})`);
  ctx.fillStyle = stemGrad;
  ctx.beginPath();
  ctx.moveTo(-2.15, -12.8);
  ctx.quadraticCurveTo(-1.75, -41, -1.35, -71.5);
  ctx.lineTo(1.35, -71.5);
  ctx.quadraticCurveTo(1.75, -41, 2.15, -12.8);
  ctx.closePath();
  ctx.fill();

  // Hairline bright vertical specular flute catching the lamp's own warm light along the slim shaft
  if (g > 0.06) {
    ctx.strokeStyle = `rgba(248, 224, 162, ${(0.44 * g).toFixed(3)})`;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(-0.45, -14);
    ctx.quadraticCurveTo(-0.35, -42, -0.25, -70);
    ctx.stroke();
  }

  // Delicate slim brass cradle arms curving out to the visor side pivots
  ctx.strokeStyle = `rgb(${g > 0.05 ? bMid : bShad})`;
  ctx.lineWidth = 1.05;
  ctx.lineCap = 'round';
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir * 1.4, -71.2);
    ctx.quadraticCurveTo(dir * 27, -71.0, dir * (hwLip + 0.6), -81.8);
    ctx.stroke();
  }

  if (withChain) {
    ctx.restore();
    drawLampChain(ctx, x, baseY, scale, glow, { hallGlow, chainPull, chainSway });
    ctx.save();
    ctx.translate(x, baseY);
    ctx.scale(scale, scale);
  }

  // Thin luminous cased-milk-glass underside lip tucked cleanly beneath the sleek visor
  if (g > 0.01) {
    const lipGrad = ctx.createLinearGradient(-hwLip, hoodBot, hwLip, hoodBot);
    lipGrad.addColorStop(0, `rgba(222, 184, 114, ${(0.40 * g).toFixed(3)})`);
    lipGrad.addColorStop(0.5, `rgba(255, 240, 200, ${(0.92 * g).toFixed(3)})`);
    lipGrad.addColorStop(1, `rgba(222, 184, 114, ${(0.40 * g).toFixed(3)})`);
    ctx.fillStyle = lipGrad;
    ctx.beginPath();
    ctx.moveTo(-hwLip + 1.2, hoodBot - 0.3);
    ctx.quadraticCurveTo(0, hoodBot + 2.1, hwLip - 1.2, hoodBot - 0.3);
    ctx.quadraticCurveTo(0, hoodBot + 0.4, -hwLip + 1.2, hoodBot - 0.3);
    ctx.closePath();
    ctx.fill();
  }

  // Sleek, crisp-edged, shallow banker's emerald glass trough (flat-topped, taut tapered cheeks — zero bloat!)
  const traceHood = () => {
    ctx.beginPath();
    ctx.moveTo(-hwCrown, hoodTop + 0.6);
    ctx.quadraticCurveTo(0, hoodTop - 0.9, hwCrown, hoodTop + 0.6);
    ctx.quadraticCurveTo(hwShoulder, hoodTop + 1.6, hwLip, hoodBot);
    ctx.quadraticCurveTo(0, hoodBot + 0.85, -hwLip, hoodBot);
    ctx.quadraticCurveTo(-hwShoulder, hoodTop + 1.6, -hwCrown, hoodTop + 0.6);
    ctx.closePath();
  };

  // Unlit nocturnal silhouette of the sleek glass visor
  traceHood();
  const darkShade = ctx.createLinearGradient(0, hoodTop, 0, hoodBot);
  darkShade.addColorStop(0, '#101824');
  darkShade.addColorStop(0.65, '#0b111b');
  darkShade.addColorStop(1, '#080c14');
  ctx.fillStyle = darkShade;
  ctx.fill();

  // Lit deep bottle-emerald cased glass (#092018 -> #246233 -> #367442)
  if (g > 0.005) {
    ctx.save();
    ctx.globalAlpha *= g;
    traceHood();
    ctx.clip();

    const emGrad = ctx.createLinearGradient(0, hoodTop, 0, hoodBot + 1);
    emGrad.addColorStop(0, '#092118');
    emGrad.addColorStop(0.24, '#133d28');
    emGrad.addColorStop(0.58, '#236434');
    emGrad.addColorStop(0.88, '#387946');
    emGrad.addColorStop(1, '#103421');
    ctx.fillStyle = emGrad;
    ctx.fillRect(-hwLip - 2, hoodTop - 3, (hwLip + 2) * 2, hoodBot - hoodTop + 6);

    // Soft internal warm cased-glass heart glow along the lower translucent band
    const heart = ctx.createRadialGradient(0, hoodBot - 5.5, 2.5, 0, hoodBot - 6, 29);
    heart.addColorStop(0, 'rgba(182, 218, 134, 0.30)');
    heart.addColorStop(0.55, 'rgba(66, 124, 78, 0.14)');
    heart.addColorStop(1, 'rgba(12, 41, 31, 0)');
    ctx.fillStyle = heart;
    ctx.fillRect(-hwLip - 2, hoodTop - 3, (hwLip + 2) * 2, hoodBot - hoodTop + 6);

    // Subtle crisp bevel falloff at the angled left & right cheeks
    const sides = ctx.createLinearGradient(-hwLip, 0, hwLip, 0);
    sides.addColorStop(0, 'rgba(4, 12, 11, 0.62)');
    sides.addColorStop(0.14, 'rgba(4, 12, 11, 0.14)');
    sides.addColorStop(0.5, 'rgba(4, 12, 11, 0)');
    sides.addColorStop(0.86, 'rgba(4, 12, 11, 0.16)');
    sides.addColorStop(1, 'rgba(4, 12, 11, 0.64)');
    ctx.fillStyle = sides;
    ctx.fillRect(-hwLip - 2, hoodTop - 3, (hwLip + 2) * 2, hoodBot - hoodTop + 6);
    ctx.restore();
  }

  // Sleek tapered glass reflection band along the upper bevel (fades smoothly at both ends — zero hard rect corners!)
  ctx.save();
  traceHood();
  ctx.clip();
  const reflAlpha = lerp(0.06 + hallGlow * 0.05, 0.23, g);
  ctx.save();
  ctx.translate(0, hoodTop + 5.2);
  ctx.scale(1, 3.6 / 32);
  const sheen = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
  sheen.addColorStop(0, `rgba(196, 226, 222, ${reflAlpha.toFixed(3)})`);
  sheen.addColorStop(0.55, `rgba(164, 206, 200, ${(reflAlpha * 0.62).toFixed(3)})`);
  sheen.addColorStop(0.85, `rgba(130, 178, 174, ${(reflAlpha * 0.20).toFixed(3)})`);
  sheen.addColorStop(1, 'rgba(110, 160, 158, 0)');
  ctx.fillStyle = sheen;
  ctx.beginPath(); ctx.arc(0, 0, 32, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = `rgba(10, 28, 22, ${(0.18 * (0.4 + g * 0.6)).toFixed(3)})`;
  ctx.lineWidth = 1.3;
  for (const mx of [-10, 10]) {
    ctx.beginPath(); ctx.moveTo(mx, hoodTop + 1); ctx.lineTo(mx * 1.04, hoodTop + 9.2); ctx.stroke();
  }
  ctx.restore();

  // Whisper moonlit top edge in darkness + fine drypoint brass bead at lower rim
  if (coolRim > 0.01) {
    ctx.strokeStyle = `rgba(132, 144, 180, ${(coolRim * 0.72).toFixed(3)})`;
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(-hwCrown, hoodTop + 0.6); ctx.quadraticCurveTo(0, hoodTop - 0.9, hwCrown, hoodTop + 0.6); ctx.stroke();
  }
  ctx.strokeStyle = `rgba(${rgbMix([76, 82, 108], [215, 173, 107], g)}, ${lerp(0.16, 0.56, g).toFixed(3)})`;
  ctx.lineWidth = 0.75;
  ctx.beginPath(); ctx.moveTo(-hwLip, hoodBot); ctx.quadraticCurveTo(0, hoodBot + 0.85, hwLip, hoodBot); ctx.stroke();

  // Neat miniature turned brass side pivot caps
  for (const dir of [-1, 1]) {
    const px = dir * (hwLip - 0.4), py = -81.8;
    ctx.fillStyle = `rgb(${dir < 0 ? bLit : bMid})`;
    ctx.beginPath(); ctx.arc(px, py, 1.35, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgb(${dir < 0 ? bSpec : bShad})`;
    ctx.fillRect(dir < 0 ? px - 2.4 : px + 0.7, py - 0.85, 1.7, 1.7);
  }

  ctx.restore();
}

// ——— Authentic Victorian Typewriter (faithful to Exedra's real 3D model in media/desk.jpg & media/typewriter.jpg:
// stepped cast-iron U-arch front plate with delicate gold filigree & "Typewriter" script, dense dark-steel comb-drum,
// open mechanical chrome carriage frame, low naturally tapered rag sheet with paper-bail & rubber rollers, tight 4-row keyboard) ———

const TW_KEY_ROWS = [
  { count: 12, x0: -35.8, x1: 35.8, y: -21.2, rx: 1.98, ry: 1.38 },
  { count: 12, x0: -36.8, x1: 36.8, y: -16.8, rx: 2.02, ry: 1.42 },
  { count: 11, x0: -34.2, x1: 34.2, y: -12.3, rx: 2.06, ry: 1.45 },
  { count: 10, x0: -31.2, x1: 31.2, y: -7.8,  rx: 2.10, ry: 1.48 },
];

function drawTypewriterKey(ctx, kx, ky, rx, ry, colNorm, dip, g, keyLit) {
  const dy = dip * 1.85;
  const falloff = lerp(lerp(0.72, 0.40, colNorm), lerp(0.96, 0.36, colNorm), g);
  const kA = keyLit * falloff;

  // Fine metallic stem & cast shadow inside the recessed keybed
  ctx.fillStyle = 'rgba(4, 4, 8, 0.90)';
  ctx.beginPath(); ctx.ellipse(kx + 0.3, ky + 1.25 - dip * 0.3 + dy * 0.25, rx + 0.16, ry + 0.14, 0, 0, TAU); ctx.fill();

  const yPos = ky + dy;
  const warmKey = clamp(g * (1 - colNorm * 0.42));
  // Antique-brass / brushed-nickel bezel cup rim (characteristic of real Victorian typewriter keys)
  ctx.fillStyle = `rgba(${rgbMix([78, 86, 114], [198, 162, 102], clamp(warmKey + dip * 0.35))}, ${(kA * 0.92).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(kx, yPos + 0.22, rx + 0.24, ry + 0.22, 0, 0, TAU); ctx.fill();

  // Recessed cream-ivory celluloid keytop face (slightly muted, never glaring white polka dots)
  ctx.fillStyle = `rgba(${rgbMix([38, 46, 66], [216, 188, 146], warmKey)}, ${(kA * lerp(0.92, 0.72, dip)).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(kx, yPos, rx - 0.16, ry - 0.14, 0, 0, TAU); ctx.fill();

  // Subtle upper-left specular crescent catching the banker's lamp
  if (kA > 0.24) {
    ctx.fillStyle = `rgba(${rgbMix([72, 82, 112], [244, 224, 188], warmKey)}, ${(kA * lerp(0.42, 0.22, dip)).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(kx - rx * 0.22, yPos - ry * 0.24, rx * 0.44, ry * 0.36, 0, 0, TAU); ctx.fill();
  }

  // Tiny serif key legend whisper
  if (g > 0.14 && colNorm < 0.88) {
    ctx.fillStyle = `rgba(34, 24, 18, ${(kA * 0.42).toFixed(3)})`;
    ctx.fillRect(kx - 0.40, yPos - 0.24, 0.80, 0.46);
  }
}

function drawTypewriterCarriage(ctx, ty, g, steelL, steelM, steelR) {
  ctx.save();
  ctx.translate(ty.carriageX, 0);

  // Full-width upright cotton-rag A4 sheet matching Exedra's real 3D typewriter (`src/typewriter.js`):
  // Paper top is ALWAYS strictly anchored `topMargin` above the FIRST visible printed line,
  // so text ALWAYS begins near the top of the sheet with balanced breathing room — never a blank top void
  // on any cycle or draft state.
  const paperBotY = -63.2;
  const lineStep = 5.2;
  const topMargin = 7.4;
  const strikeLift = 15.5;
  const activeInkY = paperBotY - strikeLift - ty.feedShift * lineStep;
  const firstAbs = ty.lines.length ? ty.lines[0].absLine : ty.activeAbsLine;
  const linesAbove = max(0, min(5, ty.activeAbsLine - firstAbs));
  const paperTopY = activeInkY - linesAbove * lineStep - topMargin;
  const paperH = paperBotY - paperTopY;
  const botHalf = 30.0, topHalf = 29.6;

  // Compact dark-lacquer paper-table backing plate behind the platen (kept below paperTopY so the full sheet dominates)
  ctx.fillStyle = `rgb(${rgbMix([10, 12, 20], [18, 14, 14], g)})`;
  ctx.beginPath();
  ctx.moveTo(-36.5, -64.5);
  ctx.lineTo(-35.6, -81.0);
  ctx.lineTo(35.6, -81.0);
  ctx.lineTo(36.5, -64.5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = steelM(0.42);
  ctx.lineWidth = 0.65;
  ctx.beginPath(); ctx.moveTo(-35.6, -81.0); ctx.lineTo(35.6, -81.0); ctx.stroke();

  // Subtle sheet cast shadow on the dark lacquer paper table
  ctx.fillStyle = 'rgba(4, 5, 10, 0.36)';
  ctx.fillRect(-botHalf - 1.2, max(-81.0, paperTopY + 1.0), botHalf * 2 + 2.8, paperBotY - max(-81.0, paperTopY + 1.0));

  // Crisp upright cotton-rag sheet lit softly from the left banker's lamp
  const pGrad = ctx.createLinearGradient(-botHalf, paperTopY, botHalf, paperBotY);
  pGrad.addColorStop(0, `rgb(${rgbMix(PALETTE.paperDark, PALETTE.paperLeft, g)})`);
  pGrad.addColorStop(0.52, `rgb(${rgbMix([20, 25, 40], PALETTE.paperMid, g)})`);
  pGrad.addColorStop(1, `rgb(${rgbMix([16, 20, 32], PALETTE.paperRight, g)})`);
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.moveTo(-botHalf, paperBotY);
  ctx.lineTo(-topHalf, paperTopY);
  ctx.lineTo(topHalf, paperTopY);
  ctx.lineTo(botHalf, paperBotY);
  ctx.closePath();
  ctx.fill();

  // Soft cylindrical wrap shadow where the sheet curls around the rubber platen
  const crease = ctx.createLinearGradient(0, paperBotY - 6.0, 0, paperBotY);
  crease.addColorStop(0, 'rgba(18, 13, 15, 0)');
  crease.addColorStop(0.65, `rgba(18, 13, 15, ${lerp(0.24, 0.15, g).toFixed(3)})`);
  crease.addColorStop(1, `rgba(14, 10, 12, ${lerp(0.50, 0.34, g).toFixed(3)})`);
  ctx.fillStyle = crease;
  ctx.fillRect(-botHalf, paperBotY - 6.0, botHalf * 2, 6.0);

  // Delicate cotton-edge catchlight on left & top edge
  ctx.strokeStyle = `rgba(${rgbMix([124, 134, 170], [240, 222, 190], g)}, ${lerp(0.20, 0.56, g).toFixed(3)})`;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-botHalf + 0.3, paperBotY);
  ctx.lineTo(-topHalf + 0.3, paperTopY + 0.3);
  ctx.lineTo(topHalf - 0.3, paperTopY + 0.3);
  ctx.stroke();

  // Authentic fixed-pitch mechanical typewriter printing: crisp monospace characters struck from
  // the left margin (-CARRIAGE_HOME = -16.5 -> ~10% margins on both sides!) with word-wrapped lines
  // rolling smoothly upward as the platen advances.
  if (ty.lines.length > 0 && g > 0.05) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-botHalf + 1.8, paperTopY + 2.0, botHalf * 2 - 3.6, paperH - 3.0);
    ctx.clip();

    // Active typing line always rests cleanly at `paperBotY - strikeLift`, while Line 0 sits strictly at `paperTopY + topMargin`.
    const marginX = -CARRIAGE_HOME;
    ctx.font = '500 2.82px "PT Mono", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    for (const line of ty.lines) {
      const delta = ty.activeAbsLine - line.absLine;
      const ly = activeInkY - delta * lineStep;
      if (ly < paperTopY + 3.8 || ly > paperBotY - 1.4) continue;
      const sx = line.stepX;
      for (const ch of line.chars) {
        const cx = marginX + ch.col * sx;
        if (cx < -botHalf + 2.4 || cx > botHalf - 2.4) continue;
        // Subtle authentic mechanical typebar vertical micro-offset (±0.08 unit)
        const jitter = ((((ch.col * 7 + line.absLine * 13) % 5) - 2) * 0.04);
        const inkAlpha = clamp((0.82 + 0.15 * (ch.fresh || 0)) * g);
        ctx.fillStyle = `rgba(34, 24, 20, ${inkAlpha.toFixed(3)})`;
        ctx.fillText(ch.ch || 'a', cx, ly + jitter);
      }
    }
    ctx.restore();
  }

  // Slender silver paper-bail rod just above the platen + two sleek dark rubber pinch rollers
  const bailY = -65.4;
  const bailGrad = ctx.createLinearGradient(-37, bailY, 37, bailY);
  bailGrad.addColorStop(0, steelL(0.78));
  bailGrad.addColorStop(0.52, steelM(0.42));
  bailGrad.addColorStop(1, steelR(0.20));
  ctx.strokeStyle = bailGrad;
  ctx.lineWidth = 0.72;
  ctx.beginPath(); ctx.moveTo(-37.5, bailY); ctx.lineTo(37.5, bailY); ctx.stroke();
  for (const rx of [-23.0, 23.0]) {
    ctx.fillStyle = rx < 0 ? `rgb(${rgbMix([14, 16, 24], [32, 26, 22], g)})` : '#0d0e16';
    ctx.fillRect(rx - 1.25, bailY - 0.78, 2.5, 1.56);
    ctx.fillStyle = rx < 0 ? steelL(0.45) : steelR(0.20);
    ctx.fillRect(rx - 1.1, bailY - 0.62, 2.2, 0.35);
  }

  // Sleek chrome carriage-return lever curving neatly at upper-left (echoing media/typewriter.jpg!)
  ctx.strokeStyle = steelL(0.88);
  ctx.lineWidth = 1.25;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(-40.5, -62.5); ctx.lineTo(-43.6, -71.2); ctx.lineTo(-36.4, -72.0); ctx.stroke();

  // Realistic dark matte-rubber platen cylinder (y = -64.4 .. -57.2) with warm top grazing light
  const platGrad = ctx.createLinearGradient(0, -64.4, 0, -57.2);
  platGrad.addColorStop(0, `rgb(${rgbMix([18, 22, 34], [52, 41, 32], g)})`);
  platGrad.addColorStop(0.32, `rgb(${rgbMix([14, 17, 26], [30, 24, 21], g)})`);
  platGrad.addColorStop(0.78, '#0c0d14');
  platGrad.addColorStop(1, '#07080d');
  ctx.fillStyle = platGrad;
  ctx.fillRect(-39.5, -64.4, 79, 7.2);

  // Asymmetric warm specular band fading across the rubber platen cylinder
  const platGleam = ctx.createLinearGradient(-38, -62.6, 38, -62.6);
  platGleam.addColorStop(0, `rgba(232, 198, 148, ${(0.44 * g + 0.06).toFixed(3)})`);
  platGleam.addColorStop(0.42, `rgba(176, 146, 110, ${(0.20 * g + 0.04).toFixed(3)})`);
  platGleam.addColorStop(1, 'rgba(60, 68, 92, 0.04)');
  ctx.strokeStyle = platGleam;
  ctx.lineWidth = 1.15;
  ctx.beginPath(); ctx.moveTo(-38.0, -62.5); ctx.lineTo(38.0, -62.5); ctx.stroke();

  // Open mechanical brushed-steel carriage end-frames & fluted platen knobs (characteristic of our 3D Victorian model!)
  for (const dir of [-1, 1]) {
    const isL = dir < 0;
    const fx = isL ? -43.5 : 39.2;
    // Open steel end-cheek housing with inner slot cutout
    ctx.fillStyle = isL ? steelL(0.74) : steelR(0.40);
    ctx.fillRect(fx, -65.2, 4.3, 10.6);
    ctx.fillStyle = '#090a11';
    ctx.fillRect(fx + 1.0, -63.4, 2.3, 6.8);
    // Milled gear collar + shaft + dark fluted rubber knob
    ctx.fillStyle = isL ? steelM(0.82) : steelR(0.36);
    ctx.fillRect(isL ? -45.6 : 43.5, -62.6, 2.1, 3.6);
    const kX = isL ? -49.8 : 45.6;
    ctx.fillStyle = `rgb(${rgbMix([12, 14, 22], isL ? [34, 27, 22] : [13, 13, 18], g)})`;
    ctx.fillRect(kX, -63.8, 4.2, 6.2);
    if (isL) {
      ctx.fillStyle = steelL(0.62);
      for (let k = 0; k < 3; k++) ctx.fillRect(kX + 0.4, -63.1 + k * 2.0, 3.4, 0.55);
    }
  }

  // Mechanical front carriage bar & graduated dark-and-steel ruler (y = -56.4 .. -53.8)
  const barGrad = ctx.createLinearGradient(-43, -55.4, 43, -55.4);
  barGrad.addColorStop(0, steelL(0.84));
  barGrad.addColorStop(0.48, steelM(0.48));
  barGrad.addColorStop(1, steelR(0.24));
  ctx.fillStyle = barGrad;
  ctx.fillRect(-43.2, -56.2, 86.4, 2.3);
  // Dark inlaid ruler scale track with fine silver tick marks
  ctx.fillStyle = '#0c0d14';
  ctx.fillRect(-36.5, -55.8, 73.0, 1.4);
  if (g > 0.08) {
    ctx.fillStyle = `rgba(218, 196, 158, ${(0.48 * g).toFixed(3)})`;
    for (let tx = -34; tx <= 26; tx += 3.0) {
      const maj = abs(round(tx / 3.0)) % 5 === 0;
      ctx.fillRect(tx, -55.7, 0.45, maj ? 1.15 : 0.65);
    }
  }
  // Open slender carriage support struts anchored solidly onto the horizontal carriage track
  ctx.strokeStyle = steelL(0.76);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(-26.5, -53.9); ctx.lineTo(-26.5, -50.4);
  ctx.moveTo(26.5, -53.9); ctx.lineTo(26.5, -50.4);
  ctx.stroke();

  ctx.restore();
}

function drawTypewriter(ctx, x, baseY, scale, glow, { hallGlow = 0, typing = null, mode = 'full' } = {}) {
  const g = clamp(glow);
  const coolRim = clamp(0.20 + hallGlow * 0.22) * (1 - g * 0.65);
  const ty = typing ?? typingState(0, false, false);

  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);

  const gold = a => `rgba(${rgbMix([106, 112, 142], [216, 174, 104], g)}, ${(lerp(0.08, 1.0, g) * a).toFixed(3)})`;
  const steelL = a => `rgba(${rgbMix([112, 122, 154], [234, 210, 166], g)}, ${(lerp(0.14, 1.0, g) * a).toFixed(3)})`;
  const steelM = a => `rgba(${rgbMix([74, 82, 108], [156, 136, 106], g)}, ${(lerp(0.12, 1.0, g) * a).toFixed(3)})`;
  const steelR = a => `rgba(${rgbMix([50, 56, 78], [88, 78, 68], g)}, ${(lerp(0.10, 1.0, g) * a).toFixed(3)})`;
  const keyLit = lerp(0.14, 1.0, smoothstep(g));
  const drumY = -49.8;

  if (mode !== 'dynamic') {
    // Tight grounded contact shadow beneath the low Victorian frame
    ctx.save();
    ctx.translate(3.0, 1.8);
    ctx.scale(1, 6.8 / 50);
    const sh = ctx.createRadialGradient(0, 0, 16, 0, 0, 52);
    sh.addColorStop(0, 'rgba(3, 3, 8, 0.94)');
    sh.addColorStop(0.76, 'rgba(3, 3, 8, 0.54)');
    sh.addColorStop(1, 'rgba(3, 3, 8, 0)');
    ctx.fillStyle = sh;
    ctx.beginPath(); ctx.arc(0, 0, 52, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ===== 1. MOVING CARRIAGE + LOW TAPERED COTTON PAPER =====
  if (mode !== 'static') drawTypewriterCarriage(ctx, ty, g, steelL, steelM, steelR);

  // ===== 2. AUTHENTIC VICTORIAN STEPPED U-ARCH BODY, RIBBON SPOOLS & DENSE COMB-DRUM =====
  if (mode !== 'dynamic') {
    // Subtle dark ribbon spool caps glimpsed symmetrically behind the stepped U-shoulders
    for (const dir of [-1, 1]) {
      const sx = dir * 24.5, sy = -50.6;
      ctx.fillStyle = dir < 0 ? `rgb(${rgbMix([12, 14, 22], [28, 22, 18], g)})` : '#0a0b12';
      ctx.beginPath(); ctx.ellipse(sx, sy, 6.4, 2.2, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = dir < 0 ? gold(0.44) : steelR(0.24);
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.ellipse(sx, sy, 6.0, 1.9, 0, PI, TAU); ctx.stroke();
    }

    // Open stationary carriage rail spanning between the twin stepped shoulders
    const lowRail = ctx.createLinearGradient(-41, -50.6, 41, -50.6);
    lowRail.addColorStop(0, steelL(0.72));
    lowRail.addColorStop(0.5, steelM(0.36));
    lowRail.addColorStop(1, 'rgba(40, 44, 62, 0.14)');
    ctx.strokeStyle = lowRail;
    ctx.lineWidth = 1.05;
    ctx.beginPath(); ctx.moveTo(-40.5, -50.6); ctx.lineTo(40.5, -50.6); ctx.stroke();

    // Compact brushed-steel central card-guide & type-anvil fork rising to the platen line
    ctx.strokeStyle = steelL(0.80);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-2.5, -55.0); ctx.lineTo(-1.9, -62.2);
    ctx.moveTo(2.5, -55.0); ctx.lineTo(1.9, -62.2);
    ctx.stroke();

    // Recessed dark interior well of the deep U-shaped typebar basket
    ctx.fillStyle = '#06070c';
    ctx.beginPath();
    ctx.moveTo(-27.0, -50.0);
    ctx.lineTo(27.0, -50.0);
    ctx.ellipse(0, drumY, 26.8, 20.0, 0, 0, PI);
    ctx.closePath();
    ctx.fill();

    // Stepped square-cornered Victorian black-lacquer cast-iron body framing the U-arch & low wide keybed
    const bodyGrad = ctx.createLinearGradient(-46, -26, 46, -26);
    bodyGrad.addColorStop(0, `rgb(${rgbMix([15, 18, 28], [30, 22, 18], g)})`);
    bodyGrad.addColorStop(0.30, `rgb(${rgbMix([11, 13, 21], [17, 14, 16], g)})`);
    bodyGrad.addColorStop(0.72, '#0b0c13');
    bodyGrad.addColorStop(1, '#08090f');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    // Left stepped shoulder -> outer cheek -> wide low keyboard base -> right cheek -> right stepped shoulder -> U-cutout
    ctx.moveTo(-40.8, -50.2);
    ctx.lineTo(-27.0, -50.2);
    ctx.ellipse(0, drumY, 26.8, 20.0, 0, PI, 0, true);
    ctx.lineTo(40.8, -50.2);
    ctx.lineTo(42.2, -48.6);
    ctx.lineTo(41.4, -26.5);
    ctx.lineTo(46.2, -24.0);
    ctx.lineTo(46.8, 0);
    ctx.lineTo(-46.8, 0);
    ctx.lineTo(-46.2, -24.0);
    ctx.lineTo(-41.4, -26.5);
    ctx.lineTo(-42.2, -48.6);
    ctx.closePath();
    ctx.fill();

    // Recessed velvety dark keyboard basin directly beneath the U-bridge (zero awkward dead black wall!)
    ctx.fillStyle = '#05060b';
    ctx.beginPath();
    ctx.moveTo(-42.8, -23.4);
    ctx.lineTo(42.8, -23.4);
    ctx.lineTo(44.2, -2.0);
    ctx.lineTo(-44.2, -2.0);
    ctx.closePath();
    ctx.fill();

    // Lit left stepped shoulder bevel vs subtle cool night-sky rim on right
    ctx.strokeStyle = gold(0.58);
    ctx.lineWidth = 0.72;
    ctx.beginPath();
    ctx.moveTo(-27.8, -49.5);
    ctx.lineTo(-40.2, -49.5);
    ctx.lineTo(-41.2, -48.2);
    ctx.lineTo(-40.6, -26.4);
    ctx.lineTo(-45.4, -23.9);
    ctx.lineTo(-45.9, -0.6);
    ctx.stroke();

    ctx.strokeStyle = `rgba(112, 126, 166, ${(coolRim * 0.50 + g * 0.14).toFixed(3)})`;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(27.8, -49.5);
    ctx.lineTo(40.2, -49.5);
    ctx.lineTo(41.2, -48.2);
    ctx.lineTo(40.6, -26.4);
    ctx.lineTo(45.4, -23.9);
    ctx.lineTo(45.9, -0.6);
    ctx.stroke();

    // Dense, finely machined semicircular comb-drum of 35 muted dark-steel radial typebars (matching media/typewriter.jpg!)
    const ribCount = 35;
    for (let i = 0; i < ribCount; i++) {
      const f = i / (ribCount - 1);
      const theta = lerp(PI * 0.05, PI * 0.95, f);
      // Natural warm-left to cool-shadowed-right metallic shading (never a glaring white cartoon fan!)
      const baseVis = lerp(0.46, 0.11, 1 - f);
      const x1 = cos(theta) * 14.5, y1 = drumY + sin(theta) * 10.4;
      const x2 = cos(theta) * 25.4, y2 = drumY + sin(theta) * 18.6;
      ctx.strokeStyle = steelM(baseVis);
      ctx.lineWidth = 0.52;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }

    // Inner dark-steel segment fulcrum arc + compact brushed-steel central anvil plate with twin screws (media/desk.jpg!)
    const innerArc = ctx.createLinearGradient(-15, drumY, 15, drumY + 11);
    innerArc.addColorStop(0, steelL(0.48));
    innerArc.addColorStop(0.5, steelM(0.28));
    innerArc.addColorStop(1, 'rgba(38, 44, 62, 0.12)');
    ctx.strokeStyle = innerArc;
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.ellipse(0, drumY, 14.2, 10.2, 0, 0.08, PI - 0.08); ctx.stroke();

    // Brushed-steel basket anvil plate nestled at center of the U-well
    const anvilGrad = ctx.createLinearGradient(-5.5, drumY, 5.5, drumY + 8.5);
    anvilGrad.addColorStop(0, `rgba(${rgbMix([62, 68, 88], [164, 142, 110], g)}, ${lerp(0.26, 0.78, g).toFixed(3)})`);
    anvilGrad.addColorStop(1, `rgba(${rgbMix([30, 34, 48], [76, 64, 52], g)}, ${lerp(0.22, 0.70, g).toFixed(3)})`);
    ctx.fillStyle = anvilGrad;
    ctx.beginPath();
    ctx.moveTo(-5.0, drumY);
    ctx.lineTo(5.0, drumY);
    ctx.lineTo(3.8, drumY + 7.6);
    ctx.lineTo(-3.8, drumY + 7.6);
    ctx.closePath();
    ctx.fill();
    // Subtle dark type-slot + twin tiny gleaming screw dots
    ctx.fillStyle = '#07080d';
    ctx.fillRect(-0.85, drumY + 0.5, 1.7, 3.2);
    ctx.fillStyle = steelL(0.75);
    ctx.beginPath();
    ctx.arc(-2.6, drumY + 4.8, 0.65, 0, TAU);
    ctx.arc(2.6, drumY + 4.8, 0.65, 0, TAU);
    ctx.fill();

    // Iconic antique-gold U-arch rim, Victorian spandrel scrolls & whispered "Typewriter" script (media/desk.jpg!)
    const rimGrad = ctx.createLinearGradient(-27, drumY + 12, 27, drumY + 12);
    rimGrad.addColorStop(0, gold(0.68));
    rimGrad.addColorStop(0.45, gold(0.36));
    rimGrad.addColorStop(1, gold(0.12));
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = 0.85;
    ctx.beginPath(); ctx.ellipse(0, drumY, 27.0, 20.2, 0, 0.06, PI - 0.06); ctx.stroke();

    // Subtle symmetrical Victorian gold spandrel arcs framing the U-well
    ctx.strokeStyle = gold(0.46);
    ctx.lineWidth = 0.58;
    ctx.beginPath();
    ctx.moveTo(-36.5, -45.5); ctx.quadraticCurveTo(-31.5, -31.0, -14.5, -27.2);
    ctx.stroke();
    ctx.strokeStyle = gold(0.22);
    ctx.beginPath();
    ctx.moveTo(36.5, -45.5); ctx.quadraticCurveTo(31.5, -31.0, 14.5, -27.2);
    ctx.stroke();

    // Tiny antique-gold "Typewriter" nameplate script sitting right on the lower U-bridge above row 1!
    if (g > 0.10) {
      ctx.save();
      ctx.font = 'italic 500 3.3px "Cormorant Garamond", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = gold(0.62);
      ctx.fillText('Typewriter', 0, -25.8);
      ctx.restore();
    }

    // Sleek low front cast-iron lip & warm antique-gold pinstripe
    const frontBar = ctx.createLinearGradient(-46.8, -1.0, 46.8, -1.0);
    frontBar.addColorStop(0, `rgb(${rgbMix([16, 18, 28], [34, 24, 19], g)})`);
    frontBar.addColorStop(0.48, `rgb(${rgbMix([12, 14, 22], [18, 15, 15], g)})`);
    frontBar.addColorStop(1, '#080910');
    ctx.fillStyle = frontBar;
    ctx.fillRect(-46.8, -2.0, 93.6, 2.0);

    const fLine = ctx.createLinearGradient(-46, -1.5, 46, -1.5);
    fLine.addColorStop(0, gold(0.56));
    fLine.addColorStop(0.55, gold(0.22));
    fLine.addColorStop(1, 'rgba(80, 74, 96, 0.06)');
    ctx.strokeStyle = fLine;
    ctx.lineWidth = 0.65;
    ctx.beginPath(); ctx.moveTo(-46.2, -1.5); ctx.lineTo(46.2, -1.5); ctx.stroke();

    // All 47 resting ivory keys + resting matte-black spacebar (baked ONCE into steadyCache!)
    if (mode === 'static') {
      const spY = -4.3;
      ctx.fillStyle = `rgb(${rgbMix([12, 14, 22], [24, 19, 17], g)})`;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-28.5, spY, 57, 2.1, 0.9) : ctx.rect(-28.5, spY, 57, 2.1);
      ctx.fill();
      const spRim = ctx.createLinearGradient(-28, spY, 28, spY);
      spRim.addColorStop(0, gold(0.62));
      spRim.addColorStop(0.52, gold(0.28));
      spRim.addColorStop(1, 'rgba(70, 74, 96, 0.10)');
      ctx.strokeStyle = spRim;
      ctx.lineWidth = 0.65;
      ctx.beginPath(); ctx.moveTo(-27.8, spY + 0.3); ctx.lineTo(27.8, spY + 0.3); ctx.stroke();

      for (let r = 0; r < TW_KEY_ROWS.length; r++) {
        const row = TW_KEY_ROWS[r], step = (row.x1 - row.x0) / (row.count - 1);
        for (let c = 0; c < row.count; c++) {
          drawTypewriterKey(ctx, row.x0 + c * step, row.y, row.rx, row.ry, c / (row.count - 1), 0, g, keyLit);
        }
      }
      drawTypewriterKey(ctx, -38.8, -7.8, 2.38, 1.62, 0.0, 0, g, keyLit);
      drawTypewriterKey(ctx, 38.8, -7.8, 2.38, 1.62, 1.0, 0, g, keyLit);
    }
  }

  // ===== 3. DYNAMIC ACTIVE TYPEBAR GLINT + DEPRESSED KEYS / SPACEBAR =====
  if (mode === 'dynamic') {
    // Keep the tiny stationary chrome card-guide fork cleanly in front of the moving paper
    ctx.strokeStyle = steelL(0.80);
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(-2.5, -55.0); ctx.lineTo(-1.9, -62.2);
    ctx.moveTo(2.5, -55.0); ctx.lineTo(1.9, -62.2);
    ctx.stroke();

    if (ty.combGlow && g > 0.12) {
      const ribCount = 35;
      const idx = clamp(round(((20 - ty.combGlow.slot) / 18) * (ribCount - 1)), 0, ribCount - 1);
      const f = idx / (ribCount - 1), theta = lerp(PI * 0.05, PI * 0.95, f);
      const x1 = cos(theta) * 14.5, y1 = drumY + sin(theta) * 10.4;
      const x2 = cos(theta) * 25.4, y2 = drumY + sin(theta) * 18.6;
      ctx.strokeStyle = steelL(clamp(0.42 + ty.combGlow.strength * 0.46));
      ctx.lineWidth = 0.85;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (ty.combGlow.flash > 0.18) {
        ctx.strokeStyle = `rgba(246, 220, 168, ${(ty.combGlow.flash * g * 0.65).toFixed(3)})`;
        ctx.lineWidth = 0.68;
        ctx.beginPath();
        ctx.moveTo(x1 * 0.86, y1);
        ctx.lineTo(lerp(x1 * 0.86, 0, 0.78), lerp(y1, drumY - 1.2, 0.78));
        ctx.stroke();
      }
    }

    if (ty.spaceDip > 0.01) {
      ctx.fillStyle = '#05060b';
      ctx.fillRect(-29.2, -4.8, 58.4, 3.0);
      const spY = -4.2 + ty.spaceDip * 1.1;
      ctx.fillStyle = '#0d0e16';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-28.5, spY, 57, 1.9, 0.85) : ctx.rect(-28.5, spY, 57, 1.9);
      ctx.fill();
      ctx.strokeStyle = gold(lerp(0.48, 0.88, ty.spaceDip));
      ctx.lineWidth = 0.65;
      ctx.beginPath(); ctx.moveTo(-27.8, spY + 0.28); ctx.lineTo(27.8, spY + 0.28); ctx.stroke();
    }

    for (const pk of ty.pressedKeys) {
      const row = TW_KEY_ROWS[pk.row];
      if (!row) continue;
      const step = (row.x1 - row.x0) / (row.count - 1);
      const kx = row.x0 + pk.col * step;
      ctx.fillStyle = '#05060b';
      ctx.beginPath(); ctx.ellipse(kx, row.y + 0.22, row.rx + 0.45, row.ry + 0.50, 0, 0, TAU); ctx.fill();
      drawTypewriterKey(ctx, kx, row.y, row.rx, row.ry, pk.col / (row.count - 1), pk.dip, g, keyLit);
    }
    if (ty.shiftDip.left > 0.01) {
      ctx.fillStyle = '#05060b';
      ctx.beginPath(); ctx.ellipse(-38.8, -7.5, 3.0, 2.3, 0, 0, TAU); ctx.fill();
      drawTypewriterKey(ctx, -38.8, -7.8, 2.38, 1.62, 0.0, ty.shiftDip.left, g, keyLit);
    }
    if (ty.shiftDip.right > 0.01) {
      ctx.fillStyle = '#05060b';
      ctx.beginPath(); ctx.ellipse(38.8, -7.5, 3.0, 2.3, 0, 0, TAU); ctx.fill();
      drawTypewriterKey(ctx, 38.8, -7.8, 2.38, 1.62, 1.0, ty.shiftDip.right, g, keyLit);
    }
  } else if (mode === 'full') {
    if (ty.combGlow && g > 0.12) {
      const ribCount = 35;
      const idx = clamp(round(((20 - ty.combGlow.slot) / 18) * (ribCount - 1)), 0, ribCount - 1);
      const f = idx / (ribCount - 1), theta = lerp(PI * 0.05, PI * 0.95, f);
      const x1 = cos(theta) * 14.5, y1 = drumY + sin(theta) * 10.4;
      const x2 = cos(theta) * 25.4, y2 = drumY + sin(theta) * 18.6;
      ctx.strokeStyle = steelL(clamp(0.42 + ty.combGlow.strength * 0.46));
      ctx.lineWidth = 0.85;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (ty.combGlow.flash > 0.18) {
        ctx.strokeStyle = `rgba(246, 220, 168, ${(ty.combGlow.flash * g * 0.65).toFixed(3)})`;
        ctx.lineWidth = 0.68;
        ctx.beginPath();
        ctx.moveTo(x1 * 0.86, y1);
        ctx.lineTo(lerp(x1 * 0.86, 0, 0.78), lerp(y1, drumY - 1.2, 0.78));
        ctx.stroke();
      }
    }
    const spY = -4.2 + ty.spaceDip * 1.1;
    ctx.fillStyle = '#0d0e16';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-28.5, spY, 57, 1.9, 0.85) : ctx.rect(-28.5, spY, 57, 1.9);
    ctx.fill();
    const spRim = ctx.createLinearGradient(-28, spY, 28, spY);
    spRim.addColorStop(0, gold(lerp(0.48, 0.88, ty.spaceDip)));
    spRim.addColorStop(0.52, gold(0.22));
    spRim.addColorStop(1, 'rgba(70, 74, 96, 0.08)');
    ctx.strokeStyle = spRim;
    ctx.lineWidth = 0.58;
    ctx.beginPath(); ctx.moveTo(-27.8, spY + 0.28); ctx.lineTo(27.8, spY + 0.28); ctx.stroke();

    const dipMap = new Map();
    for (const pk of ty.pressedKeys) {
      const key = pk.row * 16 + pk.col;
      dipMap.set(key, max(dipMap.get(key) ?? 0, pk.dip));
    }
    for (let r = 0; r < TW_KEY_ROWS.length; r++) {
      const row = TW_KEY_ROWS[r], step = (row.x1 - row.x0) / (row.count - 1);
      for (let c = 0; c < row.count; c++) {
        drawTypewriterKey(ctx, row.x0 + c * step, row.y, row.rx, row.ry, c / (row.count - 1), dipMap.get(r * 16 + c) ?? 0, g, keyLit);
      }
    }
    drawTypewriterKey(ctx, -38.8, -7.8, 2.38, 1.62, 0.0, ty.shiftDip.left, g, keyLit);
    drawTypewriterKey(ctx, 38.8, -7.8, 2.38, 1.62, 1.0, ty.shiftDip.right, g, keyLit);
  }

  ctx.restore();
}

// ——— Subtle golden dust motes floating inside the warm lamp glow ———

const DUST_MOTES = Array.from({ length: 16 }, (_, i) => ({
  fracX: (i * 0.6180339 + 0.13) % 1,
  fracY: (i * 0.381966 + 0.27) % 1,
  halo: i % 5 === 1,
  radius: i % 5 === 1 ? 1.0 + (i % 3) * 0.15 : 0.42 + ((i * 3) % 4) * 0.11,
  speedY: 1.4 + ((i * 7) % 5) * 0.24,
  phase: i * 1.47,
  freq: 0.72 + ((i * 5) % 4) * 0.24,
}));

function drawDustMotes(ctx, lampX, lampBaseY, s, t, glow) {
  const g = clamp(glow);
  if (g <= 0.02) return;
  ctx.save();
  ctx.translate(lampX, lampBaseY);
  ctx.scale(s, s);
  const minX = -46, maxX = 128, minY = -74, spanY = 82;
  for (const m of DUST_MOTES) {
    const rawY = (m.fracY * spanY - t * m.speedY) % spanY;
    const y = minY + (rawY < 0 ? rawY + spanY : rawY);
    const x = lerp(minX, maxX, m.fracX) + sin(t * 0.55 + m.phase) * 2.5;
    const env = pow(clamp(1 - hypot((x - 28) / 108, (y + 32) / 48)), 1.4);
    if (env <= 0.02) continue;
    const alpha = g * env * (0.48 + 0.52 * sin(t * m.freq + m.phase)) * 0.42;
    if (alpha <= 0.015) continue;
    if (m.halo) {
      const h = ctx.createRadialGradient(x, y, 0.2, x, y, m.radius * 2.8);
      h.addColorStop(0, `rgba(255, 226, 166, ${alpha.toFixed(3)})`);
      h.addColorStop(0.45, `rgba(236, 174, 88, ${(alpha * 0.32).toFixed(3)})`);
      h.addColorStop(1, 'rgba(236, 161, 64, 0)');
      ctx.fillStyle = h;
      ctx.beginPath(); ctx.arc(x, y, m.radius * 2.8, 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255, 218, 148, ${alpha.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y, m.radius, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

// ——— Relay ignition & pull-chain choreography ———

function filamentIgnition(t, start, riseDur = 0.16, bloomAmt = 0.52) {
  if (t < start) return { glow: 0, bloom: 0 };
  const rise = easeOutCubic(seg(t, start, start + riseDur));
  const bloom = exp(-pow((t - (start + 0.045)) / 0.055, 2)) * bloomAmt;
  return { glow: clamp(rise + bloom * 0.26, 0, 1.12), bloom };
}

function relaySurgeLampCurve(t, start = CHOREO.lampRange[0], end = CHOREO.lampRange[1]) {
  if (t < start) return 0;
  const onset = smoothstep(seg(t, start, start + 0.024));
  const base = smoothstep(seg(t, start, end));
  const flash = exp(-pow((t - (start + 0.042)) / 0.025, 2)) * 0.36;
  const sag = exp(-pow((t - (start + 0.11)) / 0.032, 2)) * 0.14;
  return onset * clamp(base + flash - sag);
}

// ——— Synchronized typing caption rendered directly inside the worker canvas ———

function captionMetrics(L) {
  const narrow = L.w / max(1, L.h) <= 10 / 11;
  const fontSize = narrow ? clamp(L.w * 0.044, 17, 20) : clamp(L.w * 0.0185, 17, 21);
  const bottomPad = narrow ? max(68, L.h * 0.105) : max(46, L.h * 0.065);
  const baselineY = L.h - bottomPad - fontSize * 0.28;
  return { fontSize, baselineY, stripY: max(0, baselineY - fontSize * 1.9), stripH: min(L.h, fontSize * 3.1) };
}

function drawCaption(ctx, L, cs) {
  if (!cs?.visible || !cs.text || cs.opacity <= 0.01) return;
  const { fontSize, baselineY } = captionMetrics(L);
  const op = clamp(cs.opacity), maxW = max(120, L.w - 48);
  ctx.save();
  ctx.font = `italic 500 ${fontSize.toFixed(1)}px "Cormorant Garamond", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // Crisp zero-blur dual pass (avoids per-frame Retina shadowBlur scratch buffer allocations).
  ctx.fillStyle = `rgba(6, 8, 14, ${(0.78 * op).toFixed(3)})`;
  ctx.fillText(cs.text, L.cx, baselineY + 1.4, maxW);
  ctx.fillStyle = `rgba(244, 227, 195, ${(0.92 * op).toFixed(3)})`;
  ctx.fillText(cs.text, L.cx, baselineY, maxW);
  ctx.restore();
}

function blitRect(ctx, src, L, x0, y0, x1, y1) {
  const dpr = L.dpr;
  const px0 = clamp(floor(x0 * dpr), 0, L.w * dpr);
  const py0 = clamp(floor(y0 * dpr), 0, L.h * dpr);
  const px1 = clamp(Math.ceil(x1 * dpr), px0, round(L.w * dpr));
  const py1 = clamp(Math.ceil(y1 * dpr), py0, round(L.h * dpr));
  const pw = px1 - px0, ph = py1 - py0;
  if (pw <= 0 || ph <= 0) return;
  ctx.drawImage(src, px0, py0, pw, ph, px0 / dpr, py0 / dpr, pw / dpr, ph / dpr);
}

/** Pure draw of one frame: ctx already has the dpr transform, w and h are CSS pixels, t is seconds since start. */
export function drawLoader(ctx, w, h, t, { scene = {}, calm = false, dpr = ctx.getTransform?.()?.a || 1, plan = null, drawText = true, soft = false, partial = false } = {}) {
  const L = layout(w, h, dpr);
  const time = calm ? 1.85 : t;
  const maxHall = 0.78;
  const activePlan = plan ?? DEFAULT_PLAN;

  const domeVis = calm ? 1 : smoothstep(seg(time, ...CHOREO.domeRange));
  const chainU = seg(time, ...CHOREO.chainRange);
  const chainPull = calm ? 0 : (chainU > 0 && chainU < 1 ? pow(sin(chainU * PI), 0.78) : 0);
  const afterRelease = max(0, time - CHOREO.chainRange[1]);
  const chainSway = calm ? 0 : (afterRelease > 0 && afterRelease < 1.4 ? sin(afterRelease * 11) * exp(-afterRelease * 3.4) : 0);
  const lampGlow = calm ? 1 : relaySurgeLampCurve(time);
  const typing = typingState(time, Boolean(scene?.hasDraft), calm, activePlan);
  const caption = drawText ? captionState(activePlan, time, calm) : null;

  // Perspective desk & foreground object geometry (compact real Exedra study-desk proportions)
  const rearY = L.portrait ? h * 0.635 : h * 0.655;
  const frontY = L.portrait ? h * 0.775 : h * 0.810;
  const fasciaH = max(12, round(h * (L.portrait ? 0.020 : 0.022)));
  const objScale = L.portrait ? min(w / 268, h / 520) : min(w / 760, h / 460);
  const rearHalfW = (L.portrait ? w * 0.47 : min(w * 0.245, h * 0.375));
  const perspRatio = (frontY - L.horizon) / max(20, rearY - L.horizon);
  const frontHalfW = rearHalfW * perspRatio;
  const lampX = L.cx - (L.portrait ? 66 : 96) * objScale;
  const lampBaseY = lerp(rearY, frontY, 0.48);
  const twX = L.cx + (L.portrait ? 44 : 56) * objScale;
  const twBaseY = lerp(rearY, frontY, 0.70);
  const deskGeom = { rearY, frontY, rearHalfW, frontHalfW, fasciaH, lampX, lampBaseY, twX, twBaseY, objScale };

  const cache = getLayerCache(ctx, L, soft);
  const steadyPhase = calm || (time >= 1.18 && lampGlow >= 0.995 && domeVis >= 0.995);

  // Build the steady lit backdrop progressively (1 small slice per frame during t = 0.25..1.10 s)
  // so entering the steady typing phase at t = 1.18 s has ZERO 350 ms full-canvas bake hitch!
  const stepSteadyBake = () => {
    if (!cache || cache.steadyReady) return;
    const sc = cache.steady.getContext('2d', soft ? { willReadFrequently: true } : undefined);
    sc.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    if (cache.steadyStep === 0) {
      sc.drawImage(cache.darkBg, 0, 0, w, h);
      sc.drawImage(cache.arch, 0, 0, w, h);
    } else if (cache.steadyStep === 1) {
      const steadySpots = DISTANT_LAMP_Z.map(() => ({ gL: maxHall, bL: 0, gR: maxHall, bR: 0 }));
      drawLowerHall(sc, L, steadySpots, maxHall, 1);
    } else if (cache.steadyStep === 2) {
      drawForegroundDesk(sc, L, deskGeom, maxHall, 1, 0, 0);
    } else if (cache.steadyStep === 3) {
      drawTypewriter(sc, twX, twBaseY, objScale * 1.12, 1, { hallGlow: maxHall, typing, mode: 'static' });
      drawBankerLamp(sc, lampX, lampBaseY, objScale * 1.15, 1, { hallGlow: maxHall, chainPull: 0, chainSway: 0, withChain: false });
    } else if (cache.steadyStep === 4) {
      sc.drawImage(cache.overlay, 0, 0, w, h);
      cache.steadyReady = true;
    }
    cache.steadyStep++;
  };
  if (cache && !cache.steadyReady && !steadyPhase && time >= 0.24) stepSteadyBake();

  // Fast path during the steady touch-typing phase (t >= 1.18 s):
  // On subsequent frames restore ONLY the foreground motion rect + caption strip (~25% of pixels!).
  if (cache && steadyPhase) {
    while (!cache.steadyReady) stepSteadyBake();

    const lampS = objScale * 1.15, twS = objScale * 1.12;
    if (partial) {
      // Restore ONLY the moving foreground box (chain + dust motes + carriage/paper/keys) + bottom caption strip!
      const pad = 8;
      const fx0 = min(lampX - 54 * lampS, twX - 98 * twS) - pad;
      const fy0 = min(lampBaseY - 82 * lampS, twBaseY - 138 * twS) - pad;
      const fx1 = max(lampX + 136 * lampS, twX + 98 * twS) + pad;
      const fy1 = max(lampBaseY + 14 * lampS, twBaseY + 8 * twS) + pad;
      blitRect(ctx, cache.steady, L, fx0, fy0, fx1, fy1);
      if (drawText) {
        const cm = captionMetrics(L);
        blitRect(ctx, cache.steady, L, 0, cm.stripY, w, cm.stripY + cm.stripH);
      }
    } else {
      ctx.drawImage(cache.steady, 0, 0, w, h);
    }

    drawLampChain(ctx, lampX, lampBaseY, lampS, 1, { hallGlow: maxHall, chainPull: 0, chainSway });
    drawTypewriter(ctx, twX, twBaseY, twS, 1, { hallGlow: maxHall, typing, mode: 'dynamic' });
    if (!calm) drawDustMotes(ctx, lampX, lampBaseY, lampS, time, 1);
    if (caption) drawCaption(ctx, L, caption);
    return true;
  }

  const shimmer = calm ? 1 : 1 + microBreath(time, 1.1);

  // 1. Base nocturnal rag-paper lithographic ground (single opaque memcpy when cached)
  if (cache) {
    ctx.drawImage(cache.darkBg, 0, 0, w, h);
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, PALETTE.nightDeep);
    bg.addColorStop(0.46, PALETTE.hallAir);
    bg.addColorStop(1, PALETTE.nightPlum);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }

  // 2. Distant reading lamps ignition state (with subtle mains sag when hero clicks on)
  const sagHero = 1 - 0.08 * exp(-pow((time - (CHOREO.lampRange[0] + 0.05)) / 0.05, 2));
  let sumGlow = 0;
  const spots = [];
  for (let row = 0; row < DISTANT_LAMP_Z.length; row++) {
    const sL = CHOREO.startsL[row], sR = CHOREO.startsR[row];
    const igL = calm ? { glow: 1, bloom: 0 } : filamentIgnition(time, sL);
    const igR = calm ? { glow: 1, bloom: 0 } : filamentIgnition(time, sR);
    const gL = igL.glow * maxHall * (time >= sL ? sagHero : 1);
    const gR = igR.glow * maxHall * (time >= sR ? sagHero : 1);
    sumGlow += (gL + gR) * 0.5;
    spots.push({ gL, bL: igL.bloom, gR, bR: igR.bloom });
  }
  const avgHallGlow = sumGlow / DISTANT_LAMP_Z.length;

  // 3. Plane 4 & 3: Cached 3D architecture blitted with smooth domeVis reveal (clipped above desk rearY!)
  if (cache && domeVis > 0.004) {
    ctx.save();
    ctx.globalAlpha = domeVis;
    blitRect(ctx, cache.arch, L, 0, 0, w, rearY + 6);
    ctx.restore();
  } else if (!cache) {
    drawArchitecture(ctx, L, domeVis, avgHallGlow, lampGlow);
  }

  // 4. Plane 2: Lower reading-hall tables & receding emerald banker's lamps
  drawLowerHall(ctx, L, spots, avgHallGlow, shimmer);

  // 5. Plane 1: Perspective writer's desk
  drawForegroundDesk(ctx, L, deskGeom, avgHallGlow, lampGlow, chainPull, chainSway);

  // 6. Slender Victorian typewriter & straight moving cotton sheet
  drawTypewriter(ctx, twX, twBaseY, objScale * 1.12, lampGlow * shimmer, { hallGlow: avgHallGlow, typing, mode: 'full' });

  if (!calm) drawDustMotes(ctx, lampX, lampBaseY, objScale * 1.15, time, lampGlow * shimmer);

  // 7. Sleek bottle-emerald banker's lamp & delicate moving pull-chain
  drawBankerLamp(ctx, lampX, lampBaseY, objScale * 1.15, lampGlow * shimmer, {
    hallGlow: avgHallGlow,
    chainPull,
    chainSway,
  });

  // 8. Cached static mezzotint rag-paper grain + soft lithographic vignette (single blit!)
  if (cache) {
    ctx.drawImage(cache.overlay, 0, 0, w, h);
  } else {
    const grain = getMezzotintPattern(ctx);
    if (grain) {
      ctx.save();
      ctx.fillStyle = grain;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    const vig = ctx.createRadialGradient(L.cx, h * 0.48, min(w, h) * 0.36, L.cx, h * 0.50, hypot(w, h) * 0.62);
    vig.addColorStop(0, 'rgba(8, 10, 18, 0)');
    vig.addColorStop(0.75, 'rgba(8, 10, 18, 0.22)');
    vig.addColorStop(1, 'rgba(6, 7, 14, 0.56)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
  }
  if (caption) drawCaption(ctx, L, caption);
  return false;
}

// ——— Runtime loop (OffscreenCanvas worker or main thread) ———

async function loadWorkerCaptionFonts(phrases) {
  if (typeof WorkerGlobalScope === 'undefined' || !self.fonts) return false;
  try {
    const cssUrl = new URL('../assets/fonts/fonts.css', import.meta.url);
    const css = await (await fetch(cssUrl)).text();
    for (const [, face] of css.matchAll(/@font-face\s*{([^}]*)}/g)) {
      const family = face.match(/font-family:\s*['"]?([^;'"]+)/)?.[1];
      const src = face.match(/url\(([^)]+)\)/)?.[1];
      const isCaption = family === 'Cormorant Garamond' && /font-style:\s*italic/.test(face);
      const isMono = family === 'PT Mono';
      if ((!isCaption && !isMono) || !src) continue;
      const range = face.match(/unicode-range:\s*([^;]+)/)?.[1];
      const adjust = face.match(/size-adjust:\s*([^;]+)/)?.[1];
      self.fonts.add(new FontFace(family, `url(${new URL(src, cssUrl)})`, {
        style: isCaption ? 'italic' : 'normal',
        weight: isCaption ? '500' : '400',
        ...(range ? { unicodeRange: range } : {}),
        ...(adjust ? { sizeAdjust: adjust } : {}),
      }));
    }
    const sample = Array.isArray(phrases) ? phrases.join('') : 'АаAa';
    await Promise.all([
      self.fonts.load('italic 500 20px "Cormorant Garamond"', sample),
      self.fonts.load('400 12px "PT Mono"', sample),
    ]);
    return true;
  } catch {
    return false;
  }
}

function runLoop(canvas, { start, scene, calm, phrases, lang }, painted = () => {}) {
  // Software-backed 2D inside the dedicated worker completely decouples loader animation
  // from Chromium's GPU thread while WebGL compiles shaders & uploads textures.
  // Capping soft-worker backing DPR to 1.5 keeps crisp Retina clarity while halving pixel bandwidth.
  const soft = typeof WorkerGlobalScope !== 'undefined';
  const ctx = canvas.getContext('2d', soft ? { alpha: false, willReadFrequently: true } : { alpha: false }) ?? canvas.getContext('2d');
  const raf = globalThis.requestAnimationFrame;
  const next = raf ? f => raf(f) : f => setTimeout(f, 16);
  const cancel = raf ? globalThis.cancelAnimationFrame : clearTimeout;
  if (!ctx) throw new Error('no 2d context');
  const plan = buildTypingPlan(phrases, lang);
  const clock = () => (performance.timeOrigin + performance.now() - start) / 1000;
  let w = 0, h = 0, dpr = 1, id = 0, stopped = false, drawn = 0, first = true, steadyPainted = false;

  if (soft) {
    loadWorkerCaptionFonts(phrases).then(ok => {
      if (ok && !stopped && w > 0) steadyPainted = false;
    });
  }

  const paint = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const inSteady = drawLoader(ctx, w, h, calm ? 1.85 : clock(), {
      scene, calm, dpr, plan, drawText: true, soft, partial: steadyPainted,
    });
    steadyPainted = Boolean(inSteady);
    if (first) { first = false; painted(); }
  };
  const frame = (now = performance.now()) => {
    if (stopped) return;
    const minGap = w < 700 ? 26 : (raf ? 0 : 16);
    if (minGap === 0 || now - drawn >= minGap) { drawn = now; paint(); }
    id = next(frame);
  };
  return {
    size(cssW, cssH, ratio) {
      const r = soft ? min(ratio, 1.5) : ratio;
      if (stopped || (cssW === w && cssH === h && r === dpr)) return;
      w = cssW; h = cssH; dpr = r;
      steadyPainted = false;
      canvas.width = round(w * dpr);
      canvas.height = round(h * dpr);
      paint();
      if (!id && !calm) id = next(frame);
    },
    stop() { stopped = true; cancel(id); layerCache = null; canvas.width = canvas.height = 0; },
  };
}

let settle, stop = () => {}, tell = () => {}, leave = null;
const settledPromise = new Promise(resolve => { settle = resolve; });

export const settled = () => settledPromise;
export function loaderStage(stage, progress) { if (Number.isFinite(progress)) tell({ stage, progress }); }
export function stopLoader() { const halt = stop; stop = tell = () => {}; halt(); settle(); }
export let finishLoader = async () => { stopLoader(); };
export let recoverLoader = () => {};

function pickFreshSeed(poolLen) {
  let seed = floor(Math.random() * poolLen);
  try {
    const key = 'exedra-loader-seed';
    const prev = Number(sessionStorage.getItem(key));
    if (Number.isFinite(prev) && poolLen > 1 && seed === prev) seed = (seed + 1 + floor(Math.random() * (poolLen - 1))) % poolLen;
    sessionStorage.setItem(key, String(seed));
  } catch { /* storage closed */ }
  return seed;
}

function begin(host) {
  const read = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const scene = sceneFrom(location.search, read('reading-room-v1'));
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const languages = [read('exedra.lang'), ...(navigator.languages?.length ? navigator.languages : [navigator.language]).map(l => String(l).toLowerCase().split('-')[0])];
  const lang = languages.find(l => Object.hasOwn(LOADER_TEXT, l ?? '')) ?? 'en';
  const pool = LOADER_PHRASES[lang] ?? LOADER_PHRASES.en;
  const phrases = whispers(scene, lang, pickFreshSeed(pool.length));
  const plan = buildTypingPlan(phrases, lang);
  const start = performance.timeOrigin + performance.now();
  const timers = new Set();
  const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); };
  const measure = () => [max(1, round(host.clientWidth)), max(1, round(host.clientHeight)), min(devicePixelRatio || 1, 2)];

  host.lang = lang;
  const whisper = host.querySelector('.whisper') ?? host.appendChild(Object.assign(document.createElement('p'), { className: 'whisper' }));
  // Keep accessible phrase status for screen readers without running a 60 fps main-thread DOM loop
  // (the visible synchronized typing caption is rendered atomically inside the worker canvas!).
  whisper.textContent = phrases[0] ?? '';

  later(settle, dwell(scene) * 1000);

  let canvas = null;
  const place = () => {
    canvas?.remove();
    canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);
    return canvas;
  };
  const setup = { start, scene, calm, phrases, lang };
  let halt = () => {};
  const onPage = () => {
    try {
      const run = runLoop(place(), setup);
      host.classList.add('canvas-caption');
      tell = d => { if (d.size) run.size(...d.size); };
      halt = () => run.stop();
      tell({ size: measure() });
    } catch (e) { console.warn(e); host.classList.remove('canvas-caption'); whisper.classList.add('on'); tell = () => {}; halt = () => {}; }
  };
  try {
    const worker = new Worker(import.meta.url, { type: 'module' });
    const off = place().transferControlToOffscreen();
    host.classList.add('canvas-caption');
    worker.postMessage({ canvas: off, setup, size: measure() }, [off]);
    tell = d => { if (d.size) worker.postMessage(d); };
    halt = () => worker.postMessage({ stop: true });
    worker.onerror = e => { e.preventDefault?.(); worker.onerror = null; worker.terminate(); if (stop === finished) onPage(); };
  } catch { onPage(); }

  const onResize = () => tell({ size: measure() });
  addEventListener('resize', onResize);

  let gone = () => {};
  finishLoader = () => leave ??= new Promise(done => {
    gone = done;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    settle();
    const go = () => {
      const dur = calm ? 0.24 : 0.56;
      host.style.transition = `opacity ${dur}s cubic-bezier(.22,.61,.36,1)`;
      host.style.opacity = '0';
      later(stopLoader, round((dur + 0.06) * 1000));
    };
    let begun = false;
    const once = () => { if (!begun) { begun = true; go(); } };
    later(once, 400);
    requestAnimationFrame(() => requestAnimationFrame(once));
  });

  const recover = recoverLoader = () => {
    if (window.__rr || !host.isConnected) return;
    const key = 'reading-room-reload';
    try {
      if (Date.now() - Number(sessionStorage.getItem(key) || 0) > 30000) {
        sessionStorage.setItem(key, String(Date.now()));
        const files = performance.getEntriesByType('resource').map(e => e.name).filter(u => u.startsWith(location.origin + '/') && /\.(js|css)(\?|$)/.test(u));
        Promise.allSettled([location.href, ...files].map(u => fetch(u, { cache: 'reload' }))).then(() => location.reload());
        return;
      }
    } catch { /* storage closed */ }
    stopLoader();
    host.textContent = LOADER_TEXT[lang].fail;
  };
  addEventListener('error', recover);

  function finished() {
    for (const id of timers) clearTimeout(id);
    timers.clear();
    removeEventListener('resize', onResize);
    removeEventListener('error', recover);
    halt();
    halt = () => {};
    if (leave) { host.remove(); gone(); }
  }
  stop = finished;
}

if (typeof document !== 'undefined') {
  const host = document.getElementById('loading');
  if (host) begin(host); else settle();
} else if (typeof WorkerGlobalScope !== 'undefined') {
  let run = null;
  self.onmessage = ({ data }) => {
    if (data.canvas) run = runLoop(data.canvas, data.setup);
    if (data.size) run?.size(...data.size);
    if (data.stop) { run?.stop(); self.close(); }
  };
}
