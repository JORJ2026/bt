// Song → Standard MIDI File (type 1, 480 ticks a quarter), tempo map included. Used for "Save as MIDI".
const DIV = 480;
const vlq = n => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
const str = s => [...new TextEncoder().encode(s)];
export function songToMidi(song) {
  const T = song.tempos?.length ? song.tempos : [{ t: 0, bpm: 120 }];
  const tick = t => { let q = 0; for (let i = 0; i < T.length; i++) { const t0 = T[i].t, t1 = i + 1 < T.length ? T[i + 1].t : Infinity; if (t <= t0) break; q += (Math.min(t, t1) - t0) * T[i].bpm / 60; } return Math.max(0, Math.round(q * DIV)); };
  const chunk = evs => { evs.sort((a, b) => a[0] - b[0] || a[2] - b[2]); const bytes = []; let last = 0;
    for (const [t, data] of evs) { bytes.push(...vlq(t - last), ...data); last = t; } bytes.push(0, 0xff, 0x2f, 0);
    return [0x4d, 0x54, 0x72, 0x6b, (bytes.length >>> 24) & 255, (bytes.length >>> 16) & 255, (bytes.length >>> 8) & 255, bytes.length & 255, ...bytes]; };
  const meta = [[0, [0xff, 0x03, ...vlq(str(song.title || 'Song').length), ...str(song.title || 'Song')], 0]];
  for (const x of T) { const us = Math.round(60e6 / x.bpm); meta.push([tick(x.t), [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255], 0]); }
  for (const x of song.timeSigs || []) meta.push([tick(x.t), [0xff, 0x58, 4, x.num, Math.round(Math.log2(x.den)), 24, 8], 0]);
  const tracks = [chunk(meta)]; let ch = 0;
  for (const tr of song.tracks) {
    const c = tr.isDrum ? 9 : (ch === 9 ? ++ch : ch) % 16; if (!tr.isDrum) ch++;
    const name = str(tr.name || 'Track'), ev = [[0, [0xff, 0x03, ...vlq(name.length), ...name], 0], [0, [0xc0 | c, (tr.program || 0) & 127], 1]];
    for (const n of tr.notes) { const a = tick(n.t0), b = Math.max(a + 1, tick(n.t1)); ev.push([a, [0x90 | c, n.p & 127, Math.max(1, Math.min(127, Math.round(n.v)))], 3], [b, [0x80 | c, n.p & 127, 0], 2]); }
    tracks.push(chunk(ev));
  }
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, (tracks.length >> 8) & 255, tracks.length & 255, (DIV >> 8) & 255, DIV & 255];
  return new Blob([new Uint8Array([...head, ...tracks.flat()])], { type: 'audio/midi' });
}
