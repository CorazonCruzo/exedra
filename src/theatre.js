import { timber } from './joinery.js';
import { aged } from './finishes.js';
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Pure, restrained 1920s Art Deco geometric display capitals (zero serifs,
// exact concentric elliptical bowls for D & R, architectural thick/thin contrast).
function drawArtDecoWord(g, cx, topY, h, fillStyle) {
  const S = 19.5;   // primary architectural stem weight
  const T = 5.4;    // crisp hairline horizontal stroke
  const gap = 46;
  const widths = { E: 82, X: 92, D: 88, R: 86, A: 92 };
  const word = 'EXEDRA';
  // Optically centre the middle gap between EXE and DRA dead on `cx` so the
  // top diamond, sunburst centre, EXEDRA gap, bottom star and ENTR'ACTE share one exact axis.
  const leftHalf = widths.E + gap + widths.X + gap + widths.E;
  let x = cx - leftHalf - gap * 0.5;

  for (const ch of word) {
    const w = widths[ch];
    const y0 = topY, y1 = topY + h;
    g.save();
    g.fillStyle = fillStyle;
    g.shadowColor = 'rgba(244, 206, 134, 0.18)';
    g.shadowBlur = 16;
    g.shadowOffsetX = 0;
    g.shadowOffsetY = 2;

    if (ch === 'E') {
      // Pure geometric Art Deco E: crisp pillar, clean flat hairline bars, high waist.
      g.fillRect(x, y0, S, h);
      g.fillRect(x, y0, w, T);
      g.fillRect(x, y1 - T, w, T);
      const my = y0 + h * 0.44;
      g.fillRect(x + S - 1, my - T * 0.5, w * 0.72 - S + 1, T);
    } else if (ch === 'X') {
      // High-contrast geometric X: bold main diagonal, slender crisp counter-diagonal.
      const dw = S + 1.5, cw = 7.4;
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(x + dw, y0);
      g.lineTo(x + w, y1);
      g.lineTo(x + w - dw, y1);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(x + w - cw, y0);
      g.lineTo(x + w, y0);
      g.lineTo(x + cw, y1);
      g.lineTo(x, y1);
      g.closePath();
      g.fill();
    } else if (ch === 'D') {
      // Exact concentric elliptical Art Deco D: sculptural bold bow, razor-clean transitions.
      const cy = y0 + h * 0.5, ryOut = h * 0.5, ryIn = ryOut - T;
      const cxArc = x + S + 4;
      const rxOut = (x + w) - cxArc, rxIn = rxOut - (S - 1.0);
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(cxArc, y0);
      g.ellipse(cxArc, cy, rxOut, ryOut, 0, -Math.PI * 0.5, Math.PI * 0.5);
      g.lineTo(x, y1);
      g.closePath();
      // Exact concentric inner counter
      g.moveTo(x + S, y0 + T);
      g.lineTo(x + S, y1 - T);
      g.lineTo(cxArc, y1 - T);
      g.ellipse(cxArc, cy, rxIn, ryIn, 0, Math.PI * 0.5, -Math.PI * 0.5, true);
      g.closePath();
      g.fill('evenodd');
    } else if (ch === 'R') {
      // Exact concentric elliptical high-waisted R + straight architectural diagonal leg.
      const bh = h * 0.51;
      const cy = y0 + bh * 0.5, ryOut = bh * 0.5, ryIn = ryOut - T;
      const cxArc = x + S + 14;
      const rxOut = (x + w - 2) - cxArc, rxIn = rxOut - (S - 2.0);
      g.beginPath();
      g.moveTo(x, y0);
      g.lineTo(cxArc, y0);
      g.ellipse(cxArc, cy, rxOut, ryOut, 0, -Math.PI * 0.5, Math.PI * 0.5);
      g.lineTo(x + S, y0 + bh);
      g.lineTo(x + S, y1);
      g.lineTo(x, y1);
      g.closePath();
      // Exact concentric bowl counter
      g.moveTo(x + S, y0 + T);
      g.lineTo(x + S, y0 + bh - T);
      g.lineTo(cxArc, y0 + bh - T);
      g.ellipse(cxArc, cy, rxIn, ryIn, 0, Math.PI * 0.5, -Math.PI * 0.5, true);
      g.closePath();
      g.fill('evenodd');
      // Clean straight diagonal leg
      const lx0 = x + S + 16, lx1 = x + w;
      g.beginPath();
      g.moveTo(lx0, y0 + bh - 2.5);
      g.lineTo(lx0 + S, y0 + bh - 3.5);
      g.lineTo(lx1, y1);
      g.lineTo(lx1 - (S + 1.0), y1);
      g.closePath();
      g.fill();
    } else if (ch === 'A') {
      // Clean flat-apex geometric Art Deco A with slender left leg, bold right leg & low crossbar.
      const mid = x + w * 0.5, lw = 7.4;
      g.beginPath();
      g.moveTo(mid - 4.5, y0);
      g.lineTo(mid + 3.0, y0);
      g.lineTo(x + lw, y1);
      g.lineTo(x, y1);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(mid - 4.5, y0);
      g.lineTo(mid + 7.5, y0);
      g.lineTo(x + w, y1);
      g.lineTo(x + w - S - 0.5, y1);
      g.closePath();
      g.fill();
      const frac = 0.67, cy = y0 + h * frac;
      const barL = mid - (mid - x) * frac + 2;
      const barR = mid + (x + w - mid) * frac - 4;
      g.fillRect(barL, cy - T * 0.5, barR - barL, T);
    }
    g.restore();
    x += w + gap;
  }
}

// Geometric sans-serif micro-caps for silent-cinema subtitle (font-independent, zero serifs).
function drawGeoSubtitle(g, text, cx, y, h, tracking, color) {
  const glyphs = {
    E: [[[0,0],[1,0]], [[0,0],[0,1]], [[0,.48],[.78,.48]], [[0,1],[1,1]]],
    N: [[[0,1],[0,0],[1,1],[1,0]]],
    T: [[[0,0],[1,0]], [[.5,0],[.5,1]]],
    R: [[[0,1],[0,0],[.72,0],[.95,.14],[.95,.36],[.72,.5],[0,.5]], [[.55,.5],[1,1]]],
    "'": [[[.5,0],[.35,.30]]],
    A: [[[0,1],[.5,0],[1,1]], [[.2,.68],[.8,.68]]],
    C: [[[1,.16],[.78,0],[.26,0],[0,.24],[0,.76],[.26,1],[.78,1],[1,.84]]],
  };
  const gw = ch => ch === "'" ? h * 0.28 : ch === ' ' ? h * 0.55 : h * 0.72;
  const total = [...text].reduce((s, ch, i) => s + gw(ch) + (i ? tracking : 0), 0);
  let x = cx - total / 2;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 1.75;
  g.lineCap = 'square';
  g.lineJoin = 'miter';
  for (const ch of text) {
    const w = gw(ch), strokes = glyphs[ch];
    if (strokes) {
      for (const pts of strokes) {
        g.beginPath();
        pts.forEach(([px, py], idx) => idx ? g.lineTo(x + px * w, y + py * h) : g.moveTo(x + px * w, y + py * h));
        g.stroke();
      }
    }
    x += w + tracking;
  }
  g.restore();
}

// Restrained 1920s silent-cinema intertitle lantern slide (Pathé / Art Deco era).
// Drawn once onto a crisp 2x hi-res CanvasTexture (2560x1428) — razor-sharp diagonal
// diamonds and hairlines even close up, with zero runtime frame cost.
function intervalSlide(panel) {
  const W = 1280, H = 714, DPR = 2;
  const paper = document.createElement('canvas');
  paper.width = W * DPR; paper.height = H * DPR;
  const g = paper.getContext('2d');
  g.scale(DPR, DPR);
  const map = new T.CanvasTexture(paper);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 16;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  const screen = new T.Mesh(new T.PlaneGeometry(panel.w, panel.h),
    new T.MeshBasicMaterial({ map, toneMapped: false, fog: false }));
  screen.name = 'lantern-slide';
  screen.rotation.y = Math.PI;
  screen.position.copy(panel.c).addScaledVector(panel.normal, .006);

  let seed = 1925;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // 1. Deep velvety sepia-espresso ground with warm carbon-arc projector falloff.
  g.fillStyle = '#070504';
  g.fillRect(0, 0, W, H);

  const roundGate = (x, y, w, h, r) => {
    g.beginPath();
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  };

  g.save();
  roundGate(14, 14, W - 28, H - 28, 26);
  g.clip();

  const arc = g.createRadialGradient(W * 0.5, H * 0.47, 26, W * 0.5, H * 0.49, 730);
  arc.addColorStop(0, '#2c2217');
  arc.addColorStop(0.34, '#1f1811');
  arc.addColorStop(0.70, '#120d09');
  arc.addColorStop(1, '#080605');
  g.fillStyle = arc;
  g.fillRect(0, 0, W, H);

  // 2. Whisper-quiet radial projector aura behind the title.
  g.save();
  g.translate(W * 0.5, H * 0.48);
  const rayCount = 24;
  for (let i = 0; i < rayCount; i++) {
    const a0 = (i / rayCount) * Math.PI * 2;
    const da = (Math.PI / rayCount) * 0.42;
    const rg = g.createRadialGradient(0, 0, 60, 0, 0, 600);
    const strong = i % 2 === 0;
    rg.addColorStop(0, strong ? 'rgba(222, 184, 118, 0.044)' : 'rgba(205, 168, 108, 0.020)');
    rg.addColorStop(0.55, strong ? 'rgba(198, 158, 96, 0.016)' : 'rgba(180, 144, 88, 0.007)');
    rg.addColorStop(1, 'rgba(160, 124, 72, 0)');
    g.fillStyle = rg;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 620, a0 - da, a0 + da);
    g.closePath();
    g.fill();
  }
  g.restore();

  // Subtle woven screen-cloth micro-texture & fine 35 mm silver-nitrate grain.
  g.fillStyle = 'rgba(235, 206, 154, 0.012)';
  for (let y = 16; y < H - 16; y += 4) g.fillRect(14, y, W - 28, 1);
  g.fillStyle = 'rgba(0, 0, 0, 0.022)';
  for (let x = 16; x < W - 16; x += 6) g.fillRect(x, 14, 1, H - 28);
  for (let i = 0; i < 3600; i++) {
    const gx = 16 + rand() * (W - 32), gy = 16 + rand() * (H - 32);
    g.fillStyle = rand() > 0.52 ? 'rgba(240, 212, 164, 0.032)' : 'rgba(6, 4, 3, 0.055)';
    g.fillRect(gx, gy, 1 + rand() * 1.6, 1 + rand() * 1.6);
  }

  // 3. Mathematically concentric two-line Art Deco stepped frame (zero offset corners).
  const goldHi = '#dec088', goldMid = '#b69257', goldDim = 'rgba(186, 152, 92, 0.44)';
  const traceNotched = (m, notch) => {
    const x0 = m, y0 = m, x1 = W - m, y1 = H - m;
    g.beginPath();
    g.moveTo(x0 + notch, y0);
    g.lineTo(x1 - notch, y0);
    g.lineTo(x1 - notch, y0 + notch);
    g.lineTo(x1, y0 + notch);
    g.lineTo(x1, y1 - notch);
    g.lineTo(x1 - notch, y1 - notch);
    g.lineTo(x1 - notch, y1);
    g.lineTo(x0 + notch, y1);
    g.lineTo(x0 + notch, y1 - notch);
    g.lineTo(x0, y1 - notch);
    g.lineTo(x0, y0 + notch);
    g.lineTo(x0 + notch, y0 + notch);
    g.closePath();
  };

  // Outer rail at m=38 with notch=24 (corner square [38..62]x[38..62], exact centre 50,50).
  // Inner rail at m=50 with notch=12 meets that exact corner square concentrically.
  g.strokeStyle = goldMid;
  g.lineWidth = 2.0;
  traceNotched(38, 24);
  g.stroke();

  g.strokeStyle = goldDim;
  g.lineWidth = 1.1;
  traceNotched(50, 12);
  g.stroke();

  // Exact centred corner squares & diamonds at (50, 50) and its three mirror points.
  for (const cx of [50, W - 50]) {
    for (const cy of [50, H - 50]) {
      g.strokeStyle = goldHi;
      g.lineWidth = 1.4;
      g.strokeRect(cx - 8, cy - 8, 16, 16);
      g.fillStyle = goldMid;
      g.beginPath();
      g.moveTo(cx, cy - 4.5); g.lineTo(cx + 4.5, cy);
      g.lineTo(cx, cy + 4.5); g.lineTo(cx - 4.5, cy);
      g.closePath();
      g.fill();
    }
  }

  // Symmetrical vertical midpoint clasps centred strictly on the main outer rail (x=38 / W-38)
  // at exact frame mid-height (cy = H * 0.5) so the border rail meets both diamond tips dead-centre.
  g.lineJoin = 'miter';
  for (const mx of [38, W - 38]) {
    const cy = H * 0.5;
    g.fillStyle = '#0e0a07';
    g.fillRect(mx - 8, cy - 22, 16, 44);
    g.strokeStyle = goldHi;
    g.lineWidth = 1.65;
    g.beginPath();
    g.moveTo(mx, cy - 16.5); g.lineTo(mx + 6.5, cy);
    g.lineTo(mx, cy + 16.5); g.lineTo(mx - 6.5, cy);
    g.closePath();
    g.stroke();
    g.fillStyle = goldMid;
    g.beginPath();
    g.moveTo(mx, cy - 7.5); g.lineTo(mx + 3.0, cy);
    g.lineTo(mx, cy + 7.5); g.lineTo(mx - 3.0, cy);
    g.closePath();
    g.fill();
  }

  // 4. Calm upper architectural rule & clean centred double-diamond lozenge.
  const topY = 182;
  g.save();
  g.translate(W * 0.5, topY);
  for (const s of [-1, 1]) {
    g.strokeStyle = goldMid; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(s * 38, 0); g.lineTo(s * 218, 0); g.stroke();
    g.strokeStyle = goldDim; g.lineWidth = 1.1;
    g.beginPath(); g.moveTo(s * 44, -6); g.lineTo(s * 146, -6); g.stroke();
    g.beginPath(); g.moveTo(s * 44, 6); g.lineTo(s * 146, 6); g.stroke();
  }
  g.fillStyle = '#140f0a';
  g.strokeStyle = goldHi; g.lineWidth = 1.9;
  g.beginPath();
  g.moveTo(0, -14); g.lineTo(24, 0); g.lineTo(0, 14); g.lineTo(-24, 0);
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = goldMid;
  g.beginPath();
  g.moveTo(0, -6.2); g.lineTo(10.8, 0); g.lineTo(0, 6.2); g.lineTo(-10.8, 0);
  g.closePath(); g.fill();
  g.restore();

  // 5. Hero 1920s Art Deco geometric display title: E X E D R A.
  const titleGrad = g.createLinearGradient(0, 260, 0, 408);
  titleGrad.addColorStop(0, '#fbf0d8');
  titleGrad.addColorStop(0.40, '#ebd2a0');
  titleGrad.addColorStop(0.76, '#c8a164');
  titleGrad.addColorStop(1, '#e1c186');
  drawArtDecoWord(g, W * 0.5 + 2.5, 268 + 3.5, 138, 'rgba(5, 3, 2, 0.70)');
  drawArtDecoWord(g, W * 0.5, 268, 138, titleGrad);

  // 6. Restrained lower architectural rule & silent-cinema legend: ENTR'ACTE.
  const divY = 468;
  g.save();
  g.translate(W * 0.5, divY);
  for (const s of [-1, 1]) {
    g.strokeStyle = goldMid; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(s * 24, 0); g.lineTo(s * 256, 0); g.stroke();
    g.strokeStyle = goldDim; g.lineWidth = 1.0;
    g.beginPath(); g.moveTo(s * 32, 6); g.lineTo(s * 176, 6); g.stroke();
  }
  g.fillStyle = goldHi;
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4, r = i % 2 === 0 ? 11.5 : 3.4;
    i ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath(); g.fill();
  g.restore();

  drawGeoSubtitle(g, "ENTR'ACTE", W * 0.5, 514, 21, 19, 'rgba(224, 196, 142, 0.84)');

  // 7. Gentle projector lens corner vignette.
  const vig = g.createRadialGradient(W * 0.5, H * 0.48, 250, W * 0.5, H * 0.5, 760);
  vig.addColorStop(0, 'rgba(6, 4, 3, 0)');
  vig.addColorStop(0.72, 'rgba(6, 4, 3, 0.16)');
  vig.addColorStop(1, 'rgba(4, 3, 2, 0.72)');
  g.fillStyle = vig;
  g.fillRect(0, 0, W, H);

  g.restore();

  g.strokeStyle = 'rgba(18, 13, 9, 0.85)';
  g.lineWidth = 2;
  roundGate(14, 14, W - 28, H - 28, 26);
  g.stroke();

  map.needsUpdate = true;
  return screen;
}

// Sleek 1920s Parisian Art Deco blackened-bronze & burnished antique-brass
// proscenium surround framing the EXEDRA projection screen (replaces the clunky
// double brown wooden cabinet frame and heavy protruding wooden mantel shelf,
// harmonizing directly with the salon pilasters and gold screen).
// `parent` is the group of everything under the gallery (see nookGroup).
export function theatre(parent, panel, walnut, below = null) {
  const { c, w, h } = panel, W = w / 2, H = h / 2;
  const bronze = aged(new T.MeshStandardMaterial({ color: 0x2c2520, metalness: .72, roughness: .42 }));
  const brass  = aged(new T.MeshStandardMaterial({ color: 0xb69254, metalness: .84, roughness: .32 }));
  const velvet = new T.MeshStandardMaterial({ color: 0x0e0c0d, roughness: .97, metalness: 0 });
  if (below) { below(bronze); below(brass); below(velvet); }

  const parts = new Map([[bronze, []], [brass, []], [velvet, []]]);
  function bar(m, x, y, z, a, b, d) {
    const g = timber(a, b, d).translate(x, y, -z).toNonIndexed();
    g.deleteAttribute('uv');
    parts.get(m).push(g);
  }

  // 1. Deep matte espresso-black velvet cinema masking cleanly hugging the exact screen aperture
  const maskW = .076;
  for (const s of [-1, 1]) {
    bar(velvet, 0, s * (H + maskW / 2), .024, w + 2 * maskW, maskW, .048);
    bar(velvet, s * (W + maskW / 2), 0, .024, maskW, h, .048);
    // Crisp 8 mm burnished antique-brass inner aperture fillet outlining the velvet mask
    bar(brass, 0, s * (H + maskW + .004), .050, w + 2 * maskW + .016, .008, .010);
    bar(brass, s * (W + maskW + .004), 0, .050, .008, h + 2 * maskW, .010);
  }

  // 2. Sleek 2-step sculpted dark patinated cast-bronze Art Deco proscenium surround
  //    (zero wooden planks, zero protruding mantel shelf): outer chamfered bronze cheek +
  //    proud satin inner architrave + whisper-thin inlaid antique-brass Art Deco perimeter rule.
  const inX = W + maskW + .008, inY = H + maskW + .008;
  const sideW = .124, topW = .118, botW = .088;
  const outW = w + 2 * (maskW + .008 + sideW);
  const outH = h + 2 * (maskW + .008) + topW + botW;
  const midY = (topW - botW) / 2;

  for (const s of [-1, 1]) {
    // Outer chamfered bronze backing cheek (z = 0..52 mm)
    bar(bronze, s * (inX + sideW / 2), midY, .026, sideW, outH, .052);
    // Proud satin inner bronze architrave step (z = 0..72 mm)
    bar(bronze, s * (inX + .040), midY, .036, .080, outH - .054, .072);
    // Whisper-thin inlaid antique-brass outer framing rule along each vertical stile
    bar(brass, s * (inX + .082), midY, .062, .006, outH - .096, .009);
  }
  // Top & bottom bronze backing cheeks + proud inner steps + inlaid brass horizontal rules
  bar(bronze, 0, inY + topW / 2, .026, outW, topW, .052);
  bar(bronze, 0, -(inY + botW / 2), .026, outW, botW, .052);
  bar(bronze, 0, inY + .038, .036, outW - .054, .076, .072);
  bar(bronze, 0, -(inY + .030), .036, outW - .054, .060, .072);
  bar(brass,  0, inY + .079, .062, outW - .118, .006, .009);
  bar(brass,  0, -(inY + .063), .062, outW - .118, .006, .009);

  // Subtle sleek stepped Art Deco bronze & brass crown trim (100 mm max depth — crisp shadow line, never a heavy shelf)
  const capY = inY + topW;
  bar(brass,  0, capY + .005, .038, outW + .024, .009, .076);
  bar(bronze, 0, capY + .028, .048, outW + .056, .038, .096);
  bar(brass,  0, capY + .051, .052, outW + .068, .007, .104);
  // Clean low-profile bronze bottom sill ledge meeting the walnut dado chair rail
  const sillY = -(inY + botW);
  bar(bronze, 0, sillY - .014, .042, outW + .032, .028, .084);
  bar(brass,  0, sillY - .002, .044, outW + .018, .006, .086);

  // Four refined Art Deco burnished-brass corner clasps echoing the slide's notched corners
  for (const sx of [-1, 1]) {
    for (const [cy, ch] of [[inY + .046, .044], [-(inY + .036), .038]]) {
      bar(brass, sx * (inX + .046), cy, .074, .044, ch, .008);
      bar(bronze, sx * (inX + .046), cy, .076, .026, ch - .016, .008);
    }
  }

  for (const [material, geos] of parts) {
    const mesh = new T.Mesh(mergeGeometries(geos), material);
    mesh.position.copy(c);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.userData.sunOnly = true;
    parent.add(mesh);
  }
  const slide = intervalSlide(panel);
  parent.add(slide);
  return slide;
}
