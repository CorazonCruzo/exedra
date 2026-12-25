// Выбираем вход до импорта three.js и запросов текстур. В лёгком режиме
// даже контекст WebGL не нужен. Решение можно переопределить ссылкой.
import { preferLite } from './quality.js?v=14';

const query = new URLSearchParams(location.search), mode = query.get('mode');
const phone = query.get('phonegate') === '1' ||
  (Math.min(screen.width, screen.height) < 700 && matchMedia('(pointer: coarse)').matches);
const forced = mode === 'full';
const light = new URL(location.href);
light.searchParams.set('mode', 'lite');

function prepareRoom() {
  const canvas = document.createElement('canvas');
  // Этот же холст получает WebGLRenderer. Пробный второй контекст не создаём.
  const gl = canvas.getContext('webgl2', {
    antialias: true, alpha: true, powerPreference: 'default', failIfMajorPerformanceCaveat: !forced,
  });
  if (!gl) return false;
  const info = !forced && gl.getExtension('WEBGL_debug_renderer_info');
  if (info && /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return false;
  }
  canvas.id = 'roomCanvas';
  if (phone) canvas.dataset.phone = '1';
  document.body.prepend(canvas);
  return true;
}

// Всё, что room.js попросит сам. Без подсказки браузер узнаёт о каждом модуле, только прочитав того, кто его просит:
// сначала room.js, потом его соседи, потом three. Список сверяет с настоящими импортами tools/quality.test.mjs.
const HALL = `three three/addons/loaders/GLTFLoader.js three/addons/utils/BufferGeometryUtils.js
  ./mobile.js?v=2 ./turn-view.js?v=13 ./quality.js?v=14 ./finishes.js ./loggia.js?v=22
  ./desk-storage.js ./keyboard.js ./joinery.js ./motes.js ./fold.js ./delivery.js ./theatre.js ./environment.js ./typewriter.js ./typekeys.js ./typeink.js
  ./pdf.js ./util.js ./sound.js ./booksound.js ./merge.js ./paper.js ./writing-stock.js ./stock.js ./pagepool.js ./shuffle-screen.js ./shuffle.js ./bin-screen.js
  ./desk.js ./tablelamps.js ./binder.js ./label.js ./book.js ./leaf.js ./marks.js ./stand.js ./bindings.js ./bookfile.js ./ink.js ./paperweight.js ./books.js ./titles.js
  ./shadow-depth.js ./ceiling-parts.js ./vista.js ./weather.js ./sun.js ./catalog.js ./botany.js ./lounge.js?v=17 ./cinema.js ./filmaudio.js ./filmsubs.js ./filmsniff.js ./filmvideo.js ./filmvideo-yuv.js
  ./webplayers.js ./filmlib.js ./tour.js ./chair-physics.js ./deskfile.js`.split(/\s+/);
function preloadHall() {
  // resolve учитывает importmap, поэтому адрес совпадает с настоящим импортом и файл не загружается дважды. Не умеет браузер — обойдёмся.
  if (typeof import.meta.resolve !== 'function') return;
  for (const name of HALL) document.head.append(Object.assign(document.createElement('link'), { rel: 'modulepreload', href: import.meta.resolve(name) }));
}

const shortcut = document.getElementById('liteLink');
let room = false, lightweight = false;
try {
  lightweight = preferLite(mode, phone, navigator);
  if (!lightweight) room = prepareRoom();
} catch (e) { console.warn(e); }
if (room) {
  shortcut.href = light.href;
  const mobile = document.getElementById('mobileWriter');
  if (phone && mobile) {
    mobile.href = light.href;
    mobile.hidden = false;
  }
  document.getElementById('liteButton').onclick = () => location.assign(light);
  shortcut.hidden = false;
  const loader = import('./loader.js').catch(() => null);
  import('./i18n.js').then(({ t }) => { shortcut.textContent = t('lite.open'); }).catch(console.warn);
  // Даже если модуль зала не загрузился, ссылка на машинку остаётся доступной.
  const hall = import('./room.js?v=57');
  try { preloadHall(); } catch (e) { console.warn(e); }
  hall.catch(async e => {
    console.error(e);
    const splash = await loader;
    if (splash?.recoverLoader && !window.__rr) return splash.recoverLoader();
    splash?.stopLoader();
    const i18n = await import('./i18n.js').catch(() => null);
    document.getElementById('loading').textContent = i18n?.t('room.loadFail') || 'Could not load the hall.';
  });
} else {
  const { openTypewriter } = await import('./lite.js?v=4');
  openTypewriter({ phone, unavailable: !lightweight, forced });
}
