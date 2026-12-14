// Отдельная машинка. Тот же лист и оттиск, что у подшивки в зале.
// В памяти только текущий лист. В PDF уходят по очереди все листы.
import { PAGE, makeCanvas, pageLayout, paintPaperWith, printLine, lineInks } from './typeink.js';
import { writingStock } from './writing-stock.js';
import { paperStock } from './stock.js';
import { makePdf, download } from './pdf.js';

const L = pageLayout();
const tabs = s => s.replaceAll('\t', '    ');

// start — позиция в исходном поле (UTF-16), col — число печатных знаков.
// Как в зале, на следующую строку целиком уходит слово короче 20 букв.
function* linesOf(text, start = 0) {
  let line = '', col = 0, space = -1;
  for (let i = start; i < text.length;) {
    const ch = String.fromCodePoint(text.codePointAt(i)), width = ch === '\t' ? 4 : 1;
    if (ch === '\n' || col + width > L.cols) {
      const skip = ch === '\n' || ch === ' ';
      const cut = !skip && space >= 0 && [...line.slice(space + 1)].length < 20 ? space : line.length;
      yield { start, text: tabs(line.slice(0, cut)) };
      start += cut + (skip || cut < line.length ? 1 : 0);
      line = text.slice(start, i);
      col = [...tabs(line)].length; space = -1;
      if (skip) { i++; continue; }
    }
    if (ch === ' ') space = line.length;
    line += ch; col += width; i += ch.length;
  }
  yield { start, text: tabs(line) };
}

async function photo(url) {
  const img = new Image(); img.src = url;
  try { await img.decode(); return img; } catch { return null; }
}
let stock = paperStock(null);
const ready = Promise.all([
  photo('assets/textures/paper-bunin.jpg?v=2'), photo('assets/textures/book-paper.jpg'),
  document.fonts.load('31px "PT Mono"', 'AąАїѠΘᾰ').catch(() => {}),
]).then(([im, marks]) => { stock = paperStock(im && writingStock(im), marks); });

function background(g, seed, desk = false) {
  paintPaperWith(g, PAGE.W, PAGE.H, seed, stock.paper, stock.stamps, stock.stampScale);
  if (!desk) return;
  // Свет настольной лампы. В PDF остаётся цвет самого листа.
  g.save();
  g.globalCompositeOperation = 'screen';
  g.fillStyle = '#582d14'; g.fillRect(0, 0, PAGE.W, PAGE.H);
  g.globalCompositeOperation = 'multiply';
  const light = g.createLinearGradient(0, 0, PAGE.W, 0);
  light.addColorStop(0, '#f2e5d6'); light.addColorStop(.46, '#fff6ec'); light.addColorStop(1, '#ecddcd');
  g.fillStyle = light; g.fillRect(0, 0, PAGE.W, PAGE.H);
  g.restore();
}

export function press(editor, rail, sheet) {
  sheet.width = PAGE.W; sheet.height = PAGE.H;
  const g = sheet.getContext('2d');
  let rows = [], shown = [], page = -1, pos = -1, value = '', index = 0, col = 0;
  function sync() {
    const at = editor.selectionDirection === 'backward' ? editor.selectionStart : editor.selectionEnd;
    const text = editor.value;
    if (at === pos && text === value && page >= 0) return;
    if (text !== value || !rows.length) {
      // Частый случай — допечатываем в конец. Учитываем перенос последнего слова.
      if (rows.length && text.startsWith(value)) {
        const start = rows.pop().start;
        for (const line of linesOf(text, start)) rows.push(line);
      }
      else rows = Array.from(linesOf(text));
      value = text;
    }
    pos = at;
    const previous = index, before = col;
    index = Math.min(index, rows.length - 1);
    while (index && rows[index].start > pos) index--;
    while (index + 1 < rows.length && rows[index + 1].start <= pos) index++;
    col = [...tabs(text.slice(rows[index].start, pos))].length;
    const next = Math.floor(index / L.lines), seed = next + 1;
    if (page !== next) {
      background(g, seed, true); shown = []; page = next;
    }
    const row = index % L.lines;
    for (let i = 0; i < L.lines; i++) {
      const was = shown[i] || '', line = rows[page * L.lines + i]?.text || '';
      if (line === was) continue;
      const opts = { scale: 1, seed };
      if (line.startsWith(was)) {
        // При ударе рисуем только новые буквы. Уже напечатанные оттиски не трогаем.
        const from = [...was.replaceAll(' ', '')].length;
        for (const strike of lineInks(g, line, i, opts).slice(from)) strike();
      } else {
        // При исправлении возвращаем фактуру бумаги только под изменённой строкой.
        g.save(); g.beginPath(); g.rect(0, L.top + i * L.line - 33, PAGE.W, L.line);
        g.clip(); background(g, seed, true); g.restore();
        printLine(g, line, i, opts);
      }
      shown[i] = line;
    }
    // Удар всегда в одной точке над валиком. Двигается вся каретка.
    rail.classList.toggle('returning', previous !== index);
    const x = .5 - (L.lm + (col + .5) * L.char) / PAGE.W;
    rail.style.transform = 'translateX(' + x * 100 + '%)';
    sheet.style.transform = 'translateY(-' + (L.top + row * L.line + 62) / PAGE.H * 100 + '%)';
    return { bell: index === previous && before <= L.cols - 6 && col > L.cols - 6, turn: index > previous };
  }
  sync();
  ready.then(() => { page = -1; sync(); });
  editor.addEventListener('select', sync);
  editor.addEventListener('keyup', sync);
  document.addEventListener('selectionchange', sync);
  return sync;
}

export async function printLetter(text, title) {
  await ready;
  const canvas = makeCanvas(PAGE.W, PAGE.H), pages = [], g = canvas.getContext('2d');
  async function finish() {
    const jpg = await new Promise(ok => canvas.toBlob(ok, 'image/jpeg', .95));
    pages.push({ bytes: new Uint8Array(await jpg.arrayBuffer()), w: PAGE.W, h: PAGE.H });
  }
  let row = 0;
  try {
    for (const line of linesOf(text)) {
      const seed = pages.length + 1;
      if (!row) background(g, seed);
      printLine(g, line.text, row, { scale: 1, seed });
      if (++row === L.lines) { await finish(); row = 0; }
    }
    if (row) await finish();
    download(makePdf(pages, { title }), title + '.pdf');
  } finally { canvas.width = canvas.height = 0; }
}
