// All 99 looks of the Lemo-Opuscar library (github.com/lemomo-ai/lemo-opuscar, MIT for code; style names are
// theirs). Chalkboard is a full port of its slate, frame and chalk. The other 98 are built here from each style's
// published colour rules and medium (paper, ink, phosphor, print, pixels…): a ground, an ink, one accent, a font
// and a "medium" that turns the plain strokes into that material. They are faithful palettes and media, not the
// full film engines of each style.
import { chalkboard } from './chalkboard.js';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const hex = h => { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function rng(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ───────── mask tiles (destination-in): what the medium lets through
const TILES = {};
function tile(kind) {
  if (TILES[kind]) return TILES[kind];
  const S = 256, c = mk(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), R = rng(kind.length * 31 + 7);
  const noise = new Float32Array(S * S); for (let i = 0; i < noise.length; i++) noise[i] = R();
  const blur = (a, r) => { const o = new Float32Array(a.length); for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) { let s = 0, n = 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { s += a[((y + dy + S) % S) * S + ((xx + dx + S) % S)]; n++; } o[y * S + xx] = s / n; } return o; };
  const sm = blur(noise, 1), coarse = blur(noise, 3);
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    const i = y * S + xx; let a = 1;
    if (kind === 'pencil') a = clamp((sm[i] - .3) * 3.2) * .9 + .1;
    else if (kind === 'crayon') a = clamp((coarse[i] - .42) * 7) * .85 + .15;
    else if (kind === 'paper') a = .78 + .22 * sm[i];
    else if (kind === 'halftone') { const cx = (xx % 6) - 2.5, cy = (y % 6) - 2.5; a = clamp(2.6 - Math.hypot(cx, cy)); }
    else if (kind === 'engrave') { a = clamp(1.3 - Math.abs(((xx + y) % 4) - 1.5)) * .85 + .15; }
    else if (kind === 'scan') a = y % 3 === 2 ? .45 : 1;
    else if (kind === 'stipple') a = noise[i] > .45 ? 1 : .1;
    else if (kind === 'woodgrain') a = clamp(.55 + .6 * Math.sin(y * .7 + sm[i] * 6)) * .7 + .3;
    img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = 255; img.data[4 * i + 3] = Math.round(clamp(a) * 255);
  }
  x.putImageData(img, 0, 0); return (TILES[kind] = c);
}
function noiseCanvas(w, h, seed, rgb, aMax) {
  const o = mk(w, h), x = o.getContext('2d'), img = x.createImageData(o.width, o.height), R = rng(seed);
  for (let i = 0; i < o.width * o.height; i++) { const v = R(); img.data[4 * i] = rgb[0]; img.data[4 * i + 1] = rgb[1]; img.data[4 * i + 2] = rgb[2]; img.data[4 * i + 3] = Math.round(v * aMax * 255); }
  x.putImageData(img, 0, 0); return o;
}
// soft copies made by drawing at a fraction of the size (smooth when scaled back up); cheap compared with blur()
const SOFT = new Map();
function soft(layer, f) { let c = SOFT.get(f); if (!c) SOFT.set(f, c = mk(1, 1)); const w = Math.ceil(layer.width / f), h = Math.ceil(layer.height / f); if (c.width !== w) { c.width = w; c.height = h; }
  const x = c.getContext('2d'); x.clearRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(layer, 0, 0, w, h); return c; }
function shadowOf(layer) { const c = soft(layer, 4), x = c.getContext('2d'); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; return c; }
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);

// ───────── a style from a short description
// g: ground {c: colours, kind, frame}, ink, acc, sec, font, med (medium), post (film/crt effects), w (line weight)
function makeStyle(d) {
  const P = { ink: hex(d.ink), accent: hex(d.acc), second: hex(d.sec || d.acc2 || d.acc), red: hex(d.red || '#d9483b'), blue: hex(d.blue || '#3b6fd9'), green: hex('#4aa564') };
  const g = d.g, dark = (() => { const c = hex(g.c[0]); return (c[0] * .3 + c[1] * .55 + c[2] * .15) < 110; })();
  const frame = g.frame || 'none', inset = frame === 'none' ? 0 : frame === 'letterbox' ? 0 : 28;
  const slate = { x: inset ? 64 : 0, y: inset ? 40 : 0, w: inset ? 1792 : 1920, h: inset ? 922 : 1080 };
  return {
    id: d.id, name: d.name, cat: d.cat, credit: `${d.name} look after Lemo-Opuscar’s “${d.name}” style (palette and medium).`,
    font: `"${d.font}", ${d.fallback || 'sans-serif'}`, fontFamily: d.font, lineW: d.w || 1, clean: !!d.clean, musicFont: '"Noto Music", serif', palette: P, dark,
    slate, area: { x: 96, y: 146, w: 1728, h: 784 }, header: { x: 96, y: 52, w: 1728, h: 84 },
    init() {},
    background(ctx) {
      const s = slate, C = [...g.c, ...(g.c2 ? [g.c2] : [])].map(hex);
      ctx.fillStyle = rgba(hex(g.wall || (dark ? '#0c0c0c' : '#d8d4cc'))); ctx.fillRect(0, 0, 1920, 1080);
      if (g.kind === 'gradient' || g.kind === 'sky') { const gr = ctx.createLinearGradient(0, s.y, 0, s.y + s.h); C.forEach((c, i) => gr.addColorStop(i / Math.max(1, C.length - 1), rgba(c))); ctx.fillStyle = gr; }
      else if (g.kind === 'radial') { const gr = ctx.createRadialGradient(960, 540, 80, 960, 540, 1100); gr.addColorStop(0, rgba(C[1] || C[0])); gr.addColorStop(1, rgba(C[0])); ctx.fillStyle = gr; }
      else ctx.fillStyle = rgba(C[0]);
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.save(); ctx.beginPath(); ctx.rect(s.x, s.y, s.w, s.h); ctx.clip();
      const line = (a, w = 1) => { ctx.strokeStyle = rgba(C[1] || P.ink, a); ctx.lineWidth = w; };
      if (g.kind === 'grid' || g.kind === 'blueprint' || g.kind === 'sheet') { const st = g.step || 40; line(g.kind === 'blueprint' ? .22 : .12); ctx.beginPath(); for (let x = s.x; x < s.x + s.w; x += st) { ctx.moveTo(x, s.y); ctx.lineTo(x, s.y + s.h); } for (let y = s.y; y < s.y + s.h; y += st) { ctx.moveTo(s.x, y); ctx.lineTo(s.x + s.w, y); } ctx.stroke();
        if (g.kind === 'blueprint') { line(.32, 1.5); ctx.beginPath(); for (let x = s.x; x < s.x + s.w; x += st * 5) { ctx.moveTo(x, s.y); ctx.lineTo(x, s.y + s.h); } for (let y = s.y; y < s.y + s.h; y += st * 5) { ctx.moveTo(s.x, y); ctx.lineTo(s.x + s.w, y); } ctx.stroke(); } }
      if (g.kind === 'dots') { ctx.fillStyle = rgba(C[1] || P.ink, .22); for (let x = s.x + 10; x < s.x + s.w; x += g.step || 30) for (let y = s.y + 10; y < s.y + s.h; y += g.step || 30) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 6.29); ctx.fill(); } }
      if (g.kind === 'lines') { line(.18); ctx.beginPath(); for (let y = s.y + 60; y < s.y + s.h; y += 36) { ctx.moveTo(s.x, y); ctx.lineTo(s.x + s.w, y); } ctx.stroke(); }
      if (g.kind === 'stripes') { ctx.fillStyle = rgba(C[1], .5); for (let x = s.x - s.h; x < s.x + s.w; x += 90) { ctx.beginPath(); ctx.moveTo(x, s.y + s.h); ctx.lineTo(x + 40, s.y + s.h); ctx.lineTo(x + 40 + s.h, s.y); ctx.lineTo(x + s.h, s.y); ctx.fill(); } }
      if (g.kind === 'sunburst') { ctx.fillStyle = rgba(C[1], .55); for (let i = 0; i < 24; i += 2) { const a0 = i / 24 * 6.283, a1 = (i + 1) / 24 * 6.283; ctx.beginPath(); ctx.moveTo(960, 560); ctx.lineTo(960 + Math.cos(a0) * 2000, 560 + Math.sin(a0) * 2000); ctx.lineTo(960 + Math.cos(a1) * 2000, 560 + Math.sin(a1) * 2000); ctx.fill(); } }
      if (g.kind === 'halftone') { ctx.fillStyle = rgba(C[1], .5); for (let y = s.y; y < s.y + s.h; y += 14) for (let x = s.x + ((y / 14) % 2) * 7; x < s.x + s.w; x += 14) { ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.29); ctx.fill(); } }
      if (g.kind === 'stars') { const R = rng(3); for (let i = 0; i < 260; i++) { ctx.fillStyle = rgba(C[1] || [255, 255, 255], .2 + R() * .6); ctx.fillRect(s.x + R() * s.w, s.y + R() * s.h, 1.6, 1.6); } }
      if (g.kind === 'map') { ctx.strokeStyle = rgba(C[1], .25); ctx.lineWidth = 1; const R = rng(9); for (let k = 0; k < 14; k++) { ctx.beginPath(); let x = s.x, y = s.y + R() * s.h; ctx.moveTo(x, y); while (x < s.x + s.w) { x += 40; y += (R() - .5) * 30; ctx.lineTo(x, y); } ctx.stroke(); } }
      if (g.grain !== 0) ctx.drawImage(noiseCanvas(480, 270, 5, dark ? [255, 255, 255] : [60, 50, 40], dark ? .035 : .06), s.x, s.y, s.w, s.h);
      if (g.vignette) { const vg = ctx.createRadialGradient(960, 540, 300, 960, 540, 1150); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${g.vignette})`); ctx.fillStyle = vg; ctx.fillRect(s.x, s.y, s.w, s.h); }
      ctx.restore();
      if (frame === 'thin') { ctx.strokeStyle = rgba(P.ink, .6); ctx.lineWidth = 2; ctx.strokeRect(s.x, s.y, s.w, s.h); }
      if (frame === 'heavy') { ctx.strokeStyle = rgba(P.ink); ctx.lineWidth = 8; ctx.strokeRect(s.x - 4, s.y - 4, s.w + 8, s.h + 8); }
      if (frame === 'gold') { ctx.strokeStyle = rgba(hex('#c9a24a')); ctx.lineWidth = 10; ctx.strokeRect(s.x - 5, s.y - 5, s.w + 10, s.h + 10); ctx.lineWidth = 2; ctx.strokeRect(s.x + 8, s.y + 8, s.w - 16, s.h - 16); }
      if (frame === 'bezel') { ctx.strokeStyle = '#222'; ctx.lineWidth = 40; ctx.beginPath(); ctx.roundRect(s.x - 20, s.y - 20, s.w + 40, s.h + 40, 40); ctx.stroke(); }
      if (frame === 'enamel') { ctx.strokeStyle = '#9aa0a3'; ctx.lineWidth = 14; ctx.strokeRect(s.x - 7, s.y - 7, s.w + 14, s.h + 14); }
      if (frame === 'letterbox') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1920, 36); ctx.fillRect(0, 1044, 1920, 36); }
    },
    finish(layer, ctx, k = 1, tv = 0) {
      const lc = layer.getContext('2d'), med = d.med || 'pen';
      const mask = kind => { lc.save(); lc.setTransform(k, 0, 0, k, 0, 0); lc.globalCompositeOperation = 'destination-in'; lc.fillStyle = lc.createPattern(tile(kind), 'repeat'); lc.fillRect(0, 0, 1920, 1080); lc.restore(); };
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      const blend = !dark && d.multiply !== false ? 'multiply' : 'source-over';
      if (med === 'clean') { const sh = shadowOf(layer); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = dark ? .45 : .16; ctx.drawImage(sh, 0, 3 * k, layer.width, layer.height); ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0); }
      else if (med === 'pen') { ctx.globalCompositeOperation = blend; ctx.drawImage(layer, 0, 0); }
      else if (['pencil', 'crayon', 'paper', 'halftone', 'engrave', 'stipple', 'woodgrain'].includes(med)) { mask(med); ctx.globalCompositeOperation = blend; ctx.drawImage(layer, 0, 0); }
      else if (med === 'brush') { ctx.globalCompositeOperation = blend; ctx.globalAlpha = .5; ctx.drawImage(soft(layer, 4), 0, 0, layer.width, layer.height); ctx.globalAlpha = .9; ctx.drawImage(layer, 0, 0); }
      else if (med === 'marker') { ctx.globalCompositeOperation = blend; ctx.globalAlpha = .88; ctx.drawImage(layer, 0, 0); ctx.globalAlpha = .25; ctx.drawImage(soft(layer, 2), 0, 0, layer.width, layer.height); }
      else if (med === 'glow' || med === 'phosphor') { if (med === 'phosphor') mask('scan'); ctx.globalCompositeOperation = 'lighter';
        const q8 = soft(layer, 8), q3 = soft(layer, 3);
        ctx.globalAlpha = med === 'glow' ? .9 : .7; ctx.drawImage(q8, 0, 0, layer.width, layer.height); ctx.globalAlpha = .7; ctx.drawImage(q3, 0, 0, layer.width, layer.height); ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0); }
      else if (med === 'print') { ctx.globalCompositeOperation = blend; ctx.globalAlpha = .55; ctx.drawImage(layer, 3 * k, 2 * k); ctx.globalAlpha = 1; mask('paper'); ctx.drawImage(layer, 0, 0); }
      else if (med === 'cut') { ctx.globalCompositeOperation = 'source-over'; const sh = shadowOf(layer); ctx.globalAlpha = .35; ctx.drawImage(sh, 4 * k, 6 * k, layer.width, layer.height); ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0); }
      else if (med === 'pixel' || med === 'dither') {
        const f = Math.max(1, (d.px || 3) * k), sw = Math.round(layer.width / f), sh = Math.round(layer.height / f), sc = this._small ||= mk(sw, sh);
        if (sc.width !== sw) { sc.width = sw; sc.height = sh; }
        const sx = sc.getContext('2d', { willReadFrequently: med === 'dither' }); sx.clearRect(0, 0, sw, sh); sx.imageSmoothingEnabled = true; sx.drawImage(layer, 0, 0, sw, sh);
        if (med === 'dither') { const im = sx.getImageData(0, 0, sw, sh), a = im.data; for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const i = 4 * (y * sw + x); a[i + 3] = a[i + 3] / 255 > BAYER[(y & 3) * 4 + (x & 3)] ? 255 : 0; } sx.putImageData(im, 0, 0); }
        else { const im = sx.getImageData(0, 0, sw, sh), a = im.data; for (let i = 3; i < a.length; i += 4) a[i] = a[i] > 40 ? 255 : 0; sx.putImageData(im, 0, 0); }
        ctx.imageSmoothingEnabled = false; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(sc, 0, 0, layer.width, layer.height); ctx.imageSmoothingEnabled = true;
      }
      ctx.restore();
      if (d.post && tv >= 0) this.post(ctx, k, tv);
    },
    post(ctx, k, tv) {
      const p = d.post, fr = Math.floor(tv * 24);
      ctx.save(); ctx.setTransform(k, 0, 0, k, 0, 0);
      if (p.includes('scan')) { ctx.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < 1080; y += 4) ctx.fillRect(0, y, 1920, 1.6); }
      if (p.includes('film')) { const R = rng(fr + 1); ctx.fillStyle = `rgba(0,0,0,${.04 + R() * .06})`; ctx.fillRect(0, 0, 1920, 1080);
        ctx.strokeStyle = `rgba(${dark ? '255,250,235' : '30,24,18'},${.25 + R() * .2})`; ctx.lineWidth = 1; for (let i = 0; i < 2; i++) { if (R() < .5) continue; const x = R() * 1920; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (R() - .5) * 20, 1080); ctx.stroke(); }
        for (let i = 0; i < 6; i++) { ctx.fillStyle = `rgba(${dark ? '255,250,235' : '20,16,12'},${R() * .35})`; ctx.beginPath(); ctx.arc(R() * 1920, R() * 1080, R() * 3, 0, 6.29); ctx.fill(); } }
      if (p.includes('vhs')) { const R = rng(fr + 7); ctx.fillStyle = 'rgba(255,255,255,.04)'; ctx.fillRect(0, R() * 1080, 1920, 6 + R() * 20); }
      if (p.includes('vignette')) { const vg = ctx.createRadialGradient(960, 540, 300, 960, 540, 1150); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, 1920, 1080); }
      ctx.restore();
    },
  };
}

// id, name, category, ground, ink, accent, second, font, medium, extra
const L = (id, name, cat, g, ink, acc, sec, font, med, x = {}) => ({ id, name, cat, g, ink, acc, sec, font, med, ...x });
const SANS = 'Inter', TIGHT = 'Inter Tight', HAND = 'Patrick Hand', MONO = 'IBM Plex Mono';
const DEFS = [
  // Polished: clean vector look, no hand wobble, no grain, no chalkboard
  L('polished-midnight', 'Polished — Midnight', 'Polished (not hand-drawn)', { c: ['#151a24', '#0b0e14'], kind: 'gradient', grain: 0 }, '#e9edf3', '#4cc2ff', '#9aa6b8', SANS, 'clean', { clean: true, w: 1 }),
  L('polished-light', 'Polished — Light', 'Polished (not hand-drawn)', { c: ['#ffffff', '#eef1f5'], kind: 'gradient', grain: 0, wall: '#e6e9ee' }, '#1f2733', '#2f6fe4', '#6b7686', SANS, 'clean', { clean: true, w: 1 }),
  L('polished-graphite', 'Polished — Graphite', 'Polished (not hand-drawn)', { c: ['#2a2d33', '#16181c'], kind: 'radial', grain: 0 }, '#f1f1f1', '#ff8a3d', '#a3a7ae', SANS, 'clean', { clean: true, w: 1 }),
  L('polished-studio', 'Polished — Studio Gold', 'Polished (not hand-drawn)', { c: ['#0e0e10', '#050506'], kind: 'gradient', grain: 0 }, '#f5f1e8', '#e8b84a', '#a59f93', SANS, 'clean', { clean: true, w: 1 }),
  L('polished-ocean', 'Polished — Ocean', 'Polished (not hand-drawn)', { c: ['#0f3a52', '#0a2233'], kind: 'gradient', grain: 0 }, '#eaf6fb', '#5fe0c3', '#9cc3d3', SANS, 'clean', { clean: true, w: 1 }),
  L('polished-paper', 'Polished — Soft Paper', 'Polished (not hand-drawn)', { c: ['#faf7f2', '#f1ece3'], kind: 'gradient', grain: 0, wall: '#ece6dc' }, '#2b2a28', '#d0532f', '#7d776d', SANS, 'clean', { clean: true, w: 1 }),
  // Edit & Documentary
  L('caption-news', 'Caption News', 'Edit & Documentary', { c: ['#111214'] }, '#f2f2f0', '#ffcc00', '#9aa0a6', 'Oswald', 'pen', { post: 'vignette' }),
  L('newsreel', '1920s Newsreel', 'Edit & Documentary', { c: ['#2b2824', '#1a1815'], kind: 'radial', vignette: .55, frame: 'letterbox' }, '#f3eee4', '#e8d9a8', '#d6cfc0', 'Limelight', 'pen', { post: 'film' }),
  L('countdown', 'Live Countdown Split-screen', 'Edit & Documentary', { c: ['#06080A'] }, '#F2F5F7', '#FF5B1F', '#7C878D', 'Share Tech Mono', 'pen'),
  L('city-symphony', 'City Symphony', 'Edit & Documentary', { c: ['#0d0d0c'], vignette: .4 }, '#EDE8DF', '#D9772F', '#B0AAA0', 'Josefin Sans', 'pen', { post: 'film' }),
  L('visual-investigation', 'Visual Investigation', 'Edit & Documentary', { c: ['#0B0C0E'], kind: 'grid', step: 60 }, '#ECEAE4', '#FF4A2E', '#8B9097', SANS, 'pen'),
  L('kino-montage', 'Constructivist Montage', 'Edit & Documentary', { c: ['#EDE4D0'] }, '#141210', '#D52B1E', '#141210', 'Rubik Mono One', 'print'),
  L('telestrator', 'Sports Telestrator', 'Edit & Documentary', { c: ['#1f5a2e', '#2a6b38'], kind: 'stripes' }, '#ffffff', '#ffd400', '#5fd3ff', 'Oswald', 'marker', { multiply: false }),
  L('news-package', 'Broadcast News Package', 'Edit & Documentary', { c: ['#0a1a3a', '#12305e'], kind: 'gradient' }, '#ffffff', '#e2231a', '#9fc3ff', TIGHT, 'pen'),
  // Painting & Illustration
  L('crayon-book', 'Crayon Picture Book', 'Painting & Illustration', { c: ['#fbf6ea'] }, '#3a2f6b', '#e8553d', '#f2b632', 'Gochi Hand', 'crayon'),
  L('watercolor', 'Watercolor Brush', 'Painting & Illustration', { c: ['#f7f2e7'] }, '#2e2a26', '#d0563a', '#5a8fb8', 'Caveat', 'brush'),
  L('impasto', 'Impasto Oil Painting', 'Painting & Illustration', { c: ['#3b2f2a', '#5a4436'], kind: 'radial' }, '#f1e2c2', '#f0a03a', '#7fb0c9', 'Playfair Display', 'brush', { fallback: 'serif', multiply: false }),
  L('urban-sketch', 'Urban Sketch · Pen & Wash', 'Painting & Illustration', { c: ['#f6f0e2'] }, '#3a2a1e', '#c4563c', '#6f7fb0', 'Caveat', 'brush'),
  L('colored-pencil', 'Colored-Pencil Science Illustration', 'Painting & Illustration', { c: ['#F8F4EA'] }, '#4D3018', '#BD763B', '#5E8A3A', 'Kalam', 'pencil'),
  // Sketch & Board
  L('one-line', 'One-line Drawing', 'Sketch & Board', { c: ['#f7f3ec'] }, '#1D1A17', '#d23b2b', '#1D1A17', 'Caveat', 'pen'),
  L('whiteboard', 'Whiteboard Explainer', 'Sketch & Board', { c: ['#fbfcfd'], frame: 'enamel' }, '#1d2633', '#e2402f', '#2a62c9', 'Kalam', 'marker'),
  L('sketchnote', 'Sketchnote', 'Sketch & Board', { c: ['#fbf8f2'], kind: 'dots', step: 28, c2: '#bdb4a6' }, '#1e1c1a', '#e8833a', '#3f8fb0', 'Patrick Hand', 'marker'),
  L('stick-explainer', 'Stick-figure Explainer', 'Sketch & Board', { c: ['#f6f2ea'] }, '#1f1d1b', '#e24a2c', '#7a7672', 'Patrick Hand', 'pen'),
  L('ipad-sketch', 'Tablet Sketch Explainer', 'Sketch & Board', { c: ['#f6efe2'] }, '#4a4038', '#ee6c4d', '#e9b949', 'Caveat', 'pencil'),
  L('marker-paper', 'Marker on Paper', 'Sketch & Board', { c: ['#fbf9f4'] }, '#111111', '#d6322b', '#2457c5', 'Permanent Marker', 'marker'),
  // Traditional crafts
  L('ink-wash', 'Chinese Ink Wash', 'Traditional Crafts', { c: ['#efe8d8'] }, '#1b1a18', '#B02E22', '#6d6a64', 'Ma Shan Zheng', 'brush', { fallback: 'serif' }),
  L('shadow-puppet', 'Shadow Puppetry', 'Traditional Crafts', { c: ['#f1b45a', '#c86a24'], kind: 'radial', vignette: .5 }, '#2a160c', '#a8261c', '#3f6a3a', 'Cinzel', 'cut', { fallback: 'serif' }),
  L('ukiyoe', 'Ukiyo-e', 'Traditional Crafts', { c: ['#efe3c8'], kind: 'gradient', c2: '#f3ead5' }, '#1f2a44', '#c0392b', '#2f5d8a', 'Noto Serif JP', 'woodgrain', { fallback: 'serif' }),
  L('papercut-red', 'Red Paper-cut', 'Traditional Crafts', { c: ['#f6e7c8'] }, '#d2201f', '#a01418', '#e0a030', 'Ma Shan Zheng', 'cut', { fallback: 'serif' }),
  L('paper-lantern', 'Paper-cut Lightbox', 'Traditional Crafts', { c: ['#ffe1a8', '#f29d52', '#7a3b52'], kind: 'gradient' }, '#2b1530', '#fff2c8', '#f6c35e', 'Josefin Sans', 'cut', { multiply: false }),
  L('stained-glass', 'Stained Glass', 'Traditional Crafts', { c: ['#16307a', '#0c1d52'], kind: 'radial' }, '#e9f2d8', '#e0303f', '#f2c14e', 'Cinzel', 'glow', { fallback: 'serif', w: 1.6 }),
  L('gilded-illumination', 'Gilded Illumination', 'Traditional Crafts', { c: ['#1d3b8a'], frame: 'gold' }, '#f5ecd2', '#d4a73c', '#c43a2a', 'UnifrakturMaguntia', 'pen', { fallback: 'serif' }),
  // Print
  L('risograph', 'Risograph Print', 'Print & Printmaking', { c: ['#F4EEE2'] }, '#2a49b8', '#ff48b0', '#ffd23f', 'Space Grotesk', 'print'),
  L('halftone-dossier', 'Halftone Dossier', 'Print & Printmaking', { c: ['#ede4cf'], kind: 'halftone', c2: '#e3d6b8' }, '#1d2b4a', '#e0482d', '#f2b632', 'Special Elite', 'halftone', { fallback: 'monospace' }),
  L('woodcut', 'Woodcut Print', 'Print & Printmaking', { c: ['#efe6d2'] }, '#141210', '#c23a2b', '#141210', 'Cinzel', 'woodgrain', { fallback: 'serif' }),
  L('engraving', 'Copperplate Engraving', 'Print & Printmaking', { c: ['#f1ead8'] }, '#1f1a14', '#7a5a3a', '#4a6a7a', 'Playfair Display', 'engrave', { fallback: 'serif' }),
  L('silkscreen-poster', 'Silkscreen Travel Poster', 'Print & Printmaking', { c: ['#f6d9a8', '#e8835a', '#2e4a6b'], kind: 'gradient' }, '#1e2a3a', '#f25c2a', '#fff1d0', 'Bebas Neue', 'print', { multiply: false }),
  L('printed-long-take', 'Scratchboard Long Take', 'Print & Printmaking', { c: ['#14110e'] }, '#f2ead8', '#c8321f', '#f2ead8', 'Cinzel', 'engrave', { fallback: 'serif' }),
  L('pop-art', 'Pop Art', 'Print & Printmaking', { c: ['#ffe23a', '#ffd000'], kind: 'halftone' }, '#111111', '#e8202a', '#1d5bd6', 'Bangers', 'halftone', { multiply: false }),
  L('vintage-collage', 'Vintage Engraving Collage', 'Print & Printmaking', { c: ['#ecdfc4'] }, '#231c16', '#b8442e', '#2f7a78', 'Abril Fatface', 'engrave', { fallback: 'serif' }),
  // Graphic & Type
  L('swiss-motion', 'Swiss Motion Graphics', 'Graphic & Type', { c: ['#f2f0eb'], kind: 'grid', step: 120 }, '#111111', '#e3261b', '#8a8a8a', TIGHT, 'pen'),
  L('spy-titles', '60s Spy Title Sequence', 'Graphic & Type', { c: ['#e8a33d'] }, '#141210', '#d8322a', '#f3e6c8', 'Abril Fatface', 'cut', { fallback: 'serif', multiply: false }),
  L('art-deco', 'Art Deco', 'Graphic & Type', { c: ['#14110d'], frame: 'gold' }, '#f0e6cc', '#d4af37', '#2e8b7a', 'Poiret One', 'pen'),
  L('pictogram-motion', 'Pictogram Motion', 'Graphic & Type', { c: ['#1f6fb2'] }, '#ffffff', '#ffd23f', '#9fd0ff', 'Josefin Sans', 'pen'),
  L('bauhaus-shapes', 'Bauhaus Shapes', 'Graphic & Type', { c: ['#f1ebdd'] }, '#1b1b1b', '#e03a2f', '#2a5db0', 'Josefin Sans', 'pen', { sec: '#f0b429' }),
  L('flat-space-explainer', 'Scale Zoom Explainer', 'Graphic & Type', { c: ['#0e1838'], kind: 'stars', c2: '#b8c6ff' }, '#e9eeff', '#ffd23f', '#6ee0b0', 'Fredoka', 'pen'),
  L('text-flash-cuts', 'Text Flash Cuts', 'Graphic & Type', { c: ['#0a0a0c'] }, '#f2efe8', '#d4162b', '#8d8a84', 'Archivo Black', 'pen'),
  L('silhouette-rhythm', 'Silhouette Rhythm', 'Graphic & Type', { c: ['#f6b042', '#e8603c', '#9c2f6a'], kind: 'sky' }, '#1a0f22', '#fff1c4', '#1a0f22', 'Bebas Neue', 'cut', { multiply: false }),
  // Line diagrams
  L('blueprint', 'Blueprint', 'Line Diagrams', { c: ['#1d4a8f', '#ffffff'], kind: 'blueprint', step: 24 }, '#f4f8ff', '#ff4b3e', '#bcd6ff', 'Architects Daughter', 'pen'),
  L('iso-infographic', 'Isometric Infographic', 'Line Diagrams', { c: ['#eef1f4'] }, '#1f2a37', '#ff6b4a', '#3aa0d8', 'Space Grotesk', 'pen'),
  L('teardown', 'Exploded Teardown', 'Line Diagrams', { c: ['#16181b'], vignette: .4 }, '#f2eee6', '#ff8a3d', '#a9b0b8', SANS, 'pen'),
  L('hardcore-info', 'Line-Art Cutaway', 'Line Diagrams', { c: ['#f7f4ee', '#1a1a1a'], kind: 'grid', step: 40 }, '#1a1a1a', '#e2421f', '#6d6a66', TIGHT, 'pen'),
  L('precise-mechanism', 'Color-Coded Mechanism', 'Line Diagrams', { c: ['#f3efe6'] }, '#2a2a2a', '#d8a531', '#7a9a7e', SANS, 'pen', { sec: '#8b7fa8' }),
  L('instruction-manual', 'Instruction Manual Art', 'Line Diagrams', { c: ['#F4F1EA'] }, '#1E1D1B', '#F2C230', '#DCD7CC', 'Archivo', 'pen'),
  L('pen-plotter', 'Pen Plotter', 'Line Diagrams', { c: ['#F1ECDF'] }, '#20242c', '#d9452b', '#3b7f9a', 'Share Tech Mono', 'pen', { w: .8 }),
  L('assembly-line-diagram', 'Assembly-Line Diagram', 'Line Diagrams', { c: ['#f2ede3'] }, '#1f1d1a', '#e07a2e', '#3c8d8f', 'Archivo', 'pen'),
  // Cartoons
  L('rubber-hose', '1930s Rubber Hose Cartoon', 'Cartoons', { c: ['#9c9a94', '#77756f'], kind: 'radial', vignette: .6 }, '#0d0d0d', '#ffffff', '#3a3a3a', 'Limelight', 'pen', { post: 'film' }),
  L('cel-anime-80s', '80s Cel Anime', 'Cartoons', { c: ['#ff9a8b', '#6a4c93', '#1d2d5c'], kind: 'sky' }, '#fff6ea', '#ff3e6c', '#6ef0ff', 'Rubik', 'pen', { multiply: false }),
  L('scifi-toon', 'Sci-Fi Sitcom Toon', 'Cartoons', { c: ['#6fd0c9'] }, '#1b1b2a', '#7cfc5a', '#ff7aa8', 'Fredoka', 'pen', { w: 1.3 }),
  L('midcentury-toon', 'Mid-century Cartoon', 'Cartoons', { c: ['#f0e2c4'] }, '#2a2420', '#e0663a', '#3f9a9a', 'Fredoka', 'pen'),
  L('comic-history', 'Comic History Cartoon', 'Cartoons', { c: ['#efe6d0'] }, '#1e1b18', '#3e6fb0', '#9a9488', 'Bangers', 'halftone'),
  L('manga-panels', 'Manga Panels', 'Cartoons', { c: ['#F3F0E8'], frame: 'heavy' }, '#121212', '#F03C1E', '#121212', 'Bangers', 'halftone'),
  // Games
  L('pixel-rpg', '16-bit Pixel RPG', 'Games', { c: ['#1b2a4a'], frame: 'heavy' }, '#f8f8f0', '#ffcf3a', '#7ad2ff', 'Press Start 2P', 'pixel', { px: 3, multiply: false, w: 1.8 }),
  L('hd-2d', '2.5D Pixel Art', 'Games', { c: ['#2b3350', '#5c4a6e'], kind: 'gradient', vignette: .5 }, '#f3e9d2', '#ffb347', '#9ad1ff', 'Press Start 2P', 'pixel', { px: 2, w: 1.6 }),
  L('microgame', 'Microgame Frenzy', 'Games', { c: ['#5b2bd1', '#7a4cf0'], kind: 'sunburst' }, '#ffffff', '#ffe23a', '#3dff9a', 'Bangers', 'pen', { multiply: false }),
  L('game-show', 'Rhythm Game Show', 'Games', { c: ['#ff4f9a', '#ff86bf'], kind: 'sunburst' }, '#1a1030', '#ffe23a', '#3dd6ff', 'Fredoka', 'pen', { multiply: false }),
  // Film & Tape
  L('ascii-crt', 'CRT ASCII Terminal', 'Film & Tape', { c: ['#0a0700', '#140e02'], kind: 'radial', frame: 'bezel' }, '#ffb000', '#e8f4ff', '#a86f00', 'VT323', 'phosphor', { post: 'scan,vignette' }),
  L('silent-film', '1920s Silent Film', 'Film & Tape', { c: ['#3a352e', '#1d1a16'], kind: 'radial', vignette: .6 }, '#efe8d8', '#ffffff', '#bdb4a2', 'Playfair Display', 'pen', { fallback: 'serif', post: 'film' }),
  L('backrooms', 'Liminal Found Footage', 'Film & Tape', { c: ['#c9b458', '#b19d45'], kind: 'gradient' }, '#2e2812', '#e8322a', '#4a4120', 'VT323', 'pen', { post: 'vhs,vignette' }),
  L('scratch-film', 'Scratch Film', 'Film & Tape', { c: ['#050403'] }, '#FFF4DC', '#e2502a', '#5fb7d4', 'Special Elite', 'glow', { fallback: 'monospace', post: 'film' }),
  L('double-exposure', 'Double Exposure', 'Film & Tape', { c: ['#d9d6cf', '#8c8a85'], kind: 'gradient' }, '#141414', '#f0a23a', '#5a5a5a', 'Playfair Display', 'brush', { fallback: 'serif' }),
  // Screens & Interfaces
  L('dark-keynote', 'Dark Tech Keynote', 'Screens & Interfaces', { c: ['#0b0d12', '#151924'], kind: 'radial' }, '#e8ecf4', '#4f8dff', '#8a93a6', TIGHT, 'glow'),
  L('living-screencast', 'Mascot Screencast', 'Screens & Interfaces', { c: ['#f4f5f7'], frame: 'thin' }, '#1f2328', '#7c5cff', '#8b949e', SANS, 'pen'),
  L('hologram-hud', 'Sci-fi Hologram HUD', 'Screens & Interfaces', { c: ['#03121a', '#06202c'], kind: 'radial' }, '#7ff5e0', '#ff8a3d', '#3aa8c0', 'Orbitron', 'glow', { post: 'scan' }),
  L('desktop-flythrough', 'Tabletop App Flythrough', 'Screens & Interfaces', { c: ['#e9edf2'], kind: 'dots', step: 26 }, '#1e2430', '#ff6a3d', '#6b7a90', SANS, 'pen'),
  L('spreadsheet', 'Spreadsheet Film', 'Screens & Interfaces', { c: ['#ffffff', '#d7dde4'], kind: 'sheet', step: 32 }, '#202124', '#1e8e3e', '#d93025', 'Roboto Mono', 'pen'),
  L('one-bit-dither', '1-bit Dither', 'Screens & Interfaces', { c: ['#e8e6dc'] }, '#151515', '#151515', '#151515', 'VT323', 'dither', { px: 2, w: 1.5 }),
  // Light & Lines
  L('circuit-board', 'Circuit Board', 'Light & Lines', { c: ['#0e3b22', '#155232'], kind: 'radial' }, '#f2f0e0', '#ffb43a', '#d4a64a', 'Share Tech Mono', 'glow'),
  L('firefly-pointillism', 'Firefly Pointillism', 'Light & Lines', { c: ['#050708', '#060907'], kind: 'gradient' }, '#B2A076', '#F5ECC6', '#6f9a8a', 'Josefin Sans', 'glow'),
  L('flow-field', 'Flow-field Wind Lines', 'Light & Lines', { c: ['#ECE0C4', '#262C38'], kind: 'map' }, '#262C38', '#d8431f', '#c98a2b', 'Josefin Sans', 'pen', { w: .9 }),
  L('oscilloscope-math', 'Oscilloscope Math', 'Light & Lines', { c: ['#020a04', '#1e5a2e'], kind: 'grid', step: 90, frame: 'bezel' }, '#5dff8a', '#ffb43a', '#b8ffc8', 'Share Tech Mono', 'phosphor', { post: 'vignette' }),
  L('neon-tubes', 'Neon Tubes', 'Light & Lines', { c: ['#0b0a12', '#15121f'], kind: 'radial' }, '#ff4fd8', '#3df2ff', '#ffe23a', 'Monoton', 'glow', { w: 1.4 }),
  // 3D & Miniature
  L('brick-toy', 'Brick Toy', '3D & Miniature', { c: ['#3f8f3f'], kind: 'dots', step: 24, c2: '#2f6f2f' }, '#ffffff', '#ffd500', '#e3000b', 'Fredoka', 'pen', { w: 1.3, multiply: false }),
  L('paper-popup', 'Paper Pop-up Book', '3D & Miniature', { c: ['#f6ecd6'] }, '#4a2e1e', '#e04a3a', '#f2b632', 'Fredoka', 'cut'),
  L('tilt-shift', 'Tilt-Shift Miniature', '3D & Miniature', { c: ['#8fc76b', '#5aa04a'], kind: 'gradient', vignette: .35 }, '#ffffff', '#ff5a3a', '#ffe14d', 'Fredoka', 'pen', { multiply: false }),
  L('lowpoly-island', 'Low-poly Isometric Island', '3D & Miniature', { c: ['#bfe3f0', '#f3e1b8'], kind: 'gradient' }, '#2e3b4e', '#ff7a59', '#4aa58c', 'Fredoka', 'pen'),
  L('glass-product', 'Glass Product Render', '3D & Miniature', { c: ['#0c0d10', '#1b1d24'], kind: 'radial' }, '#e6e9ef', '#8fd3ff', '#b9a3ff', TIGHT, 'glow'),
  L('memphis-diorama', 'Memphis Diorama', '3D & Miniature', { c: ['#FFFCF6'], kind: 'dots', step: 34, c2: '#ffb3c7' }, '#25214A', '#ff4f8b', '#1fc8b0', 'Fredoka', 'pen', { sec: '#ffcf3a' }),
  L('isometric-picture-book', 'Isometric People Scene', '3D & Miniature', { c: ['#f3ecdf'] }, '#2a2724', '#ff6a3d', '#4f9ad0', 'Fredoka', 'pen'),
  L('crayon-world', 'Crayon World 3D', '3D & Miniature', { c: ['#fbf7ec'] }, '#3b2b5e', '#ef5b3a', '#3fa0d8', 'Gochi Hand', 'crayon'),
  // Instruments & Evidence
  L('satellite-briefing', 'Satellite Briefing', 'Instruments & Evidence', { c: ['#3a3d40', '#55595d'], kind: 'map' }, '#f4f4f2', '#ffb02e', '#8fb8d8', MONO, 'pen'),
  L('briefing-board', 'Engineering Briefing Board', 'Instruments & Evidence', { c: ['#f4f3ef'], frame: 'enamel' }, '#2b2b2b', '#c62828', '#1f5fae', 'Architects Daughter', 'pencil'),
  L('lidar-survey', 'LiDAR Survey', 'Instruments & Evidence', { c: ['#05080b'] }, '#cfe8e0', '#ffb43a', '#3f8f86', 'Share Tech Mono', 'stipple'),
  L('microscope', 'Under the Microscope', 'Instruments & Evidence', { c: ['#f7f2ea', '#d9cfc0'], kind: 'radial', vignette: .7 }, '#2a2622', '#2fd3a0', '#b83a5a', SANS, 'brush'),
  L('archive-lighttable', 'Archive Light Table', 'Instruments & Evidence', { c: ['#f6f8fa', '#dfe6ec'], kind: 'radial' }, '#1d1f22', '#ff6a1a', '#8a9099', 'Special Elite', 'pen', { fallback: 'monospace' }),
  L('security-xray', 'Security X-ray', 'Instruments & Evidence', { c: ['#0a1124'] }, '#cfe3ff', '#ffb02e', '#3fa8ff', 'Share Tech Mono', 'glow'),
  L('dark-documentary', 'Radar Sweep Documentary', 'Instruments & Evidence', { c: ['#000000'] }, '#B3DBFF', '#F2C48D', '#FF8C78', 'Share Tech Mono', 'phosphor'),
  L('thermal-camera', 'Thermal Camera', 'Instruments & Evidence', { c: ['#1a0638', '#4a0a5c'], kind: 'gradient' }, '#ffe9a8', '#ffffff', '#ff7a2a', 'Share Tech Mono', 'glow', { post: 'vignette' }),
  // Data & Maps
  L('dataviz', 'Data Storytelling', 'Data & Maps', { c: ['#f7f3ea'] }, '#1f1f1f', '#b2182b', '#2166ac', 'Libre Franklin', 'pen'),
  L('white-model', 'Projection-Mapped Model', 'Data & Maps', { c: ['#0d0f12', '#1d2026'], kind: 'radial' }, '#f2f4f6', '#ffb02e', '#5ad1ff', SANS, 'glow'),
  L('data-physical', 'Data Physicalization', 'Data & Maps', { c: ['#e8e4dc', '#d6d0c4'], kind: 'gradient' }, '#2b2a28', '#ff6a1a', '#4f9a9a', SANS, 'pen'),
  L('transit-map', 'Transit Map', 'Data & Maps', { c: ['#f6f3ec'] }, '#1d1d1b', '#e4002b', '#0072ce', 'Josefin Sans', 'pen', { w: 1.3 }),
  L('map-explainer', '3D Map Explainer', 'Data & Maps', { c: ['#2a3a32', '#3a4c40'], kind: 'map' }, '#f4efe2', '#ffb02e', '#4fc6b8', SANS, 'pen'),
  L('pip-simulation', 'Blob Simulation', 'Data & Maps', { c: ['#f7f4ee'], kind: 'dots', step: 40 }, '#2b2b3a', '#F2604A', '#4A6FE3', 'Fredoka', 'pen', { sec: '#8B67D6' }),
];
export const STYLES = [chalkboard, ...DEFS.map(makeStyle)];
export const STYLE_FONTS = [...new Set(STYLES.map(s => s.fontFamily).filter(Boolean))];
export const styleById = id => STYLES.find(s => s.id === id) || chalkboard;
