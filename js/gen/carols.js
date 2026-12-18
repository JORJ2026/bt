// Christmas carols: public-domain melodies (traditional / 18th–19th century), written out here note by note,
// harmonised automatically and arranged for different bands. The arrangements are original to this app.
import { Song, rng, comp, bass, drumBar, fill, NOTE, QUAL, MAJOR_KEY, MINOR_KEY } from './band.js';
import { STY, INSTR, GRIDS } from './progressions.js';

// melody in C (or A minor): "note:beats" separated by spaces, bars by "|"; a first bar shorter than the metre is a pickup
const CAROLS = [
  { t: 'Jingle Bells', by: 'J. S. Pierpont, 1857', key: 7, m: [4, 4], mel: 'G3:1 E4:1 D4:1 C4:1|G3:3 G3:.5 G3:.5|G3:1 E4:1 D4:1 C4:1|A3:4|A3:1 F4:1 E4:1 D4:1|B3:4|G4:1 G4:1 F4:1 D4:1|E4:4|G3:1 E4:1 D4:1 C4:1|G3:4|G3:1 E4:1 D4:1 C4:1|A3:3 A3:1|A3:1 F4:1 E4:1 D4:1|G4:1 G4:1 G4:1 G4:1|A4:1 G4:1 F4:1 D4:1|C4:2 G4:2|E4:1 E4:1 E4:2|E4:1 E4:1 E4:2|E4:1 G4:1 C4:1.5 D4:.5|E4:4|F4:1 F4:1 F4:1.5 F4:.5|F4:1 E4:1 E4:1 E4:.5 E4:.5|E4:1 D4:1 D4:1 E4:1|D4:2 G4:2|E4:1 E4:1 E4:2|E4:1 E4:1 E4:2|E4:1 G4:1 C4:1.5 D4:.5|E4:4|F4:1 F4:1 F4:1 F4:1|F4:1 E4:1 E4:1 E4:.5 E4:.5|G4:1 G4:1 F4:1 D4:1|C4:4' },
  { t: 'Silent Night', by: 'Franz Gruber, 1818', key: 10, m: [3, 4], mel: 'G4:1.5 A4:.5 G4:1|E4:3|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|B4:3|C5:2 C5:1|G4:3|A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|A4:2 A4:1|C5:1.5 B4:.5 A4:1|G4:1.5 A4:.5 G4:1|E4:3|D5:2 D5:1|F5:1.5 D5:.5 B4:1|C5:3|E5:3|C5:1 G4:1 E4:1|G4:1.5 F4:.5 D4:1|C4:3|C4:3' },
  { t: 'Joy to the World', by: 'after G. F. Handel / Lowell Mason, 1839', key: 2, m: [2, 4], mel: 'C5:1 B4:.75 A4:.25|G4:1.5 F4:.5|E4:1 D4:1|C4:1.5 G4:.5|A4:1.5 A4:.5|B4:1.5 B4:.5|C5:1.5 C5:.5|C5:.5 B4:.5 A4:.5 G4:.5|G4:.75 F4:.25 E4:.5 C5:.5|C5:.5 B4:.5 A4:.5 G4:.5|G4:.75 F4:.25 E4:.5 E4:.5|E4:.5 E4:.5 E4:.5 E4:.25 F4:.25|G4:1.5 F4:.25 E4:.25|D4:.5 D4:.5 D4:.5 D4:.25 E4:.25|F4:1.5 E4:.25 D4:.25|C4:.5 C5:1 A4:.5|G4:.75 F4:.25 E4:.5 F4:.5|E4:1 D4:1|C4:2' },
  { t: 'We Wish You a Merry Christmas', by: 'traditional English', key: 7, m: [3, 4], mel: 'G4:1|C5:1 C5:.5 D5:.5 C5:.5 B4:.5|A4:1 A4:1 A4:1|D5:1 D5:.5 E5:.5 D5:.5 C5:.5|B4:1 G4:1 G4:1|E5:1 E5:.5 F5:.5 E5:.5 D5:.5|C5:1 A4:1 G4:.5 G4:.5|A4:1 D5:1 B4:1|C5:2 G4:1|C5:1 C5:.5 D5:.5 C5:.5 B4:.5|A4:1 A4:1 A4:1|D5:1 D5:.5 E5:.5 D5:.5 C5:.5|B4:1 G4:1 G4:1|E5:1 E5:.5 F5:.5 E5:.5 D5:.5|C5:1 A4:1 G4:.5 G4:.5|A4:1 D5:1 B4:1|C5:3' },
  { t: 'Deck the Halls', by: 'traditional Welsh', key: 5, m: [4, 4], mel: 'G4:1.5 F4:.5 E4:1 D4:1|C4:1 D4:1 E4:1 C4:1|D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5|C4:1 B3:1 C4:2|G4:1.5 F4:.5 E4:1 D4:1|C4:1 D4:1 E4:1 C4:1|D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5|C4:1 B3:1 C4:2|D4:1.5 E4:.5 F4:1 D4:1|E4:1.5 F4:.5 G4:1 D4:1|E4:.5 F4:.5 G4:1 A4:.5 B4:.5 C5:1|B4:1 A4:1 G4:2|G4:1.5 F4:.5 E4:1 D4:1|C4:1 D4:1 E4:1 C4:1|A4:.5 A4:.5 A4:.5 A4:.5 G4:1.5 F4:.5|E4:1 D4:1 C4:2' },
  { t: 'Hark! The Herald Angels Sing', by: 'Felix Mendelssohn, 1840', key: 5, m: [4, 4], mel: 'G3:1 C4:1 C4:1.5 B3:.5|C4:1 E4:1 E4:1 D4:1|G4:1 G4:1 G4:1.5 F4:.5|E4:1 D4:1 E4:2|G3:1 C4:1 C4:1.5 B3:.5|C4:1 E4:1 E4:1 D4:1|G4:1 D4:1 D4:1.5 B3:.5|A3:1 G3:1 G3:2|G4:1 G4:1 G4:1 C4:1|F4:1.5 E4:.5 E4:1 D4:1|G4:1 G4:1 G4:1 C4:1|F4:1.5 E4:.5 E4:1 D4:1|A4:1 A4:1 A4:1 G4:1|F4:1 E4:1 F4:2|D4:1 E4:1 F4:1 G4:1|C4:1 C4:1.5 D4:.5 E4:1|A4:1 A4:1 A4:1 G4:1|F4:1 E4:1 F4:2|D4:1 E4:1 F4:1 G4:1|C4:1 C4:1.5 D4:.5 C4:1|C4:4' },
  { t: 'Good King Wenceslas', by: 'Piae Cantiones, 1582', key: 7, m: [4, 4], mel: 'C4:1 C4:1 C4:1 D4:1|C4:1 C4:1 G3:2|A3:1 G3:1 A3:1 B3:1|C4:2 C4:2|C4:1 C4:1 C4:1 D4:1|C4:1 C4:1 G3:2|A3:1 G3:1 A3:1 B3:1|C4:2 C4:2|G4:1 F4:1 E4:1 D4:1|E4:1 D4:1 C4:2|A3:1 G3:1 A3:1 B3:1|C4:2 C4:2|G3:1 G3:1 A3:1 B3:1|C4:1 C4:1 D4:2|G4:1 F4:1 E4:1 D4:1|C4:2 F4:2|C4:4' },
  { t: 'We Three Kings', by: 'John H. Hopkins Jr., 1857', key: 4, minor: true, m: [3, 4], mel: 'E5:1 D5:.5 C5:1 A4:.5|B4:.5 C5:.5 B4:.5 A4:1.5|E5:1 D5:.5 C5:1 A4:.5|B4:.5 C5:.5 B4:.5 A4:1.5|C5:1 C5:.5 D5:1 D5:.5|E5:1 E5:.5 G5:.5 F5:.5 E5:.5|D5:.5 E5:.5 D5:.5 C5:1 B4:.5|A4:3|E5:1 D5:.5 C5:1 A4:.5|B4:.5 C5:.5 B4:.5 A4:1.5|E5:1 D5:.5 C5:1 A4:.5|B4:.5 C5:.5 B4:.5 A4:1.5|C5:1 C5:.5 D5:1 D5:.5|E5:1 E5:.5 G5:.5 F5:.5 E5:.5|D5:.5 E5:.5 D5:.5 C5:1 B4:.5|A4:3' },
  { t: 'What Child Is This (Greensleeves)', by: 'traditional English, 16th c.', key: 4, minor: true, m: [3, 4], mel: 'A4:1|C5:2 D5:1|E5:1.5 F5:.5 E5:1|D5:2 B4:1|G4:1.5 A4:.5 B4:1|C5:2 A4:1|A4:1.5 G#4:.5 A4:1|B4:2 G#4:1|E4:2 A4:1|C5:2 D5:1|E5:1.5 F5:.5 E5:1|D5:2 B4:1|G4:1.5 A4:.5 B4:1|C5:1.5 B4:.5 A4:1|G#4:1.5 F#4:.5 G#4:1|A4:3|G5:3|G5:1.5 F5:.5 E5:1|D5:2 B4:1|G4:1.5 A4:.5 B4:1|C5:2 A4:1|A4:1.5 G#4:.5 A4:1|B4:2 G#4:1|E4:3|G5:3|G5:1.5 F5:.5 E5:1|D5:2 B4:1|G4:1.5 A4:.5 B4:1|C5:1.5 B4:.5 A4:1|G#4:1.5 F#4:.5 G#4:1|A4:3' },
  { t: 'Auld Lang Syne', by: 'traditional Scottish', key: 5, m: [4, 4], mel: 'G3:1|C4:1.5 B3:.5 C4:1 E4:1|D4:1.5 C4:.5 D4:1 E4:1|C4:1.5 C4:.5 E4:1 G4:1|A4:3 A4:1|G4:1.5 E4:.5 E4:1 C4:1|D4:1.5 C4:.5 D4:1 E4:1|C4:1.5 A3:.5 A3:1 G3:1|C4:3 A4:1|G4:1.5 E4:.5 E4:1 C4:1|D4:1.5 C4:.5 D4:1 A4:1|G4:1.5 E4:.5 E4:1 G4:1|A4:3 C5:1|G4:1.5 E4:.5 E4:1 C4:1|D4:1.5 C4:.5 D4:1 E4:1|C4:1.5 A3:.5 A3:1 G3:1|C4:4' },
  { t: 'Carol of the Bells', by: 'Mykola Leontovych, 1916', key: 7, minor: true, m: [3, 4], mel: 'C5:1 B4:.5 C5:.5 A4:1|C5:1 B4:.5 C5:.5 A4:1|C5:1 B4:.5 C5:.5 A4:1|C5:1 B4:.5 C5:.5 A4:1|E5:1 D5:.5 E5:.5 C5:1|E5:1 D5:.5 E5:.5 C5:1|E5:1 D5:.5 E5:.5 C5:1|E5:1 D5:.5 E5:.5 C5:1|A5:1 A5:.5 A5:.5 G5:.5 F5:.5|E5:1 E5:.5 E5:.5 D5:.5 C5:.5|D5:1 D5:.5 D5:.5 E5:.5 D5:.5|A4:1 A4:.5 A4:.5 A4:1|E4:.5 F#4:.5 G#4:.5 A4:.5 B4:.5 C5:.5|D5:.5 C5:.5 B4:1 A4:1|E4:.5 F#4:.5 G#4:.5 A4:.5 B4:.5 C5:.5|D5:.5 C5:.5 B4:1 A4:1|C5:1 B4:.5 C5:.5 A4:1|C5:1 B4:.5 C5:.5 A4:1|C5:1 B4:.5 C5:.5 A4:1|A4:3' },
  { t: 'O Come, All Ye Faithful', by: 'John F. Wade, 1751', key: 7, m: [4, 4], mel: 'C4:1|C4:2 G3:1 C4:1|D4:2 G3:2|E4:1 D4:1 E4:1 F4:1|E4:2 D4:1 C4:1|C4:2 B3:1 A3:1|B3:1 C4:1 D4:1 E4:1|B3:2 A3:1.5 G3:.5|G3:3 G4:1|G4:1 F4:1 E4:1 F4:1|E4:2 D4:1 E4:1|C4:1 D4:1 B3:1.5 A3:.5|G3:3 C4:1|C4:1 B3:1 C4:1 D4:1|C4:2 G3:1 E4:1|E4:1 D4:1 E4:1 F4:1|E4:2 D4:1 E4:1|F4:1 E4:1 D4:1 C4:1|B3:2 C4:1.5 F4:.5|E4:2 D4:1.5 C4:.5|C4:4' },
];
const STYLE4 = ['pianosolo', 'musicbox', 'choirorgan', 'popballad', 'swingJ', 'bossaJ', 'breakdown', 'rockxmas'];
const STYLE3 = ['pianosolo', 'musicbox', 'choirorgan', 'jwaltz', 'bgwaltz', 'chaconne', 'mariachi', 'sevillanas'];
export const CAROL_COLLECTION = { name: 'Christmas carols', count: CAROLS.length * 8 };

const NOTE_RX = /^([A-G])(#|b)?(-?\d):([\d.]+)$/, LET = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function parseMelody(c) {
  const bars = c.mel.split('|').map(b => b.trim().split(/\s+/).map(tok => { const m = tok.match(NOTE_RX); if (!m) throw new Error(c.t + ': ' + tok);
    return { p: (+m[3] + 1) * 12 + LET[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0), d: +m[4] }; }));
  return bars;
}
export function carolEntry(n) {
  const c = CAROLS[n % CAROLS.length], k = Math.floor(n / CAROLS.length) % 8, style = (c.m[0] === 3 ? STYLE3 : STYLE4)[k];
  const keyName = (c.minor ? MINOR_KEY : MAJOR_KEY)[c.key % 12] + (c.minor ? ' minor' : ' major');
  return { col: 'christmas', n, title: `${String(n + 1).padStart(3, '0')} ${c.t} — ${STY[style].name}`, sub: `${c.by} · ${keyName} · public-domain melody`, carol: c, style, key: c.key, minor: !!c.minor };
}
// harmony: for each bar (or half bar) the diatonic chord that best fits the melody, ending V–I
function harmonize(bars, barQ, minor) {
  const cands = minor ? [[0, 'm', .3], [5, 'm', .15], [7, '7', .2], [8, 'M', .1], [10, 'M', .1], [3, 'M', .1], [2, 'm7b5', 0]] : [[0, 'M', .3], [5, 'M', .2], [7, 'M', .2], [9, 'm', .1], [2, 'm', .1], [4, 'm', 0], [7, '7', .15], [2, '7', 0]];
  const out = []; let prev = null;
  bars.forEach((bar, bi) => {
    const len = bar.reduce((a, n) => a + n.d, 0), halves = barQ === 4 && len === 4 ? 2 : 1;
    for (let h = 0; h < halves; h++) {
      const a = h * len / halves, b = (h + 1) * len / halves; let q = 0; const w = new Array(12).fill(0);
      for (const n of bar) { const ov = Math.min(b, q + n.d) - Math.max(a, q); if (ov > 0) w[n.p % 12] += ov * (Math.abs(q - a) < 1e-6 ? 1.6 : 1); q += n.d; }
      let best = null;
      for (const [r, qu, prior] of cands) { const tones = QUAL[qu].map(i => (r + i) % 12); let s = prior;
        for (let pc = 0; pc < 12; pc++) s += tones.includes(pc) ? w[pc] : -w[pc] * .7;
        if (prev && prev.root === r && prev.q === qu) s += .25; if (bi === bars.length - 1 && r === 0) s += 3; if (bi === bars.length - 2 && h === halves - 1 && r === 7) s += .8;
        if (!best || s > best.s) best = { s, root: r, q: qu }; }
      if (halves === 2 && h === 1 && prev && best.root === prev.root && best.q === prev.q) { out[out.length - 1].d += len / 2; continue; }
      out.push({ bar: bi, at: a, d: b - a, root: best.root, q: best.q }); prev = best;
    }
  });
  return out;
}
export function buildCarol(e) {
  const c = e.carol, st = STY[e.style], r = rng(e.n * 131 + 7), bars = parseMelody(c), [num, den] = c.m;
  const bpm = Math.round(st.bpm[0] + r() * (st.bpm[1] - st.bpm[0])) * (c.m[0] === 2 ? .8 : 1);
  const S = new Song({ title: e.title, artist: `Christmas carols · ${st.name}`, bpm, num, den, tonic: c.key, minor: e.minor, subtitle: e.sub });
  if (st.swing) S.swing = st.swing;
  const barQ = S.barQ, lens = bars.map(b => b.reduce((x, n) => x + n.d, 0)), pickup = lens[0] < barQ - 1e-6 ? lens[0] : 0;
  const harm = harmonize(bars, barQ, e.minor);
  // melody written in C / A minor → the carol's key
  const shift = ((c.key - (e.minor ? 9 : 0)) % 12 + 12) % 12, lowShift = shift > 5 ? shift - 12 : shift;
  const intro = 2, L = lens.reduce((x, y) => x + y, 0), Lp = Math.ceil((L - pickup) / barQ - 1e-6) * barQ + (pickup ? barQ : 0);
  const starts = [0, 1].map(p => intro * barQ - pickup + p * Lp), offs = []; lens.reduce((acc, l, i) => (offs[i] = acc, acc + l), 0);
  const tr = rt => (rt + shift + (e.minor ? 9 : 0)) % 12;
  const chords = [];
  harm.slice(-2).forEach((h, i) => chords.push({ q: i * barQ, d: barQ, chord: { root: tr(h.root), q: h.q } }));
  for (const s0 of starts) for (const h of harm) chords.push({ q: s0 + offs[h.bar] + h.at, d: h.d, chord: { root: tr(h.root), q: h.q } });
  chords.sort((a, b) => a.q - b.q);
  const endQ = starts[1] + L + barQ * .5;
  for (let i = 0; i < chords.length; i++) { chords[i].d = (i + 1 < chords.length ? chords[i + 1].q : endQ) - chords[i].q; chords[i].bar = Math.floor(chords[i].q / barQ); }
  // parts
  const names = new Set(), parts = st.parts.map(([ik, role, kind, opt, label]) => { let [nm, prog] = INSTR[ik]; nm = label || nm; while (names.has(nm)) nm += ' 2'; names.add(nm); return { tr: S.track(nm, prog), role, kind, opt: opt || {}, ik }; });
  const RANGE = { violin: [62, 88], fiddle: [62, 88], flute: [67, 93], trumpet: [58, 82], tsax: [50, 76], asax: [56, 81], celesta: [72, 96], choir: [57, 79], piano: [60, 84], drive: [57, 84], mandolin: [62, 86], steel: [55, 79], vibes: [60, 86], nylon: [55, 79], bandoneon: [60, 84] };
  const leads = parts.filter(p => p.role === 'lead' || p.role === 'solo');
  leads.forEach((Ld, li) => {
    const [lo, hi] = RANGE[Ld.ik] || [60, 84]; let oct = 0; const allP = bars.flat().map(n => n.p + lowShift);
    while (Math.min(...allP) + oct < lo) oct += 12; while (Math.max(...allP) + oct > hi + 2 && Math.min(...allP) + oct - 12 >= lo - 5) oct -= 12;
    starts.forEach((s0, p) => { if (leads.length > 1 && (p % leads.length) !== li) return; let q = s0;
      bars.forEach(bar => bar.forEach(n => { S.note(Ld.tr, q, n.d * .93, n.p + lowShift + oct, 86 + (p ? 6 : 0) - r() * 8); q += n.d; })); });
  });
  for (const t of parts) { const o = { r: rng(e.n * 31 + t.tr.name.length), vel: 74, ...t.opt };
    if (t.role === 'comp') comp(S, t.tr, chords, t.kind, o); else if (t.role === 'bass') bass(S, t.tr, chords, t.kind, { ...o, low: t.opt.low ?? 28 }); }
  if (st.drums) { const dr = S.track('Drums', 0, { drum: true }), grid = GRIDS[st.drums], lastBar = Math.floor(endQ / barQ);
    for (let b = 1; b < lastBar; b++) drumBar(S, dr, b, grid, b < intro ? .7 : .9); S.note(dr, lastBar * barQ, 1, 49, 100); S.note(dr, intro * barQ, 1, 49, 100);
    for (let q = intro * barQ; q < endQ - 1e-6; q += barQ / (num === 3 ? 3 : 2)) S.note(dr, q, .2, 83, 50); }      // sleigh bells
  S.setChords(chords);
  return S.finish();
}
