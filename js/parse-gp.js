// Guitar Pro 3 / 4 / 5 binary reader (.gp3 .gp4 .gp5) → the song model of parse-midi.js, keeping each note's string and fret.
// Written from the published descriptions of the format (PyGuitarPro, alphaTab).
import { cleanTitle } from './parse-midi.js';

export function parseGpBinary(buf, fileName = '') {
  const d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer, buf.byteOffset || 0);
  let pos = 0;
  const u8 = () => d.getUint8(pos++), i8 = () => d.getInt8(pos++), i16 = () => { const v = d.getInt16(pos, true); pos += 2; return v; },
    i32 = () => { const v = d.getInt32(pos, true); pos += 4; return v; }, skip = n => { pos += n; };
  const latin = (p, l) => { let s = ''; for (let i = 0; i < l && p + i < d.byteLength; i++) s += String.fromCharCode(d.getUint8(p + i)); return s; };
  const bstr = count => { const l = u8(); const s = latin(pos, Math.min(l, count)); pos += count; return s; };
  const ibstr = () => { const n = i32(); const l = u8(); const s = latin(pos, l); pos += Math.max(0, n - 1); return s; };
  const istr = () => { const n = i32(); const s = latin(pos, n); pos += n; return s; };

  const verStr = bstr(30), m = verStr.match(/v(\d)\.(\d+)/);
  if (!m) throw new Error('Not a Guitar Pro file');
  const V = +m[1], sub = +m[2], v500 = V === 5 && sub === 0, v51 = V === 5 && sub > 0;
  if (V < 3 || V > 5) throw new Error('Unsupported Guitar Pro version ' + verStr);
  if (/CLIPBOARD/i.test(verStr)) throw new Error('Guitar Pro clipboard files are not supported');

  const info = {};
  const fields = V === 5 ? ['title', 'subtitle', 'artist', 'album', 'words', 'music', 'copyright', 'tab', 'instructions'] : ['title', 'subtitle', 'artist', 'album', 'words', 'copyright', 'tab', 'instructions'];
  for (const k of fields) info[k] = ibstr();
  const nNotice = i32(); for (let i = 0; i < nNotice; i++) ibstr();
  let tempo;
  if (V < 5) u8();                                    // triplet feel
  if (V >= 4) { i32(); for (let i = 0; i < 5; i++) { i32(); istr(); } }     // lyrics
  if (V === 5) {
    if (v51) { i32(); i32(); skip(11); }              // RSE master effect
    skip(4 * 7); i16(); for (let i = 0; i < 10; i++) ibstr();   // page setup (copyright counts two)
    ibstr();                                          // tempo name
    tempo = i32(); if (v51) u8();
    i8(); i32();                                      // key, octave
  } else { tempo = i32(); i32(); if (V === 4) i8(); }
  const D_ = (...a) => globalThis.GPDEBUG && console.log(...a, pos);
  D_('channels start');
  const chans = []; for (let i = 0; i < 64; i++) { chans.push(i32()); skip(6); skip(2); }
  if (V === 5) { skip(19 * 2); i32(); }               // directions, master reverb
  const nBars = i32(), nTracks = i32();
  const heads = []; let prev = { num: 4, den: 4 };
  for (let b = 0; b < nBars; b++) {
    if (V === 5 && b > 0) skip(1);
    const f = u8(), h = { num: prev.num, den: prev.den, open: false, close: 0, alt: 0 };
    if (f & 1) h.num = i8();
    if (f & 2) h.den = i8();
    if (f & 4) h.open = true;
    if (f & 8) h.close = V === 5 ? i8() - 1 : i8();
    if (V === 5) {
      if (f & 32) { h.marker = ibstr(); skip(4); }
      if (f & 64) skip(2);
      if (f & 16) h.alt = u8();
      if (f & 3) skip(4);
      if (!(f & 16)) skip(1);
      u8();                                           // triplet feel
    } else {
      if (f & 16) { const v = u8(); let ex = 0; for (let k = heads.length - 1; k >= 0; k--) { ex |= heads[k].alt; if (heads[k].open) break; } h.alt = ((1 << v) - 1) ^ ex; }
      if (f & 32) { h.marker = ibstr(); skip(4); }
      if (f & 64) skip(2);
    }
    heads.push(h); prev = h;
  }
  D_('headers end');
  const tracks = [];
  for (let t = 0; t < nTracks; t++) {
    D_('track start');
    if (V === 5 && (t === 0 || v500)) skip(1);
    const f = u8(), name = bstr(40), nStr = i32(), tun = [];
    for (let i = 0; i < 7; i++) { const v = i32(); if (i < nStr) tun.push(v); }
    i32(); const ch = i32() - 1; i32();
    const frets = i32(), capo = i32(); skip(4);
    if (V === 5) {
      i16(); skip(3); skip(12); skip(12);
      i32(); i32(); i32(); if (v500) { i16(); skip(1); } else i32();
      if (v51) { skip(4); ibstr(); ibstr(); }
    }
    const isDrum = !!(f & 1) || ch === 9;
    tracks.push({ name: name.trim() || `Track ${t + 1}`, channel: ch, program: isDrum ? 0 : Math.max(0, chans[ch] ?? 0), isDrum,
      tuning: isDrum ? null : tun.map(v => v + capo), frets, capo, notes: [], _bars: [] });
  }
  if (V === 5) skip(v500 ? 2 : 1);
  D_('tracks end');
  const tempoEv = [];
  const nVoices = V === 5 ? 2 : 1;
  for (let b = 0; b < nBars; b++) {
    for (let t = 0; t < nTracks; t++) {
      const tr = tracks[t], voices = [];
      for (let vi = 0; vi < nVoices; vi++) {
        const beats = [], nB = i32(); let q = 0;
        for (let k = 0; k < nB; k++) {
          if (globalThis.GPBEATS) globalThis.GPBEATS.push(pos);
          const f = u8(); let status = 1;
          if (f & 64) status = u8();
          let dq = 4 / Math.pow(2, i8() + 2);
          if (f & 1) dq *= 1.5;
          if (f & 32) { const tp = i32(); const tt = { 3: 2, 5: 4, 6: 4, 7: 4, 9: 8, 10: 8, 11: 8, 12: 8, 13: 8 }[tp]; if (tt) dq *= tt / tp; }
          if (f & 2) readChord(tr.tuning ? tr.tuning.length : 6);
          if (f & 4) ibstr();
          let stroke = 0;
          if (f & 8) stroke = readBeatFx();
          let tChange = null;
          if (f & 16) tChange = readMix();
          const sf = u8(), notes = [];
          const nS = tr.tuning ? tr.tuning.length : 7;
          for (let s = 0; s < 7; s++) if (sf & (1 << (6 - s))) { const n = readNote(); if (s < nS || tr.isDrum) { n.s = s; notes.push(n); } }
          if (V === 5) { const f2 = i16(); if (f2 & 2048) u8(); }
          if (tChange) tempoEv.push({ bar: b, q, bpm: tChange });
          beats.push({ q, dq, notes, stroke });
          if (status !== 0) q += dq;
        }
        voices.push(beats);
      }
      if (V === 5 && pos < d.byteLength) u8();        // line break (missing at the very end of some files)
      tr._bars.push(voices);
    }
  }
  function readChord() {
    const nf = u8();
    if (!nf) { ibstr(); const ff = i32(); if (ff) skip(24); return; }
    if (V === 3) { skip(4); skip(20); skip(1); bstr(22); skip(12); i32(); skip(24); skip(4 + 24); skip(7); skip(1); }
    else { skip(4); skip(3); skip(8); skip(1); bstr(22); skip(3); i32(); skip(28); skip(1); skip(15); skip(7); skip(1); skip(7); skip(1); }
  }
  function readBend() { skip(1); i32(); const n = i32(); const pts = []; for (let i = 0; i < n; i++) { const p = i32(), v = i32(); u8(); pts.push([p / 60, v / 25]); } return pts; }
  function readBeatFx() {
    if (V === 3) { const f = u8(); if (f & 32) { u8(); i32(); } if (f & 64) { const a = i8(), b = i8(); return b > 0 ? -1 : a > 0 ? 1 : 0; } return 0; }
    const f1 = i8(), f2 = i8(); let st = 0;
    if (f1 & 32) i8();
    if (f2 & 4) readBend();
    if (f1 & 64) { const a = i8(), b = i8(); st = b > 0 ? -1 : a > 0 ? 1 : 0; }
    if (f2 & 2) i8();
    return st;
  }
  function readMix() {
    const inst = i8();
    if (V === 5) skip(16);
    const v = []; for (let i = 0; i < 6; i++) v.push(i8());
    if (V === 5) ibstr();
    const tp = i32();
    for (let i = 0; i < 6; i++) if (v[i] >= 0) skip(1);
    if (tp >= 0) { skip(1); if (v51) skip(1); }
    if (V >= 4) u8();
    if (V === 5) { i8(); if (v51) { ibstr(); ibstr(); } }
    return tp >= 0 ? tp : null;
  }
  function readNote() {
    const f = u8(); let type = 1, fret = 0, vel = 95, bend = null, grace = null, slide = 0, ghost = !!(f & 4);
    if (f & 32) type = u8();
    if (V < 5 && (f & 1)) skip(2);
    if (f & 16) { const dyn = i8(); vel = Math.max(1, Math.min(127, 15 + 16 * (dyn - 1))); }
    if (f & 32) fret = i8();
    if (f & 128) skip(2);
    if (V === 5) { if (f & 1) skip(8); u8(); }
    if (f & 8) {
      if (V === 3) {
        const ef = u8();
        if (ef & 1) bend = readBend();
        if (ef & 16) { grace = { fret: i8() }; skip(3); }
        if (ef & 4) slide = 1;
      } else {
        const e1 = i8(), e2 = i8();
        if (e1 & 1) bend = readBend();
        if (e1 & 16) { grace = { fret: V === 5 ? u8() : i8() }; skip(V === 5 ? 4 : 3); }
        if (e2 & 4) i8();
        if (e2 & 8) { slide = V === 5 ? u8() : i8(); }
        if (e2 & 16) { const ht = i8(); if (V === 5) { if (ht === 2) skip(3); else if (ht === 3) skip(1); } }
        if (e2 & 32) skip(2);
      }
    }
    return { type, fret, vel, bend, grace, slide, ghost };
  }
  // play order with repeats
  const order = []; {
    let start = 0, b = 0, guard = 0; const played = new Map();
    while (b < nBars && guard++ < 100000) {
      const h = heads[b];
      if (h.open) start = b;
      const pass = (played.get(start) || 0) + 1;
      if (h.alt && !(h.alt & (1 << (pass - 1)))) { b++; continue; }
      order.push(b);
      if (h.close > 0) { if (pass <= h.close) { played.set(start, pass); b = start; continue; } played.set(start, 0); }
      b++;
    }
  }
  const barLen = h => h.num * 4 / h.den;
  const barStartQ = []; let acc = 0; for (const b of order) { barStartQ.push(acc); acc += barLen(heads[b]); }
  const tq = [{ q: 0, bpm: tempo }];
  order.forEach((b, i) => { for (const e of tempoEv) if (e.bar === b) tq.push({ q: barStartQ[i] + e.q, bpm: e.bpm }); });
  return finishGp({ info, fileName, tracks, order, heads: heads.map(h => ({ num: h.num, den: h.den })), barStartQ, tempoMap: tq, source: 'gp' + V });
}

// shared by the binary and GPIF readers: bars → timed notes
export function finishGp({ info, fileName, tracks, order, heads, barStartQ, tempoMap, source }) {
  const tq = tempoMap.slice().sort((a, b) => a.q - b.q).filter((e, i, a) => !(i < a.length - 1 && a[i + 1].q === e.q));
  const segs = []; let sec = 0; tq.forEach((e, i) => { if (i) sec += (e.q - tq[i - 1].q) * 60 / tq[i - 1].bpm; segs.push({ q: e.q, bpm: e.bpm, sec }); });
  const toSec = q => { let lo = 0, hi = segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].q <= q) lo = m; else hi = m - 1; } const s = segs[lo]; return s.sec + (q - s.q) * 60 / s.bpm; };
  let dur = 0;
  for (const tr of tracks) {
    const lastBy = new Map();
    order.forEach((b, i) => {
      const voices = tr._bars[b] || [];
      voices.forEach((beats, vi) => {
        for (const bt of beats) {
          const q0 = barStartQ[i] + bt.q, t0 = toSec(q0), t1 = toSec(q0 + bt.dq);
          bt.notes.forEach((n, k) => {
            const key = vi * 100 + (n.s ?? n.p ?? 0);
            if (n.type === 2 && lastBy.has(key)) { const L = lastBy.get(key); L.t1 = t1; L.q1 = q0 + bt.dq; return; }
            const p = tr.isDrum ? (n.p ?? n.fret) : (n.p ?? (tr.tuning[n.s] + n.fret));
            const st = bt.stroke ? .012 * (bt.stroke > 0 ? k : bt.notes.length - 1 - k) : 0;
            const note = { t0: t0 + st, t1: n.type === 3 ? Math.min(t1, t0 + .06) : t1, p, v: n.vel ?? 95, q: q0, q1: q0 + bt.dq };
            if (!tr.isDrum && n.s !== undefined) { note.s = n.s; note.f = n.fret; }
            if (n.type === 3) note.dead = true;
            if (n.bend && n.bend.length) note.bend = n.bend;
            if (n.slide) note.slide = n.slide;
            if (n.grace && !tr.isDrum && n.s !== undefined && n.grace.fret >= 0) {
              const gt = Math.max(0, t0 - .06);
              tr.notes.push({ t0: gt, t1: t0, p: tr.tuning[n.s] + n.grace.fret, v: 70, s: n.s, f: n.grace.fret, grace: true, q: q0 });
            }
            tr.notes.push(note); lastBy.set(key, note);
          });
        }
      });
    });
    tr.notes.sort((a, b) => a.t0 - b.t0 || a.p - b.p);
    for (const n of tr.notes) { if (n.t1 <= n.t0) n.t1 = n.t0 + .04; dur = Math.max(dur, n.t1); }
    delete tr._bars;
  }
  const timeSigs = []; order.forEach((b, i) => { const h = heads[b]; const pv = timeSigs[timeSigs.length - 1]; if (!pv || pv.num !== h.num || pv.den !== h.den) timeSigs.push({ t: toSec(barStartQ[i]), num: h.num, den: h.den }); });
  return { title: (info.title || '').trim() || cleanTitle(fileName), artist: info.artist || '', source, duration: dur, qToSec: toSec,
    tempos: segs.map(s => ({ t: s.sec, bpm: s.bpm })), timeSigs, tracks: tracks.filter(t => t.notes.length) };
}
