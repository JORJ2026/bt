// The board: builds the instruments for a song, lays them out, bakes the static chalk once, and draws any frame.
import { Pen } from './pen.js';
import { makeInstrument, guessKind, KINDS, familyOf } from './instruments.js';
import { findKey, makeSpeller, fmtTime } from './theory.js';
import { chordTimeline } from './chords.js';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Song → instrument specs (one per track; a "left hand" piano part joins its right hand on one keyboard)
export function planInstruments(song, overrides = {}, opts = {}) {
  const specs = [];
  song.tracks.forEach((tr, i) => {
    const id = trackId(tr, i), ov = overrides[id] || {};
    const kind = ov.kind || guessKind(tr);
    specs.push({ id, kind, name: tr.name, tracks: [{ track: tr }], hidden: !!ov.hidden, order: i });
  });
  // merge piano hands
  const kb = s => KINDS[s.kind]?.cls === 'Keyboard';
  for (const s of specs) {
    if (!kb(s) || s.merged || !/left|\blh\b|l\.h\./i.test(s.name)) continue;
    const base = s.name.replace(/\s*(left hand|lh|l\.h\.)\s*/i, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const mate = specs.find(o => o !== s && !o.merged && kb(o) && o.kind === s.kind && (/right|\brh\b/i.test(o.name) || o.name.trim().toLowerCase() === base || o.name.toLowerCase().startsWith(base)));
    if (mate && !(overrides[s.id]?.separate)) { mate.tracks.push(s.tracks[0]); s.merged = mate.id; mate.name = mate.name.replace(/\s*(right hand|rh|r\.h\.)\s*/i, ' ').trim() || mate.name; mate.hands = true; }
  }
  const out = specs.filter(s => !s.merged);
  // tab view under the first guitar (the lesson guitar when there is one)
  if (opts.tab && opts.tab !== 'off') {
    const fr = out.filter(s => KINDS[s.kind]?.cls === 'Fretted' && !/bass|guitarron/.test(s.kind));
    const pickT = opts.tab === 'all' ? fr : fr.filter(s => s.tracks[0].track.scaleMap).concat(fr).slice(0, 1);
    for (const s of pickT) out.splice(out.indexOf(s) + 1, 0, { id: s.id + ':tab', kind: 'tab', name: s.name + ' (tab)', tracks: s.tracks, hidden: false, order: s.order + .5 });
  }
  if (opts.exclude) for (const s of out) if (opts.exclude.includes(familyOf(s.kind))) s.hidden = true;
  return out;
}
export const trackId = (tr, i) => `${i}:${(tr.name || '').trim()}`;

// Rows of instruments: try every way of breaking the (ordered) list into rows and keep the one where the
// worst-served instrument is as large as possible compared with the height it wants (ties: more drawn area).
const IDEAL = { Tab: 150, Keyboard: 170, Mallets: 150, Fretted: 190, Bowed: 230, Section: 300, Harp: 380, Drums: 300, Trumpet: 220, Horn: 260, Trombone: 200, Flute: 130, Sax: 190, Harmonica: 150, Bandoneon: 250, Staff: 200 };
export function autoLayout(insts, area) {
  const W = area.w, H = area.h, gap = 18, lab = 30, n = insts.length; if (!n) return {};
  const items = insts.map((it, i) => { const tr = it.tracks[0].track; return { it, a: it.aspect, ideal: (IDEAL[it.constructor.name] || 200) * (tr.scaleMap ? 2.4 : tr.backing ? .5 : 1), i }; });
  // wide instruments keep the track order; compact ones (drums, harp, horns) go last so they can share rows
  const ord = [...items.filter(x => x.a >= 2.2), ...items.filter(x => x.a < 2.2)];
  let best = null;
  const evalRows = rows => {
    const hs = rows.map(r => { const A = r.reduce((s, x) => s + x.a, 0); return (W - gap * (r.length - 1)) / A; });   // body heights at full width
    const tot = hs.reduce((s, h) => s + h + lab, 0) + gap * (rows.length - 1);
    const k = Math.min((H - rows.length * lab - gap * (rows.length - 1)) / hs.reduce((s, h) => s + h, 0), 1);
    let worst = Infinity, area = 0;
    rows.forEach((r, ri) => { const h = hs[ri] * k; for (const x of r) { worst = Math.min(worst, h / x.ideal); area += h * h * x.a; } });
    return { score: Math.min(worst, 1.25) * 1e6 + area / 1e3, k, hs };
  };
  const rec = (i, rows) => {
    if (i === ord.length) { const e = evalRows(rows); if (!best || e.score > best.score) best = { ...e, rows: rows.map(r => r.slice()) }; return; }
    if (rows.length) { rows[rows.length - 1].push(ord[i]); if (rows[rows.length - 1].length <= 4) rec(i + 1, rows); rows[rows.length - 1].pop(); }
    if (rows.length < 7) { rows.push([ord[i]]); rec(i + 1, rows); rows.pop(); }
  };
  rec(0, []);
  const out = {}, { rows, k, hs } = best;
  const usedH = rows.reduce((s, r, ri) => s + hs[ri] * k + lab, 0) + gap * (rows.length - 1);
  let y = area.y + Math.max(0, (H - usedH) / 2);
  rows.forEach((r, ri) => {
    const h = hs[ri] * k, rowW = r.reduce((s, x) => s + x.a * h, 0) + gap * (r.length - 1), extra = Math.max(0, W - rowW);
    let x = area.x + extra / 2 * (r.length === 1 ? 1 : 0);
    for (const it of r) { const w = it.a * h + (r.length > 1 ? extra / r.length : 0); out[it.it.id] = { x, y, w, h: h + lab }; x += w + gap; }
    y += h + lab + gap;
  });
  return out;
}

export class Board {
  constructor(song, style, opts = {}) {
    this.song = song; this.style = style; this.opts = opts;
    // what the board shows (Board panel): every item can be turned off; text size, line weight, colours, own title
    const v = this.view = { title: true, meta: true, chords: true, clock: true, counter: true, section: true, progress: true, names: true, details: true, tags: true, turn: true, lyrics: true, chordCount: 5, textScale: 1, lineScale: 1, ...(opts.view || {}) };
    const hex = h => /^#[0-9a-f]{6}$/i.test(h || '') ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : null;
    this.pal = { ...style.palette }; for (const k of ['ink', 'accent', 'second']) { const c = hex(v[k]); if (c) this.pal[k] = c; }
    this.area = { ...style.area }; if (song.lyrics && v.lyrics) this.area.h -= 50;
    this.key = song.keySig || findKey(song.tracks); this.sp = makeSpeller(this.key);
    const specs = planInstruments(song, opts.overrides || {}, { tab: opts.tab, exclude: opts.exclude });
    this.specs = specs;
    this.insts = specs.filter(s => !s.hidden).map(s => makeInstrument({ ...s, sp: this.sp, useTab: opts.useTab !== false, lesson: song.lesson || null }));
    this.chords = opts.chords === false ? [] : chordTimeline(song, this.sp);
    this.duration = song.duration;
    this.tempoMap = song.tempos?.length ? song.tempos : [{ t: 0, bpm: 120 }]; this.tempoChanges = new Set(this.tempoMap.map(x => Math.round(x.bpm))).size > 1;
    this.sections = (song.sections || []).filter(x => x.name);
    this.intro = opts.intro ?? 2.5; this.outro = opts.outro ?? 2;
    style.init();
    this.relayout(opts.layout || {});
  }
  get videoDuration() { return this.intro + this.duration + this.outro; }
  // a pen in this board's colours, line weight and text size
  pen(ctx, record = false) { const st = this.style, p = new Pen(ctx, this.pal, st.font, record, (st.lineW || 1) * (this.view.lineScale || 1), !!st.clean); p.smallFont = st.smallFont; p.ts = this.view.textScale || 1; p.view = this.view; return p; }
  // seconds → [bar, beat, fraction of the beat, tempo] along the song's tempo map and first time signature
  where(t) { const T = this.tempoMap; let q = 0, bpm = T[0].bpm; for (let i = 0; i < T.length; i++) { const t0 = T[i].t, t1 = i + 1 < T.length ? T[i + 1].t : Infinity; if (t <= t0) break; bpm = T[i].bpm; q += (Math.min(t, t1) - t0) * bpm / 60; }
    const ts = this.song.timeSigs?.[0] || { num: 4, den: 4 }, beatQ = ts.den === 8 && ts.num % 3 === 0 ? 1.5 : 4 / ts.den, beats = ts.den === 8 && ts.num % 3 === 0 ? ts.num / 3 : ts.num;
    const b = q / beatQ; return [Math.floor(b / beats) + 1, Math.floor(b % beats) + 1, b % 1, bpm]; }
  // every beat of the song in seconds, [t, downbeat?] (the metronome)
  beats() { const out = [], T = this.tempoMap, ts = this.song.timeSigs?.[0] || { num: 4, den: 4 }, compound = ts.den === 8 && ts.num % 3 === 0, beatQ = compound ? 1.5 : 4 / ts.den, per = compound ? ts.num / 3 : ts.num;
    let t = 0, i = 0, k = 0; while (t < this.duration + .01 && k < 20000) { while (i + 1 < T.length && T[i + 1].t <= t + 1e-6) i++; out.push([t, k % per === 0]); t += beatQ * 60 / T[i].bpm; k++; } return out; }
  // karaoke: the current line, the words already sung in the accent colour
  lyricLine(pen, t) { const L = this.song.lyrics; let i = -1; for (let k = 0; k < L.length; k++) { if (L[k].t <= t + .05) i = k; else break; } if (i < 0) i = 0;
    const line = L[i].line, words = L.filter(x => x.line === line), a = this.area, y = a.y + a.h + 40, size = 34;
    const full = words.map(w => w.text).join(''), m = Pen._m || (Pen._m = document.createElement('canvas').getContext('2d')); m.font = `${size * (pen.ts || 1)}px ${pen.smallFont || this.style.font}`;
    let x = a.x + a.w / 2 - m.measureText(full).width / (pen.ts || 1) / 2;
    for (const w of words) { const sung = w.t <= t + .05; pen.text(w.text, x, y, { size, c: sung ? 'accent' : 'ink', a: sung ? 1 : .8 }); x += m.measureText(w.text).width / (pen.ts || 1); } }
  relayout(custom = {}) {
    this.auto = autoLayout(this.insts, this.area);
    this.rects = {};
    for (const it of this.insts) { const r = custom[it.id] || this.auto[it.id]; this.rects[it.id] = r; it.layout(r); }
    this.baked = null;
  }
  // static layers: background canvas and recorded chalk ops
  bake(scale) {
    if (this.baked && this.baked.scale === scale) return this.baked;
    const W = Math.round(1920 * scale), Hh = Math.round(1080 * scale);
    const bg = mk(W, Hh), bc = bg.getContext('2d'); bc.setTransform(scale, 0, 0, scale, 0, 0); this.style.background(bc);
    const rec = this.pen(null, true);
    // header: title, artist and key
    const hd = this.style.header, s = this.song;
    rec.group = -1;
    const nm = pc => { const x = this.sp(60 + pc); return x.letter + (x.acc > 0 ? '♯'.repeat(x.acc) : x.acc < 0 ? '♭'.repeat(-x.acc) : ''); };
    const meta = [s.lesson ? 'Lesson: ' + s.lesson.what : '', s.lesson?.pcs?.length ? 'notes ' + [...s.lesson.pcs].sort((a, b) => ((a - s.lesson.root + 12) % 12) - ((b - s.lesson.root + 12) % 12)).map(nm).join(' ') : '', s.subtitle || s.artist, s.subtitle ? '' : this.sp.keyName, s.tempos?.[0] ? Math.round(s.tempos[0].bpm) + ' bpm' : '', s.timeSigs?.[0] ? `${s.timeSigs[0].num}/${s.timeSigs[0].den}` : ''].filter(Boolean).join('  ·  ');
    const v = this.view, titleW = this.chords.length && v.chords ? 930 : v.clock ? 1420 : 1700;
    if (v.title) rec.text(v.customTitle || s.title || 'Untitled', hd.x, hd.y + 36, { size: 40, maxW: titleW, minSize: 26, weight: 600 });
    if (v.meta) rec.text(v.customSub || meta, hd.x, v.title ? hd.y + 72 : hd.y + 40, { size: 25, a: .92, maxW: titleW + 60, minSize: 18 });
    if (v.title || v.meta || v.chords || v.clock) rec.line(hd.x, hd.y + hd.h - 2, hd.x + hd.w, hd.y + hd.h - 2, { w: 1.4, a: .35 });
    // clean looks: each instrument sits on a soft card
    if (this.style.clean) this.insts.forEach((it, i) => { rec.group = i; const r = this.rects[it.id]; rec.fillPath(c => c.roundRect(r.x - 12, r.y - 6, r.w + 24, r.h + 14, 14), { a: this.style.dark ? .05 : .035 }, 20); });
    this.insts.forEach((it, i) => { rec.group = i; it.drawStatic(rec); });
    const ops = rec.ops;
    const chalk = mk(W, Hh), cc = chalk.getContext('2d'), txt = mk(W, Hh), tc = txt.getContext('2d'); cc.setTransform(scale, 0, 0, scale, 0, 0); tc.setTransform(scale, 0, 0, scale, 0, 0); for (const op of ops) op.draw(cc, 1, tc);
    const base = mk(W, Hh), b = base.getContext('2d'); b.drawImage(bg, 0, 0); this.style.finish(chalk, b, scale, -1); b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.globalAlpha = 1; b.drawImage(txt, 0, 0); if (this.style.post) this._post = true;
    const layer = mk(W, Hh), tlayer = mk(W, Hh);
    this.baked = { scale, W, H: Hh, bg, ops, base, layer, tlayer };
    return this.baked;
  }
  // the chord sounding now (large, in the accent colour) and the next ones
  chordStrip(pen, t, hd) {
    const C = this.chords; let i = C.findIndex(c => t < c.t1); if (i < 0) return;
    const x0 = hd.x + 1000, y = hd.y + 40;
    pen.text('chords', x0 - 14, y - 2, { size: 21, a: .8, align: 'right' });
    const cur = C[i], now = t >= cur.t0; let x = x0;
    for (let k = 0; k < (this.view.chordCount ?? 5) && i + k < C.length; k++) { const c = C[i + k], big = k === 0 && now, sz = big ? 46 : 30;
      const ts = pen.ts || 1, [txt, z] = pen.fit(c.name, sz * ts, 150 * ts, sz * .7 * ts); pen.text(txt, x, y + (big ? 6 : 0), { size: z / ts, c: big ? 'accent' : 'ink', a: big ? 1 : .85 - k * .1 });
      x += (Pen._m.measureText(txt).width || 60) + 30 * ts; if (x > hd.x + hd.w - 190) break; }
  }
  // draw video time tv into ctx (canvas of the bake size)
  render(ctx, tv, scale) {
    const B = this.bake(scale), t = tv - this.intro, L = B.layer, lc = L.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (tv < this.intro && this.intro > 0) {
      ctx.drawImage(B.bg, 0, 0);
      lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, B.W, B.H); lc.setTransform(scale, 0, 0, scale, 0, 0);
      Pen.replay(lc, B.ops, clamp(tv / (this.intro * .92)));
      this.style.finish(L, ctx, scale, tv);
      return;
    }
    ctx.drawImage(B.base, 0, 0);
    lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, B.W, B.H); lc.setTransform(scale, 0, 0, scale, 0, 0);
    const tl = B.tlayer.getContext('2d'); tl.setTransform(1, 0, 0, 1, 0, 0); tl.clearRect(0, 0, B.W, B.H); tl.setTransform(scale, 0, 0, scale, 0, 0);
    const pen = this.pen(lc), v = this.view; pen.tctx = tl;
    for (const it of this.insts) it.draw(pen, t);
    // clock, bar and beat, section, chord strip and progress line
    const hd = this.style.header, d = this.duration, u = clamp(t / d);
    if (v.clock) pen.text(`${fmtTime(Math.min(t, d))} / ${fmtTime(d)}`, hd.x + hd.w, hd.y + 36, { size: 27, align: 'right', a: .9 });
    if (v.counter && t >= 0 && t <= d) { const [bar, beat, frac, bpm] = this.where(t), lab = `bar ${bar} · beat ${beat}${this.tempoChanges ? ` · ♩ ${Math.round(bpm)}` : ''}`;
      pen.text(lab, hd.x + hd.w - 18, hd.y + 70, { size: 21, align: 'right', a: .85 }); pen.fillCircle(hd.x + hd.w - 6, hd.y + 63, 5.5, { c: 'accent', a: Math.max(.15, 1 - frac * 2.5) }); }
    const sec = v.section && this.sections.length ? [...this.sections].reverse().find(x => t >= x.t) : null;
    if (sec && t <= d) pen.text(sec.name, hd.x + hd.w - (v.counter ? 260 : 0), hd.y + 70, { size: 22, align: 'right', c: 'accent', maxW: 220 });
    if (v.chords && this.chords.length) this.chordStrip(pen, t, hd);
    const yt = this.song.yourTurn || this.song.lesson?.yourTurn; if (v.turn && yt && t >= yt[0] && t < yt[1]) { const a = this.area;
      pen.text(`Your turn — play along · ${Math.ceil(yt[1] - t)}`, a.x + a.w / 2, a.y + 8, { size: 34, align: 'center', c: 'accent' }); }
    if (this.song.lyrics && v.lyrics) this.lyricLine(pen, t);
    const sl = this.style.slate, py = sl.y + sl.h - 14;
    if (v.progress) { pen.line(sl.x + 30, py, sl.x + 30 + (sl.w - 60) * u, py, { w: 2.4, c: 'accent', a: .8, wob: 0 });
      for (const x of this.sections) if (x.t > 0) { const px = sl.x + 30 + (sl.w - 60) * clamp(x.t / d); pen.line(px, py - 6, px, py + 6, { w: 1.6, a: .6, wob: 0 }); }
      pen.fillCircle(sl.x + 30 + (sl.w - 60) * u, py, 4, { c: 'accent' }); }
    this.style.finish(L, ctx, scale, tv);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.drawImage(B.tlayer, 0, 0); ctx.restore();
  }
}
