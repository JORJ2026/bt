// Chalkboard style. The slate, wood frame, chalk tray, chalk colours and the chalk "tooth" (grain that decides which
// specks of the board take the chalk) are ported from Lemo-Opuscar's Chalkboard style
// (github.com/lemomo-ai/lemo-opuscar, styles/chalkboard/demo/js/stage.js, r2d.js, chalk.js; MIT License,
// Copyright (c) 2026 SecondFirst Pty Ltd, trading as LemoLab), adapted to a fixed 16:9 classroom shot.
//
// A style supplies: palette, fonts, background(ctx), area (where instruments go, in 1920×1080 units),
// and finish(layer, ctx) that turns a layer drawn with flat strokes into this medium.
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t;
function rng(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const h1 = (i, s = 0) => { const n = Math.sin(i * 127.1 + s * 311.7 + 74.7) * 43758.5453; return n - Math.floor(n); };
const n1 = (x, s = 0) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return lerp(h1(i, s), h1(i + 1, s), u); };
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// the slate's grain: a periodic value-noise tile (Opuscar r2d.js GRAIN), here 512 px square
const TS = 512;
function periodicNoise(cells, seed) {
  const R = rng(seed), g = new Float32Array(cells * cells); for (let i = 0; i < g.length; i++) g[i] = R();
  const out = new Float32Array(TS * TS), per = TS / cells;
  for (let y = 0; y < TS; y++) {
    const fy = y / per, iy = Math.floor(fy), ty = fy - iy, uy = ty * ty * (3 - 2 * ty), y0 = iy % cells, y1 = (iy + 1) % cells;
    for (let x = 0; x < TS; x++) {
      const fx = x / per, ix = Math.floor(fx), tx = fx - ix, ux = tx * tx * (3 - 2 * tx), x0 = ix % cells, x1 = (ix + 1) % cells;
      out[y * TS + x] = lerp(lerp(g[y0 * cells + x0], g[y0 * cells + x1], ux), lerp(g[y1 * cells + x0], g[y1 * cells + x1], ux), uy);
    }
  }
  return out;
}
let GRAIN = null;
function grain() {
  if (GRAIN) return GRAIN;
  const oct = [[256, .42], [140, .5], [60, .4], [25, .27], [10, .22]], T = new Float32Array(TS * TS).fill(.5);
  oct.forEach(([c, a], k) => { const n = periodicNoise(c, 91 + k * 17); for (let i = 0; i < T.length; i++) T[i] += (n[i] - .5) * a; });
  const R = rng(7), cells = 140, per = TS / cells, hole = new Uint8Array(cells * cells); for (let i = 0; i < hole.length; i++) hole[i] = R() < .06;
  for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) if (hole[(Math.floor(y / per) % cells) * cells + Math.floor(x / per) % cells]) T[y * TS + x] -= .35;
  return (GRAIN = T);
}
// tooth mask: alpha = how much chalk a speck of slate takes (Opuscar's deposit threshold, simplified)
function toothTile(level) {
  const G = grain(), c = mk(TS, TS), x = c.getContext('2d'), img = x.createImageData(TS, TS);
  const sst = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  for (let i = 0; i < TS * TS; i++) { const a = sst(level - .09, level + .09, G[i]); img.data[4 * i] = img.data[4 * i + 1] = img.data[4 * i + 2] = 255; img.data[4 * i + 3] = Math.round((.18 + .82 * a) * 255); }
  x.putImageData(img, 0, 0); return c;
}
function noiseLayer(w, h, seed, rgb, aMax, pow = 1) {
  const o = mk(w, h), x = o.getContext('2d'), img = x.createImageData(o.width, o.height), R = rng(seed);
  const W = o.width, H = o.height, g = Array.from({ length: (W + 2) * (H + 2) }, R);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const v = (g[j * (W + 2) + i] + g[(j + 1) * (W + 2) + i + 1] + g[(j + 2) * (W + 2) + i + 2] + g[j * (W + 2) + i + 2]) / 4, q = 4 * (j * W + i);
    img.data[q] = rgb[0]; img.data[q + 1] = rgb[1]; img.data[q + 2] = rgb[2]; img.data[q + 3] = Math.round(Math.pow(clamp((v - .2) / .6), pow) * aMax * 255);
  }
  x.putImageData(img, 0, 0); return o;
}
function wood(c, x, y, w, h, horiz, seed, base = '#6a4a2e') {
  const R = rng(seed); c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.fillStyle = base; c.fillRect(x, y, w, h);
  for (let i = 0; i < 60; i++) {
    const t = R(), a = .04 + R() * .1, lw = .4 + R() * 1.4; c.strokeStyle = R() < .5 ? `rgba(40,22,10,${a})` : `rgba(160,118,74,${a})`; c.lineWidth = lw; c.beginPath();
    if (horiz) { const yy = y + t * h; c.moveTo(x, yy); for (let k = 1; k <= 24; k++) c.lineTo(x + w * k / 24, yy + (n1(k * .7 + i, seed) - .5) * 2.5); }
    else { const xx = x + t * w; c.moveTo(xx, y); for (let k = 1; k <= 24; k++) c.lineTo(xx + (n1(k * .7 + i, seed) - .5) * 2.5, y + h * k / 24); }
    c.stroke();
  }
  const g = horiz ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, 'rgba(255,225,180,.16)'); g.addColorStop(.45, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
  c.fillStyle = g; c.fillRect(x, y, w, h); c.restore();
}
function chalkStick(c, x, y, len, r, col, ang = 0) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.save(); c.filter = 'blur(2px)'; c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(2, r * .9, len / 2, r * .45, 0, 0, 6.29); c.fill(); c.restore();
  const g = c.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, css(col.map(v => Math.min(255, v + 20)))); g.addColorStop(.45, css(col)); g.addColorStop(1, css(col.map(v => v * .62)));
  c.fillStyle = g; c.beginPath(); c.roundRect(-len / 2, -r, len, 2 * r, r * .5); c.fill();
  c.fillStyle = css(col.map(v => v * .8)); c.beginPath(); c.ellipse(len / 2 - r * .25, 0, r * .3, r * .95, 0, 0, 6.29); c.fill();
  c.restore();
}

// chalk colours (Opuscar COLORS): white for structure, one accent for what is playing, a pale second hand
const C = v => v.map(x => Math.round(x * 255));
export const chalkboard = {
  id: 'chalkboard', name: 'Chalkboard', credit: 'Chalk, slate and frame ported from Lemo-Opuscar’s Chalkboard style (MIT).',
  font: '"Gochi Hand", "Comic Sans MS", cursive', fontFamily: 'Gochi Hand', smallFont: '"Patrick Hand", "Gochi Hand", cursive', lineW: 1, cat: 'Sketch & Board', musicFont: '"Noto Music", "Segoe UI Symbol", serif',
  palette: { ink: C([.95, .94, .90]), accent: C([1.0, .56, .26]), second: C([.98, .87, .45]), blue: C([.45, .72, .99]), red: C([.98, .40, .36]), green: C([.55, .85, .52]) },
  // where instruments may go (1920×1080 units): the slate, inside the frame
  slate: { x: 64, y: 40, w: 1792, h: 922 },
  area: { x: 96, y: 146, w: 1728, h: 784 },
  header: { x: 96, y: 52, w: 1728, h: 84 },
  _tooth: null, _toothFill: null,
  init() { if (!this._tooth) { this._tooth = toothTile(.42); this._toothFill = toothTile(.55); } },
  background(ctx) {
    const s = this.slate, F = 24;
    ctx.fillStyle = '#bdb8a8'; ctx.fillRect(0, 0, 1920, 1080);
    ctx.drawImage(noiseLayer(48, 27, 31, [205, 200, 186], .5), 0, 0, 1920, 1080);
    ctx.fillStyle = '#56705f'; ctx.fillRect(0, 1046, 1920, 34);
    ctx.save(); ctx.filter = 'blur(16px)'; ctx.fillStyle = 'rgba(30,26,20,.45)'; ctx.fillRect(s.x - 10, s.y - 6, s.w + 40, s.h + 70); ctx.restore();
    ctx.fillStyle = '#0f1c15'; ctx.fillRect(s.x, s.y, s.w, s.h);
    ctx.drawImage(noiseLayer(Math.ceil(s.w / 90), Math.ceil(s.h / 90), 5, [22, 36, 29], .5), s.x, s.y, s.w, s.h);
    ctx.drawImage(noiseLayer(Math.ceil(s.w / 22), Math.ceil(s.h / 22), 6, [10, 18, 14], .28), s.x, s.y, s.w, s.h);
    // classroom light from the windows on the left, a faint falloff to the right
    const lg = ctx.createLinearGradient(s.x, 0, s.x + s.w, 0); lg.addColorStop(0, 'rgba(255,240,210,.035)'); lg.addColorStop(1, 'rgba(0,0,0,.16)');
    ctx.fillStyle = lg; ctx.fillRect(s.x, s.y, s.w, s.h);
    wood(ctx, s.x - F, s.y - F, s.w + 2 * F, F, true, 1); wood(ctx, s.x - F, s.y + s.h, s.w + 2 * F, F, true, 2);
    wood(ctx, s.x - F, s.y, F, s.h, false, 3); wood(ctx, s.x + s.w, s.y, F, s.h, false, 4);
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(s.x - .75, s.y - .75, s.w + 1.5, s.h + 1.5);
    const TY = s.y + s.h + F;
    ctx.save(); ctx.filter = 'blur(5px)'; ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(s.x - F - 12, TY + 16, s.w + 2 * F + 24, 18); ctx.restore();
    wood(ctx, s.x - F - 12, TY, s.w + 2 * F + 24, 12, true, 5, '#7a5838'); wood(ctx, s.x - F - 12, TY + 12, s.w + 2 * F + 24, 14, true, 6, '#5d4128');
    ctx.fillStyle = 'rgba(255,236,200,.16)'; ctx.fillRect(s.x - F - 12, TY + 12, s.w + 2 * F + 24, 1);
    { const r = rng(19); for (let i = 0; i < 160; i++) { const x = s.x + r() * s.w, y = TY + 2 + r() * 8, z = .4 + r() * .9; ctx.fillStyle = `rgba(230,228,220,${.06 + r() * .14})`; ctx.fillRect(x, y, z * 2, z); } }
    chalkStick(ctx, 430, TY + 6, 34, 3.4, [236, 233, 222], -.04);
    chalkStick(ctx, 472, TY + 7, 26, 3.4, [236, 233, 222], .03);
    chalkStick(ctx, 508, TY + 6.5, 14, 3.4, [240, 150, 86], .1);
    chalkStick(ctx, 1500, TY + 6.5, 32, 3.4, [236, 233, 222], .02);
    chalkStick(ctx, 1540, TY + 6.5, 18, 3.4, [248, 222, 128], -.05);
  },
  // turn a flat-stroke layer into chalk: the slate's tooth takes it, and a faint powder halo sits around it
  finish(layer, ctx, k = 1) {
    const lc = layer.getContext('2d');
    lc.save(); lc.setTransform(k, 0, 0, k, 0, 0); lc.globalCompositeOperation = 'destination-in';
    lc.fillStyle = lc.createPattern(this._tooth, 'repeat'); lc.fillRect(0, 0, 1920, 1080); lc.restore();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    // powder halo: the layer at a quarter size, scaled back up (soft for free)
    const q = this._q ||= document.createElement('canvas'), qw = Math.ceil(layer.width / 4), qh = Math.ceil(layer.height / 4);
    if (q.width !== qw) { q.width = qw; q.height = qh; }
    const qx = q.getContext('2d'); qx.clearRect(0, 0, qw, qh); qx.drawImage(layer, 0, 0, qw, qh);
    ctx.globalAlpha = .3; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(q, 0, 0, layer.width, layer.height);
    ctx.globalAlpha = 1; ctx.drawImage(layer, 0, 0);
    ctx.restore();
  },
};
export const STYLES = [chalkboard];
