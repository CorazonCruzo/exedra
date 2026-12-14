// Один звуковой контекст на стол, машинку и книги. Если браузер
// не даёт звук, печатать и читать по-прежнему можно.
let context;
export function audioContext() {
  if (context === undefined) {
    try { context = new AudioContext(); } catch { context = null; }
  }
  return context;
}

// Запись звука по адресу. Сорвавшийся запрос повторяется: иначе звук молчал бы до следующего открытия зала.
export async function fetchSound(ctx, url, tries = 3) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return await ctx.decodeAudioData(await r.arrayBuffer()); }
    catch (e) { if (i >= tries) throw e; await new Promise(done => setTimeout(done, 400 * i)); }
  }
}

// Короткие записанные звуки зала: ящики, страницы, выключатель лампы.
export const sfx = (() => {
  let ctx = null, on = true; const bufs = {};
  return {
    load(base, names) {
      ctx ??= audioContext();
      if (!ctx) return;
      for (const n of names) fetchSound(ctx, `${base}${n}.wav`).then(b => { bufs[n] = b; }).catch(e => console.warn(e));
    },
    wake() { if (ctx?.state === 'suspended') ctx.resume(); },
    get on() { return on; }, set on(v) { on = v; },
    play(n, { gain = 1, rate = 1 } = {}) {
      if (!on || !ctx || !bufs[n]) return;
      this.wake();
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = bufs[n]; s.playbackRate.value = rate; g.gain.value = gain;
      s.connect(g).connect(ctx.destination); s.start();
    },
  };
})();
