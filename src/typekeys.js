// Общие клавиши и записи для машинки в зале и за отдельным столом.
import { audioContext, fetchSound } from './sound.js';

// ——— Звук: нарезка настоящих записей ———
const STRIKES = [0.098, 0.236, 0.605, 0.754, 1.014, 1.189, 1.313, 1.451, 1.598, 1.874, 1.998, 2.305, 2.468, 3.279, 3.528, 3.768, 3.951, 4.161, 4.324, 4.462, 4.783, 5.095, 5.476, 5.639, 6.086, 6.228, 6.386, 6.707];
export const sound = (() => {
  let ctx, master, buf = {}, on = true, loading;
  const load = base => {
    if (loading) return loading;
    ctx = audioContext();
    if (!ctx) return;
    master = ctx.createGain(); master.gain.value = .9; master.connect(ctx.destination);
    loading = Promise.all(['strikes', 'return', 'bell'].map(n => fetchSound(ctx, `${base}tw-${n}.wav`).then(b => { buf[n] = b; }, e => console.warn(e))));
    return loading;
  };
  const play = (b, offset, dur, { rate = 1, gain = 1 } = {}) => {
    if (!on || !ctx || !b) return;
    if (ctx.state === 'suspended') ctx.resume();
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gain;
    s.connect(g).connect(master); s.start(0, offset, dur);
  };
  let last = -1;
  const pick = () => { let i; do { i = Math.floor(Math.random() * STRIKES.length); } while (i === last); last = i; return STRIKES[i]; };
  return {
    load,
    get on() { return on; }, set on(v) { on = v; },
    // Разбудить звук в ответ на нажатие — иначе мобильный Safari его не включит.
    wake() { if (ctx?.state === 'suspended') ctx.resume(); },
    strike() { play(buf.strikes, pick(), .12, { rate: .96 + Math.random() * .08, gain: .85 + Math.random() * .3 }); },
    space() { play(buf.strikes, pick(), .12, { rate: .8, gain: .55 }); },
    back() { play(buf.strikes, pick(), .1, { rate: .9, gain: .4 }); },
    ret() { play(buf.return, 0, 1.5, { gain: 1.05 }); },
    bell() { play(buf.bell, 0, 1.05, { gain: 1.1 }); },
    paper() { if (!on || !buf.strikes) return; for (let i = 0; i < 4; i++) setTimeout(() => play(buf.strikes, pick(), .06, { rate: .5, gain: .25 }), i * 70); },
  };
})();

// Физические клавиши по рядам (от дальнего к ближнему), слева направо.
const ROWS = [
  ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
  ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
  ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'],
  ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'],
];

// Что печатает клавиша при нажатии на модели: по-русски (ЙЦУКЕН) или по-английски — как печатали последним.
const LAYOUTS = {
  ru: { KeyQ: 'й', KeyW: 'ц', KeyE: 'у', KeyR: 'к', KeyT: 'е', KeyY: 'н', KeyU: 'г', KeyI: 'ш', KeyO: 'щ', KeyP: 'з', BracketLeft: 'х', BracketRight: 'ъ', KeyA: 'ф', KeyS: 'ы', KeyD: 'в', KeyF: 'а', KeyG: 'п', KeyH: 'р', KeyJ: 'о', KeyK: 'л', KeyL: 'д', Semicolon: 'ж', Quote: 'э', KeyZ: 'я', KeyX: 'ч', KeyC: 'с', KeyV: 'м', KeyB: 'и', KeyN: 'т', KeyM: 'ь', Comma: 'б', Period: 'ю', Slash: '.' },
  en: { KeyQ: 'q', KeyW: 'w', KeyE: 'e', KeyR: 'r', KeyT: 't', KeyY: 'y', KeyU: 'u', KeyI: 'i', KeyO: 'o', KeyP: 'p', BracketLeft: '[', BracketRight: ']', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyF: 'f', KeyG: 'g', KeyH: 'h', KeyJ: 'j', KeyK: 'k', KeyL: 'l', Semicolon: ';', Quote: "'", KeyZ: 'z', KeyX: 'x', KeyC: 'c', KeyV: 'v', KeyB: 'b', KeyN: 'n', KeyM: 'm', Comma: ',', Period: '.', Slash: '/' },
};
for (const L of Object.values(LAYOUTS)) { for (let d = 0; d <= 9; d++) L['Digit' + d] = String(d); L.Minus = '-'; L.Equal = '='; }
// С Shift — знаки, как на обычной клавиатуре. Буквы просто становятся заглавными; ъ — Shift + ь (своей клавиши на модели нет).
const SHIFTED = {
  ru: { Digit1: '!', Digit2: '"', Digit3: '№', Digit4: ';', Digit5: '%', Digit6: ':', Digit7: '?', Digit8: '*', Digit9: '(', Digit0: ')', Minus: '—', Equal: '+', Slash: ',', KeyM: 'ъ' },
  en: { Digit1: '!', Digit2: '@', Digit3: '#', Digit4: '$', Digit5: '%', Digit6: '^', Digit7: '&', Digit8: '*', Digit9: '(', Digit0: ')', Minus: '_', Equal: '+', BracketLeft: '{', BracketRight: '}', Semicolon: ':', Quote: '"', Comma: '<', Period: '>', Slash: '?' },
};

export { ROWS, LAYOUTS, SHIFTED };
