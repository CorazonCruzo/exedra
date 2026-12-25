// Лампы на столах нижнего зала — та же банкирская лампа, что на письменном столе (desk.js), на каждом месте: с цепочкой,
// включается и гаснет. Настоящего света у них нет (каждая настоящая лампа — около миллисекунды кадра): горит стекло абажура,
// на столе — пятно света (его считает шейдер стола), вокруг — ореол, а общий свет нижнего зала идёт за горящими лампами (glow → hallGlow в room.js).
// Ламп шестьдесят четыре, в модели 134 тыс. треугольников — поэтому три степени подробности по расстоянию от глаза:
// вплотную — модель как есть, дальше — её упрощённые копии (bankers-lamp-mid.glb и -far.glb: 11 тыс. и 1,2 тыс. треугольников;
// дальше трёх метров — ещё и с простым матовым материалом;
// сделаны tools/models/lamp_lod.py). Каждая степень — три сетки сразу на все свои лампы: корпус, стекло, цепочка.
// (Проба четвёртой, в 400 треугольников для самых дальних, кадр не ускорила — замер 2026-11-14.)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PullSwitch, PULL } from './desk.js';
import { radial, sfx } from './util.js';

// До какого расстояния от глаза (м) лампа рисуется как есть, до какого — упрощённой копией mid с тем же материалом, до какого — той же
// копией с простым материалом; дальше — копией far с простым. Простой материал — матовый, без отражений зала в латуни: почти вся цена
// ламп в кадре была в закраске (около миллисекунды на 64 лампы), а не в треугольниках, и дальше трёх метров разницу почти не видно
// («а мы можем реально чуть упростить? не прям до безобразия», 2026-11-14). BRASS — тон латуни для простого материала: без отражений
// она вышла бы рыжей и светлой, а с ним — той же тёмной бронзой, что вблизи.
// STICK — запас, чтобы на границе лампа не мигала. Смена копии — не скачком: FADE секунд новая проступает сквозь прежнюю
// (точка экрана рисуется либо той, либо другой — по мелкому узору, без прозрачности), поэтому на глазах ничего не «достраивается».
// Смена короткая: на ходу узор не успевает стать заметным. Пока она идёт (fading), зал не засыпает — иначе снимок покоя застал бы её на полпути.
const RANGE = [1.05, 3, 5.6], STICK = .25, FADE = .32, BRASS = [.3, .26, .2];
// Лампа на столе зала меньше той, что на письменном столе (та — 46 см, крупная): здесь 37 см, как у настоящих банкирских, —
// на длинном столе четыре большие лампы теснили места («лампы для тех столов не крупноваты вышли?», 2026-11-14).
// Все мерки ниже даны для лампы в полный размер и уменьшаются вместе с ней.
const SIZE = .8;
// Какая доля ламп горит в зале обычно (поздний вечер: не каждая) — и на неё рассчитан общий свет нижнего зала.
export const USUAL = .62;
// Свет лампы на своём столе и на самой лампе считается в их шейдерах (не настоящая лампа сцены: без тени и только для этих вещей):
// цвет — как у лампы на письменном столе; table — сила света на сукне и дереве стола, self — на подставке, стойке и цепочке;
// пятно на столе кончается в along метрах от лампочки вдоль абажура и в across — поперёк; спад к краю начинается с доли from этого пути.
// SHADOW — тень подставки на сукне: какая доля света остаётся у самой подставки и на сколько метров от её края тень сходит на нет —
// для общего света зала (dark, wide: широкая, мягкая) и для света самой лампы (own, tight: узкая и слабая — он падает почти отвесно).
// Без этой тени лампа будто висит над столом; гуще нельзя: сукно само тёмное, и затемнённое вдвое-втрое оно на экране уже чёрное,
// а настоящая тень чёрной не бывает — в неё светит всё вокруг («почему тень ЧЕРНАЯ, её такой никогда не бывает», 2026-11-14).
const LAMP = { color: 0xffc68c, table: 3.4, self: .16, along: .8, across: .6, from: .2 };
const SHADOW = { dark: .72, wide: .07, own: .72, tight: .025 };
// Ореол: размер плоскости и на сколько метров она ближе к глазу, чем середина абажура (дальше любого края лампы — иначе лампа
// протыкает ореол, и на абажуре остаётся тёмный клин: часть перед плоскостью не светлеет).
const HALO = { size: .75, near: .26 };
// Насколько сукно светлеет под скользящим взглядом (ворс).
const NAP = 1.2;
// Цепочка тонкая — нажатие ловится в стольких метрах от неё.
const GRIP = .02;

class TableLamp extends PullSwitch {
  constructor(spot, hall) { super(spot.lit); Object.assign(this, spot); this.hall = hall; this.lod = -1; this.was = -1; this.t0 = 0; }
  // Щелчок выключателя — тем тише, чем дальше лампа.
  click() { sfx.play('lamp-click', { gain: .9 * this.hall.loudness(this) }); }
  toggle() { super.toggle(); this.hall.touched = true; }
  set(on) { super.set(on); this.hall.wake(this); }
  pull() { super.pull(); this.hall.wake(this); }
  hold(m) { super.hold(m); this.hall.wake(this); }
  release() { super.release(); this.hall.wake(this); }
}

// Сетка в осях лампы: только положения, нормали и развёртка — так части модели и её упрощённые копии сливаются друг с другом.
function plain(geometry, matrix) {
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = geometry.attributes[k], out = new Float32Array(a.count * n);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(out, n));
  }
  const count = geometry.attributes.position.count;
  g.setIndex(geometry.index ? [...geometry.index.array] : [...Array(count).keys()]);
  return g.applyMatrix4(matrix);
}
const centre = g => { g.computeBoundingBox(); return g.boundingBox.getCenter(new THREE.Vector3()); };

// Лампочка для шейдеров: у стола — vec4( на сколько она впереди места лампы, её высота в зале, радиус подставки, на сколько середина
// подставки позади места лампы ); у самой лампы — место лампочки в её осях.
const bulbAt = { value: new THREE.Vector4() }, bulbIn = { value: new THREE.Vector3() };
const glsl = n => n.toFixed(4), lampColor = () => { const c = new THREE.Color(LAMP.color); return `vec3( ${glsl(c.r)}, ${glsl(c.g)}, ${glsl(c.b)} )`; };
// Материал стола (сукно, дерево столешницы): свет четырёх ламп своего стола. У сетки стола на каждый стол — aLamps: четыре лампы
// по четыре числа — x и z места, поворот, накал (tableLight ниже). cloth — сукно: под подставкой ложится тень, а ворс светлеет
// под скользящим взглядом (как у настоящего сукна: к дальнему краю стола оно будто припылено светом).
export function lampLit(material, cloth = false) {
  material.defines = { ...material.defines, ...(cloth ? { LAMP_CLOTH: '' } : {}) };
  material.onBeforeCompile = sh => {
    sh.uniforms.uBulbAt = bulbAt;
    // Поворот лампы неизменен: его синус и косинус считаются в вершинах стола, а не в каждой точке. vLamps — место и куда смотрит, vLampOn — накал.
    sh.vertexShader = 'attribute mat4 aLamps;\nvarying mat4 vLamps;\nvarying vec4 vLampOn;\nvarying vec3 vAt;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
	for ( int i = 0; i < 4; i ++ ) { vec4 l = aLamps[ i ]; vLamps[ i ] = vec4( l.xy, sin( l.z ), cos( l.z ) ); vLampOn[ i ] = l.w; }
	vAt = ( modelMatrix * instanceMatrix * vec4( transformed, 1. ) ).xyz;`);
    sh.fragmentShader = 'uniform vec4 uBulbAt;\nvarying mat4 vLamps;\nvarying vec4 vLampOn;\nvarying vec3 vAt;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{
		vec3 lampSum = vec3( 0. ); float wide = 1., tight = 1.;
		for ( int i = 0; i < 4; i ++ ) {
			vec4 l = vLamps[ i ];
			vec2 front = l.zw;
			if ( vLampOn[ i ] > 0. ) {
				vec2 off = vAt.xz - l.xy - front * uBulbAt.x;
				vec3 to = vec3( - off.x, uBulbAt.y - vAt.y, - off.y ); float d2 = dot( to, to );
				// Абажур: вдоль него свет уходит дальше, чем поперёк.
				float edge = length( vec2( dot( off, vec2( front.y, - front.x ) ) / ${glsl(LAMP.along * SIZE)}, dot( off, front ) / ${glsl(LAMP.across * SIZE)} ) );
				lampSum += vLampOn[ i ] * ( 1. - smoothstep( ${glsl(LAMP.from)}, 1., edge ) ) * saturate( dot( normal, ( viewMatrix * vec4( to * inversesqrt( d2 ), 0. ) ).xyz ) ) / d2;
			}
			#ifdef LAMP_CLOTH
				float r = distance( vAt.xz, l.xy - front * uBulbAt.w ) - uBulbAt.z;
				wide *= mix( ${glsl(SHADOW.dark)}, 1., smoothstep( -.015, ${glsl(SHADOW.wide * SIZE)}, r ) ); tight *= mix( ${glsl(SHADOW.own)}, 1., smoothstep( -.01, ${glsl(SHADOW.tight * SIZE)}, r ) );
			#endif
		}
		#ifdef LAMP_CLOTH
			float nap = pow( 1. - saturate( dot( normal, normalize( vViewPosition ) ) ), 3. );
			reflectedLight.directDiffuse *= wide * ( 1. + ${glsl(NAP)} * nap ); reflectedLight.indirectDiffuse *= wide; reflectedLight.directSpecular *= wide; reflectedLight.indirectSpecular *= wide;
			lampSum *= tight * ( 1. + ${glsl(NAP)} * nap );
		#endif
		reflectedLight.directDiffuse += lampSum * ${glsl(LAMP.table * SIZE * SIZE)} * ${lampColor()} * BRDF_Lambert( material.diffuseColor );
	}`);
  };
  return material;
}
// Числа ламп для столов: по шестнадцать на стол (четыре лампы).
export const tableLight = tables => new THREE.InstancedBufferAttribute(new Float32Array(tables * 16), 16).setUsage(THREE.DynamicDrawUsage);
// Проступание копии. aShow — когда лампа начала проступать в этой копии (секунды по часам ламп, больше нуля) или, с минусом, — таять
// в ней; 0 — лампа в копии целиком. Долю точек, которые рисуются, считает шейдер по этим часам (uFade): пока копия меняется, сетки
// не переписываются — переписывать их каждый кадр на ходу стоило рывков (замер 2026-11-14). HIDDEN — «ещё не начала»: не рисуется вовсе.
const fadeNow = { value: 0 }, HIDDEN = 1e9, T0 = performance.now() / 1000 - 1, lampClock = () => performance.now() / 1000 - T0;
function fade(sh) {
  sh.uniforms.uFade = fadeNow;
  sh.vertexShader = 'attribute float aShow;\nuniform float uFade;\nvarying float vShow;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
	{ float p = clamp( ( uFade - abs( aShow ) ) / ${glsl(FADE)}, 0., 1. ); vShow = aShow == 0. ? 2. : aShow > 0. ? p : - max( p, 1e-4 ); }`);
  sh.fragmentShader = 'varying float vShow;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
	{ float grain = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); if ( vShow >= 0. ? grain >= vShow : grain < - vShow ) discard; }`);
}
// Свет лампочки на самой лампе: подставка, стойка и цепочка под горящим абажуром светлые (латунь — металл, своего рассеянного света
// у неё нет, поэтому берётся её цвет). aOn — накал своей лампы.
function selfLit(sh) {
  sh.uniforms.uBulbIn = bulbIn;
  sh.vertexShader = 'attribute float aOn;\nuniform vec3 uBulbIn;\nvarying float vOn;\nvarying vec3 vBulb;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vOn = aOn; vBulb = ( modelViewMatrix * instanceMatrix * vec4( uBulbIn, 1. ) ).xyz;');
  sh.fragmentShader = 'varying float vOn;\nvarying vec3 vBulb;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	{
		vec3 to = vBulb + vViewPosition; float d2 = max( dot( to, to ), ${glsl(.012 * SIZE * SIZE)} );
		vec3 dir = to * inversesqrt( d2 ); float facing = saturate( dot( normal, dir ) );
		// Матовая доля и блик: латунь под лампой блестит, а не белеет.
		float shine = pow( saturate( dot( normal, normalize( dir + normalize( vViewPosition ) ) ) ), 24. ) * 3.;
		reflectedLight.directDiffuse += vOn * ${glsl(LAMP.self * SIZE * SIZE)} * ${lampColor()} * diffuseColor.rgb * RECIPROCAL_PI * facing * ( 1. + shine ) / d2;
	}`);
}

// Стекло вблизи — двухслойное, как у лампы на столе (opaline в finishes.js): к венцу зелень гуще, снизу, где светит лампочка, — светлее,
// по краю — бледный загнутый валик, а на молочном слое внутри видно тёплое пятно лампочки. Вдаль этот рисунок не идёт: дальние копии
// красит прежний ровный шейдер (cheap.glass). Чтобы смена копии осталась незаметной, рисунок не добавляет света, а только перекладывает
// его: средняя яркость каждой стороны считается здесь же по сетке стекла и делится на неё (paint, glow, hot), а у самой границы рисунок сходит
// на нет (closeUp).
// inShade — из осей лампы в исходные оси абажура: рисунок, как и у лампы на столе, привязан к ним. FLAT — средний цвет снаружи.
const FLAT = { out: [.0204, .145, .0364], glow: .28, warm: [1, .62, .26], keep: .55 };
const lum = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], mixed = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// То же, что считает шейдер ниже, — в точке p исходного абажура.
function opal(p) {
  const height = p.y - .44 - .27 * (p.z - .08), end = step(.49, .79, Math.abs(p.x)), rolled = 1 - step(.002, .012, height), edge = 1 - step(.01, .083, height);
  const pool = 1 / (1 + 12 * (Math.max(0, Math.abs(p.x - .075) - .155) ** 2 + (1.48 * (height - .135)) ** 2));
  return { rolled, pool, paint: mixed(1.18, .78, step(.04, .46, height)) * (1 - .2 * end), glow: (.42 + pool) * mixed(1.25, .40, step(.055, .42, height)) * (1 - .45 * end) + .85 * edge };
}
function opalMeans(glass, inShade) {
  const P = glass.attributes.position, N = glass.attributes.normal, I = glass.index, turn = new THREE.Matrix3().setFromMatrix4(inShade), axis = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), k = new THREE.Vector3(), s = { out: 0, paint: 0, glow: 0, in: 0, hot: 0 };
  for (let t = 0; t < I.count; t += 3) {
    const [i, j, l] = [I.getX(t), I.getX(t + 1), I.getX(t + 2)];
    a.fromBufferAttribute(P, i).applyMatrix4(inShade); b.fromBufferAttribute(P, j).applyMatrix4(inShade); c.fromBufferAttribute(P, l).applyMatrix4(inShade);
    n.fromBufferAttribute(N, i).add(k.fromBufferAttribute(N, j)).add(k.fromBufferAttribute(N, l)).applyMatrix3(turn).normalize();
    const area = k.copy(b).sub(a).cross(axis.copy(c).sub(a)).length(); c.add(a).add(b).divideScalar(3);   // c — уже середина грани
    // Снаружи на лампу смотрят чуть сверху, внутрь — чуть снизу: каждая грань весит столько, сколько её видно со всех сторон кругом.
    const inside = c.clone().sub(axis.set(Math.min(.44, Math.max(-.44, c.x)), .71, .29)).dot(n) < .015, tilt = inside ? -.35 : .3;
    let seen = 0; for (let q = 0; q < 12; q++) seen += Math.max(0, n.x * Math.cos(q * Math.PI / 6) * Math.cos(tilt) + n.y * Math.sin(tilt) + n.z * Math.sin(q * Math.PI / 6) * Math.cos(tilt));
    const w = area * seen, o = opal(c);
    if (inside) { s.in += w; s.hot += w * o.pool * o.pool; continue; }
    const body = FLAT.out.map((v, q) => mixed(v * o.paint, OPAL_LIP[q], .6 * o.rolled));
    s.out += w; s.paint += w * lum(body); s.glow += w * lum(body) * o.glow;
  }
  const paint = s.out * lum(FLAT.out) / s.paint;
  return { paint, glow: s.paint / s.glow, hot: (1 - FLAT.keep) / (s.hot / s.in) };
}
const OPAL_LIP = [.17, .23, .14];
function cased(sh, inShade, mean) {
  const f = v => v.toFixed(5), vec = v => `vec3( ${v.map(f)} )`;
  sh.uniforms.uShade = { value: inShade };
  sh.vertexShader = 'uniform mat4 uShade;\nvarying vec3 vShade;\nvarying float vOutside;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
	{ vShade = ( uShade * vec4( position, 1. ) ).xyz; vec3 axis = vec3( clamp( vShade.x, -.44, .44 ), .71, .29 );
	  vOutside = smoothstep( -.05, .08, dot( vShade - axis, normalize( mat3( uShade ) * normal ) ) ); }`);
  sh.fragmentShader = 'varying vec3 vShade;\nvarying float vOutside;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
	vec3 liner = diffuseColor.rgb;
	float glassHeight = vShade.y - .44 - .27 * ( vShade.z - .08 ), glassEnd = smoothstep( .49, .79, abs( vShade.x ) );
	float rolled = 1. - smoothstep( .002, .012, glassHeight ), lipEdge = 1. - smoothstep( .01, .083, glassHeight );
	vec2 fromBulb = vec2( max( 0., abs( vShade.x - .075 ) - .155 ), 1.48 * ( glassHeight - .135 ) );
	float pool = 1. / ( 1. + 12. * dot( fromBulb, fromBulb ) );
	vec3 cased = mix( liner * mix( 1.18, .78, smoothstep( .04, .46, glassHeight ) ) * ( 1. - .2 * glassEnd ), ${vec(OPAL_LIP)}, .6 * rolled ) * ${f(mean.paint)};
	// Gone just before the plainer copy takes over at three metres.
	float closeUp = 1. - smoothstep( 1.7, 2.75, length( vViewPosition ) );
	diffuseColor.rgb = mix( liner, cased, vOutside * closeUp );`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	{
		float through = ( .42 + pool ) * mix( 1.25, .40, smoothstep( .055, .42, glassHeight ) ) * ( 1. - .45 * glassEnd ) + .85 * lipEdge;
		vec3 crown = cased * ${f(FLAT.glow * mean.glow)} * through;
		// The bulb behind the milk liner takes its light from the rest of it.
		vec3 milk = liner * ${f(FLAT.glow * FLAT.keep)} + ${vec(FLAT.warm.map(v => v / lum(FLAT.warm)))} * dot( liner, vec3( .2126, .7152, .0722 ) ) * ${f(FLAT.glow * mean.hot)} * pool * pool;
		vec3 lit = mix( liner * ${f(FLAT.glow)}, mix( milk, crown, vOutside ), closeUp );
		totalEmissiveRadiance += ( gl_FrontFacing ? lit : vec3( 1., .84, .6 ) * 1.3 ) * vOn;
	}`);
}

// model — части лампы со стола (desk.js); copies — её упрощённые копии от подробной к простой (сцены glTF: сетки body, glass и,
// в подробных, chain) или null; spots — места: { x, z, side (с какой стороны стола сидят: ±1), lit }; y — высота сукна;
// light — числа ламп для столов (tableLight): места идут по четыре на стол, в порядке столов; dress — пометка материалов нижнего зала
// (им достаётся его отражённый свет — below в room.js).
export function buildTableLamps({ scene, model, copies, spots, y, light, dress = m => m }) {
  const { top, len } = model, N = spots.length;
  // Звенья цепочки расходятся вниз от подвеса (как у лампы на столе): aC — насколько звено ниже подвеса, aPull — доля вытяжки.
  const hung = (g, c) => g.setAttribute('aC', new THREE.BufferAttribute(c, 1));
  const beads = model.chain.map(p => plain(p.geometry, p.matrix)), centres = beads.map(centre);
  beads.forEach((g, i) => hung(g, new Float32Array(g.attributes.position.count).fill(centres[i].y - top.y)));
  const full = { body: mergeGeometries(model.body.map(p => plain(p.geometry, p.matrix))), glass: mergeGeometries(model.glass.map(p => plain(p.geometry, p.matrix))), chain: mergeGeometries(beads) };
  const from = (file, name) => { let o = null; file.updateMatrixWorld(true); file.traverse(c => { if (c.isMesh && (c.userData.name ?? c.name) === name) o = c; }); return o && plain(o.geometry, new THREE.Matrix4().multiplyMatrices(model.source, o.matrixWorld)); };
  const v = new THREE.Vector3();
  const simple = copies.map(file => {
    const body = file && from(file, 'body'), glass = file && from(file, 'glass'); if (!body || !glass) return null;
    let chain = from(file, 'chain'); const c = [];
    if (chain) {
      // Каждая вершина упрощённой цепочки — при ближайшем звене настоящей.
      const p = chain.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let best = 0; centres.forEach((q, k) => { if (q.distanceToSquared(v) < centres[best].distanceToSquared(v)) best = k; }); c.push(centres[best].y - top.y); }
    } else {
      // Издалека цепочка — тонкая нить цвета своих звеньев.
      chain = plain(new THREE.CylinderGeometry(.0013, .0013, len, 3, 1, true).translate(top.x, top.y - len / 2, top.z), new THREE.Matrix4());
      const p = chain.attributes.position, uv = full.chain.attributes.uv;
      for (let i = 0; i < p.count; i++) { c.push(p.getY(i) - top.y); chain.attributes.uv.setXY(i, uv.getX(0), uv.getY(0)); }
    }
    hung(chain, new Float32Array(c)); return { body, glass, chain };
  });
  // Не загрузилась копия — вместо неё соседняя попроще, а нет такой — поподробнее.
  const detail = [full, ...simple.map((g, i) => g ?? simple.slice(i).find(Boolean) ?? simple.slice(0, i).findLast(Boolean) ?? full)];

  // Узор проступания выбрасывает точки (discard), а с ним видеокарта не может отбросить заслонённое заранее — и так у всех ламп зала, хотя
  // копию меняет от силы одна. Поэтому материалов по два: без узора — всё время, а двойник с узором — только у той сетки, где лампа прямо
  // сейчас меняет копию (write ниже). Настоящие лампы зала у двойников общие (lightTwins — lightMasks в room.js).
  const twins = new Map();
  const steady = (mat, name, hook) => {
    const veiled = dress(mat.clone());
    mat.onBeforeCompile = hook; mat.customProgramCacheKey = () => 'hall-lamp-' + name;
    veiled.onBeforeCompile = sh => { hook(sh); fade(sh); }; veiled.customProgramCacheKey = () => 'hall-lamp-' + name + '|fade';
    veiled.userData.lightsAs = mat; mat.userData.lightTwins = [veiled];
    twins.set(mat, veiled); return mat;
  };
  const chainHook = sh => { selfLit(sh); sh.vertexShader = 'attribute float aC;\nattribute float aPull;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += aC * aPull;'); };
  const bodyMat = steady(dress(model.material.clone()), 'body', selfLit), chainMat = steady(dress(model.material.clone()), 'chain', chainHook);
  // Стекло абажура: снаружи приглушённый зелёный, изнутри — тёплый свет лампочки; aOn — накал своей лампы. Вблизи — с рисунком (cased),
  // у дальних копий (farGlass) — ровное.
  const glow = sh => {
    sh.vertexShader = 'attribute float aOn;\nvarying float vOn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOn = aOn;');
    sh.fragmentShader = 'varying float vOn;\n' + sh.fragmentShader;
  };
  const inShade = model.glass[0].matrix.clone().invert(), means = opalMeans(full.glass, inShade);
  const glassMat = steady(dress(model.glassMaterial.clone()), 'cased', sh => { glow(sh); cased(sh, inShade, means); });
  const farGlass = sh => {
    glow(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += (gl_FrontFacing ? diffuseColor.rgb * .28 : vec3(1., .84, .6) * 1.3) * vOn;');
  };

  const hall = { lamps: [], active: new Set(), touched: false, seen: new THREE.Vector3(Infinity, 0, 0), range: [...RANGE], bulb: bulbAt.value };
  // Свет — к своему месту за столом; чуть вразнобой, как ставят люди.
  const q = new THREE.Quaternion(), Yv = new THREE.Vector3(0, 1, 0), scale = new THREE.Vector3(SIZE, SIZE, SIZE);
  full.body.computeBoundingBox(); full.glass.computeBoundingBox();
  const size = full.body.boundingBox.clone().union(full.glass.boundingBox);
  spots.forEach((s, i) => {
    const l = new TableLamp({ ...s, i }, hall), turn = (s.side > 0 ? 0 : Math.PI) + (((i * .6180339887) % 1) - .5) * .3;
    l.matrix = new THREE.Matrix4().compose(new THREE.Vector3(s.x, y, s.z), q.setFromAxisAngle(Yv, turn), scale);
    l.box = size.clone().applyMatrix4(l.matrix); l.head = new THREE.Vector3(s.x, y + .3 * SIZE, s.z);
    light.array.set([s.x, s.z, turn, 0], i * 4);
    hall.lamps.push(l);
  });
  // Лампочка — в середине абажура; подставка — круг под стойкой (стойка у модели позади её середины): низ лампы в рамке.
  const foot = new THREE.Box2(); { const p = full.body.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < .03) foot.expandByPoint(new THREE.Vector2(p.getX(i), p.getZ(i))); }
  bulbIn.value.copy(model.shade); bulbAt.value.set(model.shade.z * SIZE, y + model.shade.y * SIZE, (foot.max.x - foot.min.x) / 2 * SIZE, -(foot.min.y + foot.max.y) / 2 * SIZE);
  // Простые материалы дальних ламп: те же правки шейдера, тот же рисунок, но без блеска.
  const plainMat = (m, name, hook, color = m.color) => steady(dress(new THREE.MeshLambertMaterial({ map: m.map, color, side: m.side })), 'plain-' + name, hook);
  const brass = new THREE.Color(...BRASS), cheap = { body: plainMat(model.material, 'body', selfLit, brass), glass: plainMat(model.glassMaterial, 'glass', farGlass), chain: plainMat(model.material, 'chain', chainHook, brass) };
  // Степени: копия и материал (полный или простой).
  const levelSpecs = [], levelIndex = [[detail[0], false], [detail[1], false], [detail[1], true], [detail[2], true]].map(([g, matte]) => {
    let idx = levelSpecs.findIndex(L => L.g === g && L.matte === matte);
    if (idx < 0) { idx = levelSpecs.length; levelSpecs.push({ g, matte }); }
    return idx;
  });

  // Ореол вокруг абажура (плоскость лицом к глазу — вместо дорогого свечения на весь экран): яркость — по накалу лампы.
  // Пятно света на столе и тень под подставкой рисует сам стол (lampLit).
  const haloGeo = new THREE.PlaneGeometry(HALO.size * SIZE, HALO.size * SIZE);
  // Прозрачность холста ореол не трогает: по ней кэш вида за окном узнаёт стекло (vista.js).
  const haloMat = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(255,214,150,.75)'], [.25, 'rgba(255,190,110,.22)'], [1, 'rgba(255,170,90,0)']]), transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  // Плоскость всегда повёрнута к глазу и стоит перед лампой; размер — из матрицы своей лампы (у погашенной — ноль).
  haloMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4( 0., 0., 0., 1. );
 mvPosition.xy += position.xy * instanceMatrix[ 0 ].x; mvPosition.z += ${glsl(HALO.near * SIZE)};
 gl_Position = projectionMatrix * mvPosition;`); };

  // Разбиваем лампы на две половины зала (левый и правый ряды столов):
  // невидимая половина отсекается, а число команд отрисовки остаётся минимальным.
  const sideGroups = [hall.lamps.filter(l => l.x < 0), hall.lamps.filter(l => l.x >= 0)].filter(g => g.length);
  const clusters = sideGroups.map(lamps => {
    const cap = lamps.length;
    const frame = new THREE.Box3(); for (const l of lamps) frame.union(l.box);
    const sphere = frame.getBoundingSphere(new THREE.Sphere());
    const inst = (geo, mat, cast, ...extra) => {
      const own = geo.clone();
      const im = new THREE.InstancedMesh(own, mat, cap); im.count = 0; im.visible = false;
      im.boundingBox = frame; im.boundingSphere = sphere;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (const k of extra) own.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
      im.castShadow = cast; im.receiveShadow = true; im.userData.sunOnly = cast; scene.add(im); return im;
    };
    const levels = levelSpecs.map(({ g, matte }) => {
      const m = matte ? cheap : { body: bodyMat, glass: glassMat, chain: chainMat };
      return { body: inst(g.body, m.body, true, 'aOn', 'aShow'), glass: inst(g.glass, m.glass, true, 'aOn', 'aShow'), chain: inst(g.chain, m.chain, false, 'aPull', 'aOn', 'aShow'), n: 0 };
    });
    const halos = new THREE.InstancedMesh(haloGeo, haloMat, cap);
    halos.boundingBox = frame.clone().expandByScalar(.6);
    halos.boundingSphere = new THREE.Sphere(sphere.center.clone(), sphere.radius + .6);
    halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(halos);
    return { lamps, levels, halos };
  });
  for (const C of clusters) for (const L of C.levels) L.parts = [L.body, L.glass, L.chain].map(im => ({ im, plain: im.material, veiled: twins.get(im.material) }));
  // Двойники с узором лежат в зале всегда — по одной невидимой сетке на материал: так им достаются лампы (lightMasks), их шейдеры собираются
  // вместе со всеми (compileAll), а в кадрах прогрева они рисуются — нулевым размером. Первая смена копии на ходу ничего не собирает.
  const NIL = new THREE.Matrix4().makeScale(0, 0, 0), veils = [];
  for (const L of clusters[0]?.levels ?? []) for (const { im, veiled } of L.parts) {
    if (veils.some(o => o.material === veiled)) continue;
    const veil = new THREE.InstancedMesh(im.geometry, veiled, 1); veil.setMatrixAt(0, NIL); veil.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    veil.boundingBox = im.boundingBox; veil.boundingSphere = im.boundingSphere; veil.receiveShadow = true; veil.visible = false;
    scene.add(veil); veils.push(veil);
  }
  const m = new THREE.Matrix4(), grey = new THREE.Color();

  // Разложить лампы по сеткам их степеней: место, накал, вытяжка и качание цепочки, яркость ореола; накал — и столу.
  // Пока лампа меняет копию, она лежит в двух сетках сразу: в новой проступает, в прежней тает.
  const swing = new THREE.Matrix4();
  let warm = 3;
  function put(L, l, show) {
    const i = L.n++, on = Math.max(0, l.level.v); if (show) L.mix = true;
    L.body.setMatrixAt(i, l.matrix); L.glass.setMatrixAt(i, l.matrix);
    for (const im of [L.body, L.glass, L.chain]) { im.geometry.attributes.aOn.array[i] = on; im.geometry.attributes.aShow.array[i] = show; }
    // Цепочка качается вокруг подвеса.
    swing.makeRotationX(l.swing.v * .22); v.copy(top).applyMatrix4(swing); swing.setPosition(top.x - v.x, top.y - v.y, top.z - v.z);
    L.chain.setMatrixAt(i, m.multiplyMatrices(l.matrix, swing)); L.chain.geometry.attributes.aPull.array[i] = Math.max(0, l.pullS.v) * PULL / len;
  }
  function write() {
    const warmup = warm > 0;
    if (warmup) { warm--; dirty = true; }
    clusters.forEach((C, ci) => {
      for (const L of C.levels) { L.n = 0; L.mix = false; }
      let litAny = false;
      C.lamps.forEach((l, li) => {
        const curIdx = levelIndex[l.lod], oldIdx = l.was >= 0 ? levelIndex[l.was] : curIdx;
        const L = C.levels[curIdx], old = C.levels[oldIdx], on = Math.max(0, l.level.v);
        put(L, l, old === L ? 0 : l.t0); if (old !== L) put(old, l, -l.t0);
        light.array[l.i * 4 + 3] = on;
        // У погашенной лампы ореола нет вовсе (плоскость нулевого размера): не закрашивать зря экран.
        const k = on > .002 ? 1 : 0; if (k) litAny = true;
        grey.setScalar(on); C.halos.setColorAt(li, grey);
        C.halos.setMatrixAt(li, m.makeScale(k, k, k).setPosition(l.x, y + (model.shade.y - .05) * SIZE, l.z));
      });
      // В первых кадрах каждая копия рисуется хотя бы одной невидимой лампой: её сетка и шейдер готовятся под заставкой.
      if (warmup && ci === 0 && C.lamps.length) {
        // Обычный материал узора не знает, поэтому невидимой её делает нулевой размер.
        for (const L of C.levels) if (!L.n) { put(L, C.lamps[0], HIDDEN); L.mix = false; for (const { im } of L.parts) im.setMatrixAt(0, NIL); }
      }
      for (const L of C.levels) {
        for (const { im, plain, veiled } of L.parts) {
          im.count = L.n; im.visible = L.n > 0; im.material = L.mix ? veiled : plain;
          if (L.n > 0) {
            im.instanceMatrix.needsUpdate = true;
            for (const k of ['aOn', 'aShow', 'aPull']) if (im.geometry.attributes[k]) im.geometry.attributes[k].needsUpdate = true;
          }
        }
      }
      C.halos.visible = litAny || warmup;
      C.halos.instanceColor.needsUpdate = C.halos.instanceMatrix.needsUpdate = true;
    });
    for (const veil of veils) veil.visible = warmup;
    light.needsUpdate = true;
  }
  let dirty = true;
  const fading = new Set();
  const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3(), p = new THREE.Vector3();
  // Какая-то лампа ещё меняет копию. (Object.assign ниже прочёл бы getter один раз и сохранил бы ответ, а не вопрос.)
  Object.defineProperty(hall, 'fading', { get: () => fading.size > 0 });
  // То же или ещё качается цепочка, разгорается нить: пока это видно, зал не уходит в покой, где кадров всего два в секунду.
  Object.defineProperty(hall, 'moving', { get: () => fading.size > 0 || hall.active.size > 0 });
  Object.assign(hall, {
    wake(l) { hall.active.add(l); },
    loudness(l) { const d = hall.seen.distanceTo(l.head); return isFinite(d) ? Math.max(.15, 1 / (1 + (d / 2.5) ** 2)) : .15; },
    // Шаг цепочек и накала. Возвращает true, пока какая-то лампа разгорается или гаснет.
    update(dt) {
      let glowing = false;
      for (const l of hall.active) {
        if (!l.level.resting) glowing = true;
        if (!l.step(dt) && l.auto <= 0) hall.active.delete(l);
        dirty = true;
      }
      // Копия сменилась: сразу убираем отработавшую степень из сетки, чтобы
      // отброшенные невидимые экземпляры mid/full не тянули геометрию в кадре.
      fadeNow.value = lampClock();
      for (const l of fading) if (fadeNow.value - l.t0 >= FADE) { dirty = true; l.was = -1; fading.delete(l); }
      return glowing;
    },
    // Подробные лампы — только рядом со взглядом; zoom — во сколько раз приближено (узкий угол зрения — как подойти ближе).
    detail(eye, zoom = 1) {
      if (dirty || eye.distanceToSquared(hall.seen) > .0004 || zoom !== hall.zoom) {
        hall.seen.copy(eye); hall.zoom = zoom;
        for (const l of hall.lamps) {
          // Перейти на степень подробнее — подойти чуть ближе её границы, на проще — отойти чуть дальше.
          const d = eye.distanceTo(l.head) * zoom; let lod = hall.range.findIndex((r, k) => d < r + (l.lod >= 0 && l.lod <= k ? STICK : -STICK));
          if (lod < 0) lod = hall.range.length;
          if (lod === l.lod) continue;
          // Первая расстановка — сразу; дальше новая копия проступает сквозь прежнюю (вернулись к прежней на полпути — обратно тем же ходом).
          if (l.lod >= 0) { const now = lampClock(), done = l.was >= 0 ? Math.min(1, (now - l.t0) / FADE) : 1, back = lod === l.was; l.was = l.lod; l.t0 = now - (back ? 1 - done : 0) * FADE; fading.add(l); }
          l.lod = lod; dirty = true;
        }
      }
      if (dirty) { dirty = false; write(); }
    },
    // Лампа под лучом: вблизи — сама цепочка (её можно тянуть), иначе — лампа целиком (нажать — дёрнуть за цепочку).
    at(ray) {
      let best = null;
      for (const l of hall.lamps) {
        if (ray.origin.distanceToSquared(l.head) > 16) continue;
        a.copy(top).applyMatrix4(l.matrix); b.copy(a); b.y -= (len + .015) * SIZE;
        if (ray.distanceSqToSegment(a, b, p) > GRIP * GRIP) continue;
        const d = ray.origin.distanceTo(p); if (!best || d < best.d) best = { lamp: l, d, point: p.clone(), chain: true };
      }
      if (best) return best;
      for (const l of hall.lamps) {
        if (!ray.intersectBox(box.copy(l.box), p)) continue;
        const d = ray.origin.distanceTo(p); if (!best || d < best.d) best = { lamp: l, d, point: p.clone(), chain: false };
      }
      return best;
    },
    // Сколько света дают лампы возле каждой из точек zs (ближайшей к лампе вдоль зала): 1 — как при обычной доле горящих.
    glow(zs) {
      const sum = zs.map(() => 0), n = zs.map(() => 0);
      for (const l of hall.lamps) { let k = 0; zs.forEach((z, i) => { if (Math.abs(z - l.z) < Math.abs(zs[k] - l.z)) k = i; }); sum[k] += Math.max(0, l.level.v); n[k]++; }
      return sum.map((s, i) => n[i] ? s / n[i] / USUAL : 1);
    },
    // Какие лампы горят — строкой из 0 и 1, по порядку мест.
    bits() { return hall.lamps.map(l => l.on ? 1 : 0).join(''); },
  });
  return hall;
}
