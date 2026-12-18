// A small arranger: turns a chord progression and a style into a full song (melody, chords, bass, drums) in the
// app's song model. Guitar chords are real movable shapes (E- and A-shape barre chords, open chords at the nut), so
// their strings and frets are exact.
export function rng(seed) { let a = (seed * 2654435761) >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const pick = (r, a) => a[Math.floor(r() * a.length)];
export const QUAL = { M: [0, 4, 7], m: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], m7b5: [0, 3, 6, 10], dim: [0, 3, 6, 9], '9': [0, 4, 7, 10, 14], m6: [0, 3, 7, 9], mM7: [0, 3, 7, 11], '6': [0, 4, 7, 9], sus4: [0, 5, 7] };
const SUFFIX = { M: '', m: 'm', '7': '7', m7: 'm7', maj7: 'maj7', m7b5: 'm7♭5', dim: '°7', '9': '9', m6: 'm6', mM7: 'm(maj7)', '6': '6', sus4: 'sus4' };
export const NOTE = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
// key names as musicians write them (D♭ major but C♯ minor)
export const MAJOR_KEY = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'], MINOR_KEY = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
export const NOTE_S = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const chordName = (c, sharp) => (sharp ? NOTE_S : NOTE)[c.root % 12] + SUFFIX[c.q] + (c.bass !== undefined && c.bass % 12 !== c.root % 12 ? '/' + (sharp ? NOTE_S : NOTE)[c.bass % 12] : '');
const tonesOf = c => QUAL[c.q].map(i => (c.root + i) % 12);

// ───────── guitar chord shapes (strings low E → high E; -1 = not played), relative to the root fret r
const E_SHAPE = { M: [0, 2, 2, 1, 0, 0], m: [0, 2, 2, 0, 0, 0], '7': [0, 2, 0, 1, 0, 0], m7: [0, 2, 0, 0, 0, 0], maj7: [0, -1, 1, 1, 0, -1], m7b5: [0, -1, 0, 0, -1, -1], dim: [0, -1, -1, 0, -1, 0], '9': [0, 2, 0, 1, 0, 2], m6: [0, 2, 2, 0, 2, 0], '6': [0, 2, 2, 1, 2, 0], sus4: [0, 2, 2, 2, 0, 0], mM7: [0, 2, 1, 0, 0, 0] };
const A_SHAPE = { M: [-1, 0, 2, 2, 2, 0], m: [-1, 0, 2, 2, 1, 0], '7': [-1, 0, 2, 0, 2, 0], m7: [-1, 0, 2, 0, 1, 0], maj7: [-1, 0, 2, 1, 2, 0], m7b5: [-1, 0, 1, 0, 1, -1], dim: [-1, 0, 1, -1, 1, -1], '9': [-1, 0, -1, 0, 0, 0], m6: [-1, 0, 2, -1, 1, 2], '6': [-1, 0, 2, 2, 2, 2], sus4: [-1, 0, 2, 2, 3, 0], mM7: [-1, 0, 2, 1, 1, 0] };
const STD = [40, 45, 50, 55, 59, 64];
export function guitarChord(c, prefer = 'low') {
  const rE = ((c.root - 40) % 12 + 12) % 12, rA = ((c.root - 45) % 12 + 12) % 12;
  let shape, r; if (prefer === 'high') { [shape, r] = rE >= 5 && rE <= 10 ? [E_SHAPE, rE] : [A_SHAPE, rA < 3 ? rA + 12 : rA]; }
  else [shape, r] = rE <= rA ? [E_SHAPE, rE] : [A_SHAPE, rA];
  const rel = shape[c.q] || shape.M; const out = [];
  rel.forEach((d, i) => { if (d < 0) return; const f = r + d; if (f < 0) return; out.push({ s: 5 - i, f, p: STD[i] + f }); });
  return out;                                     // low → high
}
export function powerChord(c) { const rE = ((c.root - 40) % 12 + 12) % 12, rA = ((c.root - 45) % 12 + 12) % 12;
  const [base, r, si] = rE <= 7 ? [40, rE, 0] : [45, rA, 1]; return [{ s: 5 - si, f: r, p: base + r }, { s: 4 - si, f: r + 2, p: base + r + 7 }, { s: 3 - si, f: r + 2, p: base + r + 12 }]; }

// ───────── song builder
export class Song {
  constructor({ title, artist, bpm, num = 4, den = 4, tonic, minor, subtitle }) {
    Object.assign(this, { title, artist, bpm, num, den, tonic, minor, subtitle }); this.spq = 60 / bpm; this.barQ = num * 4 / den; this.tracks = []; this.swing = 0; this.chords = []; this.lesson = null;
  }
  track(name, program, o = {}) { const t = { name, program, channel: o.drum ? 9 : this.tracks.filter(x => !x.isDrum).length, isDrum: !!o.drum, notes: [], tuning: o.tuning || null, scaleMap: o.scaleMap || null, backing: !!o.backing }; this.tracks.push(t); return t; }
  sw(q) { if (!this.swing) return q; const b = Math.floor(q + 1e-6), f = q - b; return Math.abs(f - .5) < 1e-3 ? b + .5 + this.swing : q; }
  note(t, q, d, p, v = 90, extra) { if (p < 0 || p > 127) return; const q0 = this.sw(q), q1 = this.sw(q + d) - (d > .25 ? .02 : 0); const n = { t0: q0 * this.spq, t1: Math.max(q0 + .05, q1) * this.spq, p, v: Math.max(1, Math.min(127, Math.round(v))), q: q0 }; if (extra) Object.assign(n, extra); t.notes.push(n); return n; }
  setChords(list) { this.chords = list.map(c => ({ t0: c.q * this.spq, t1: (c.q + c.d) * this.spq, root: c.chord.root, q: c.chord.q, bass: c.chord.bass })); }
  finish() {
    let dur = 0; for (const t of this.tracks) { t.notes.sort((a, b) => a.t0 - b.t0 || a.p - b.p); for (const n of t.notes) dur = Math.max(dur, n.t1); }
    return { title: this.title, artist: this.artist || '', subtitle: this.subtitle || '', source: 'library', sourceNote: 'Built-in library', duration: dur, tempos: [{ t: 0, bpm: this.bpm }], timeSigs: [{ t: 0, num: this.num, den: this.den }],
      tracks: this.tracks.filter(t => t.notes.length), chords: this.chords, lesson: this.lesson, sections: this.sections || null, yourTurn: this.yourTurn || null, keySig: { tonic: this.tonic % 12, minor: !!this.minor, fromFile: true }, qToSec: q => q * this.spq };
  }
}

// ───────── drum grids: one string per drum, one character per step across the bar (x loud, o soft, g ghost)
const VEL = { x: 100, o: 70, g: 40, X: 120 };
export function drumBar(S, tr, bar, grid, accent = 1) {
  const q0 = bar * S.barQ;
  for (const [note, str] of Object.entries(grid)) { const n = str.length, st = S.barQ / n;
    for (let i = 0; i < n; i++) { const ch = str[i]; if (VEL[ch]) S.note(tr, q0 + i * st, Math.min(st, .25), +note, VEL[ch] * accent); } }
}
export function fill(S, tr, bar, beats = 1, kind = 'toms') {
  const q0 = (bar + 1) * S.barQ - beats, steps = beats * 4, toms = [50, 48, 47, 45, 43, 41];
  for (let i = 0; i < steps; i++) S.note(tr, q0 + i / 4, .2, kind === 'snare' ? 38 : toms[Math.floor(i / steps * toms.length)], 80 + i * 3);
}

// ───────── melody: motif rhythms, chord tones on strong beats, steps between, phrases that breathe
const RH4 = [[1, 1, 1, 1], [1.5, .5, 1, 1], [.5, .5, 1, .5, .5, 1], [2, 1, 1], [1, .5, .5, 2], [.5, 1, .5, 1, 1], [1, 1, 2], [.75, .25, 1, .75, .25, 1], [-1, .5, .5, 1, 1], [3, 1]];
const RH3 = [[1, 1, 1], [1.5, .5, 1], [2, 1], [.5, .5, 1, 1], [1, .5, .5, 1], [3], [-1, 1, 1]];
const RH6 = [[1.5, 1.5], [1, .5, 1, .5], [.5, .5, .5, 1.5], [3], [1.5, 1, .5]];
const RHS = [[.5, .5, .5, .5, .5, .5, .5, .5], [.25, .25, .25, .25, .5, .5, 1, 1], [.5, .25, .25, .5, .5, 1, 1], [1, .5, .5, .25, .25, .25, .25, 1]];
export function melody(S, tr, chords, o) {
  // chords: [{q, d, chord}] ; o: {scale(chord) → pcs, range:[lo,hi], r, solo, vel, startBar, bars}
  const r = o.r, [lo, hi] = o.range, barQ = S.barQ;
  const motifs = [0, 1].map(() => { const pool = o.solo ? RHS : barQ === 3 ? RH3 : barQ === 6 ? RH6 : RH4; return pick(r, pool); });
  let prev = Math.round((lo + hi) / 2), dir = 1;
  for (let b = 0; b < o.bars; b++) {
    const bar = o.startBar + b, q0 = bar * barQ, rh = (o.solo && r() < .5) ? pick(r, RHS) : motifs[(b >> 1) % 2 === 0 ? b % 2 : (b + 1) % 2];
    const scaled = rh.map(x => Math.sign(x) * Math.abs(x) * barQ / rh.reduce((a, y) => a + Math.abs(y), 0));
    const phraseEnd = (b % 4) === 3 && !o.solo;
    let q = q0;
    scaled.forEach((len, i) => {
      const L = Math.abs(len); if (len < 0) { q += L; return; }
      const cc = chords.find(c => q >= c.q - 1e-6 && q < c.q + c.d - 1e-6) || chords[chords.length - 1];
      const ct = tonesOf(cc.chord), sc = o.scale(cc.chord), strong = Math.abs((q - q0) % 1) < 1e-6 && (q - q0) % 2 < 1e-6;
      const pool = []; for (let p = lo; p <= hi; p++) if ((strong || phraseEnd && i === scaled.length - 1 ? ct : sc).includes(p % 12)) pool.push(p);
      if (phraseEnd && i === scaled.length - 1) { const roots = pool.filter(p => [cc.chord.root % 12, (cc.chord.root + QUAL[cc.chord.q][1]) % 12].includes(p % 12)); if (roots.length) pool.splice(0, pool.length, ...roots); }
      if (prev > hi - 4) dir = -1; else if (prev < lo + 4) dir = 1; else if (r() < .18) dir = -dir;
      const cand = pool.filter(p => Math.sign(p - prev) === dir || p === prev).sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev));
      const leap = o.solo ? (r() < .25 ? 2 : 0) : (r() < .12 ? 2 : 0);
      const p = (cand[Math.min(cand.length - 1, leap)] ?? pool.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))[0] ?? prev);
      const n = S.note(tr, q, L * (o.legato ?? .95), p, (o.vel || 92) + (strong ? 8 : 0) - r() * 10);
      if (o.tab && n) Object.assign(n, o.tab(p));
      prev = p; q += L;
    });
  }
}

// ───────── accompaniment
export function comp(S, tr, chords, kind, o = {}) {
  const r = o.r || Math.random, vel = o.vel || 78;
  let lastV = null;
  for (const c of chords) {
    const tones = tonesOf(c.chord), q0 = c.q, d = c.d;
    if (kind === 'strum' || kind === 'strumHigh') {
      let shape = guitarChord(c.chord, kind === 'strumHigh' ? 'high' : 'low');
      if (o.range) { const [lo, hi] = o.range, ps = [...new Set(shape.map(n => { let p = n.p; while (p < lo) p += 12; while (p > hi) p -= 12; return p; }))].sort((a, b) => a - b).slice(-4); shape = ps.map(p => ({ p })); }
      const pat = o.pattern || [[0, 'D', 1], [1, 'D', .8], [1.5, 'U', .7], [2.5, 'U', .7], [3, 'D', .9], [3.5, 'U', .7]];
      for (const [pq, dirn, acc] of pat) { if (pq >= d - 1e-6) continue; const list = dirn === 'D' ? shape : shape.slice().reverse(), use = dirn === 'U' ? list.slice(0, 4) : list;
        const next = pat.find(x => x[0] > pq + 1e-6); const len = Math.min((next ? next[0] : d) - pq, d - pq);
        use.forEach((n, i) => S.note(tr, q0 + pq + i * .025, Math.max(.1, len - .03), n.p, vel * acc * (dirn === 'U' ? .85 : 1), n.s !== undefined ? { s: n.s, f: n.f } : undefined)); }
    } else if (kind === 'power') {
      const shape = powerChord(c.chord), step = o.step || .5;
      for (let q = 0; q < d - 1e-6; q += step) shape.forEach(n => S.note(tr, q0 + q, step * .7, n.p, vel * (q % 1 === 0 ? 1 : .85), { s: n.s, f: n.f }));
    } else if (kind === 'arp') {
      const base = o.low || 48, ps = []; for (let p = base; p < base + 26 && ps.length < 7; p++) if (tones.includes(p % 12)) ps.push(p);
      const pat = o.pattern || [0, 2, 1, 3, 2, 4, 3, 2], step = o.step || .5; let k = 0;
      for (let q = 0; q < d - 1e-6; q += step, k++) S.note(tr, q0 + q, step * (o.ring ? 3 : 1.1), ps[pat[k % pat.length] % ps.length], vel * (k % pat.length === 0 ? 1 : .8));
    } else if (kind === 'pad' || kind === 'piano' || kind === 'stabs' || kind === 'waltz' || kind === 'charleston') {
      const lo = o.low || 55; let v = []; for (let p = lo; p < lo + 14; p++) if (tones.includes(p % 12)) v.push(p);
      if (lastV) { // voice leading: nearest inversion
        const opts = [0, 1, 2].map(k => v.map((p, i) => i < k ? p + 12 : p).sort((a, b) => a - b)); v = opts.sort((a, b) => a.reduce((s, p, i) => s + Math.abs(p - (lastV[i] ?? p)), 0) - b.reduce((s, p, i) => s + Math.abs(p - (lastV[i] ?? p)), 0))[0]; }
      lastV = v; v = v.slice(0, o.voices || 4);
      const hits = kind === 'pad' ? [[0, d]] : kind === 'piano' ? (o.pattern || [[0, 1.5], [1.5, .5], [2, 2]]) : kind === 'stabs' ? (o.pattern || [[.5, .3], [1.5, .3], [2.5, .3], [3.5, .3]]) : kind === 'charleston' ? [[0, .8], [1.5, .6]] : [[1, .8], [2, .8]];
      for (const [hq, hd] of hits) { if (hq >= d) continue; v.forEach(p => S.note(tr, q0 + hq, Math.min(hd, d - hq), p, vel * (kind === 'pad' ? .75 : 1))); }
      if (kind === 'piano' || kind === 'waltz') S.note(tr, q0, kind === 'waltz' ? .9 : Math.min(d, 2), (c.chord.bass ?? c.chord.root) % 12 + 36, vel);
    }
  }
}
export function bass(S, tr, chords, kind, o = {}) {
  const r = o.r || Math.random, vel = o.vel || 92, lo = o.low ?? 28;
  const fit = pc => { let p = lo + (((pc - lo) % 12) + 12) % 12; if (p < lo + 3 && o.high) p += 12; return p; };
  chords.forEach((c, i) => {
    const root = fit(c.chord.bass ?? c.chord.root), fifth = root + 7 > lo + 19 ? root - 5 : root + 7, q0 = c.q, d = c.d, nxt = chords[i + 1]?.chord, third = root + QUAL[c.chord.q][1];
    const N = (q, len, p, v = vel) => { if (q < d - 1e-6) S.note(tr, q0 + q, Math.min(len, d - q), p, v); };
    if (kind === 'root') { N(0, d >= 2 ? 1.8 : d, root); if (d >= 4) N(2, 1.8, fifth, vel * .85); }
    else if (kind === 'rumba') { N(0, .9, root); N(1.5, .5, fifth, vel * .8); N(2, .9, root); N(3.5, .5, fifth, vel * .8); }
    else if (kind === 'eighths') { for (let q = 0; q < d - 1e-6; q += .5) N(q, .42, root, vel * (q % 1 ? .85 : 1)); }
    else if (kind === 'tango') { [root, root, fifth, root + 12 > lo + 24 ? root : root + 12].forEach((p, k) => N(k, .45, p, vel * (k % 2 ? .8 : 1))); }
    else if (kind === 'waltz') { N(0, .9, root); if (d >= 3 && r() < .5) N(2, .9, fifth, vel * .7); }
    else if (kind === 'six8') { N(0, 1.4, root); N(1.5, 1.4, fifth, vel * .8); }
    else if (kind === 'boogie') { const seq = [0, 4, 7, 9, 10, 9, 7, 4].map(x => x === 4 && QUAL[c.chord.q][1] === 3 ? 3 : x); for (let k = 0; k < Math.round(d * 2); k++) N(k * .5, .45, root + seq[k % 8], vel * (k % 2 ? .82 : 1)); }
    else if (kind === 'walk') {
      const nr = nxt ? fit(nxt.bass ?? nxt.root) : root, beats = Math.round(d);
      const line = [root]; for (let k = 1; k < beats; k++) { if (k === beats - 1) line.push(nr + (r() < .5 ? 1 : -1)); else line.push(pick(r, [third, fifth, root + 12 <= lo + 24 ? root + 12 : root, root + QUAL[c.chord.q][2]])); }
      line.forEach((p, k) => N(k, .9, p, vel * (k ? .85 : 1)));
    }
    else if (kind === 'lament') { N(0, d * .95, root); }
    else if (kind === 'bossa') { N(0, 1.4, root); N(1.5, .5, fifth, vel * .8); N(2, 1.4, fifth, vel * .85); N(3.5, .5, root, vel * .8); }
    else if (kind === 'funk') { const pts = [[0, root], [.75, root + 12], [1.5, root], [2.25, fifth], [2.75, root + 10], [3.5, root]]; for (const [q, p] of pts) N(q, .2, p, vel * (q === 0 ? 1 : .8)); }
  });
}
