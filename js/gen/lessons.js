// Guitar lessons (500 each): scales, intervals and chords, each played on a guitar with exact strings and frets over
// a backing band, with the shape drawn on the fretboard (root notes marked).
import { Song, rng, pick, comp, bass, drumBar, NOTE, QUAL } from './band.js';
import { parseRoman } from './progressions.js';
const TUN = [64, 59, 55, 50, 45, 40];               // s 0 = high E … s 5 = low E
const SN = ['1st (high E)', '2nd (B)', '3rd (G)', '4th (D)', '5th (A)', '6th (low E)'];
const ord = n => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

// ───────── scales
export const SCALES = [
  ['minor pentatonic', [0, 3, 5, 7, 10], 'i7 | iv7 | i7 | v7', 'rock'], ['major pentatonic', [0, 2, 4, 7, 9], 'I | IV | I | V', 'country'],
  ['blues scale', [0, 3, 5, 6, 7, 10], 'I7 | IV7 | I7 | V7', 'shuffle'], ['major (Ionian)', [0, 2, 4, 5, 7, 9, 11], 'I | V | vi | IV', 'pop'],
  ['natural minor (Aeolian)', [0, 2, 3, 5, 7, 8, 10], 'i | bVI | bVII | i', 'rock'], ['Dorian', [0, 2, 3, 5, 7, 9, 10], 'i7 | IV7 | i7 | IV7', 'funk'],
  ['Mixolydian', [0, 2, 4, 5, 7, 9, 10], 'I | bVII | IV | I', 'rock'], ['Phrygian', [0, 1, 3, 5, 7, 8, 10], 'i | bII | i | bII', 'metal'],
  ['Lydian', [0, 2, 4, 6, 7, 9, 11], 'I | II | I | II', 'ballad'], ['harmonic minor', [0, 2, 3, 5, 7, 8, 11], 'i | iv | V7 | i', 'ballad'],
  ['melodic minor', [0, 2, 3, 5, 7, 9, 11], 'imM7 | IV7 | imM7 | V7', 'jazz'], ['Phrygian dominant', [0, 1, 4, 5, 7, 8, 10], 'I | bII | bIII | bII', 'rumba'],
  ['Locrian', [0, 1, 3, 5, 6, 8, 10], 'iø7 | bII | iø7 | bII', 'metal'], ['major blues', [0, 2, 3, 4, 7, 9], 'I7 | IV7 | I7 | V7', 'shuffle'],
];
const BACK = {   // backing band per feel: [drum grid, bass kind, comp kind, comp instrument, lead program, tempo range]
  rock: [{ 36: 'x...x.x.x...x...', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' }, 'eighths', 'pad', ['Organ', 16], 27, [80, 100]],
  country: [{ 36: 'x...x...', 38: '..x...x.' }, 'root', 'strum', ['Acoustic Guitar', 25], 25, [84, 104]],
  shuffle: [{ 36: 'x.....x.....', 38: '...x.....x..', 42: 'x.xx.xx.xx.x' }, 'boogie', 'stabs', ['Piano', 0], 29, [76, 96]],
  pop: [{ 36: 'x.......x.x.....', 38: '....x.......x...', 42: 'o.o.o.o.o.o.o.o.' }, 'root', 'piano', ['Piano', 0], 27, [80, 100]],
  funk: [{ 36: 'x..x..x...x..x..', 38: '....x..g.g..x..g', 42: 'xoxoxoxoxoxoxoxo' }, 'funk', 'stabs', ['Rhodes', 4], 27, [86, 100]],
  metal: [{ 36: 'x.x.x.x.x.x.x.x.', 38: '....x.......x...', 42: 'x.x.x.x.x.x.x.x.' }, 'eighths', 'power', ['Rhythm Guitar', 30], 30, [84, 104]],
  ballad: [{ 51: 'o..o..o..o..', 36: 'g...........', 44: '...o.....o..' }, 'root', 'pad', ['Strings', 48], 27, [66, 80]],
  jazz: [{ 51: 'x..x.xx..x.x', 44: '...x.....x..', 36: 'g.....g.....' }, 'walk', 'charleston', ['Piano', 0], 26, [96, 120]],
  rumba: [{ 36: 'x.....x.x.....x.', 39: '....x.......x...', 42: 'x.oxx.oxx.oxx.ox' }, 'rumba', 'strum', ['Flamenco Guitar', 24], 24, [88, 106]],
  drone: [{ 37: 'x...x...x...x...' }, 'root', 'pad', ['Strings', 48], 27, [72, 88]],
};
// a 5-fret box: every scale note from low to high string inside frets w…w+4
export function scaleBox(pcs, w) {
  const out = []; let last = -1;
  for (let s = 5; s >= 0; s--) for (let f = Math.max(0, w); f <= w + 4; f++) { const p = TUN[s] + f; if (pcs.includes(p % 12) && p > last) { out.push({ s, f, p }); last = p; } }
  return out;
}
const rootFret = (pc, s) => ((pc - TUN[s]) % 12 + 12) % 12;
function positions(tonic) {     // three boxes: root on the 6th, 5th and 4th string
  const r6 = rootFret(tonic, 5), r5f = rootFret(tonic, 4), r4f = rootFret(tonic, 3);
  let w1 = Math.max(0, r6 - 1); const near = (f, ref) => { while (f < ref - 1) f += 12; while (f > ref + 9 && f >= 12) f -= 12; return f; };
  const w2 = Math.max(0, near(r5f, r6) - 1), w3 = Math.max(0, near(r4f, w2) - 2);
  const nz = w => { while (w > 12) w -= 12; return Math.max(0, w); };
  return [[nz(w1), 6, r6], [nz(w2), 5, r5f], [nz(w3), 4, r4f]];
}
function backing(S, chords, feel, r, skipBars = 1) {
  const [grid, bk, ck, [cn, cp]] = BACK[feel], tb = S.track(cn, cp, { backing: true }), bt = S.track('Bass', feel === 'jazz' ? 32 : 33, { backing: true }), dr = S.track('Drums', 0, { drum: true, backing: true });
  const ch = chords.filter(c => c.bar >= skipBars);
  comp(S, tb, ch, ck, { r, vel: 62, low: 52 }); bass(S, bt, ch, bk, { r, vel: 80 });
  for (let b = 0; b < skipBars; b++) for (let k = 0; k < S.num; k++) S.note(dr, b * S.barQ + k * S.barQ / S.num, .1, 37, 90);    // count-in
  const lastBar = Math.max(...chords.map(c => c.bar));
  for (let b = skipBars; b <= lastBar; b++) drumBar(S, dr, b, grid, .8);
  S.note(dr, (lastBar + 1) * S.barQ, 1, 49, 100);
}
const chordsFor = (S, progStr, tonic, bars, offset = 0) => {
  const P = progStr.split('|').map(b => b.trim().split(/\s+/).map(t => parseRoman(t, tonic))), out = [];
  for (let b = 0; b < bars; b++) { const cs = P[b % P.length], d = S.barQ / cs.length; cs.forEach((c, k) => out.push({ q: (b + offset) * S.barQ + k * d, d, chord: c, bar: b + offset })); }
  return out;
};

// ───────── catalogs
export const LESSON_COLLECTIONS = { scales: { name: 'Guitar scale lessons', count: 500 }, patterns: { name: 'Melodic patterns through scales', count: 500 }, intervals: { name: 'Guitar interval lessons', count: 500 }, chords: { name: 'Guitar chord lessons', count: 500 } };
const KEY_ORDER = [9, 4, 7, 2, 0, 5, 10, 3, 11, 6, 1, 8];
const INTERVALS = [['minor 2nd', 1], ['major 2nd', 2], ['minor 3rd', 3], ['major 3rd', 4], ['perfect 4th', 5], ['tritone', 6], ['perfect 5th', 7], ['minor 6th', 8], ['major 6th', 9], ['minor 7th', 10], ['major 7th', 11], ['octave', 12]];
const PAIRS = [[5, 'strings 6 & 5'], [4, 'strings 5 & 4'], [2, 'strings 3 & 2']];
const DIATONIC = [['2nds', 1], ['3rds', 2], ['4ths', 3], ['5ths', 4], ['6ths', 5], ['octaves', 7]];
export const CHORD_TYPES = [['major', [0, 4, 7], 'M'], ['minor', [0, 3, 7], 'm'], ['dominant 7', [0, 4, 7, 10], '7'], ['major 7', [0, 4, 7, 11], 'maj7'], ['minor 7', [0, 3, 7, 10], 'm7'],
  ['minor 7♭5 (half-diminished)', [0, 3, 6, 10], 'm7b5'], ['diminished 7', [0, 3, 6, 9], 'dim'], ['sus2', [0, 2, 7], 'sus2'], ['sus4', [0, 5, 7], 'sus4'], ['add9', [0, 4, 7, 14], 'add9'],
  ['6', [0, 4, 7, 9], '6'], ['minor 6', [0, 3, 7, 9], 'm6'], ['dominant 9', [0, 4, 7, 10, 14], '9'], ['augmented', [0, 4, 8], 'aug']];
const SYM = { M: '', m: 'm', '7': '7', maj7: 'maj7', m7: 'm7', m7b5: 'm7♭5', dim: '°7', sus2: 'sus2', sus4: 'sus4', add9: 'add9', '6': '6', m6: 'm6', '9': '9', aug: '+' };
const VOICE = [[5, 'root on the 6th string'], [4, 'root on the 5th string'], [3, 'root on the 4th string']];

// melodic patterns: each group starts one scale step higher (lower on the way down)
export const PATTERNS = [['groups of 3', [0, 1, 2]], ['groups of 4', [0, 1, 2, 3]], ['thirds', [0, 2]], ['up a 3rd, down a step', [0, 2, 1]], ['1-2-3-1', [0, 1, 2, 0]], ['1-3-2-4', [0, 2, 1, 3]],
  ['triads (1-3-5)', [0, 2, 4]], ['1-2-3-5', [0, 1, 2, 4]], ['fourths', [0, 3]], ['down 3, step up', [2, 1, 0]], ['1-2-1-3', [0, 1, 0, 2]], ['sevenths arpeggio (1-3-5-7)', [0, 2, 4, 6]]];
export function lessonEntry(col, n) {
  const num = String(n + 1).padStart(3, '0');
  if (col === 'patterns') { const pt = PATTERNS[n % PATTERNS.length], sc = SCALES[Math.floor(n / PATTERNS.length) % SCALES.length], key = KEY_ORDER[(n * 7 + Math.floor(n / 168)) % 12], pos = Math.floor(n / 168) % 3, w = positions(key)[pos][0];
    return { col, n, key, sc, pos, pt, title: `${num} ${pt[0]} — ${NOTE[key]} ${sc[0]}, position ${pos + 1}`, sub: `frets ${w}–${w + 4} · up and down the box over ${sc[2].replace(/\s*\|\s*/g, ' – ')}` }; }
  if (col === 'scales') {
    const sc = SCALES[n % SCALES.length], key = KEY_ORDER[Math.floor(n / SCALES.length) % 12], pos = Math.floor(n / (SCALES.length * 12)) % 3;
    const w = positions(key)[pos][0];
    return { col, n, key, sc, pos, title: `${num} ${NOTE[key]} ${sc[0]} — position ${pos + 1}`, sub: `frets ${w}–${w + 4} · over ${sc[2].replace(/\s*\|\s*/g, ' – ')} · ${sc[3]} backing` };
  }
  if (col === 'intervals') {
    if (n < 432) { const iv = INTERVALS[n % 12], key = KEY_ORDER[Math.floor(n / 12) % 12], pr = PAIRS[Math.floor(n / 144) % 3];
      return { col, n, key, iv, pr, kind: 'shape', title: `${num} ${iv[0][0].toUpperCase() + iv[0].slice(1)} from ${NOTE[key]} — ${pr[1]}`, sub: `${iv[1]} semitone${iv[1] > 1 ? 's' : ''} · melodic up, down, then together` }; }
    const m = n - 432, dg = DIATONIC[m % DIATONIC.length], key = KEY_ORDER[Math.floor(m / DIATONIC.length) % 12];
    return { col, n, key, dg, kind: 'diatonic', title: `${num} ${NOTE[key]} major scale in ${dg[0]}`, sub: `diatonic ${dg[0]} through the scale, position 1` };
  }
  const ct = CHORD_TYPES[n % CHORD_TYPES.length], key = KEY_ORDER[Math.floor(n / CHORD_TYPES.length) % 12], vo = VOICE[Math.floor(n / (CHORD_TYPES.length * 12)) % 3];
  return { col, n, key, ct, vo, title: `${num} ${NOTE[key]}${SYM[ct[2]]} (${ct[0]}) — ${vo[1]}`, sub: `strum, arpeggio, then in a progression` };
}

// voicing search: root on string rs, frets within a 5-fret window, every chord tone covered (5th optional), lowest note the root
export function voicing(rootPc, ints, rs, near = 0) {
  const pcs = ints.map(i => (rootPc + i) % 12), need = ints.filter(i => i % 12 !== 7).map(i => (rootPc + i) % 12);
  let r = rootFret(rootPc, rs); if (r < near - 4 && r + 12 <= 15) r += 12;
  let best = null; const strs = []; for (let s = rs - 1; s >= 0; s--) strs.push(s);
  const rec = (k, pick) => {
    if (k === strs.length) {
      const fr = [r, ...pick.filter(x => x && x.f > 0).map(x => x.f)].filter(f => f > 0), span = fr.length ? Math.max(...fr) - Math.min(...fr) : 0; if (span > 4) return;
      const got = new Set([rootPc, ...pick.filter(Boolean).map(x => x.p % 12)]); if (!need.every(p => got.has(p))) return;
      const used = pick.filter(Boolean).length, inner = pick.slice(0, pick.map(Boolean).lastIndexOf(true) + 1).filter(x => !x).length;
      const score = used * 3 - inner * 4 - span - (pcs.length - got.size) * 2 - Math.abs(r - near) * .1;
      if (!best || score > best.score) best = { score, notes: [{ s: rs, f: r, p: TUN[rs] + r, root: true }, ...pick.filter(Boolean)] };
      return;
    }
    const s = strs[k]; rec(k + 1, [...pick, null]);
    for (let f = Math.max(0, r - 2); f <= r + 4; f++) { const p = TUN[s] + f; if (pcs.includes(p % 12) && p > TUN[rs] + r) rec(k + 1, [...pick, { s, f, p, root: p % 12 === rootPc }]); }
  };
  rec(0, []);
  return best ? best.notes : [{ s: rs, f: r, p: TUN[rs] + r, root: true }];
}

export function buildLesson(e) {
  const r = rng(e.n * 7727 + e.col.length * 97);
  if (e.col === 'scales' || e.col === 'patterns') {
    const [name, ints, prog, feel] = e.sc, B = BACK[feel], bpm = Math.round(B[5][0] + r() * (B[5][1] - B[5][0]));
    const S = new Song({ title: e.title, artist: 'Guitar scale lessons', bpm, tonic: e.key, minor: ints.includes(3) && !ints.includes(4), subtitle: e.sub });
    if (feel === 'shuffle' || feel === 'jazz') S.swing = .17;
    const pcs = ints.map(i => (e.key + i) % 12), [w] = positions(e.key)[e.pos], box = scaleBox(pcs, w);
    const DEG = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♭6', '6', '♭7', '7'];
    const map = box.map(x => ({ s: x.s, f: x.f, root: x.p % 12 === e.key, deg: DEG[(x.p - e.key + 120) % 12] }));
    const g = S.track('Lesson Guitar', B[4], { tuning: TUN.slice(), scaleMap: map });
    let q = S.barQ;                                         // after one bar count-in
    const play = (x, d, v = 90) => { S.note(g, q, d * .95, x.p, v, { s: x.s, f: x.f }); q += d; };
    if (e.col === 'patterns') {
      const pat = e.pt[1], span = Math.max(...pat), step = pat.length % 3 === 0 ? 1 / 3 : .5;
      for (let i = 0; i + span < box.length; i++) pat.forEach((k, j) => play(box[i + k], step, j ? 84 : 96));
      q = Math.ceil(q / S.barQ) * S.barQ;
      for (let i = box.length - 1 - span; i >= 0; i--) pat.forEach((k, j) => play(box[i + span - k], step, j ? 84 : 96));
      q = Math.ceil(q / S.barQ) * S.barQ;
    } else {
      for (const x of box) play(x, .5, 92); for (const x of box.slice(0, -1).reverse()) play(x, .5, 86);
      q = Math.ceil(q / S.barQ) * S.barQ;
      for (let i = 0; i + 2 < box.length; i++) for (let k = 0; k < 3; k++) play(box[i + k], 1 / 3, k ? 82 : 94);   // groups of three
      q = Math.ceil(q / S.barQ) * S.barQ;
    }
    const b0 = q / S.barQ, chords = chordsFor(S, prog, e.key, b0 + 10, 0);
    // eight bars of phrases from the box
    const byP = new Map(box.map(x => [x.p, x])); let prev = box[Math.floor(box.length / 2)];
    for (let b = 0; b < 8; b++) { const rh = pick(r, [[1, .5, .5, 1, 1], [.5, .5, .5, .5, 1, 1], [1.5, .5, 1, 1], [.5, .5, 1, .5, .5, 1], [2, 1, 1]]);
      for (const L of rh) { const c = chords.find(c => q >= c.q && q < c.q + c.d)?.chord, tones = c ? QUAL[c.q].map(i => (c.root + i) % 12) : pcs;
        const strong = Math.abs(q % 1) < 1e-6, cand = box.filter(x => Math.abs(x.p - prev.p) <= (strong ? 5 : 3) && (!strong || tones.includes(x.p % 12)));
        prev = cand.length ? pick(r, cand) : prev; play(prev, L, strong ? 94 : 84); } }
    const roots = box.filter(x => x.p % 12 === e.key); play(roots[roots.length > 1 ? 1 : 0] || box[0], S.barQ, 96);
    S.yourTurn = [q * S.spq, (q + 4 * S.barQ) * S.spq]; S.sections = [{ t: S.barQ * S.spq, name: 'Pattern' }, { t: S.yourTurn[0], name: 'Your turn' }]; q += 4 * S.barQ;          // your turn: four bars of backing to play along
    const all = chordsFor(S, prog, e.key, Math.ceil(q / S.barQ) + 1, 0);
    backing(S, all.filter(c => c.q < q), feel, r); chords.length = 0; chords.push(...all);
    S.setChords(chords.filter(c => c.q < q && c.q >= S.barQ)); S.lesson = { pcs, root: e.key, what: e.col === 'patterns' ? `${e.pt[0]} in ${NOTE[e.key]} ${name}` : `${NOTE[e.key]} ${name}`, yourTurn: S.yourTurn, ints };
    return S.finish();
  }
  if (e.col === 'intervals') {
    const S = new Song({ title: e.title, artist: 'Guitar interval lessons', bpm: 76 + Math.floor(r() * 16), tonic: e.key, minor: false, subtitle: e.sub });
    let notes, map;
    if (e.kind === 'shape') {
      const [ivName, semi] = e.iv, rs = e.pr[0], f1 = rootFret(e.key, rs) || 12, p1 = TUN[rs] + f1, p2 = p1 + semi;
      let s2 = semi >= 10 && rs >= 2 ? rs - 2 : rs - 1, f2 = p2 - TUN[s2]; if (f2 < 0 || f2 < f1 - 3) { s2 = rs; f2 = f1 + semi; }
      const a = { s: rs, f: f1, p: p1 }, b = { s: s2, f: f2, p: p2 }; map = [{ s: a.s, f: a.f, root: true }, { s: b.s, f: b.f, root: false }];
      notes = []; for (let k = 0; k < 4; k++) notes.push([a, 1], [b, 1]); for (let k = 0; k < 4; k++) notes.push([b, 1], [a, 1]); for (let k = 0; k < 4; k++) notes.push([[a, b], 2]);
    } else {
      const pcs = [0, 2, 4, 5, 7, 9, 11].map(i => (e.key + i) % 12), box = scaleBox(pcs, positions(e.key)[0][0]), k = e.dg[1];
      map = box.map(x => ({ s: x.s, f: x.f, root: x.p % 12 === e.key })); notes = [];
      for (let i = 0; i + k < box.length; i++) notes.push([box[i], .5], [box[i + k], .5]);
      for (let i = box.length - 1 - k; i >= 0; i--) notes.push([box[i + k], .5], [box[i], .5]);
      for (let i = 0; i + k < box.length; i += 2) notes.push([[box[i], box[i + k]], 1]);
    }
    const g = S.track('Lesson Guitar', 27, { tuning: TUN.slice(), scaleMap: map }); let q = S.barQ;
    for (const [x, d] of notes) { for (const y of [].concat(x)) S.note(g, q, d * .95, y.p, 92, { s: y.s, f: y.f }); q += d; }
    const bars = Math.ceil(q / S.barQ) + 1; S.note(g, (bars - 1) * S.barQ, S.barQ, notes[0][0].p ?? notes[0][0][0].p, 90, notes[0][0].s !== undefined ? { s: notes[0][0].s, f: notes[0][0].f } : { s: notes[0][0][0].s, f: notes[0][0][0].f });
    const ch = chordsFor(S, e.kind === 'shape' ? 'I' : 'I | IV | V | I', e.key, bars); backing(S, ch, 'drone', r);
    S.setChords(ch.filter(c => c.bar >= 1)); S.lesson = e.kind === 'shape' ? { pcs: [e.key, (e.key + e.iv[1]) % 12], root: e.key, what: `${e.iv[0]} from ${NOTE[e.key]}` } : { pcs: [0, 2, 4, 5, 7, 9, 11].map(i => (e.key + i) % 12), root: e.key, what: `${NOTE[e.key]} major in ${e.dg[0]}` };
    return S.finish();
  }
  // chords
  const [cname, ints, sym] = e.ct, rs = e.vo[0], v = voicing(e.key, ints, rs, 3);
  const S = new Song({ title: e.title, artist: 'Guitar chord lessons', bpm: 72 + Math.floor(r() * 20), tonic: e.key, minor: ints[1] === 3, subtitle: e.sub });
  const map = v.map(x => ({ s: x.s, f: x.f, root: x.p % 12 === e.key }));
  const g = S.track('Lesson Guitar', ints.length > 3 ? 26 : 25, { tuning: TUN.slice(), scaleMap: map }); let q = S.barQ;
  const strum = (vv, d, up) => { (up ? vv.slice().reverse() : vv).forEach((x, i) => S.note(g, q + i * .03, d - .05, x.p, up ? 78 : 90, { s: x.s, f: x.f })); q += d; };
  strum(v, 4); for (let k = 0; k < 4; k++) strum(v, 1);
  for (const x of v) { S.note(g, q, .45, x.p, 88, { s: x.s, f: x.f }); q += .5; } for (const x of v.slice(0, -1).reverse()) { S.note(g, q, .45, x.p, 84, { s: x.s, f: x.f }); q += .5; }
  q = Math.ceil(q / S.barQ) * S.barQ;
  // the chord in a short progression: chord – a fourth up – chord – a fifth up (same chord type), all voiced near this shape
  const b0 = q / S.barQ, prog = [0, 5, 0, 7, 0, 5, 7, 0], all = [];
  prog.forEach((iv, k) => { const root = (e.key + iv) % 12, vv = iv === 0 ? v : voicing(root, ints, iv === 5 ? Math.max(3, rs - 1) : rs, v[0].f);
    const pat = [[0, 'D'], [1, 'D'], [1.5, 'U'], [2.5, 'U'], [3, 'D'], [3.5, 'U']];
    for (const [pq, d] of pat) { const list = d === 'D' ? vv : vv.slice().reverse(); list.forEach((x, i) => S.note(g, q + pq + i * .02, .45, x.p, d === 'D' ? 88 : 74, { s: x.s, f: x.f })); }
    all.push({ q, d: S.barQ, chord: { root, q: { M: 'M', m: 'm', '7': '7', maj7: 'maj7', m7: 'm7', m7b5: 'm7b5', dim: 'dim', sus2: 'M', sus4: 'sus4', add9: 'M', '6': '6', m6: 'm6', '9': '9', aug: 'M' }[sym] }, bar: b0 + k }); q += S.barQ; });
  for (const x of v) S.note(g, q, S.barQ, x.p, 90, { s: x.s, f: x.f });
  const pre = []; for (let b = 1; b < b0; b++) pre.push({ q: b * S.barQ, d: S.barQ, chord: { root: e.key, q: 'M' }, bar: b });
  const [grid] = BACK.pop, bt = S.track('Bass', 33, { backing: true }), dr = S.track('Drums', 0, { drum: true, backing: true });
  bass(S, bt, [...all, { q, d: S.barQ, chord: all[0].chord, bar: b0 + 8 }], 'root', { r, vel: 80 });
  for (let k = 0; k < 4; k++) S.note(dr, k, .1, 37, 90);
  for (let b = b0; b < b0 + 8; b++) drumBar(S, dr, b, grid, .75); S.note(dr, q, 1, 49, 100);
  S.chords = [{ t0: S.barQ * S.spq, t1: b0 * S.barQ * S.spq, root: e.key, q: sym, name: `${NOTE[e.key]}${SYM[sym]}` }, ...all.map(c => ({ t0: c.q * S.spq, t1: (c.q + c.d) * S.spq, root: c.chord.root, q: sym, name: `${NOTE[c.chord.root]}${SYM[sym]}` }))];
  S.lesson = { pcs: ints.map(i => (e.key + i) % 12), root: e.key, what: `${NOTE[e.key]}${SYM[sym]} chord tones` };
  return S.finish();
}
