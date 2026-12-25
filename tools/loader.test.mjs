import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const {
  LOADER_PHRASES,
  LOADER_TEXT,
  VAULT_EDGE,
  VAULT_RISE,
  VAULT_SPAN,
  approach,
  buildTypingPlan,
  captionState,
  charToKey,
  drawLoader,
  dwell,
  layout,
  raise,
  sceneFrom,
  stopLoader,
  typingState,
  whispers,
} = await import('../src/loader.js');

function mockCanvas() {
  const ops = [];
  const grad = () => ({ addColorStop() {} });
  const check = v => { if (typeof v === 'number') assert.ok(Number.isFinite(v), `non-finite coordinate ${v}`); };
  const ctx = new Proxy({
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, globalCompositeOperation: 'source-over',
    lineCap: 'butt', lineJoin: 'miter',
    createLinearGradient(...a) { a.forEach(check); return grad(); },
    createRadialGradient(...a) { a.forEach(check); return grad(); },
    setTransform(...a) { a.forEach(check); },
  }, {
    get(t, k) {
      if (k in t) return t[k];
      return (...a) => { a.forEach(check); ops.push(k); };
    },
  });
  return { width: 0, height: 0, getContext: () => ctx, ops };
}

test('loader vault dome constants match the 3D barrel vault in src/loggia.js exactly', () => {
  const loggiaSrc = readFileSync(new URL('../src/loggia.js', import.meta.url), 'utf8');
  const riseMatch = loggiaSrc.match(/export const RISE\s*=\s*([0-9.]+)\s*,\s*SPAN\s*=\s*([0-9.]+)/);
  const edgeMatch = loggiaSrc.match(/export const EDGE\s*=\s*([0-9.]+)/);
  assert.ok(riseMatch && edgeMatch, 'loggia.js exports RISE, SPAN, EDGE');
  assert.equal(VAULT_RISE, Number(riseMatch[1]));
  assert.equal(VAULT_SPAN, Number(riseMatch[2]));
  assert.equal(VAULT_EDGE, Number(edgeMatch[1]));
});

test('sceneFrom detects draft, open book and returning visitor safely without leaking content', () => {
  const fresh = sceneFrom('', null);
  assert.equal(fresh.hasDraft, false);
  assert.equal(fresh.hasOpenBook, false);
  assert.equal(fresh.returning, false);
  assert.equal(dwell(fresh), 2.05);

  const saved = JSON.stringify({
    v: 2,
    draft: { lines: ['Secret manuscript text'] },
    books: [{ pose: 'open', drawer: null, title: 'Private PDF' }],
  });
  const back = sceneFrom('', saved);
  assert.equal(back.hasDraft, true);
  assert.equal(back.hasOpenBook, true);
  assert.equal(back.returning, true);
  assert.equal(dwell(back), 1.65);
  assert.ok(!JSON.stringify(back).includes('Secret') && !JSON.stringify(back).includes('Private'));

  const suppressed = sceneFrom('?book=0', saved);
  assert.equal(suppressed.hasOpenBook, false);
  assert.doesNotThrow(() => sceneFrom('?bad=1', '{corrupt json'));
});

test('charToKey maps Russian ЙЦУКЕН and English QWERTY to the exact physical 4-row keys', () => {
  // Verify against physical layout of src/typekeys.js
  assert.deepEqual(charToKey('й', 'ru'), { space: false, row: 1, col: 0, shift: 0, slot: 2, hand: -1 });
  assert.deepEqual(charToKey('п', 'ru'), { space: false, row: 2, col: 4, shift: 0, slot: 9, hand: -1 });
  assert.deepEqual(charToKey('о', 'ru'), { space: false, row: 2, col: 6, shift: 0, slot: 13, hand: 1 });
  assert.deepEqual(charToKey('я', 'ru'), { space: false, row: 3, col: 0, shift: 0, slot: 2, hand: -1 });
  assert.equal(charToKey(' ', 'ru').space, true);
  // Capitals depress the opposite-hand shift key (authentic touch-typing)
  const capQ = charToKey('Q', 'en');
  assert.equal(capQ.row, 1);
  assert.equal(capQ.col, 0);
  assert.equal(capQ.shift, 1); // right shift for left-hand Q
  const capP = charToKey('P', 'en');
  assert.equal(capP.row, 1);
  assert.equal(capP.col, 9);
  assert.equal(capP.shift, -1); // left shift for right-hand P
});

test('touch-typing caption and physical keys stay synchronized and silent before lamp ignition', () => {
  const phrase = 'подготавливаем свежую бумагу…';
  const plan = buildTypingPlan([phrase, 'расставляем тома по корешкам…'], 'ru');

  // Text MUST NOT appear before the banker's lamp lights up!
  for (const t of [0, 0.35, 0.75, 0.90]) {
    const c = captionState(plan, t, false);
    assert.equal(c.text, '');
    assert.equal(c.visible, false);
    const ty = typingState(t, false, false, plan);
    assert.equal(ty.pressedKeys.length, 0);
    assert.equal(ty.carriageX, 24.0);
  }

  // At each keystroke impact time, the exact letter's physical key is depressed and the caption reveals up to that letter.
  const ev0 = plan.items[0].events[0]; // 'п' -> row 2, col 4
  const c0 = captionState(plan, ev0.tHit + 0.001, false);
  assert.equal(c0.text, 'п');
  assert.equal(c0.visible, true);
  const ty0 = typingState(ev0.tHit + 0.001, false, false, plan);
  assert.ok(ty0.pressedKeys.some(k => k.row === 2 && k.col === 4 && k.dip > 0.7), 'exact key for п should depress');

  // Verify fast human touch-typing pace (~60-90 WPM) and leftward carriage advance mid-phrase
  const dur = plan.items[0].doneAt - plan.items[0].startAt;
  const charsPerSec = phrase.length / dur;
  assert.ok(charsPerSec >= 10 && charsPerSec <= 20, `expected brisk touch-typing speed, got ${charsPerSec.toFixed(1)} chars/s`);

  const midEv = plan.items[0].events[14]; // space in phrase
  assert.equal(midEv.space, true);
  const tySpace = typingState(midEv.tHit + 0.002, false, false, plan);
  assert.ok(tySpace.spaceDip > 0.7, 'spacebar should dip on space character');
  assert.ok(tySpace.carriageX < 24.0 - 16, `carriage should move left: ${tySpace.carriageX}`);

  // After carriage return, phrase 2 begins cleanly back near home margin
  const p2Start = plan.items[1].events[2].tHit + 0.002;
  const c2 = captionState(plan, p2Start, false);
  assert.equal(c2.text, 'рас');
  const ty2 = typingState(p2Start, false, false, plan);
  assert.ok(ty2.carriageX > 14, `carriage returned right for phrase 2: ${ty2.carriageX}`);

  // Draft visitor starts with 2 quiet pre-existing lines already on paper
  const draftIdle = typingState(0.4, true, false, plan);
  assert.equal(draftIdle.lines.length, 2);
  assert.equal(draftIdle.paperRoll, 2);

  // Across multiple full typing cycles (t = 1..30 s), paper ALWAYS keeps contiguous visible lines
  // anchored to the top of the sheet (never a blank gap on cycle wrap).
  for (const hasDraft of [false, true]) {
    for (const t of [1.2, 2.8, 6.0, 12.0, 18.0, 26.0]) {
      const st = typingState(t, hasDraft, false, plan);
      assert.ok(st.lines.length >= 1, `hasDraft=${hasDraft} t=${t}: must have visible lines`);
      assert.ok(st.activeAbsLine - st.lines[0].absLine <= 5, `hasDraft=${hasDraft} t=${t}: top line stays anchored within 5 lines of active`);
      for (let i = 1; i < st.lines.length; i++) {
        assert.equal(st.lines[i].absLine - st.lines[i - 1].absLine, 1, `contiguous lines at t=${t}`);
      }
    }
  }

  // Calm (reduced motion) mode shows full caption immediately with zero animated keys
  const calmCap = captionState(plan, 0.1, true);
  assert.equal(calmCap.text, phrase);
  assert.equal(calmCap.visible, true);
  const calmTy = typingState(1.1, false, true, plan);
  assert.equal(calmTy.pressedKeys.length, 0);
});

test('progress interpolation is monotonic, finite and snaps cleanly at completion', () => {
  let target = 0, shown = 0;
  target = raise(target, 0.25);
  target = raise(target, 0.10);
  target = raise(target, NaN);
  assert.equal(target, 0.25);
  for (let i = 0; i < 60; i++) shown = approach(shown, target, 1 / 60);
  assert.ok(shown > 0.23 && shown <= 0.25);
  target = raise(target, 1.5);
  assert.equal(target, 1);
  for (let i = 0; i < 180; i++) shown = approach(shown, target, 1 / 60);
  assert.equal(shown, 1);
});

test('all nine languages provide rich phrase pools, context whispers and recovery messages', () => {
  const langs = ['en', 'es', 'de', 'fr', 'pt', 'ja', 'zh', 'el', 'ru'];
  assert.deepEqual(Object.keys(LOADER_TEXT).sort(), langs.slice().sort());
  assert.deepEqual(Object.keys(LOADER_PHRASES).sort(), langs.slice().sort());
  assert.ok(LOADER_PHRASES.ru.length >= 30, `expected >=30 RU variants, got ${LOADER_PHRASES.ru.length}`);
  assert.ok(LOADER_PHRASES.en.length >= 30, `expected >=30 EN variants, got ${LOADER_PHRASES.en.length}`);
  assert.equal(new Set(LOADER_PHRASES.ru).size, LOADER_PHRASES.ru.length, 'RU phrases must be unique');
  assert.equal(new Set(LOADER_PHRASES.en).size, LOADER_PHRASES.en.length, 'EN phrases must be unique');
  for (const code of langs) {
    const t = LOADER_TEXT[code];
    for (const k of ['first', 'draft', 'book', 'slow1', 'slow2', 'fail']) {
      assert.equal(typeof t[k], 'string', `${code}.${k}`);
      assert.ok(t[k].trim().length > 4, `${code}.${k}`);
    }
    assert.equal(whispers({ hasDraft: false, hasOpenBook: false }, code, 0)[0], t.first);
    assert.equal(whispers({ hasDraft: true, hasOpenBook: false }, code, 0)[0], t.draft);
    assert.equal(whispers({ hasDraft: false, hasOpenBook: true }, code, 0)[0], t.book);
  }
});

test('drawLoader renders cleanly across desktop, Retina, ultrawide, mobile, choreography phases and typing', () => {
  const viewports = [[1440, 900, 1], [1440, 900, 2], [2560, 1080, 1], [390, 844, 2]];
  const times = [0.05, 0.25, 0.55, 0.80, 0.92, 1.05, 1.65, 2.8, 4.2];
  const plan = buildTypingPlan(whispers({}, 'ru', 0), 'ru');
  for (const [w, h, dpr] of viewports) {
    const L = layout(w, h, dpr);
    assert.ok(L.scale > 0.3 && L.cx === w * 0.5, `layout ${w}x${h}`);
    const c = mockCanvas(), ctx = c.getContext();
    for (const t of times) {
      drawLoader(ctx, w, h, t, { scene: { hasDraft: false }, calm: false, dpr, plan });
      drawLoader(ctx, w, h, t, { scene: { hasDraft: true }, calm: false, dpr, plan });
    }
    drawLoader(ctx, w, h, 0.2, { scene: { hasDraft: false }, calm: true, dpr, plan });
    assert.ok(c.ops.length > 100);
  }
  stopLoader();
  stopLoader();
});
