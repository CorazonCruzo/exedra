import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESK_KEY, DeskStorage, deskText, splitDraft } from '../src/desk-storage.js';
import { WalkKeys, arrowKey, isSpace, pasteCharacters } from '../src/keyboard.js';
import { FramePacer, frameBudget } from '../src/quality.js';

const original = { v: 2, draft: { lines: ['Привет', 'мир'] }, sheets: [{ lines: ['old'] }] };
function memory(raw = JSON.stringify(original)) {
  return {
    raw,
    getItem(key) { assert.equal(key, 'reading-room-v1'); return this.raw; },
    setItem(key, value) { assert.equal(key, DESK_KEY); this.raw = value; }
  };
}

test('read earlier desks without changing them or the key', () => {
  for (const v of [undefined, 1, 2]) {
    const raw = JSON.stringify({ ...original, v });
    const db = memory(raw);
    const desk = new DeskStorage(db);
    assert.equal(desk.error, null);
    assert.equal(db.raw, raw);
    assert.equal(deskText(desk.state), 'old\n\n\f\n\nПривет\nмир');
  }
});

test('corrupted or newer desk cannot be replaced by an empty room', () => {
  for (const raw of ['{', 'null', '{"v":3}', '{"sheets":[{}]}', '{"draft":{"lines":[1]}}',
    '{"draft":{"lines":["text"],"fmt":[7]}}']) {
    const db = memory(raw);
    const desk = new DeskStorage(db);
    assert.equal(desk.error, 'read');
    assert.equal(desk.write({}), false);
    assert.equal(db.raw, raw);
  }
  const db = memory();
  db.getItem = () => { throw Error('denied'); };
  assert.equal(new DeskStorage(db).write({}), false);
  assert.deepEqual(JSON.parse(db.raw), original);
});

test('stale tab cannot clobber later work or resurrect a cleared desk', () => {
  const db = memory();
  const first = new DeskStorage(db), second = new DeskStorage(db);
  assert.ok(first.write({ draft: { lines: ['new'] } }));
  assert.equal(second.write(original), false);
  assert.equal(second.error, 'conflict');
  assert.equal(JSON.parse(db.raw).draft.lines[0], 'new');
  db.raw = null;
  assert.equal(first.write(original), false);
  assert.equal(db.raw, null);
});

test('quota failure preserves old data and allows retry', () => {
  const db = memory();
  const desk = new DeskStorage(db);
  const put = db.setItem;
  db.setItem = () => { throw Error('quota'); };
  assert.equal(desk.write({ v: 2 }), false);
  assert.equal(desk.error, 'write');
  assert.deepEqual(JSON.parse(db.raw), original);
  db.setItem = put;
  assert.ok(desk.write({ v: 2 }));
  assert.equal(desk.error, null);
});

test('recover old page turns with their formatting and trailing word', () => {
  const draft = { lines: ['one', 'two', 'three'], fmt: ['i', 's', 'b'], seed: 3 };
  assert.equal(splitDraft(draft, 3).draft, draft);
  const result = splitDraft(draft, 2);
  assert.deepEqual(result.sheets[0], { lines: ['one', 'two'], fmt: ['i', 's'], seed: 3 });
  assert.deepEqual(result.draft, { lines: ['three'], fmt: ['b'], seed: 3 });
  assert.equal(draft.lines.length, 3);
});

test('space works with missing key or code and respects shortcuts and IME', () => {
  for (const e of [{ key: ' ' }, { key: 'Spacebar' }, { key: 'Unidentified', code: 'Space' }, { keyCode: 32 }])
    assert.ok(isSpace(e));
  for (const e of [{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }, { keyCode: 229 }, { key: 'Process' }])
    assert.equal(isSpace({ code: 'Space', ...e }), false);
});

test('walk with logical, physical or legacy keys, including short taps', () => {
  assert.equal(arrowKey({ key: 'Up' }), 'ArrowUp');
  assert.equal(arrowKey({ key: 'ArrowDown', code: 'Numpad2' }), 'ArrowDown');
  assert.equal(arrowKey({ code: 'ArrowUp' }), 'ArrowUp');
  assert.equal(arrowKey({ keyCode: 40 }), 'ArrowDown');
  assert.equal(arrowKey({ key: '2', keyCode: 40 }), undefined);
  const keys = new WalkKeys();
  keys.press('ArrowUp');
  keys.release('ArrowUp');
  assert.ok(keys.has('ArrowUp'));
  keys.consumed();
  assert.equal(keys.size, 0);
  keys.press('ArrowDown');
  keys.consumed();
  keys.press('ArrowDown');
  keys.release('ArrowDown');
  assert.equal(keys.size, 0);
  keys.press('ArrowUp');
  keys.clear();
  assert.equal(keys.size, 0);
});

test('live desktop turns follow refresh, keeping limits for cached turns and writing', () => {
  for (const mode of ['auto', 'fine']) {
    const p = new FramePacer();
    const active = frameBudget(mode, false, false, true, 0);
    for (let i = 0; i < 144; i++) assert.ok(p.due(i * 1000 / 144, active));
    assert.ok(p.due(1000, 30));
    assert.equal(p.due(1010, 30), false);
  }
  assert.equal(frameBudget('auto', false, false, true, 1), 60);
  assert.equal(frameBudget('eco', false, false, true, 0), 30);
  assert.equal(frameBudget('auto', true, false, false, 0), 60);
  assert.equal(frameBudget('auto', true, false, false, 1), 30);
});

test('frame limits are independent of refresh rate, without catch-up after idle', () => {
  assert.equal(frameBudget('auto', true, false), 60);
  assert.equal(frameBudget('auto', true, true), 30);
  assert.equal(frameBudget('auto', false, true), 30);
  assert.equal(frameBudget('auto', false, false), 60);
  assert.equal(frameBudget('eco', false, false), 24);
  for (const hz of [60, 75, 90, 120, 144]) {
    const p = new FramePacer();
    let count = 0;
    for (let i = 0; i < hz; i++) if (p.due(i * 1000 / hz, 30)) count++;
    assert.equal(count, 30);
    assert.ok(p.due(12345, 30));
    assert.equal(p.due(12350, 30), false);
  }
});

test('paste preserves supplementary characters, combining marks and line boundaries', () => {
  assert.deepEqual(pasteCharacters('Я 𐍈🎶\r\n𝄞\te\u0301\r猫\n'), [...'Я 𐍈🎶\n𝄞    e\u0301\n猫']);
  assert.deepEqual(pasteCharacters('x\0\x7f\ud800A\udfff'), ['x', 'A']);
});
