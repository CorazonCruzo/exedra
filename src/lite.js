// Стол без WebGL. Печатаем на холсте, системное поле ведёт ввод с IME,
// выделение, отмену и вставку. Его можно раскрыть для правки текста.
import { applyDom, lang, t } from './i18n.js';
import { sound, ROWS, LAYOUTS, SHIFTED } from './typekeys.js';
import { download } from './pdf.js';
import { press, printLetter } from './letter.js?v=2';

const $ = id => document.getElementById(id);
const DRAFT = 'exedra.typewriter.text';

export function openTypewriter({ phone, unavailable, forced }) {
  document.body.replaceChildren(document.querySelector('body > svg'), $('liteDesk').content);
  applyDom();
  const editor = $('letter'), status = $('writerStatus'), link = $('fullLink');
  const url = new URL(location.href); url.searchParams.set('mode', 'full');
  link.href = url.href;
  // When the automatic check fails, still offer the explicit 3D link once.
  link.hidden = forced;
  if (unavailable) status.textContent = t('lite.no3d');
  if (lang === 'ru') $('writerCredits').href = 'CREDITS.md';
  // Экранная клавиатура часто уменьшает только видимую часть страницы.
  // Оставляем лист над клавиатурой и не мешаем увеличивать страницу пальцами.
  const viewport = window.visualViewport;
  if (viewport && phone) {
    const desk = $('writer');
    const fitDesk = () => {
      if (Math.abs(viewport.scale - 1) > .01) return;
      desk.style.setProperty('--visible-height', viewport.height + 'px');
      desk.style.setProperty('--visible-top', viewport.offsetTop + 'px');
    };
    viewport.addEventListener('resize', fitDesk);
    viewport.addEventListener('scroll', fitDesk);
    fitDesk();
  }

  // Свой черновик: не меняем формат листов, загруженные книги или
  // недописанную страницу в 3D. При конфликте оставляем оба текста доступны.
  let saved = '', timer, blocked = false;
  function warn() { blocked = true; status.textContent = t('lite.unsaved'); }
  function protectDraft(e) {
    save();
    if (editor.value === saved) return;
    e.preventDefault();
    e.returnValue = true;
  }
  function save() {
    clearTimeout(timer);
    if (editor.value === saved) return removeEventListener('beforeunload', protectDraft);
    if (blocked) return;
    try {
      if ((localStorage.getItem(DRAFT) ?? '') !== saved) return warn();
      localStorage.setItem(DRAFT, editor.value); saved = editor.value;
      removeEventListener('beforeunload', protectDraft);
    } catch { warn(); }
  }
  try { editor.value = saved = localStorage.getItem(DRAFT) ?? ''; } catch { warn(); }
  link.addEventListener('click', e => {
    save();
    if (blocked && saved !== editor.value) {
      e.preventDefault();
      warn();
    }
  });
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('storage', e => {
    if (e.key !== DRAFT || blocked) return;
    if (editor.value !== saved) return warn();
    editor.value = saved = e.newValue ?? '';
    sync();
  });
  editor.setSelectionRange(saved.length, saved.length);
  const sync = press(editor, $('carriage'), $('impression'));
  const focus = () => editor.focus({ preventScroll: true });
  if (!phone) focus();
  const machine = $('machine'), zoom = $('writerZoom'), edit = $('writerEdit');
  function mode(button, active) {
    const closer = button === zoom && active, editing = button === edit && active;
    machine.classList.toggle('closer', closer);
    editor.classList.toggle('editing', editing);
    zoom.setAttribute('aria-pressed', String(closer));
    edit.setAttribute('aria-pressed', String(editing));
    focus();
    if (editing && editor.selectionStart === editor.value.length) editor.scrollTop = editor.scrollHeight;
  }
  for (const button of [zoom, edit]) button.onclick = () => mode(button, button.getAttribute('aria-pressed') !== 'true');
  machine.addEventListener('click', () => editor.classList.contains('editing') ? mode(edit, false) : focus());
  machine.addEventListener('dblclick', e => { if (e.target === $('impression')) zoom.click(); });
  machine.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey && Math.abs(e.deltaY) > 5) mode(zoom, e.deltaY < 0);
  }, { passive: true });
  editor.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) mode(null, false); });

  // Сперва можно печатать. Звуковые файлы не задерживают ввод.
  sound.load('assets/sounds/');
  const mute = $('writerSound');
  function soundLabel() {
    mute.title = t(sound.on ? 'tools.soundOn' : 'tools.soundOff');
    mute.setAttribute('aria-label', mute.title);
    mute.setAttribute('aria-pressed', String(sound.on));
    mute.querySelector('use').setAttribute('href', sound.on ? '#i-sound' : '#i-mute');
  }
  soundLabel();
  mute.onclick = () => { sound.on = !sound.on; soundLabel(); editor.focus(); };
  editor.addEventListener('input', e => {
    addEventListener('beforeunload', protectDraft);
    clearTimeout(timer); timer = setTimeout(save, 300);
    const move = sync();
    if (e.isComposing || !sound.on) return;
    sound.wake();
    if (move?.bell) setTimeout(() => sound.bell(), 80);
    if (e.inputType === 'insertLineBreak' || e.data === '\n' || move?.turn) sound.ret();
    else if (e.inputType?.startsWith('delete')) sound.back();
    else if (e.data === ' ') sound.space();
    else sound.strike();
  });
  keys(editor);
  $('writerTxt').onclick = () => download(new Blob([editor.value], { type: 'text/plain;charset=utf-8' }), t('pdf.defaultName') + '.txt');
  $('writerPdf').onclick = async () => {
    if (!editor.value) return editor.focus();
    const button = $('writerPdf'), text = editor.value;
    button.disabled = true; status.textContent = t('hint.pdf.binding');
    try {
      await printLetter(text, t('pdf.defaultName'));
      status.textContent = blocked ? t('lite.unsaved') : '';
    } catch (e) { console.warn(e); status.textContent = t('lite.pdfError'); }
    finally { button.disabled = false; editor.focus(); }
  };
}

// Координаты клавиш в кадре 1920 × 1080. Для нажатий мышью — те же
// раскладки, что в зале. Системная клавиатура вводит текст самостоятельно.
function keys(editor) {
  const caps = new Map();
  let layout = lang === 'ru' ? 'ru' : 'en', shift = false;
  function press(code) {
    const cap = caps.get(code);
    if (!cap) return;
    cap.classList.add('down');
    setTimeout(() => cap.classList.remove('down'), 110);
  }
  editor.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (/^\p{Script=Cyrillic}$/u.test(e.key)) layout = 'ru';
    if (/^[a-z]$/i.test(e.key)) layout = 'en';
    press(e.code);
  });
  function cap(code, x, y, w = 44) {
    const el = document.createElement('span');
    el.style.cssText = `left:${100 * x / 1920}%;top:${100 * y / 1080}%;width:${100 * w / 1920}%`;
    caps.set(code, el); $('keybed').append(el);
    el.onpointerdown = e => e.preventDefault();
    el.onclick = e => {
      press(code);
      if (code.startsWith('Shift')) {
        shift = !shift;
        for (const side of ['ShiftLeft', 'ShiftRight']) caps.get(side).classList.toggle('held', shift);
        return;
      }
      let ch = code === 'Space' ? ' ' : code === 'Enter' ? '\n' : LAYOUTS[layout][code];
      if (shift || e.shiftKey) ch = SHIFTED[layout][code] ?? ch.toUpperCase();
      if (shift) { shift = false; for (const side of ['ShiftLeft', 'ShiftRight']) caps.get(side).classList.remove('held'); }
      editor.focus();
      editor.setRangeText(ch, editor.selectionStart, editor.selectionEnd, 'end');
      if (editor.selectionEnd === editor.value.length) editor.scrollTop = editor.scrollHeight;
      editor.dispatchEvent(new InputEvent('input', { data: ch, inputType: 'insertText', bubbles: true }));
    };
  }
  for (const [row, x, y, dx, n] of [[0,724,818,48.5,11], [1,688,858,49.6,11], [2,696,899,50.5,11], [3,723,941,51.8,10]]) {
    ROWS[row].slice(0, n).forEach((code, i) => cap(code, x + dx * i, y));
  }
  cap('ShiftLeft', 670, 941); cap('ShiftRight', 1242, 941);
  cap('Enter', 694, 799, 34); cap('Space', 956, 981, 522);
}
