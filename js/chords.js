// Chord names: generated songs carry their chords; for imported MIDI / Guitar Pro the harmony is read from the notes,
// two beats at a time (every sounding pitch weighted by how long it sounds, the lowest note counted extra as the bass).
const TPL = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['m7♭5', [0, 3, 6, 10]], ['°', [0, 3, 6]], ['°7', [0, 3, 6, 9]],
  ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['+', [0, 4, 8]], ['5', [0, 7]]];
const SYM = { M: '', m: 'm', '7': '7', m7: 'm7', maj7: 'maj7', m7b5: 'm7♭5', dim: '°7', '9': '9', m6: 'm6', mM7: 'm(maj7)', '6': '6', sus4: 'sus4', sus2: 'sus2', add9: 'add9', aug: '+' };
const rootName = (pc, sp) => { const s = sp(60 + pc); return s.letter + (s.acc > 0 ? '♯' : s.acc < 0 ? '♭' : ''); };

export function chordTimeline(song, sp) {
  if (song.chords && song.chords.length) return song.chords.map(c => ({ t0: c.t0, t1: c.t1, name: c.name || (rootName(c.root, sp) + (SYM[c.q] ?? '') + (c.bass !== undefined && c.bass !== c.root ? '/' + rootName(c.bass, sp) : '')) }));
  const pitched = song.tracks.filter(t => !t.isDrum).flatMap(t => t.notes); if (!pitched.length) return [];
  // windows of two beats along the song's own beat grid
  const q2s = song.qToSec || (q => q * 60 / (song.tempos?.[0]?.bpm || 120)), wins = [];
  for (let q = 0; ; q += 2) { const a = q2s(q), b = q2s(q + 2); if (a > song.duration) break; wins.push([a, b]); }
  pitched.sort((a, b) => a.t0 - b.t0);
  const out = []; let j = 0;
  for (const [a, b] of wins) {
    const w = new Float32Array(12); let low = 999, lowW = 0, total = 0;
    while (j < pitched.length && pitched[j].t1 < a - 8) j++;
    for (let k = j; k < pitched.length && pitched[k].t0 < b; k++) { const n = pitched[k], ov = Math.min(b, n.t1) - Math.max(a, n.t0); if (ov <= 0) continue;
      const wt = ov * (n.v / 100); w[n.p % 12] += wt; total += wt; if (n.p < low) { low = n.p; } }
    if (total < .05) { out.push(null); continue; }
    const bassPc = low % 12; let best = null;
    for (let r = 0; r < 12; r++) for (const [sfx, iv] of TPL) {
      let sc = 0; const tones = iv.map(i => (r + i) % 12);
      for (let pc = 0; pc < 12; pc++) sc += tones.includes(pc) ? w[pc] : -w[pc] * .6;
      sc += tones.includes(bassPc) ? (bassPc === r ? total * .35 : total * .05) : 0; sc -= iv.length * total * .02; if (!w[r]) sc -= total * .4;
      if (!best || sc > best.sc) best = { sc, r, sfx };
    }
    out.push(best && best.sc > total * .25 ? { r: best.r, sfx: best.sfx, bass: bassPc } : null);
  }
  // merge, drop one-window flickers
  const list = [];
  out.forEach((c, i) => { const [a, b] = wins[i]; if (!c) return; const name = rootName(c.r, sp) + c.sfx + (c.bass !== c.r && c.sfx !== '5' && [3, 4, 7, 10].includes((c.bass - c.r + 12) % 12) ? '/' + rootName(c.bass, sp) : '');
    const last = list[list.length - 1]; if (last && last.name === name && a - last.t1 < .01) last.t1 = b; else list.push({ t0: a, t1: b, name }); });
  return list.filter((c, i) => c.t1 - c.t0 > .3 || !list[i - 1] || !list[i + 1] || list[i - 1].name !== list[i + 1].name);
}
