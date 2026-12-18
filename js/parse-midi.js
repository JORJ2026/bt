// Standard MIDI File reader (format 0/1) → song model.
// Song model: { title, source:'midi', duration, tempos:[{t,bpm}], timeSigs:[{t,num,den}], tracks:[Track] }
// Track: { name, channel, program, isDrum, notes:[{t0,t1,p,v}], tuning:null }
export function parseMidi(buf, fileName = '') {
  const d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer);
  let pos = 0;
  const u8 = () => d.getUint8(pos++), u16 = () => { const v = d.getUint16(pos); pos += 2; return v; },
    u32 = () => { const v = d.getUint32(pos); pos += 4; return v; },
    str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(pos + i)); pos += n; return s; },
    vlq = () => { let v = 0, b; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hl = u32(), fmt = u16(), ntr = u16(), div = u16(); pos += hl - 6;
  if (div & 0x8000) throw new Error('SMPTE time division is not supported');
  const raw = [];       // per track: events with absolute ticks
  for (let ti = 0; ti < ntr && pos < d.byteLength - 8; ti++) {
    const id = str(4), len = u32(), end = pos + len;
    if (id !== 'MTrk') { pos = end; ti--; continue; }
    const ev = []; let tick = 0, run = 0, name = '';
    while (pos < end) {
      tick += vlq();
      let st = d.getUint8(pos);
      if (st & 0x80) pos++; else st = run;
      if (st === 0xff) {
        const ty = u8(), l = vlq(), p0 = pos;
        if (ty === 0x03 && !name) name = decodeText(new Uint8Array(d.buffer, d.byteOffset + p0, l));
        else if (ty === 0x51) ev.push({ tick, k: 'tempo', us: (d.getUint8(p0) << 16) | (d.getUint8(p0 + 1) << 8) | d.getUint8(p0 + 2) });
        else if (ty === 0x58) ev.push({ tick, k: 'ts', num: d.getUint8(p0), den: 1 << d.getUint8(p0 + 1) });
        else if (ty === 0x59 && l >= 2) ev.push({ tick, k: 'key', sf: d.getInt8(p0), mi: d.getUint8(p0 + 1) });
        pos = p0 + l;
      } else if (st === 0xf0 || st === 0xf7) { pos += vlq(); }
      else {
        run = st; const hi = st & 0xf0, ch = st & 0x0f;
        if (hi === 0xc0 || hi === 0xd0) { const a = u8(); if (hi === 0xc0) ev.push({ tick, k: 'prog', ch, prog: a }); }
        else { const a = u8(), b = u8();
          if (hi === 0x90 && b > 0) ev.push({ tick, k: 'on', ch, p: a, v: b });
          else if (hi === 0x80 || (hi === 0x90 && b === 0)) ev.push({ tick, k: 'off', ch, p: a });
        }
      }
    }
    pos = end; raw.push({ name, ev });
  }
  // tempo map (from all tracks)
  const tm = raw.flatMap(r => r.ev.filter(e => e.k === 'tempo')).sort((a, b) => a.tick - b.tick);
  const segs = [{ tick: 0, us: 500000, sec: 0 }];
  for (const e of tm) {
    const s = segs[segs.length - 1];
    const sec = s.sec + (e.tick - s.tick) * s.us / 1e6 / div;
    if (e.tick === s.tick) s.us = e.us; else segs.push({ tick: e.tick, us: e.us, sec });
  }
  const toSec = tick => { let i = segs.length - 1; while (i > 0 && segs[i].tick > tick) i--; const s = segs[i]; return s.sec + (tick - s.tick) * s.us / 1e6 / div; };
  const tracks = []; let dur = 0;
  raw.forEach((r, ri) => {
    // split by channel: a type-0 file holds every channel in one track
    const byCh = new Map(); const progs = new Map();
    for (const e of r.ev) {
      if (e.k === 'prog') { if (!progs.has(e.ch)) progs.set(e.ch, e.prog); continue; }
      if (e.k !== 'on' && e.k !== 'off') continue;
      if (!byCh.has(e.ch)) byCh.set(e.ch, { open: new Map(), notes: [] });
      const c = byCh.get(e.ch);
      const key = e.p;
      if (e.k === 'on') {
        if (c.open.has(key)) { const n = c.open.get(key); n.t1 = toSec(e.tick); c.notes.push(n); }
        c.open.set(key, { t0: toSec(e.tick), p: e.p, v: e.v, tick: e.tick, q: e.tick / div });
      } else if (c.open.has(key)) { const n = c.open.get(key); n.t1 = toSec(e.tick); c.notes.push(n); c.open.delete(key); }
    }
    for (const [ch, c] of byCh) {
      for (const n of c.open.values()) { n.t1 = n.t0 + .5; c.notes.push(n); }
      if (!c.notes.length) continue;
      c.notes.sort((a, b) => a.t0 - b.t0 || a.p - b.p);
      for (const n of c.notes) { delete n.tick; if (n.t1 <= n.t0) n.t1 = n.t0 + .05; dur = Math.max(dur, n.t1); }
      const prog = progs.has(ch) ? progs.get(ch) : (raw.flatMap(x => x.ev).find(e => e.k === 'prog' && e.ch === ch)?.prog ?? 0);
      tracks.push({ name: r.name || (ch === 9 ? 'Drums' : `Track ${ri + 1}`), channel: ch, program: prog, isDrum: ch === 9, notes: c.notes, tuning: null });
    }
  });
  const tempos = segs.map(s => ({ t: s.sec, bpm: 60e6 / s.us }));
  const ts = raw.flatMap(r => r.ev.filter(e => e.k === 'ts')).sort((a, b) => a.tick - b.tick).map(e => ({ t: toSec(e.tick), num: e.num, den: e.den }));
  const ks = raw.flatMap(r => r.ev.filter(e => e.k === 'key')).sort((a, b) => a.tick - b.tick)[0];
  const keySig = ks ? keyFromSig(ks.sf, ks.mi === 1) : null;
  return { title: cleanTitle(fileName), source: 'midi', keySig, qToSec: q => toSec(q * div), duration: dur, tempos, timeSigs: ts.length ? ts : [{ t: 0, num: 4, den: 4 }], tracks };
}
export function decodeText(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim(); } catch { return new TextDecoder('latin1').decode(bytes).trim(); }
}
export function cleanTitle(fileName) {
  return fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
}
export const keyFromSig = (sf, minor) => ({ tonic: (((sf * 7) % 12) + 12 + (minor ? 9 : 0)) % 12, minor: !!minor, fromFile: true });
