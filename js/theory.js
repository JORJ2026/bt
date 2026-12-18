// Music theory helpers: key finding, note spelling, string/fret assignment.
const KK_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MIN = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const corr = (a, b) => { const ma = a.reduce((x, y) => x + y) / 12, mb = b.reduce((x, y) => x + y) / 12; let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db || 1); };

export function findKey(tracks) {
  const h = new Array(12).fill(0);
  for (const t of tracks) if (!t.isDrum) for (const n of t.notes) h[n.p % 12] += Math.min(2, n.t1 - n.t0);
  let best = { tonic: 0, minor: false, r: -2 };
  for (let k = 0; k < 12; k++) for (const minor of [false, true]) {
    const prof = (minor ? KK_MIN : KK_MAJ).map((_, i) => (minor ? KK_MIN : KK_MAJ)[(i - k + 12) % 12]);
    const r = corr(h, prof); if (r > best.r) best = { tonic: k, minor, r };
  }
  return best;
}
const LET = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], LPC = [0, 2, 4, 5, 7, 9, 11];
const MAJ_NAME = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const MIN_NAME = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
// Returns a speller: pitch → {letter, acc (-1,0,1), oct, name}
export function makeSpeller(key) {
  const tn = (key.minor ? MIN_NAME : MAJ_NAME)[key.tonic], tl = LET.indexOf(tn[0]);
  const iv = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
  const map = new Array(12).fill(null); let sharps = 0;
  for (let d = 0; d < 7; d++) {
    const pc = (key.tonic + iv[d]) % 12, li = (tl + d) % 7; let acc = ((pc - LPC[li] + 18) % 12) - 6;
    map[pc] = { li, acc }; sharps += Math.sign(acc);
  }
  if (key.minor) { const pc = (key.tonic + 11) % 12, li = (tl + 6) % 7; map[pc] = { li, acc: ((pc - LPC[li] + 18) % 12) - 6 }; }
  const useSharp = sharps >= 0;
  for (let pc = 0; pc < 12; pc++) if (!map[pc]) {
    if (LPC.includes(pc)) map[pc] = { li: LPC.indexOf(pc), acc: 0 };
    else if (useSharp) map[pc] = { li: LPC.indexOf((pc + 11) % 12), acc: 1 };
    else map[pc] = { li: LPC.indexOf((pc + 1) % 12), acc: -1 };
  }
  const name = { key: tn + (key.minor ? ' minor' : ' major') };
  const sp = p => { const m = map[((p % 12) + 12) % 12]; const oct = Math.floor((p - LPC[m.li] - m.acc) / 12) - 1;
    return { letter: LET[m.li], li: m.li, acc: m.acc, oct, name: LET[m.li] + (m.acc > 0 ? '♯' : m.acc < 0 ? '♭' : '') + oct, step: oct * 7 + m.li }; };
  sp.keyName = name.key; sp.sharps = sharps;
  return sp;
}

// Group notes that start together (chords)
export function groupOnsets(notes, tol = .03) {
  const g = []; for (const n of notes) { const last = g[g.length - 1]; if (last && n.t0 - last[0].t0 < tol) last.push(n); else g.push([n]); } return g;
}
// Assign each note a string (index into tuning, 0 = highest string) and fret, with a beam search that keeps the
// hand in one place and chords within a playable stretch.
// opts: maxFret, stretch (frets the hand spans), openCost, highCost
export function assignStrings(notes, tuning, opts = {}) {
  const maxF = opts.maxFret ?? 20, stretch = opts.stretch ?? 4, openCost = opts.openCost ?? 0, highCost = opts.highCost ?? .04;
  const lo = Math.min(...tuning), hi = Math.max(...tuning) + maxF;
  let beam = [{ cost: 0, pos: opts.home ?? 2, picks: [] }];
  const groups = groupOnsets(notes);
  for (const grp of groups) {
    // fold out-of-range notes by octaves
    for (const n of grp) { n.shown = n.p; while (n.shown < lo) n.shown += 12; while (n.shown > hi) n.shown -= 12; }
    const uniq = [...new Map(grp.map(n => [n.shown, n])).values()].sort((a, b) => b.shown - a.shown).slice(0, tuning.length);
    const opts2 = uniq.map(n => tuning.map((tp, s) => ({ s, f: n.shown - tp })).filter(c => c.f >= 0 && c.f <= maxF));
    const combos = [];
    const rec = (i, used, acc) => {
      if (combos.length > 300) return;
      if (i === uniq.length) { combos.push(acc.slice()); return; }
      for (const c of opts2[i]) if (!(used & (1 << c.s))) { acc.push(c); rec(i + 1, used | (1 << c.s), acc); acc.pop(); }
    };
    rec(0, 0, []);
    if (!combos.length) { for (const n of grp) { n.s = -1; n.f = -1; } continue; }
    const next = [];
    for (const b of beam) for (const cb of combos) {
      const fr = cb.filter(c => c.f > 0).map(c => c.f);
      let pos = b.pos, span = 0;
      if (fr.length) { const mn = Math.min(...fr), mx = Math.max(...fr); span = mx - mn; pos = (mn + mx) / 2; }
      let c = b.cost + Math.abs(pos - b.pos) * .6 + (span > stretch ? (span - stretch) * 3 : span * .15);
      c += fr.reduce((a, f) => a + f * highCost, 0) + cb.filter(x => x.f === 0).length * openCost;
      next.push({ cost: c, pos, picks: b.picks, cb });
    }
    next.sort((a, b) => a.cost - b.cost);
    beam = next.slice(0, 12).map(x => ({ cost: x.cost, pos: x.pos, picks: [x.picks, x.cb], grp, uniq }));
    beam.forEach(x => { x._g = grp; x._u = uniq; });
    // store choice links
    for (const x of beam) x.picks = { prev: x.picks, cb: next.find(y => y.cost === x.cost && y.pos === x.pos)?.cb ?? x.picks[1], u: uniq, g: grp };
  }
  // walk back the best path
  let node = beam[0]?.picks;
  while (node && node.cb) {
    const { cb, u, g } = node;
    u.forEach((n, i) => { n.s = cb[i].s; n.f = cb[i].f; });
    for (const n of g) if (!u.includes(n)) { const tw = u.find(x => x.shown === n.shown); n.s = tw.s; n.f = tw.f; }
    node = Array.isArray(node.prev) ? node.prev[0] : node.prev;
  }
  for (const n of notes) if (n.s === undefined) { n.s = -1; n.f = -1; }
  return notes;
}

// Valved brass: lowest-valve fingering over the usable partials (reproduces the standard charts)
export function valveFingering(written, fundamental, partials) {
  let best = null;
  for (const n of partials) {
    const p = fundamental + Math.round(12 * Math.log2(n)), k = p - written;
    if (k >= 0 && k <= 6 && (!best || k < best.k)) best = { k, partial: n };
  }
  const V = ['', '2', '1', '12', '23', '13', '123'];
  return best ? V[best.k] : null;
}
export const fmtTime = s => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + String(r).padStart(2, '0'); };
