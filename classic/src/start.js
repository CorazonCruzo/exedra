// Выбираем вход до импорта three.js и запросов текстур. В лёгком режиме
// даже контекст WebGL не нужен. Решение можно переопределить ссылкой.
const query = new URLSearchParams(location.search), mode = query.get('mode');
const phone = query.get('phonegate') === '1' ||
  (Math.min(screen.width, screen.height) < 700 && matchMedia('(pointer: coarse)').matches);
const forced = mode === 'full';
const light = new URL(location.href);
light.searchParams.set('mode', 'lite');

function prepareRoom() {
  if (mode === 'lite') return false;
  if (!forced && (phone || navigator.connection?.saveData || navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 2)) return false;
  const canvas = document.createElement('canvas');
  // Этот же холст получает WebGLRenderer. Пробный второй контекст не создаём.
  const gl = canvas.getContext('webgl2', {
    antialias: true, alpha: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !forced,
  });
  if (!gl) return false;
  const info = !forced && gl.getExtension('WEBGL_debug_renderer_info');
  if (info && /swiftshader|llvmpipe|softpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return false;
  }
  canvas.id = 'roomCanvas';
  document.body.prepend(canvas);
  return true;
}

const shortcut = document.getElementById('liteLink');
let room = false;
try { room = prepareRoom(); } catch (e) { console.warn(e); }
if (room) {
  shortcut.href = light.href;
  document.getElementById('liteButton').onclick = () => location.assign(light);
  shortcut.hidden = false;
  const loader = import('./loader.js').catch(() => null);
  import('./i18n.js').then(({ t }) => { shortcut.textContent = t('lite.open'); }).catch(console.warn);
  // Даже если модуль зала не загрузился, ссылка на машинку остаётся доступной.
  import('./room.js').catch(async e => {
    console.error(e);
    const splash = await loader;
    if (splash?.recoverLoader && !window.__rr) return splash.recoverLoader();
    splash?.stopLoader();
    const i18n = await import('./i18n.js').catch(() => null);
    document.getElementById('loading').textContent = i18n?.t('room.loadFail') || 'Could not load the hall.';
  });
} else {
  const { openTypewriter } = await import('./lite.js');
  openTypewriter({ phone, unavailable: forced });
}
