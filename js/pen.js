// A hand-drawing pen over Canvas 2D, in 1920×1080 units. Strokes get a slight, fixed hand wobble (seeded by where
// they are, so the same drawing never boils from frame to frame). In record mode every stroke is kept as an op with
// a length, so a board can be "written" stroke by stroke for the intro.
const TAU = Math.PI * 2;
const hsh = (a, b = 0) => { const n = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return n - Math.floor(n); };

export class Pen {
  constructor(ctx, palette, font, record = false, wmul = 1, clean = false) { this.ctx = ctx; this.pal = palette; this.font = font; this.ops = record ? [] : null; this.group = 0; this.wm = wmul; this.clean = clean; }
  col(c, a = 1) {
    if (typeof c === 'string' && (c.startsWith('rgb') || c.startsWith('#'))) return c;
    const p = this.pal[c || 'ink'] || this.pal.ink; return `rgba(${p[0]},${p[1]},${p[2]},${a})`;
  }
  _op(len, draw) { if (this.ops) this.ops.push({ len: Math.max(1, len), draw, g: this.group }); else draw(this.ctx, 1, this.tctx); }
  // polyline with wobble; f = fraction drawn (intro)
  poly(pts, o = {}) {
    if (pts.length < 2) return;
    const w = (o.w ?? 2.4) * this.wm, wob = this.clean ? 0 : (o.wob ?? .7), close = !!o.close;
    let P = pts.map(p => p.slice());
    if (close) P.push(P[0].slice());
    // subdivide long segments and wobble along the normal
    const Q = [P[0]];
    for (let i = 1; i < P.length; i++) {
      const [ax, ay] = P[i - 1], [bx, by] = P[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(L / 28));
      for (let k = 1; k <= n; k++) {
        const t = k / n; let x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
        if (wob && k < n) { const nx = -(by - ay) / (L || 1), ny = (bx - ax) / (L || 1), d = (hsh(x * .37, y * .53) - .5) * 2 * wob; x += nx * d; y += ny * d; }
        Q.push([x, y]);
      }
    }
    const cum = [0]; for (let i = 1; i < Q.length; i++) cum.push(cum[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    const total = cum[cum.length - 1], color = this.col(o.c, o.a ?? 1);
    this._op(total, (ctx, f) => {
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(Q[0][0], Q[0][1]);
      const lim = total * f;
      for (let i = 1; i < Q.length; i++) {
        if (cum[i] <= lim) ctx.lineTo(Q[i][0], Q[i][1]);
        else { const u = (lim - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); ctx.lineTo(Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * u, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * u); break; }
      }
      ctx.stroke();
    });
  }
  line(x0, y0, x1, y1, o) { this.poly([[x0, y0], [x1, y1]], o); }
  curve(pts, o = {}) { this.poly(catmull(pts, o.sub ?? 8), o); }
  rect(x, y, w, h, o = {}) { this.poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { ...o, close: true }); }
  circle(x, y, r, o = {}) { this.ellipse(x, y, r, r, 0, o); }
  ellipse(x, y, rx, ry, rot = 0, o = {}) {
    const n = Math.max(14, Math.ceil((rx + ry) * .35)), pts = [], a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, cr = Math.cos(rot), sr = Math.sin(rot);
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, ex = Math.cos(a) * rx, ey = Math.sin(a) * ry; pts.push([x + ex * cr - ey * sr, y + ex * sr + ey * cr]); }
    this.poly(pts, { wob: Math.min(.6, (rx + ry) * .01), ...o });
  }
  // filled shapes: rubbed chalk (solid, with alpha)
  fillPath(build, o = {}, len = 40) {
    const color = this.col(o.c, o.a ?? .85);
    this._op(len, (ctx, f) => { if (f < 1 && this.ops) ctx.globalAlpha = f; ctx.fillStyle = color; ctx.beginPath(); build(ctx); ctx.fill(); ctx.globalAlpha = 1; });
  }
  fillRect(x, y, w, h, o = {}) { this.fillPath(c => c.rect(x, y, w, h), o, w + h); }
  fillPoly(pts, o = {}) { this.fillPath(c => { c.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) c.lineTo(p[0], p[1]); c.closePath(); }, o, 60); }
  fillCircle(x, y, r, o = {}) { this.fillPath(c => c.arc(x, y, Math.max(.5, r), 0, TAU), o, r * 3); }
  fillEllipse(x, y, rx, ry, rot, o = {}) { this.fillPath(c => c.ellipse(x, y, Math.max(.5, rx), Math.max(.5, ry), rot || 0, 0, TAU), o, rx + ry); }
  // side-of-the-chalk hatching inside a path
  hatch(build, box, o = {}) {
    const [x0, y0, x1, y1] = box, gap = o.gap ?? 4, ang = o.ang ?? -1, color = this.col(o.c, o.a ?? .8), w = (o.w ?? 1.6) * this.wm;
    const lines = []; const span = (x1 - x0) + (y1 - y0);
    for (let s = 0; s < span; s += gap) lines.push(s);
    this._op(span, (ctx, f) => {
      ctx.save(); ctx.beginPath(); build(ctx); ctx.clip();
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath();
      const n = Math.ceil(lines.length * f);
      for (let i = 0; i < n; i++) { const s = lines[i]; ctx.moveTo(x0 + s, y0); ctx.lineTo(x0 + s + ang * (y1 - y0), y1); }
      ctx.stroke(); ctx.restore();
    });
  }
  erasePoly(pts) { this._op(1, (ctx, f) => { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (const q of pts.slice(1)) ctx.lineTo(q[0], q[1]); ctx.closePath(); ctx.fill(); ctx.restore(); }); }
  // text shrunk (down to minSize) and then cut with an ellipsis to fit maxW
  fit(s, size, maxW, minSize, font) { s = String(s); const m = Pen._m ||= document.createElement('canvas').getContext('2d'); let z = size;
    const w = () => { m.font = `${z}px ${font || this.font}`; return m.measureText(s).width; };
    while (z > minSize && w() > maxW) z = Math.max(minSize, z * .92);
    while (s.length > 2 && w() > maxW) s = s.slice(0, -2) + '…';
    return [s, z]; }
  text(s, x, y, o = {}) {
    if (this.ts && this.ts !== 1) o = { ...o, size: (o.size ?? 22) * this.ts, minSize: o.minSize ? o.minSize * this.ts : undefined };
    if (o.maxW) { const [t, z] = this.fit(s, o.size ?? 22, o.maxW, o.minSize ?? (o.size ?? 22) * .7, o.font); s = t; o = { ...o, size: z }; }
    // legible everywhere: never smaller than 14 board pixels, a touch heavier for clean looks, and lines behind
    // the letters are knocked out so strings, frets and staff lines never run through the words
    const size = Math.max(o.small ? 11 : 15, o.size ?? 22), font = `${o.weight ?? (this.clean ? 500 : '')} ${size}px ${o.font ?? ((size < 26 && this.smallFont) || this.font)}`, color = this.col(o.c, Math.max(o.a ?? 1, .72));
    const len = String(s).length * size * .5, ko = o.knockout !== false;
    // the letters go on a text layer when there is one (kept clear of the medium's grain, so they stay sharp)
    const put = (ctx, tc) => { if (ko) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = size * .34; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.strokeText(s, x, y); ctx.restore(); }
      if (tc && tc !== ctx) { tc.font = ctx.font; tc.fillStyle = ctx.fillStyle; tc.textAlign = ctx.textAlign; tc.textBaseline = ctx.textBaseline; tc.fillText(s, x, y); } else ctx.fillText(s, x, y); };
    this._op(len, (ctx, f, tc) => {
      ctx.font = font; ctx.fillStyle = color; ctx.textAlign = o.align ?? 'left'; ctx.textBaseline = o.base ?? 'alphabetic';
      if (f < 1) { const m = ctx.measureText(s).width, x0 = o.align === 'center' ? x - m / 2 : o.align === 'right' ? x - m : x;
        ctx.save(); ctx.beginPath(); ctx.rect(x0 - 4, y - size * 1.4, (m + 8) * f, size * 2); ctx.clip(); put(ctx); ctx.restore(); }
      else put(ctx, tc);
    });
  }
  // replay recorded ops: groups write in parallel, each group stroke by stroke over [0,1]
  static replay(ctx, ops, prog) {
    if (prog >= 1) { for (const op of ops) op.draw(ctx, 1); return; }
    const groups = new Map(); for (const op of ops) { if (!groups.has(op.g)) groups.set(op.g, []); groups.get(op.g).push(op); }
    for (const list of groups.values()) {
      const total = list.reduce((a, o) => a + Math.sqrt(o.len), 0); let lim = total * prog, acc = 0;
      for (const op of list) { const l = Math.sqrt(op.len); if (acc + l <= lim) op.draw(ctx, 1); else { const f = (lim - acc) / l; if (f > 0) op.draw(ctx, f); break; } acc += l; }
    }
  }
}
export function catmull(p, sub = 8) {
  if (p.length < 3) return p.map(q => q.slice());
  const o = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) { const t = k / sub, t2 = t * t, t3 = t2 * t;
      o.push([0, 1].map(j => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))); }
  }
  o.push(p[p.length - 1].slice()); return o;
}
