// Standard MIDI File reader (format 0/1) → song model.
// Song model: { title, source:'midi', duration, tempos:[{t,bpm}], timeSigs:[{t,num,den}], tracks:[Track] }
// Track: { name, channel, program, isDrum, notes:[{t0,t1,p,v}], tuning:null }
export const GM = ['Acoustic Grand Piano', 'Bright Piano', 'Electric Grand Piano', 'Honky-tonk Piano', 'Electric Piano 1', 'Electric Piano 2', 'Harpsichord', 'Clavinet', 'Celesta', 'Glockenspiel', 'Music Box', 'Vibraphone', 'Marimba', 'Xylophone', 'Tubular Bells', 'Dulcimer',
  'Drawbar Organ', 'Percussive Organ', 'Rock Organ', 'Church Organ', 'Reed Organ', 'Accordion', 'Harmonica', 'Bandoneon', 'Nylon Guitar', 'Steel Guitar', 'Jazz Guitar', 'Clean Guitar', 'Muted Guitar', 'Overdriven Guitar', 'Distortion Guitar', 'Guitar Harmonics',
  'Acoustic Bass', 'Finger Bass', 'Pick Bass', 'Fretless Bass', 'Slap Bass 1', 'Slap Bass 2', 'Synth Bass 1', 'Synth Bass 2', 'Violin', 'Viola', 'Cello', 'Contrabass', 'Tremolo Strings', 'Pizzicato Strings', 'Orchestral Harp', 'Timpani',
  'Strings', 'Slow Strings', 'Synth Strings 1', 'Synth Strings 2', 'Choir Aahs', 'Voice Oohs', 'Synth Voice', 'Orchestra Hit', 'Trumpet', 'Trombone', 'Tuba', 'Muted Trumpet', 'French Horn', 'Brass Section', 'Synth Brass 1', 'Synth Brass 2',
  'Soprano Sax', 'Alto Sax', 'Tenor Sax', 'Baritone Sax', 'Oboe', 'English Horn', 'Bassoon', 'Clarinet', 'Piccolo', 'Flute', 'Recorder', 'Pan Flute', 'Blown Bottle', 'Shakuhachi', 'Whistle', 'Ocarina',
  'Square Lead', 'Saw Lead', 'Calliope Lead', 'Chiff Lead', 'Charang Lead', 'Voice Lead', 'Fifths Lead', 'Bass Lead', 'New Age Pad', 'Warm Pad', 'Polysynth Pad', 'Choir Pad', 'Bowed Pad', 'Metallic Pad', 'Halo Pad', 'Sweep Pad',
  'Rain FX', 'Soundtrack FX', 'Crystal FX', 'Atmosphere FX', 'Brightness FX', 'Goblins FX', 'Echoes FX', 'Sci-fi FX', 'Sitar', 'Banjo', 'Shamisen', 'Koto', 'Kalimba', 'Bagpipe', 'Fiddle', 'Shanai',
  'Tinkle Bell', 'Agogo', 'Steel Drums', 'Woodblock', 'Taiko Drum', 'Melodic Tom', 'Synth Drum', 'Reverse Cymbal', 'Guitar Fret Noise', 'Breath Noise', 'Seashore', 'Bird Tweet', 'Telephone', 'Helicopter', 'Applause', 'Gunshot'];
export function parseMidi(buf, fileName = '') {
  let d = new DataView(buf instanceof ArrayBuffer ? buf : buf.buffer);
  let pos = 0;
  // RIFF-wrapped MIDI (.rmi): skip to the MThd chunk inside
  if (d.byteLength > 20 && d.getUint32(0) === 0x52494646) { for (let i = 12; i < d.byteLength - 4; i++) if (d.getUint32(i) === 0x4d546864) { d = new DataView(d.buffer, d.byteOffset + i, d.byteLength - i); break; } }
  const u8 = () => d.getUint8(pos++), u16 = () => { const v = d.getUint16(pos); pos += 2; return v; },
    u32 = () => { const v = d.getUint32(pos); pos += 4; return v; },
    str = n => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(d.getUint8(pos + i)); pos += n; return s; },
    vlq = () => { let v = 0, b; do { b = u8(); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hl = u32(), fmt = u16(), ntr = u16(), div = u16(); pos += hl - 6;
  if (div & 0x8000) throw new Error('SMPTE time division is not supported');
  const raw = [], texts = [];       // per track: events with absolute ticks; lyrics, markers
  for (let ti = 0; ti < ntr && pos < d.byteLength - 8; ti++) {
    const id = str(4), len = u32(), end = Math.min(pos + len, d.byteLength);
    if (id !== 'MTrk') { pos = end; ti--; continue; }
    const ev = []; let tick = 0, run = 0, name = '';
    try { while (pos < end) {
      tick += vlq();
      let st = d.getUint8(pos);
      if (st & 0x80) pos++; else st = run;
      if (st === 0xff) {
        const ty = u8(), l = vlq(), p0 = pos;
        if (ty === 0x03 && !name) name = decodeText(new Uint8Array(d.buffer, d.byteOffset + p0, l));
        else if (ty === 0x51) ev.push({ tick, k: 'tempo', us: (d.getUint8(p0) << 16) | (d.getUint8(p0 + 1) << 8) | d.getUint8(p0 + 2) });
        else if (ty === 0x58) ev.push({ tick, k: 'ts', num: d.getUint8(p0), den: 1 << d.getUint8(p0 + 1) });
        else if (ty === 0x59 && l >= 2) ev.push({ tick, k: 'key', sf: d.getInt8(p0), mi: d.getUint8(p0 + 1) });
        else if (ty === 0x05 || ty === 0x01 || ty === 0x06 || ty === 0x07) { const tx = decodeText(new Uint8Array(d.buffer, d.byteOffset + p0, Math.min(l, d.byteLength - p0)), true); if (tx) texts.push({ tick, ty, tx }); }
        pos = p0 + l;
      } else if (st === 0xf0 || st === 0xf7) { pos += vlq(); }
      else {
        run = st; const hi = st & 0xf0, ch = st & 0x0f;
        if (hi === 0xc0 || hi === 0xd0) { const a = u8(); if (hi === 0xc0) ev.push({ tick, k: 'prog', ch, prog: a }); }
        else { const a = u8(), b = u8();
          if (hi === 0xb0 && (a === 64 || a === 7 || a === 10 || a === 11)) ev.push({ tick, k: 'cc', ch, c: a, v: b });
          if (hi === 0x90 && b > 0) ev.push({ tick, k: 'on', ch, p: a, v: b });
          else if (hi === 0x80 || (hi === 0x90 && b === 0)) ev.push({ tick, k: 'off', ch, p: a });
        }
      }
    } } catch (err) { if (!(err instanceof RangeError)) throw err; }     // a cut-off file: keep what was read
    pos = end; raw.push({ name, ev });
  }
  // tempo map (from all tracks)
  const tm = raw.flatMap(r => r.ev.filter(e => e.k === 'tempo')).sort((a, b) => a.tick - b.tick);
  const segs = [{ tick: 0, us: 500000, sec: 0 }];
  for (const e of tm) {
    const s = segs[segs.length - 1];
    const sec = s.sec + (e.tick - s.tick) * s.us / 1e6 / div;
    if (!(e.us > 0)) continue;
    if (e.tick === s.tick) s.us = e.us; else segs.push({ tick: e.tick, us: e.us, sec });
  }
  const toSec = tick => { let i = segs.length - 1; while (i > 0 && segs[i].tick > tick) i--; const s = segs[i]; return s.sec + (tick - s.tick) * s.us / 1e6 / div; };
  // controllers per channel (from every track): sustain pedal, volume, expression, pan
  const ccs = raw.flatMap(r => r.ev.filter(e => e.k === 'cc')).sort((a, b) => a.tick - b.tick), pedal = new Map(), firstCC = new Map();
  for (const e of ccs) { if (e.c === 64) { if (!pedal.has(e.ch)) pedal.set(e.ch, []); const l = pedal.get(e.ch), down = e.v >= 64; if (!l.length || l[l.length - 1].down !== down) l.push({ tick: e.tick, down }); }
    else { const k = e.ch + ':' + e.c; if (!firstCC.has(k)) firstCC.set(k, e.v); } }
  const releaseAt = (ch, tick) => { const l = pedal.get(ch); if (!l) return null; let st = null; for (const p of l) { if (p.tick > tick) { return st?.down ? p.tick : null; } st = p; } return st?.down ? tick + div * 8 : null; };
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
      } else if (c.open.has(key)) { const n = c.open.get(key); n.t1 = toSec(e.tick); n.off = e.tick; c.notes.push(n); c.open.delete(key); }
    }
    for (const [ch, c] of byCh) {
      for (const n of c.open.values()) { n.t1 = n.t0 + .5; c.notes.push(n); }
      if (!c.notes.length) continue;
      c.notes.sort((a, b) => a.t0 - b.t0 || a.p - b.p);
      // held by the sustain pedal: the sound rings on until the pedal comes up (the key itself is still let go)
      if (ch !== 9 && pedal.has(ch)) { const nextSame = new Map(); for (let i = c.notes.length - 1; i >= 0; i--) { const n = c.notes[i]; if (n.off !== undefined) { const up = releaseAt(ch, n.off); if (up) { const nx = nextSame.get(n.p); n.sus = toSec(Math.min(up, nx ?? Infinity)); if (n.sus <= n.t1) delete n.sus; } } nextSame.set(n.p, n.tick); } }
      for (const n of c.notes) { delete n.tick; delete n.off; if (n.t1 <= n.t0) n.t1 = n.t0 + .05; dur = Math.max(dur, n.t1); }
      const prog = progs.has(ch) ? progs.get(ch) : (raw.flatMap(x => x.ev).find(e => e.k === 'prog' && e.ch === ch)?.prog ?? 0);
      const vol = firstCC.get(ch + ':7'), expr = firstCC.get(ch + ':11'), pan = firstCC.get(ch + ':10');
      tracks.push({ name: r.name || (ch === 9 ? 'Drums' : GM[prog] || `Track ${ri + 1}`), channel: ch, program: prog, isDrum: ch === 9, notes: c.notes, tuning: null,
        vol: vol === undefined && expr === undefined ? 1 : ((vol ?? 100) / 100) * ((expr ?? 127) / 127), pan: pan === undefined ? null : (pan - 64) / 64 });
    }
  });
  // tracks that share a name (one track split over channels, or copies) get told apart
  const cnt = {}; for (const t of tracks) cnt[t.name] = (cnt[t.name] || 0) + 1;
  const seen = {}; for (const t of tracks) if (cnt[t.name] > 1) { seen[t.name] = (seen[t.name] || 0) + 1; const g = t.isDrum ? 'Drums' : GM[t.program]; t.name = g && !t.name.includes(g) ? `${t.name} (${g})` : `${t.name} ${seen[t.name]}`; }
  // karaoke lyrics (.kar text events or lyric events) and markers
  const lyr = texts.filter(x => x.ty === 0x05), kar = texts.filter(x => x.ty === 0x01 && !x.tx.startsWith('@'));
  const syl = (lyr.length >= 8 ? lyr : kar.length >= 8 ? kar : []).sort((a, b) => a.tick - b.tick);
  let line = 0; const lyrics = syl.map(x => { let t = x.tx; if (/^[\\/]/.test(t)) { line++; t = t.slice(1); } const o = { t: toSec(x.tick), text: t.replace(/[\r\n]+/g, ' '), line }; if (/[\r\n]$/.test(x.tx)) line++; return o; }).filter(x => x.text);
  const sections = texts.filter(x => x.ty === 0x06 || x.ty === 0x07).sort((a, b) => a.tick - b.tick).map(x => ({ t: toSec(x.tick), name: x.tx.slice(0, 40) }));
  const tempos = segs.map(s => ({ t: s.sec, bpm: 60e6 / s.us }));
  const ts = raw.flatMap(r => r.ev.filter(e => e.k === 'ts')).sort((a, b) => a.tick - b.tick).map(e => ({ t: toSec(e.tick), num: e.num, den: e.den }));
  const ks = raw.flatMap(r => r.ev.filter(e => e.k === 'key')).sort((a, b) => a.tick - b.tick)[0];
  const keySig = ks ? keyFromSig(ks.sf, ks.mi === 1) : null;
  return { title: cleanTitle(fileName), source: 'midi', keySig, qToSec: q => toSec(q * div), duration: dur, tempos, timeSigs: ts.length ? ts : [{ t: 0, num: 4, den: 4 }], tracks, lyrics: lyrics.length ? lyrics : null, sections: sections.length ? sections : null };
}
export function decodeText(bytes, keepEdges) {
  if (keepEdges) { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('latin1').decode(bytes); } }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim(); } catch { return new TextDecoder('latin1').decode(bytes).trim(); }
}
export function cleanTitle(fileName) {
  return fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
}
export const keyFromSig = (sf, minor) => ({ tonic: (((sf * 7) % 12) + 12 + (minor ? 9 : 0)) % 12, minor: !!minor, fromFile: true });
