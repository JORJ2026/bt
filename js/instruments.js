// Instruments: which drawing a track gets, how a note maps onto the instrument (string and fret, valves, keys,
// harp pedals…), and how each one is drawn and animated. Everything is drawn with a Pen in 1920×1080 units.
import { assignStrings, valveFingering, groupOnsets } from './theory.js';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

// ───────────────────────────── note lookup
export function indexNotes(notes, minDur = .11) {
  const B = .5, bins = [];
  for (const n of notes) { const e = Math.max(n.t1, n.t0 + minDur); for (let b = Math.floor(n.t0 / B); b <= Math.floor(e / B); b++) (bins[b] ||= []).push(n); }
  return t => { const l = bins[Math.floor(t / B)]; if (!l) return []; const o = []; for (const n of l) if (t >= n.t0 && t < Math.max(n.t1, n.t0 + minDur)) o.push(n); return o; };
}
const hit = (n, t, d = .14) => clamp(1 - (t - n.t0) / d);           // 1 at the strike, 0 after d seconds
const decay = (n, t, d = .35) => Math.exp(-(t - n.t0) / d);

// ───────────────────────────── catalogue
// kind → [label, drawing class, options]
const STD = { guitar: [64, 59, 55, 50, 45, 40], bass4: [43, 38, 33, 28], bass5: [43, 38, 33, 28, 23], bass6: [48, 43, 38, 33, 28, 23],
  violin: [76, 69, 62, 55], viola: [69, 62, 55, 48], cello: [57, 50, 43, 36], dbass: [43, 38, 33, 28], mandolin: [76, 69, 62, 55],
  banjo: [62, 59, 55, 50, 67], ukulele: [69, 64, 60, 67], guitarron: [57, 52, 48, 43, 38, 33] };
export const KINDS = {
  piano: { label: 'Grand piano', cls: 'Keyboard', o: { lo: 21, hi: 108, look: 'piano' } },
  upright: { label: 'Upright piano', cls: 'Keyboard', o: { lo: 21, hi: 108, look: 'piano' } },
  epiano: { label: 'Electric piano', cls: 'Keyboard', o: { lo: 28, hi: 100, look: 'epiano' } },
  organ: { label: 'Drawbar organ', cls: 'Keyboard', o: { lo: 36, hi: 96, look: 'organ' } },
  harpsichord: { label: 'Harpsichord', cls: 'Keyboard', o: { lo: 29, hi: 89, look: 'harpsichord' } },
  synth: { label: 'Synthesizer', cls: 'Keyboard', o: { lo: 36, hi: 96, look: 'synth' } },
  mallets: { label: 'Mallets', cls: 'Mallets', o: {} },
  classical: { label: 'Classical guitar', cls: 'Fretted', o: { body: 'classical', frets: 19, tuning: STD.guitar } },
  acoustic: { label: 'Acoustic guitar', cls: 'Fretted', o: { body: 'acoustic', frets: 20, tuning: STD.guitar } },
  electric: { label: 'Electric guitar', cls: 'Fretted', o: { body: 'electric', frets: 24, tuning: STD.guitar } },
  archtop: { label: 'Archtop jazz guitar', cls: 'Fretted', o: { body: 'archtop', frets: 20, tuning: STD.guitar } },
  resonator: { label: 'Resonator guitar', cls: 'Fretted', o: { body: 'resonator', frets: 19, tuning: [62, 59, 55, 50, 43, 38] } },
  bass: { label: 'Electric bass', cls: 'Fretted', o: { body: 'bass', frets: 24, tuning: STD.bass4 } },
  fretless: { label: 'Fretless bass', cls: 'Fretted', o: { body: 'bass', frets: 24, tuning: STD.bass4, fretless: true } },
  mandolin: { label: 'Mandolin', cls: 'Fretted', o: { body: 'mandolin', frets: 20, tuning: STD.mandolin, courses: 2 } },
  banjo: { label: '5-string banjo', cls: 'Fretted', o: { body: 'banjo', frets: 22, tuning: STD.banjo, fifth: true } },
  ukulele: { label: 'Ukulele', cls: 'Fretted', o: { body: 'ukulele', frets: 15, tuning: STD.ukulele } },
  guitarron: { label: 'Guitarrón', cls: 'Fretted', o: { body: 'guitarron', frets: 18, tuning: STD.guitarron, fretless: true } },
  violin: { label: 'Violin', cls: 'Bowed', o: { tuning: STD.violin, shape: 'violin', bowed: true } },
  fiddle: { label: 'Fiddle', cls: 'Bowed', o: { tuning: STD.violin, shape: 'violin', bowed: true } },
  viola: { label: 'Viola', cls: 'Bowed', o: { tuning: STD.viola, shape: 'violin', bowed: true } },
  cello: { label: 'Cello', cls: 'Bowed', o: { tuning: STD.cello, shape: 'cello', bowed: true } },
  contrabass: { label: 'Double bass (arco)', cls: 'Bowed', o: { tuning: STD.dbass, shape: 'dbass', bowed: true } },
  uprightbass: { label: 'Double bass (pizz.)', cls: 'Bowed', o: { tuning: STD.dbass, shape: 'dbass', bowed: false } },
  strings: { label: 'String section', cls: 'Section', o: {} },
  harp: { label: 'Concert harp', cls: 'Harp', o: {} },
  drums: { label: 'Drum kit', cls: 'Drums', o: {} },
  trumpet: { label: 'Trumpet in B♭', cls: 'Trumpet', o: { trans: 2, fund: 48, partials: [2, 3, 4, 5, 6, 8, 9, 10, 12], look: 'trumpet' } },
  flugelhorn: { label: 'Flugelhorn in B♭', cls: 'Trumpet', o: { trans: 2, fund: 48, partials: [2, 3, 4, 5, 6, 8, 9, 10], look: 'flugel' } },
  horn: { label: 'Horn in F', cls: 'Horn', o: { trans: 7, fund: 36, partials: [2, 3, 4, 5, 6, 8, 9, 10, 12, 15, 16] } },
  trombone: { label: 'Tenor trombone', cls: 'Trombone', o: {} },
  tuba: { label: 'Tuba in B♭', cls: 'Horn', o: { trans: 0, fund: 22, partials: [2, 3, 4, 5, 6, 8, 9, 10], tuba: true } },
  flute: { label: 'Flute', cls: 'Flute', o: { trans: 0 } },
  piccolo: { label: 'Piccolo', cls: 'Flute', o: { trans: -12, picc: true } },
  ssax: { label: 'Soprano sax in B♭', cls: 'Sax', o: { trans: 2, look: 'soprano' } },
  asax: { label: 'Alto sax in E♭', cls: 'Sax', o: { trans: 9, look: 'alto' } },
  tsax: { label: 'Tenor sax in B♭', cls: 'Sax', o: { trans: 14, look: 'tenor' } },
  bsax: { label: 'Baritone sax in E♭', cls: 'Sax', o: { trans: 21, look: 'bari' } },
  harmonica: { label: 'Diatonic harmonica', cls: 'Harmonica', o: {} },
  bandoneon: { label: 'Bandoneon (chromatic system)', cls: 'Bandoneon', o: {} },
  accordion: { label: 'Button accordion (C-system)', cls: 'Bandoneon', o: { accordion: true } },
  choir: { label: 'Choir', cls: 'Staff', o: { choir: true } },
  tab: { label: 'Guitar tab', cls: 'Tab', o: {} },
  staff: { label: 'Score', cls: 'Staff', o: {} },
};
export const KIND_LIST = Object.keys(KINDS);

export function guessKind(tr) {
  const nm = (tr.name || '').toLowerCase(), p = tr.program, hasTab = !!(tr.tuning && tr.notes.some(n => n.f !== undefined));
  if (tr.isDrum) return 'drums';
  const rx = [[/bandone/, 'bandoneon'], [/accordion/, 'accordion'], [/harpsi|cembalo/, 'harpsichord'], [/rhodes|wurli|e\.? ?piano|electric piano|epiano/, 'epiano'],
    [/upright piano/, 'upright'], [/organ/, 'organ'], [/piano|keys?\b/, 'piano'], [/glock|vibra|marimba|xylo|celest|bells|music box/, 'mallets'],
    [/fiddle/, 'fiddle'], [/violas?\b/, 'viola'], [/violin/, 'violin'], [/cello/, 'cello'], [/guitarr[oó]n/, 'guitarron'],
    [/^upright( bass)?$|double bass|contrabass|acoustic bass|bass viol/, p === 43 ? 'contrabass' : 'uprightbass'], [/continuo|^basses$/, 'contrabass'],
    [/fretless/, 'fretless'], [/mandolin/, 'mandolin'], [/banjo/, 'banjo'], [/ukulele|uke\b/, 'ukulele'], [/dobro|resonator/, 'resonator'],
    [/harmonica|blues harp/, 'harmonica'], [/\bharp\b/, 'harp'], [/flugel/, 'flugelhorn'], [/trumpet|cornet/, 'trumpet'], [/trombone/, 'trombone'], [/tuba/, 'tuba'],
    [/french horn|^horn( in f)?$/, 'horn'], [/piccolo/, 'piccolo'], [/flute/, 'flute'], [/soprano sax/, 'ssax'], [/alto sax/, 'asax'], [/tenor sax/, 'tsax'], [/bari(tone)? sax/, 'bsax'],
    [/choir|vocal|voice|voices/, 'choir'], [/strings|ensemble|string section/, 'strings'], [/synth|pad|lead synth/, 'synth'],
    [/jazz guitar|archtop|hollow/, 'archtop'], [/nylon|classical|flamenco|spanish/, 'classical'], [/acoustic( guitar)?|steel/, 'acoustic'],
    [/bass/, 'bass'], [/guitar|gtr/, null]];
  for (const [r, k] of rx) if (r.test(nm)) { if (k) return k; break; }
  if (p <= 2) return 'piano'; if (p === 3) return 'upright'; if (p <= 5) return 'epiano'; if (p === 6) return 'harpsichord'; if (p === 7) return 'epiano';
  if (p <= 15) return 'mallets'; if (p <= 20) return 'organ'; if (p === 21 || p === 23) return 'accordion'; if (p === 22) return 'harmonica';
  if (p === 24) return 'classical'; if (p === 25) return 'acoustic'; if (p === 26) return 'archtop'; if (p <= 31) return 'electric';
  if (p === 32) return hasTab ? 'bass' : 'uprightbass'; if (p === 35) return 'fretless'; if (p <= 37) return 'bass'; if (p <= 39) return 'synth';
  if (p === 40) return 'violin'; if (p === 41) return 'viola'; if (p === 42) return 'cello'; if (p === 43) return 'contrabass';
  if (p === 44 || p === 45 || (p >= 48 && p <= 51)) return 'strings'; if (p === 46) return 'harp'; if (p === 47) return 'staff';
  if (p >= 52 && p <= 54) return 'choir'; if (p === 55) return 'staff'; if (p === 56 || p === 59) return 'trumpet'; if (p === 57) return 'trombone'; if (p === 58) return 'tuba';
  if (p === 60) return 'horn'; if (p === 61) return 'staff'; if (p <= 63) return 'synth'; if (p === 64) return 'ssax'; if (p === 65) return 'asax'; if (p === 66) return 'tsax'; if (p === 67) return 'bsax';
  if (p <= 71) return 'staff'; if (p === 72) return 'piccolo'; if (p <= 74) return 'flute'; if (p <= 79) return 'staff'; if (p <= 103) return 'synth';
  if (p === 105) return 'banjo'; if (p === 110) return 'fiddle'; if (p >= 112 && p <= 119) return 'drums';
  return 'staff';
}

// ───────────────────────────── base
class Inst {
  constructor(spec) {
    Object.assign(this, spec);              // id, kind, label, tracks:[{track, hand}], sp (speller), opts
    this.notes = [];
    this.tracks.forEach((t, hand) => { for (const n of t.track.notes) { n.hand = hand; this.notes.push(n); } });
    this.notes.sort((a, b) => a.t0 - b.t0);
    this.prepare();
    this.lookup = indexNotes(this.notes, this.minDur ?? .11);
  }
  prepare() {}
  get aspect() { return 5; }
  get mono() { return false; }
  layout(r) {
    this.r = r; const lh = clamp(r.h * .13, 22, 31); this.lh = lh;
    this.in = { x: r.x, y: r.y + lh * 1.35, w: r.w, h: r.h - lh * 1.35 };
    this.geom(this.in);
  }
  geom() {}
  title(pen) {
    const { r, lh } = this, name = this.name, v = pen.view || {};
    let nw = 0;
    if (v.names !== false) { const [nm, z] = pen.fit(name, lh, r.w * .5, lh * .7); pen.text(nm, r.x, r.y + lh, { size: z, weight: 600 });
      nw = (Pen_m(pen).measureText(nm).width || nameW(nm, z)) * (pen.ts || 1) + lh * .7; }
    if (v.details !== false && r.w - nw > 80) pen.text(this.subtitle(), r.x + nw, r.y + lh, { size: lh * .8, a: .9, maxW: r.w - nw - (this.mono ? 170 : 0), minSize: 16 });
  }
  subtitle() { return this.label; }
  drawStatic(pen) { this.title(pen); this.body(pen); if (this.lesson && this.lessonMark) this.lessonMark(pen, new Set(this.lesson.pcs), this.lesson.root); }
  body() {}
  draw(pen, t) { const act = this.lookup(t); this.play(pen, t, act); if (this.mono && act.length && pen.view?.tags !== false) this.noteTag(pen, act); }
  play() {}
  color(n) { return n.hand ? 'second' : 'accent'; }
  noteTag(pen, act) {
    const n = act.reduce((a, b) => b.p > a.p ? b : a), { r, lh } = this;
    const txt = this.sp(n.p).name + (this.tag ? '  ' + this.tag(n) : '');
    pen.text(txt, r.x + r.w, r.y + lh, { size: lh, align: 'right', c: this.color(n) });
  }
}
const nameW = (s, size) => s.length * size * .43 + 4;
// open strings are named plainly (C G D A, not B♯ G D A), whatever the key
const OPEN_NAME = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const Pen_m = pen => (pen.constructor._m ||= document.createElement('canvas').getContext('2d'));

// ───────────────────────────── keyboards
const isBlack = p => [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
class Keyboard extends Inst {
  prepare() {
    let lo = this.opts.lo, hi = this.opts.hi;
    for (const n of this.notes) { while (n.p < lo) lo -= 12; while (n.p > hi) hi += 12; }
    if (isBlack(lo)) lo--; if (isBlack(hi)) hi++;
    this.lo = lo; this.hi = hi; this.whites = []; for (let p = lo; p <= hi; p++) if (!isBlack(p)) this.whites.push(p);
  }
  get aspect() { const look = this.opts.look; return this.whites.length / (look === 'organ' ? 7.4 : look === 'epiano' || look === 'synth' ? 6.6 : 5.9); }
  geom(b) {
    const look = this.opts.look, nw = this.whites.length;
    let W = b.w, H = b.h; const ideal = W / nw * (look === 'organ' ? 7.4 : 5.9);
    if (H > ideal) H = ideal; else W = Math.min(W, H / (look === 'organ' ? 7.4 : 5.9) * nw * 1.0);
    const x0 = b.x + (b.w - W) / 2, y0 = b.y + (b.h - H) / 2;
    this.top = look === 'organ' ? H * .3 : look === 'epiano' || look === 'synth' ? H * .16 : H * .1;
    this.kx = x0; this.ky = y0 + this.top; this.kw = W / nw; this.kh = H - this.top; this.W = W; this.y0 = y0; this.H = H;
    this.bh = this.kh * .62; this.bw = this.kw * .58;
  }
  keyX(p) {            // left edge of a white key, or centre of a black key
    const wi = this.whites.indexOf(isBlack(p) ? p - 1 : p);
    if (!isBlack(p)) return this.kx + wi * this.kw;
    const off = { 1: -.12, 3: .12, 6: -.14, 8: 0, 10: .14 }[((p % 12) + 12) % 12];
    return this.kx + (wi + 1) * this.kw + off * this.kw;
  }
  whitePoly(p) {
    const x = this.keyX(p), w = this.kw, y = this.ky, h = this.kh, bw = this.bw / 2, bh = this.bh;
    let l = x, rr = x + w;
    if (isBlack(p - 1) && p - 1 >= this.lo) l = this.keyX(p - 1) + bw;
    if (isBlack(p + 1) && p + 1 <= this.hi) rr = this.keyX(p + 1) - bw;
    return [[l, y], [rr, y], [rr, y + bh], [x + w, y + bh], [x + w, y + h], [x, y + h], [x, y + bh], [l, y + bh]];
  }
  body(pen) {
    const { kx, ky, kw, kh, W, y0, top } = this, look = this.opts.look, inv = look === 'harpsichord';
    pen.rect(kx - 4, y0, W + 8, kh + top + 4, { w: 2.2 });
    if (look === 'organ') {
      // drawbars: 16' 5⅓' 8' 4' 2⅔' 2' 1⅗' 1⅓' 1' in their colours (brown, brown, white ×5, black, white)
      const reg = [8, 8, 8, 0, 0, 0, 0, 0, 0], n = 9, dw = Math.min(top * .22, W * .025), gx = kx + W * .5 - n * dw * 1.6 / 2;
      for (let i = 0; i < n; i++) { const x = gx + i * dw * 1.6, len = top * .2 + reg[i] / 8 * top * .55;
        pen.rect(x, y0 + top * .08, dw, len, { w: 1.4, c: i < 2 ? 'second' : 'ink' }); }
      pen.text('drawbars 888 000 000', gx + n * dw * 1.6 + 10, y0 + top * .45, { size: Math.max(14, top * .2), a: .75 });
      pen.line(kx, ky - 3, kx + W, ky - 3, { w: 1.6 });
    } else pen.line(kx, ky - 2, kx + W, ky - 2, { w: 1.4, a: .7 });
    if (look === 'epiano') pen.text('tine piano', kx + W - 6, y0 + top * .7, { size: Math.max(14, top * .45), align: 'right', a: .75 });
    for (let i = 1; i < this.whites.length; i++) pen.line(kx + i * kw, ky, kx + i * kw, ky + kh, { w: 1.3, wob: .3 });
    if (inv) for (const p of this.whites) pen.fillPoly(this.whitePoly(p).map(([x, y]) => [x + 1.2, y]), { a: .35 });
    for (let p = this.lo; p <= this.hi; p++) if (isBlack(p)) {
      const x = this.keyX(p) - this.bw / 2;
      if (inv) pen.rect(x, ky, this.bw, this.bh, { w: 1.4 }); else pen.fillRect(x, ky, this.bw, this.bh, { a: .62 });
    }
    // C labels
    for (const p of this.whites) if (p % 12 === 0) pen.text('C' + (p / 12 - 1), this.keyX(p) + kw / 2, ky + kh - 4, { size: clamp(kw * .7, 14, 19), align: 'center', a: p === 60 ? 1 : .8 });
  }
  play(pen, t, act) {
    const inv = this.opts.look === 'harpsichord';
    for (const n of act) {
      const c = this.color(n), k = hit(n, t), a = .75 + .25 * k;
      if (isBlack(n.p)) { const x = this.keyX(n.p) - this.bw / 2; pen.fillRect(x, this.ky, this.bw, this.bh + 2 * k, { c, a }); }
      else { pen.fillPoly(this.whitePoly(n.p).map(([x, y]) => [x + .8, y + (y > this.ky + 1 ? 2 * k : 0)]), { c, a: a * (inv ? 1 : .85) }); }
    }
  }
}
Keyboard.prototype.lessonMark = function (pen, pcs, root) {
  for (let p = this.lo; p <= this.hi; p++) { const pc = ((p % 12) + 12) % 12; if (!pcs.has(pc)) continue;
    const x = isBlack(p) ? this.keyX(p) : this.keyX(p) + this.kw / 2, y = isBlack(p) ? this.ky + this.bh - this.bw * .7 : this.ky + this.kh - this.kw * 1.4, rr = clamp(this.kw * .22, 1.5, 6);
    pen.fillCircle(x, y, rr, { c: 'second', a: .9 }); if (pc === root) pen.circle(x, y, rr * 1.9, { w: 1.3, c: 'second', a: .9 }); }
};
class Mallets extends Inst {        // glockenspiel / vibraphone / marimba bars: naturals below, accidentals above
  prepare() { let lo = 127, hi = 0; for (const n of this.notes) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); } lo = Math.floor(lo / 12) * 12; hi = Math.ceil((hi + 1) / 12) * 12; this.lo = lo; this.hi = hi;
    this.whites = []; for (let p = lo; p <= hi; p++) if (!isBlack(p)) this.whites.push(p); this.minDur = .25; }
  get aspect() { return this.whites.length / 3.6; }
  geom(b) { const n = this.whites.length; let W = b.w, H = Math.min(b.h, W / n * 3.6); W = Math.min(W, H / 3.6 * n); this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - H) / 2; this.bw = W / n; this.H = H; }
  bar(p) { const nat = !isBlack(p), wi = this.whites.indexOf(nat ? p : p - 1), len = this.H * (.48 - (p - this.lo) / (this.hi - this.lo + 1) * .18);
    const x = this.x0 + (nat ? wi : wi + .55) * this.bw + this.bw * .12, w = this.bw * .76, y = nat ? this.y0 + this.H * .5 + (this.H * .48 - len) / 2 : this.y0 + (this.H * .46 - len) / 2;
    return [x, y, w, len]; }
  body(pen) { for (let p = this.lo; p <= this.hi; p++) { const [x, y, w, h] = this.bar(p); pen.rect(x, y, w, h, { w: 1.5 }); pen.circle(x + w / 2, y + h * .12, 1.4, { w: 1 }); }
    pen.line(this.x0, this.y0 + this.H * .5 + this.H * .24, this.x0 + this.whites.length * this.bw, this.y0 + this.H * .5 + this.H * .24, { w: 1, a: .35 }); }
  play(pen, t, act) { for (const n of act) { const [x, y, w, h] = this.bar(n.p), k = decay(n, t, .5); pen.fillRect(x, y, w, h, { c: this.color(n), a: .35 + .6 * k }); if (hit(n, t, .1) > 0) pen.fillCircle(x + w / 2, y + h * .55, w * .45, { a: .8 * hit(n, t, .1) }); } }
}

// ───────────────────────────── fretted
class Fretted extends Inst {
  prepare() {
    const o = this.opts; this.minDur = .09;
    const src = this.tracks[0].track;
    this.tuning = (src.tuning && src.tuning.length && this.useTab) ? src.tuning.slice() : o.tuning.slice();
    if (!this.useTab && src.tuning && src.tuning.length >= 4 && ['electric', 'acoustic', 'classical', 'archtop', 'resonator', 'bass', 'fretless'].includes(this.kind)) {
      const isBass = this.kind === 'bass' || this.kind === 'fretless', ok = isBass ? src.tuning.length <= 6 && Math.max(...src.tuning) < 52 : Math.max(...src.tuning) >= 55;
      if (ok) this.tuning = src.tuning.slice();
    }
    if (!(src.tuning && src.tuning.length) && (this.kind === 'bass' || this.kind === 'fretless')) { const lo = Math.min(...this.notes.map(n => n.p)); if (this.tuning.length === 4 && lo < 28) this.tuning = lo >= 23 ? STD.bass5.slice() : STD.bass6.slice(); }
    if (!(src.tuning && src.tuning.length) && ['electric', 'acoustic', 'classical'].includes(this.kind) && this.tuning.length === 6) { const lo = Math.min(...this.notes.map(n => n.p)); if (lo < Math.min(...this.tuning)) {
      if (lo === Math.min(...this.tuning) - 2) this.tuning[5] -= 2; else if (lo >= 35) this.tuning.push(35); } }
    this.frets = Math.max(o.frets, ...this.notes.filter(n => n.f >= 0 && this.useTab).map(n => n.f));
    const ok = n => n.s !== undefined && n.s >= 0 && n.s < this.tuning.length && this.tuning[n.s] + n.f === n.p;
    const good = this.notes.filter(ok).length, haveTab = this.useTab && this.notes.length && good / this.notes.length >= .6;
    if (!haveTab) assignStrings(this.notes, this.tuning, { maxFret: this.frets, stretch: this.kind.includes('bass') ? 5 : 4, openCost: this.kind === 'banjo' ? -.2 : .05 });
    else { // a few notes without tab: put each on a free string near where the hand is
      let pos = 3;
      for (const g of groupOnsets(this.notes)) { const used = new Set(g.filter(ok).map(n => n.s)); const fr = g.filter(ok).map(n => n.f).filter(f => f > 0); if (fr.length) pos = fr.reduce((a, b) => a + b) / fr.length;
        for (const n of g) if (!ok(n)) { let best = null; this.tuning.forEach((tp, s) => { const f = n.p - tp; if (f < 0 || f > this.frets || used.has(s)) return; const c = Math.abs(f - pos) + (f === 0 ? 1 : 0); if (!best || c < best.c) best = { s, f, c }; });
          if (best) { n.s = best.s; n.f = best.f; used.add(best.s); } else { n.s = -1; n.f = -1; } } } }
    this.tabSource = haveTab ? 'tab' : 'solver';
  }
  get aspect() { return { bass: 4.6, fretless: 4.6, guitarron: 3.1, mandolin: 3.4, ukulele: 3.1, banjo: 3.7, electric: 3.9 }[this.kind] ?? 3.6; }
  subtitle() { const tn = this.tuning.slice().reverse().map(p => OPEN_NAME[((p % 12) + 12) % 12]).join(' ');
    return `${this.label} · ${this.tuning.length} strings · ${tn}${this.tracks[0].track.scaleMap ? ' · rings: the shape, double ring: root' : this.tabSource === 'tab' ? ' · tab fingering' : ''}`; }
  geom(b) {
    const k = this.kind, n = this.tuning.length, F = this.frets;
    let W = b.w, H = b.h; const asp = this.aspect; if (W / H > asp) W = H * asp; else H = W / asp;
    const x0 = b.x + (b.w - W) / 2, y0 = b.y + (b.h - H) / 2, cy = y0 + H / 2;
    const head = W * .075, xn = x0 + head;
    const bodyStart = { classical: 12, acoustic: 14, resonator: 12, archtop: 14, mandolin: 12, banjo: 17, ukulele: 12, guitarron: 10, electric: 16.5, bass: 16, fretless: 16 }[k] ?? 14;
    const tail = { classical: .25, acoustic: .23, resonator: .25, archtop: .25, mandolin: .2, banjo: .12, ukulele: .25, guitarron: .34, electric: .2, bass: .15, fretless: .15 }[k] ?? .22;
    const L = (x0 + W - xn) / (1 + tail) * .985, bridgeX = xn + L;
    this.fx = f => xn + L * (1 - Math.pow(2, -f / 12));
    const neckH = H * ({ bass: .34, fretless: .34, mandolin: .3, banjo: .3, ukulele: .34, guitarron: .32 }[k] ?? .36) * (n >= 7 ? 1.12 : 1);
    const nutHalf = neckH / 2 * .86, bridgeHalf = neckH / 2 * (k === 'banjo' ? 1.15 : 1.25);
    this.sy = (s, x) => { const u = clamp((x - xn) / L), half = lerp(nutHalf, bridgeHalf, u); return cy - half + (n === 1 ? half : 2 * half * s / (n - 1)); };
    Object.assign(this, { x0, y0, W, H, cy, xn, L, bridgeX, neckH, bodyStart, head, tail });
    this.neckEnd = this.fx(F + .5);
  }
  body(pen) {
    const { x0, y0, W, H, cy, xn, bridgeX, neckH, fx, frets: F, kind: k } = this, n = this.tuning.length;
    const bx0 = fx(this.bodyStart) - (k === 'banjo' ? 0 : this.L * .03), bx1 = Math.min(x0 + W, bridgeX + this.L * this.tail), BL = bx1 - bx0;
    const hh = H / 2;
    // body
    if (k === 'electric') {
      const X = u => bx0 + BL * u;
      const pts = [[X(.06), cy - neckH * .5], [X(.0), cy - hh * .78], [X(.12), cy - hh * .98], [X(.24), cy - hh * .62], [X(.5), cy - hh * .7], [X(.84), cy - hh * .92], [X(1), cy - hh * .35],
        [X(.98), cy + hh * .55], [X(.84), cy + hh * .98], [X(.5), cy + hh * .82], [X(.24), cy + hh * .64], [X(.1), cy + hh * .96], [X(0), cy + hh * .7], [X(.07), cy + neckH * .5]];
      pen.curve(pts, { w: 2.2 });
      for (const px of [X(.42), X(.66)]) pen.rect(px - BL * .04, cy - neckH * .62, BL * .08, neckH * 1.24, { w: 1.6 });
      for (const [kx, ky] of [[X(.8), cy + hh * .45], [X(.9), cy + hh * .25], [X(.8), cy + hh * .7]]) pen.circle(kx, ky, H * .035, { w: 1.4 });
    } else if (k === 'bass' || k === 'fretless') {
      const X = u => bx0 + BL * u;
      const pts = [[X(.07), cy - neckH * .5], [X(-.02), cy - hh * .9], [X(.18), cy - hh * .98], [X(.34), cy - hh * .62], [X(.74), cy - hh * .66], [X(1), cy - hh * .3],
        [X(.98), cy + hh * .55], [X(.8), cy + hh * .92], [X(.36), cy + hh * .7], [X(.12), cy + hh * .9], [X(0), cy + hh * .55], [X(.08), cy + neckH * .5]];
      pen.curve(pts, { w: 2.2 });
      pen.rect(X(.42), cy - neckH * .7, BL * .1, neckH * 1.4, { w: 1.6 }); pen.rect(X(.6), cy - neckH * .7, BL * .08, neckH * 1.4, { w: 1.6 });
    } else if (k === 'banjo') {
      const cx = (bx0 + bx1) / 2 + H * .05, R = Math.min(hh * .98, (bx1 - bx0) / 2 + H * .1);
      pen.circle(cx, cy, R, { w: 2.4 }); pen.circle(cx, cy, R * .9, { w: 1.2, a: .6 });
      for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; pen.line(cx + Math.cos(a) * R * .9, cy + Math.sin(a) * R * .9, cx + Math.cos(a) * R, cy + Math.sin(a) * R, { w: 1, a: .5 }); }
    } else if (k === 'mandolin') {
      const cx = (bx0 + bx1) / 2 + H * .08; pen.curve([[bx0, cy - neckH * .5], [bx0 + H * .1, cy - hh * .85], [cx, cy - hh * .97], [bx1, cy - hh * .5], [bx1 + H * .04, cy], [bx1, cy + hh * .5], [cx, cy + hh * .97], [bx0 + H * .1, cy + hh * .85], [bx0, cy + neckH * .5]], { w: 2.2 });
      pen.ellipse(fx(this.bodyStart + 2.5) + H * .02, cy, H * .09, H * .14, 0, { w: 1.6 });
    } else {
      // classical / acoustic / archtop / resonator / ukulele / guitarrón: a figure-eight
      const len = bx1 - bx0, ub = hh * (k === 'guitarron' ? .9 : .74), lb = hh * .98, waist = hh * .62;
      const top = [[bx0, cy - neckH * .55], [bx0 + len * .08, cy - ub], [bx0 + len * .3, cy - ub * 1.02], [bx0 + len * .45, cy - waist], [bx0 + len * .68, cy - lb], [bx1 - len * .04, cy - lb * .72], [bx1, cy]];
      const pts = [...top, ...top.slice(0, -1).reverse().map(([x, y]) => [x, 2 * cy - y])];
      pen.curve(pts, { w: 2.2 });
      if (k === 'resonator') { const rx = bridgeX - H * .05; pen.circle(rx, cy, hh * .55, { w: 1.8 }); pen.circle(rx, cy, hh * .3, { w: 1.2 }); for (const s of [-1, 1]) pen.circle(bx0 + len * .3, cy + s * hh * .45, H * .03, { w: 1 }); }
      else if (k === 'archtop') { for (const s of [-1, 1]) pen.curve([[bridgeX - H * .55, cy + s * hh * .2], [bridgeX - H * .35, cy + s * hh * .55], [bridgeX - H * .05, cy + s * hh * .7], [bridgeX + H * .12, cy + s * hh * .55]], { w: 1.4 });
        pen.rect(bridgeX - H * .5, cy - neckH * .62, H * .12, neckH * 1.24, { w: 1.4 }); }
      else { const sx = fx(this.bodyStart + (k === 'classical' ? 6 : 5.4)); pen.circle(sx, cy, hh * .3, { w: 1.8 }); pen.circle(sx, cy, hh * .36, { w: 1, a: .5 }); pen.circle(sx, cy, hh * .4, { w: 1, a: .35 }); }
    }
    // bridge / saddle
    pen.rect(bridgeX - 3, this.sy(0, bridgeX) - 6, 6, this.sy(n - 1, bridgeX) - this.sy(0, bridgeX) + 12, { w: 1.6 });
    if (k === 'classical' || k === 'acoustic' || k === 'guitarron' || k === 'ukulele') pen.rect(bridgeX - H * .05, cy - neckH * .7, H * .12, neckH * 1.4, { w: 1.4, a: .6 });
    // neck and headstock
    const ne = this.neckEnd, top = x => this.sy(0, x) - (this.sy(1, x) - this.sy(0, x)) * .55, bot = x => this.sy(n - 1, x) + (this.sy(1, x) - this.sy(0, x)) * .55;
    { const xa = Math.min(bx0, ne) - 4; pen.erasePoly([[xa, top(xa) - 3], [ne + 2, top(ne) - 3], [ne + 2, bot(ne) + 3], [xa, bot(xa) + 3]]); }
    pen.line(xn, top(xn), ne, top(ne), { w: 1.8 }); pen.line(xn, bot(xn), ne, bot(ne), { w: 1.8 }); pen.line(ne, top(ne), ne, bot(ne), { w: 1.4 });
    const hx = x0 + this.head * .05;
    pen.poly([[xn, top(xn)], [hx, top(xn) - neckH * .12], [hx, bot(xn) + neckH * .12], [xn, bot(xn)]], { w: 1.8 });
    for (let s = 0; s < n; s++) { if (this.opts.fifth && s === 4) continue; const py = lerp(top(xn) - neckH * .05, bot(xn) + neckH * .05, (s + .5) / n);
      pen.circle(lerp(hx, xn, .45), py, Math.min(neckH * .06, 4), { w: 1.2 }); }
    pen.line(xn, top(xn) - 1, xn, bot(xn) + 1, { w: 3.4 });                // nut
    // frets, inlays, fret numbers
    for (let f = 1; f <= F; f++) { const x = fx(f); pen.line(x, top(x), x, bot(x), { w: this.opts.fretless ? .8 : 1.3, a: this.opts.fretless ? .35 : 1, wob: .2 }); }
    let lastNum = -1e9; const nz = clamp(this.H * .12, 14, 19);
    for (const f of [3, 5, 7, 9, 12, 15, 17, 19, 21, 24]) if (f <= F) {
      const x = (fx(f - 1) + fx(f)) / 2, d = Math.min(3, (fx(f) - fx(f - 1)) * .14);
      if (f % 12 === 0) { pen.fillCircle(x, lerp(cy, top(x), .45), d, { a: .5 }); pen.fillCircle(x, lerp(cy, bot(x), .45), d, { a: .5 }); } else pen.fillCircle(x, cy, d, { a: .5 });
      if (x - lastNum >= nz * 1.5 || f === 12) { pen.text(String(f), x, bot(x) + Math.max(nz, Math.min(19, this.H * .15)), { size: nz, align: 'center', a: .85 }); lastNum = x; }   // skip numbers that would crowd
    }
    // lesson map: every position of the scale / chord shape, roots ringed twice
    const map = this.tracks[0].track.scaleMap;
    if (map) { const gap = Math.abs(this.sy(1, xn) - this.sy(0, xn)) || 6;
      for (const m of map) { if (m.s >= n) continue; const x = m.f > 0 ? lerp(fx(m.f - 1), fx(m.f), .62) : xn - 7, y = this.sy(m.s, x), rr = clamp(gap * .47, 2.5, 13);
        pen.circle(x, y, rr, { w: 1.5, c: 'second', a: .95 }); if (m.root) pen.circle(x, y, rr * 1.35, { w: 1.3, c: 'second', a: .95 });
        if (m.deg && rr >= 6) pen.text(m.deg, x, y + 1, { size: clamp(rr * 1.25, 11, 18), small: true, base: 'middle', align: 'center', c: 'second', weight: 600 }); } }   // degree inside its ring
    // strings (heavier for the low ones); banjo's short fifth string starts at the 5th fret
    for (let s = 0; s < n; s++) {
      const xs = this.opts.fifth && s === 4 ? fx(5) : xn, w = .9 + 1.5 * s / Math.max(1, n - 1);
      pen.line(xs, this.sy(s, xs), bridgeX, this.sy(s, bridgeX), { w, wob: .15, a: .9 });
      if (this.opts.courses) pen.line(xs, this.sy(s, xs) + 1.8, bridgeX, this.sy(s, bridgeX) + 2.2, { w: .7, wob: .1, a: .6 });
    }
  }
  play(pen, t, act) {
    const n = this.tuning.length, gap = Math.abs(this.sy(1, this.xn) - this.sy(0, this.xn)) || 6;
    for (const nt of act) {
      if (nt.s < 0 || nt.s >= n) continue;
      const c = this.color(nt), k = hit(nt, t), s = nt.s, f = nt.f;
      let bend = 0; if (nt.bend) { const u = clamp((t - nt.t0) / Math.max(.05, nt.t1 - nt.t0)); let v = 0; const P = nt.bend; for (let i = 1; i < P.length; i++) if (u <= P[i][0] || i === P.length - 1) { const a = P[i - 1], b = P[i]; v = lerp(a[1], b[1], clamp((u - a[0]) / ((b[0] - a[0]) || 1))); break; } bend = v; }
      const fx0 = f > 0 ? lerp(this.fx(f - 1), this.fx(f), .62) : this.xn - 7, y = this.sy(s, fx0) - bend * gap * .35 * (s > n / 2 ? -1 : 1);
      // vibrating string from the finger to the bridge
      const amp = gap * .22 * Math.exp(-(t - nt.t0) / .5) * (nt.dead ? .2 : 1), ph = Math.cos(t * TAU * 9.7 + s), x1 = this.bridgeX, y1 = this.sy(s, x1), pts = [];
      for (let i = 0; i <= 18; i++) { const u = i / 18, x = lerp(f > 0 ? fx0 : this.xn, x1, u), yy = lerp(y, y1, u) + Math.sin(u * Math.PI) * amp * ph; pts.push([x, yy]); }
      pen.poly(pts, { w: 1.6, c, a: .9, wob: 0 });
      if (nt.dead) { const d = gap * .38; pen.line(fx0 - d, y - d, fx0 + d, y + d, { w: 2, c }); pen.line(fx0 - d, y + d, fx0 + d, y - d, { w: 2, c }); continue; }
      const r = clamp(gap * .46, 2.4, 9) * (1 + .35 * k);
      if (f > 0) pen.fillCircle(fx0, y, r, { c, a: .95 }); else pen.circle(this.xn - 7, y, r * .9, { w: 2, c, wob: 0 });
    }
  }
}

Fretted.prototype.lessonMark = function (pen, pcs, root) {
  if (this.tracks[0].track.scaleMap) return;
  const n = this.tuning.length, gap = Math.abs(this.sy(1, this.xn) - this.sy(0, this.xn)) || 6, rr = clamp(gap * .2, 1.4, 4);
  for (let s = 0; s < n; s++) for (let f = 0; f <= this.frets; f++) { const p = this.tuning[s] + f, pc = p % 12; if (!pcs.has(pc)) continue;
    const x = f > 0 ? lerp(this.fx(f - 1), this.fx(f), .62) : this.xn - 7, y = this.sy(s, x);
    pen.circle(x, y, rr, { w: 1, c: 'second', a: .75, wob: 0 }); if (pc === root) pen.circle(x, y, rr * 1.8, { w: 1, c: 'second', a: .75, wob: 0 }); }
};
// ───────────────────────────── bowed strings
class Bowed extends Inst {
  prepare() { this.tuning = this.opts.tuning.slice(); assignStrings(this.notes, this.tuning, { maxFret: 26, stretch: 5, openCost: .15, highCost: .06, home: 3 }); this.minDur = .1;
    // alternate bow direction note by note (chords share a stroke)
    let dir = 1; for (const g of groupOnsets(this.notes)) { for (const n of g) n.bow = dir; dir = -dir; } }
  get aspect() { return this.opts.shape === 'violin' ? 3.2 : this.opts.shape === 'cello' ? 3.0 : 3.1; }
  get mono() { return true; }
  subtitle() { return `${this.label} · ${this.tuning.slice().reverse().map(p => OPEN_NAME[((p % 12) + 12) % 12]).join(' ')}`; }
  geom(b) {
    let W = b.w, H = b.h; const asp = this.aspect; if (W / H > asp) W = H * asp; else H = W / asp;
    const x0 = b.x + (b.w - W) / 2, y0 = b.y + (b.h - H) / 2, cy = y0 + H / 2;
    const sh = this.opts.shape, scroll = W * .1, xn = x0 + scroll;
    const bodyL = W * (sh === 'violin' ? .55 : .58), bx1 = x0 + W * .985, bx0 = bx1 - bodyL;
    const bridgeX = bx0 + bodyL * (sh === 'violin' ? .57 : .55), L = bridgeX - xn;
    this.fx = f => xn + L * (1 - Math.pow(2, -f / 12));
    const fbEnd = this.fx(sh === 'violin' ? 27 : 24), half0 = H * .045, half1 = H * .085;
    this.sy = (s, x) => { const u = clamp((x - xn) / L), h = lerp(half0, half1, u); return cy - h + 2 * h * s / 3; };
    Object.assign(this, { x0, y0, W, H, cy, xn, bx0, bx1, bridgeX, L, fbEnd });
  }
  body(pen) {
    const { x0, H, cy, xn, bx0, bx1, bridgeX, fbEnd } = this, hh = H / 2, len = bx1 - bx0;
    // body outline: upper bout, C-bouts, lower bout, with corners
    const ub = hh * .8, cb = hh * .52, lb = hh * .96;
    const top = [[bx0, cy - hh * .1], [bx0 + len * .02, cy - ub * .8], [bx0 + len * .14, cy - ub], [bx0 + len * .3, cy - ub * .9], [bx0 + len * .34, cy - cb * 1.08], [bx0 + len * .42, cy - cb], [bx0 + len * .52, cy - cb * 1.05],
      [bx0 + len * .56, cy - lb * .88], [bx0 + len * .74, cy - lb], [bx0 + len * .93, cy - lb * .78], [bx1, cy - hh * .08]];
    pen.curve([...top, ...top.slice().reverse().map(([x, y]) => [x, 2 * cy - y])], { w: 2.2 });
    // f-holes
    for (const sgn of [-1, 1]) { const fx = bridgeX, fy = cy + sgn * hh * .42;
      pen.curve([[fx - len * .1, fy - sgn * hh * .1], [fx - len * .04, fy - sgn * hh * .05], [fx + len * .04, fy + sgn * hh * .05], [fx + len * .1, fy + sgn * hh * .1]], { w: 1.5 });
      pen.circle(fx - len * .1, fy - sgn * hh * .1, 2, { w: 1.2 }); pen.circle(fx + len * .1, fy + sgn * hh * .1, 2, { w: 1.2 }); }
    // tailpiece, bridge, fingerboard, neck, pegbox, scroll
    const tp0 = bridgeX + len * .07; pen.poly([[tp0, this.sy(0, tp0) - 2], [bx1 - len * .04, cy - H * .03], [bx1 - len * .04, cy + H * .03], [tp0, this.sy(3, tp0) + 2]], { w: 1.6, close: true });
    pen.line(bridgeX, this.sy(0, bridgeX) - 6, bridgeX, this.sy(3, bridgeX) + 6, { w: 2.6 });
    const fbTop = x => this.sy(0, x) - H * .03, fbBot = x => this.sy(3, x) + H * .03;
    pen.poly([[xn, fbTop(xn)], [fbEnd, fbTop(fbEnd)], [fbEnd, fbBot(fbEnd)], [xn, fbBot(xn)]], { w: 1.8, close: true });
    pen.line(xn, fbTop(xn), xn, fbBot(xn), { w: 3 });
    const pb0 = x0 + this.W * .035;
    pen.poly([[xn, fbTop(xn)], [pb0, cy - H * .05], [pb0, cy + H * .05], [xn, fbBot(xn)]], { w: 1.6 });
    for (let i = 0; i < 4; i++) { const px = lerp(pb0, xn, .2 + i * .2); pen.line(px, cy + (i % 2 ? 1 : -1) * H * .05, px, cy + (i % 2 ? 1 : -1) * H * .12, { w: 2 }); }
    const sx = x0 + this.W * .02; pen.circle(sx, cy, H * .06, { w: 1.6 }); pen.circle(sx + 2, cy, H * .03, { w: 1.2 });
    // position marks (dim): 1st position notes and the octave
    for (const f of [2, 4, 5, 7, 12]) { const x = this.fx(f); pen.line(x, fbTop(x) + 2, x, fbBot(x) - 2, { w: .8, a: .25, wob: 0 }); }
    for (let s = 0; s < 4; s++) pen.line(xn, this.sy(s, xn), tp0, this.sy(s, tp0), { w: 1 + (3 - s) * .35, a: .9, wob: .1 });
  }
  play(pen, t, act) {
    const gap = Math.abs(this.sy(1, this.fbEnd) - this.sy(0, this.fbEnd));
    for (const nt of act) {
      if (nt.s < 0) continue;
      const c = this.color(nt), x = nt.f > 0 ? this.fx(nt.f) - (this.fx(nt.f) - this.fx(nt.f - 1)) * .25 : this.xn, y = this.sy(nt.s, x);
      const pts = [], amp = gap * .25 * (this.opts.bowed ? .6 : Math.exp(-(t - nt.t0) / .4)), ph = Math.cos(t * TAU * 11 + nt.s);
      for (let i = 0; i <= 16; i++) { const u = i / 16, xx = lerp(x, this.bridgeX, u); pts.push([xx, lerp(y, this.sy(nt.s, this.bridgeX), u) + Math.sin(u * Math.PI) * amp * ph]); }
      pen.poly(pts, { w: 1.6, c, wob: 0 });
      if (nt.f > 0) pen.fillCircle(x, y, clamp(gap * .5, 2.5, 8) * (1 + .3 * hit(nt, t)), { c }); else pen.circle(x - 6, y, clamp(gap * .45, 2.5, 7), { w: 2, c, wob: 0 });
    }
    if (!this.opts.bowed) return;
    // the bow: crosses the strings between fingerboard and bridge, sliding along its length
    const bowed = act.filter(n => n.s >= 0);
    const cx = (this.fbEnd + this.bridgeX) / 2, H = this.H;
    let s = 1.5, u = .5, dir = 1, on = false;
    if (bowed.length) { const n = bowed[0]; s = bowed.reduce((a, b) => a + b.s, 0) / bowed.length; dir = n.bow; on = true;
      const d = Math.max(.12, n.t1 - n.t0); u = clamp((t - n.t0) / d); u = dir > 0 ? u : 1 - u; }
    else { const prev = this.lastBow; if (prev) { u = prev.u; s = prev.s; } }
    this.lastBow = { u, s };
    const ang = (s - 1.5) * .1, len = H * 2.1, off = (u - .5) * H * 1.1, cs = Math.cos(ang + Math.PI / 2), sn = Math.sin(ang + Math.PI / 2);
    const mx = cx + cs * off, my = this.cy + sn * off, ax = mx - cs * len / 2, ay = my - sn * len / 2, bx = mx + cs * len / 2, by = my + sn * len / 2;
    const ox = Math.cos(ang) * 7, oy = Math.sin(ang) * 7, ctop = Math.max(this.r.y, this.y0 - H * .25), cbot = Math.min(this.r.y + this.r.h, this.y0 + H * 1.25);
    const clip = (p, q) => { const y0 = ctop, y1 = cbot; const f = y => (y - p[1]) / ((q[1] - p[1]) || 1); const t0 = clamp(Math.min(f(y0), f(y1))), t1 = clamp(Math.max(f(y0), f(y1)));
      return [[lerp(p[0], q[0], t0), lerp(p[1], q[1], t0)], [lerp(p[0], q[0], t1), lerp(p[1], q[1], t1)]]; };
    const [h0, h1] = clip([ax, ay], [bx, by]), [s0, s1] = clip([ax + ox, ay + oy], [bx + ox, by + oy]);
    pen.line(h0[0], h0[1], h1[0], h1[1], { w: 1.2, c: on ? 'accent' : 'ink', a: on ? .9 : .5, wob: 0 });
    pen.line(s0[0], s0[1], s1[0], s1[1], { w: 2.6, c: on ? 'accent' : 'ink', a: on ? .95 : .55, wob: 0 });
    const frogY = by + sn * 0; if (frogY > ctop && frogY < cbot) pen.fillRect(bx + ox - 5, by + oy - 10, 10, 14, { c: on ? 'accent' : 'ink', a: .7 });
  }
  tag(n) { return n.f > 0 ? `${['IV', 'III', 'II', 'I'][3 - n.s]} string` : 'open'; }
}
Bowed.prototype.lessonMark = function (pen, pcs, root) {
  const gap = Math.abs(this.sy(1, this.fbEnd) - this.sy(0, this.fbEnd)), rr = clamp(gap * .25, 1.4, 4);
  for (let s = 0; s < 4; s++) for (let f = 0; f <= 14; f++) { const pc = (this.tuning[s] + f) % 12; if (!pcs.has(pc)) continue;
    const x = f > 0 ? this.fx(f) - (this.fx(f) - this.fx(f - 1)) * .25 : this.xn - 6, y = this.sy(s, x);
    pen.circle(x, y, rr, { w: 1, c: 'second', a: .75, wob: 0 }); if (pc === root) pen.circle(x, y, rr * 1.8, { w: 1, c: 'second', a: .75, wob: 0 }); }
};
class Section extends Inst {          // string section: four instruments, voices handed out top to bottom
  prepare() {
    const defs = [['Violin I', STD.violin, 'violin', 55], ['Violin II', STD.violin, 'violin', 55], ['Viola', STD.viola, 'violin', 48], ['Cello', STD.cello, 'cello', 36]];
    const parts = defs.map(() => []);
    for (const g of groupOnsets(this.notes, .04)) {
      const sorted = g.slice().sort((a, b) => b.p - a.p);
      sorted.forEach((n, i) => { let k = Math.min(3, Math.round(i * 3 / Math.max(1, sorted.length - 1 || 1))); if (sorted.length === 1) k = n.p >= 60 ? 0 : n.p >= 48 ? 2 : 3; while (k < 3 && n.p < defs[k][3]) k++; parts[k].push({ ...n }); });
    }
    this.subs = defs.map(([name, tuning, shape], i) => new Bowed({ id: this.id + ':' + i, kind: 'violin', name, label: '', sp: this.sp, opts: { tuning, shape, bowed: !this.pizz }, tracks: [{ track: { notes: parts[i] } }] }));
  }
  get aspect() { return 3.4; }
  geom(b) { const gw = b.w / 2, gh = b.h / 2; this.subs.forEach((s, i) => s.layout({ x: b.x + (i % 2) * gw + 4, y: b.y + Math.floor(i / 2) * gh, w: gw - 8, h: gh - 2 })); }
  body(pen) { for (const s of this.subs) { pen.text(s.name, s.r.x, s.r.y + s.lh, { size: s.lh * .8, a: .7 }); s.body(pen); } }
  draw(pen, t) { for (const s of this.subs) s.play(pen, t, s.lookup(t)); }
}

// ───────────────────────────── harp
const PEDALS = ['D', 'C', 'B', 'E', 'F', 'G', 'A'];
class Harp extends Inst {
  prepare() { this.lo = 24; this.hi = 103; this.minDur = .3;
    // string per note from its spelling; pedals follow the spelled accidentals
    this.ped = {}; for (const L of 'CDEFGAB') this.ped[L] = 0;
    const ks = this.sp(0); this.events = [];
    for (const n of this.notes) { const s = this.sp(n.p); n.letter = s.letter; n.acc = s.acc; n.str = s.oct * 7 + 'CDEFGAB'.indexOf(s.letter) - 7; this.events.push([n.t0, s.letter, s.acc]); }
  }
  get aspect() { return .82; }
  geom(b) { let W = b.w, H = b.h; if (W / H > .82) W = H * .82; else H = W / .82; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - H) / 2; this.W = W; this.H = H;
    const n = 47; this.sx = i => this.x0 + W * (.16 + .74 * i / (n - 1));
    this.sb = i => this.y0 + H * (.86 - .66 * i / (n - 1));                 // soundboard end
    this.nk = i => { const u = i / (n - 1); return this.y0 + H * (.12 + .1 * Math.sin(u * Math.PI * 1.4) - .02 * u); }; }
  body(pen) {
    const { x0, y0, W, H } = this;
    pen.line(x0 + W * .08, y0 + H * .06, x0 + W * .08, y0 + H * .9, { w: 3 });                         // pillar
    pen.curve([[x0 + W * .08, y0 + H * .06], [x0 + W * .3, y0 + H * .2], [x0 + W * .55, y0 + H * .1], [x0 + W * .8, y0 + H * .2], [x0 + W * .95, y0 + H * .14]], { w: 2.4 });   // neck
    pen.line(x0 + W * .1, y0 + H * .9, x0 + W * .95, y0 + H * .16, { w: 2.6 }); pen.line(x0 + W * .16, y0 + H * .93, x0 + W * .98, y0 + H * .22, { w: 1.8 });                  // soundboard
    pen.rect(x0 + W * .04, y0 + H * .9, W * .5, H * .05, { w: 1.8 });
    for (let i = 0; i < 47; i++) { const L = 'CDEFGAB'[i % 7]; pen.line(this.sx(i), this.nk(i), this.sx(i), this.sb(i), { w: .8 + (46 - i) / 46 * 1.2, c: L === 'C' ? 'red' : L === 'F' ? 'blue' : 'ink', a: .85, wob: .1 }); }
    PEDALS.forEach((L, i) => { const x = this.pedX(i); for (let k = -1; k <= 1; k++) pen.line(x - 3, this.pedY(k), x + 3, this.pedY(k), { w: 1, a: .4 }); });
  }
  pedX(i) { return this.x0 + this.W * (.08 + i * .062 + (i >= 3 ? .06 : 0)); }
  pedY(k) { return this.y0 + this.H * (.965 + k * .014); }
  play(pen, t, act) {
    for (const n of act) { const i = n.str; if (i < 0 || i > 46) continue; const x = this.sx(i), amp = 2.2 * Math.exp(-(t - n.t0) / .6), ph = Math.cos(t * TAU * 8 + i), pts = [];
      for (let k = 0; k <= 14; k++) { const u = k / 14; pts.push([x + Math.sin(u * Math.PI) * amp * ph, lerp(this.nk(i), this.sb(i), u)]); }
      pen.poly(pts, { w: 2, c: this.color(n), wob: 0 }); }
    // pedal positions at time t
    const st = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 }, last = {};
    for (const [tt, L, a] of this.events) { if (tt > t) break; st[L] = a; last[L] = tt; }
    PEDALS.forEach((L, i) => { const x = this.pedX(i), y = this.pedY(st[L]), fresh = last[L] !== undefined && t - last[L] < .6;
      pen.line(x, this.y0 + this.H * .93, x, y, { w: 2.2, c: fresh ? 'accent' : 'ink', a: fresh ? 1 : .7, wob: 0 });
      pen.text(L + (st[L] > 0 ? '♯' : st[L] < 0 ? '♭' : ''), x, this.y0 + this.H * .995, { size: clamp(this.W * .03, 8, 12), align: 'center', a: .6 }); });
  }
}

// ───────────────────────────── drums
const DRUM = { 35: 'kick', 36: 'kick', 37: 'rim', 38: 'snare', 40: 'snare', 39: 'clap', 41: 'floor', 43: 'floor', 45: 'tom2', 47: 'tom2', 48: 'tom1', 50: 'tom1',
  42: 'hhc', 44: 'hhp', 46: 'hho', 49: 'crash', 57: 'crash2', 51: 'ride', 59: 'ride', 53: 'bell', 52: 'china', 55: 'splash', 54: 'tamb', 56: 'cowbell',
  60: 'bongo', 61: 'bongo', 62: 'conga', 63: 'conga', 64: 'conga', 65: 'timbale', 66: 'timbale', 67: 'agogo', 68: 'agogo', 69: 'shaker', 70: 'shaker', 75: 'claves', 76: 'block', 77: 'block', 80: 'triangle', 81: 'triangle', 82: 'shaker', 31: 'sticks', 33: 'click', 34: 'click', 58: 'vibraslap', 73: 'guiro', 74: 'guiro', 85: 'castanets', 71: 'whistle', 72: 'whistle', 78: 'cuica', 79: 'cuica', 83: 'bells', 84: 'chimes', 86: 'surdo', 87: 'surdo' };
class Drums extends Inst {
  prepare() { this.minDur = .18; this.extra = [...new Set(this.notes.map(n => DRUM[n.p] || 'perc'))].filter(k => !['kick', 'rim', 'snare', 'floor', 'tom2', 'tom1', 'hhc', 'hhp', 'hho', 'crash', 'crash2', 'ride', 'bell', 'china', 'splash'].includes(k)); }
  get aspect() { return 1.5; }
  subtitle() { return this.label + (this.extra.length ? ' + ' + this.extra.join(', ') : ''); }
  geom(b) { let W = b.w, H = b.h; if (W / H > 1.5) W = H * 1.5; else H = W / 1.5; const x = b.x + (b.w - W) / 2, y = b.y + (b.h - H) / 2; this.x0 = x; this.y0 = y; this.W = W; this.H = H;
    const P = (u, v) => [x + u * W, y + v * H], hasX = this.extra.length > 0, sh = hasX ? -.06 : 0;
    this.parts = { kick: { c: P(.5, .66 + sh), rx: W * .17, ry: H * .26 }, snare: { c: P(.27, .56 + sh), rx: W * .1, ry: H * .05 }, tom1: { c: P(.4, .36 + sh), rx: W * .07, ry: H * .045 }, tom2: { c: P(.6, .36 + sh), rx: W * .075, ry: H * .048 },
      floor: { c: P(.77, .6 + sh), rx: W * .1, ry: H * .055 }, hh: { c: P(.1, .45 + sh), rx: W * .085, ry: H * .022 }, crash: { c: P(.2, .18 + sh), rx: W * .12, ry: H * .03 }, ride: { c: P(.84, .26 + sh), rx: W * .13, ry: H * .032 },
      china: { c: P(.68, .12 + sh), rx: W * .08, ry: H * .02 }, splash: { c: P(.34, .1 + sh), rx: W * .055, ry: H * .015 }, crash2: { c: P(.95, .12 + sh), rx: W * .07, ry: H * .02 } };
    this.pads = this.extra.map((k, i) => ({ k, c: [x + W * (.1 + (i + .5) * .8 / this.extra.length), y + H * .93], r: Math.min(W * .035, .4 * W / this.extra.length) })); }
  body(pen) {
    const p = this.parts, d = (q, sh = 0) => { pen.ellipse(q.c[0], q.c[1], q.rx, q.ry, 0, { w: 1.8 }); };
    const shell = q => { pen.ellipse(q.c[0], q.c[1], q.rx, q.ry, 0, { w: 1.8 }); pen.line(q.c[0] - q.rx, q.c[1], q.c[0] - q.rx, q.c[1] + q.ry * 3.2, { w: 1.6 }); pen.line(q.c[0] + q.rx, q.c[1], q.c[0] + q.rx, q.c[1] + q.ry * 3.2, { w: 1.6 });
      pen.ellipse(q.c[0], q.c[1] + q.ry * 3.2, q.rx, q.ry, 0, { w: 1.2, a1: Math.PI, a0: 0 }); };
    pen.circle(p.kick.c[0], p.kick.c[1], p.kick.ry, { w: 2.4 }); pen.circle(p.kick.c[0], p.kick.c[1], p.kick.ry * .86, { w: 1.2, a: .6 }); pen.circle(p.kick.c[0], p.kick.c[1], p.kick.ry * .25, { w: 1, a: .4 });
    pen.line(p.kick.c[0] - p.kick.ry * .7, p.kick.c[1] + p.kick.ry * .95, p.kick.c[0] - p.kick.ry * .9, p.kick.c[1] + p.kick.ry * 1.15, { w: 1.6 }); pen.line(p.kick.c[0] + p.kick.ry * .7, p.kick.c[1] + p.kick.ry * .95, p.kick.c[0] + p.kick.ry * .9, p.kick.c[1] + p.kick.ry * 1.15, { w: 1.6 });
    for (const k of ['snare', 'tom1', 'tom2', 'floor']) shell(p[k]);
    pen.line(p.floor.c[0] - p.floor.rx * .8, p.floor.c[1] + p.floor.ry * 3.2, p.floor.c[0] - p.floor.rx * .9, p.floor.c[1] + p.floor.ry * 6, { w: 1.2 }); pen.line(p.floor.c[0] + p.floor.rx * .8, p.floor.c[1] + p.floor.ry * 3.2, p.floor.c[0] + p.floor.rx * .9, p.floor.c[1] + p.floor.ry * 6, { w: 1.2 });
    const stand = (q, len) => pen.line(q.c[0], q.c[1], q.c[0], q.c[1] + len, { w: 1.3, a: .8 });
    stand(p.hh, this.H * .45); stand(p.crash, this.H * .52); stand(p.ride, this.H * .48); pen.line(p.snare.c[0], p.snare.c[1] + p.snare.ry * 3.2, p.snare.c[0], p.snare.c[1] + this.H * .22, { w: 1.2 });
    for (const k of ['crash', 'ride']) { d(p[k]); pen.fillCircle(p[k].c[0], p[k].c[1], 2.4, { a: .8 }); }
    if (this.notes.some(n => DRUM[n.p] === 'china')) d(p.china); if (this.notes.some(n => DRUM[n.p] === 'splash')) d(p.splash); if (this.notes.some(n => DRUM[n.p] === 'crash2')) d(p.crash2);
    for (const pd of this.pads) { pen.circle(pd.c[0], pd.c[1], pd.r, { w: 1.4 }); pen.text(pd.k, pd.c[0], pd.c[1] + pd.r + 11, { size: clamp(pd.r * .7, 8, 12), align: 'center', a: .55 }); }
  }
  play(pen, t, act) {
    const p = this.parts; let hhOpen = 0, hhHit = 0, hhC = 'accent', hhPedal = 0;
    const ring = (q, k, c, wob = 0) => { pen.fillEllipse(q.c[0], q.c[1], q.rx, q.ry, wob, { c, a: .2 + .6 * k }); pen.ellipse(q.c[0], q.c[1], q.rx * (1 + .1 * k), q.ry * (1 + .25 * k), wob, { w: 2.2, c, wob: 0 }); };
    const stick = (q, k, c) => { if (k <= 0) return; const x = q.c[0], y = q.c[1]; pen.line(x - q.rx * .2, y - q.ry * 1.6 - 18 * k, x + q.rx * .1, y - q.ry * .2, { w: 2.4, c, wob: 0, a: k }); };
    for (const n of act) {
      const kind = DRUM[n.p] || 'perc', c = this.color(n), k = hit(n, t, .16), dk = decay(n, t, .22);
      if (kind === 'kick') { pen.fillCircle(p.kick.c[0], p.kick.c[1], p.kick.ry * .86, { c, a: .15 + .5 * dk }); pen.circle(p.kick.c[0], p.kick.c[1], p.kick.ry * (1 + .05 * k), { w: 3, c, wob: 0 }); }
      else if (kind === 'snare' || kind === 'rim') { ring(p.snare, kind === 'rim' ? dk * .3 : dk, c); stick(p.snare, k, c); }
      else if (kind === 'tom1' || kind === 'tom2' || kind === 'floor') { ring(p[kind], dk, c); stick(p[kind], k, c); }
      else if (kind === 'hhc' || kind === 'hho' || kind === 'hhp') { hhHit = Math.max(hhHit, kind === 'hhp' ? .5 * k : k); hhC = c; if (kind === 'hho') hhOpen = 1; if (kind === 'hhp') hhPedal = k; }
      else if (['crash', 'crash2', 'ride', 'bell', 'china', 'splash'].includes(kind)) { const q = p[kind === 'bell' ? 'ride' : kind], dd = decay(n, t, kind.startsWith('ride') || kind === 'bell' ? .25 : .6), wob = Math.sin((t - n.t0) * 26) * .12 * dd;
        ring(q, kind === 'bell' ? dd * .4 : dd, c, wob); if (kind === 'bell') pen.fillCircle(q.c[0], q.c[1], 4, { c }); stick(q, k, c); }
      else { const pd = this.pads.find(x => x.k === kind); if (pd) { pen.fillCircle(pd.c[0], pd.c[1], pd.r, { c, a: .25 + .6 * dk }); pen.circle(pd.c[0], pd.c[1], pd.r * (1 + .15 * k), { w: 2, c, wob: 0 }); } }
    }
    // hi-hat: two cymbals, a gap when open
    const q = p.hh, gap = hhOpen ? q.ry * 2.6 : q.ry * .6;
    pen.ellipse(q.c[0], q.c[1] - gap, q.rx, q.ry, 0, { w: 1.8, c: hhHit > 0 ? hhC : 'ink', a: hhHit > 0 ? 1 : .85, wob: 0 });
    pen.ellipse(q.c[0], q.c[1], q.rx, q.ry, 0, { w: 1.8, c: hhHit > 0 ? hhC : 'ink', a: hhHit > 0 ? 1 : .85, wob: 0 });
    if (hhHit > 0) { pen.fillEllipse(q.c[0], q.c[1] - gap / 2, q.rx, q.ry + gap / 2, 0, { c: hhC, a: .5 * hhHit }); stick({ c: [q.c[0], q.c[1] - gap], rx: q.rx, ry: q.ry }, hhHit, hhC); }
    const fy = q.c[1] + this.H * .45; pen.line(q.c[0] - 14, fy - (hhPedal ? 0 : 6), q.c[0] + 10, fy, { w: 2.4, c: hhPedal ? hhC : 'ink', a: .8, wob: 0 });
  }
}

// ───────────────────────────── brass
class Trumpet extends Inst {
  get aspect() { return 2.7; }
  get mono() { return true; }
  prepare() { for (const n of this.notes) n.valves = valveFingering(n.p + this.opts.trans, this.opts.fund, this.opts.partials); }
  tag(n) { return n.valves === null ? '(out of range)' : n.valves ? 'valves ' + n.valves.split('').join('+') : 'open'; }
  geom(b) { let W = b.w, H = b.h; if (W / H > 2.7) W = H * 2.7; else H = W / 2.7; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - H) / 2; this.W = W; this.H = H; }
  vx(i) { return this.x0 + this.W * (.42 + i * .075); }
  body(pen) {
    const { x0, y0, W, H } = this, cy = y0 + H * .5, flg = this.opts.look === 'flugel';
    pen.rect(x0 + W * .02, cy - H * .025, W * .05, H * .05, { w: 1.4 });                              // mouthpiece
    pen.line(x0 + W * .07, cy, x0 + W * .38, cy - H * .04, { w: 1.8 }); pen.line(x0 + W * .07, cy + H * .03, x0 + W * .38, cy + H * .0, { w: 1.4 });
    pen.curve([[x0 + W * .38, cy + H * .2], [x0 + W * .2, cy + H * .26], [x0 + W * .1, cy + H * .18], [x0 + W * .2, cy + H * .1], [x0 + W * .38, cy + H * .12]], { w: 1.8 });   // main tuning slide
    pen.line(x0 + W * .63, cy - H * .04, x0 + W * .8, cy - H * .06, { w: 1.8 }); pen.line(x0 + W * .63, cy + H * .0, x0 + W * .8, cy + H * .02, { w: 1.8 });
    pen.curve([[x0 + W * .8, cy - H * .06], [x0 + W * .9, cy - H * (flg ? .2 : .14)], [x0 + W * .99, cy - H * (flg ? .36 : .3)]], { w: 2 }); pen.curve([[x0 + W * .8, cy + H * .02], [x0 + W * .9, cy + H * (flg ? .16 : .1)], [x0 + W * .99, cy + H * (flg ? .32 : .26)]], { w: 2 });
    pen.ellipse(x0 + W * .99, cy - H * .02, W * .012, H * (flg ? .34 : .28), 0, { w: 1.8 });
    pen.curve([[x0 + W * .63, cy + H * .2], [x0 + W * .82, cy + H * .26], [x0 + W * .9, cy + H * .16], [x0 + W * .82, cy + H * .06], [x0 + W * .63, cy + H * .06]], { w: 1.6 });
    for (let i = 0; i < 3; i++) { const x = this.vx(i); pen.rect(x - W * .022, cy - H * .12, W * .044, H * .38, { w: 1.8 }); pen.text(String(i + 1), x, cy + H * .38, { size: clamp(H * .09, 9, 15), align: 'center', a: .6 }); }
  }
  play(pen, t, act) {
    const n = act.length ? act.reduce((a, b) => b.p > a.p ? b : a) : null, cy = this.y0 + this.H * .5, v = n?.valves || '';
    for (let i = 0; i < 3; i++) { const x = this.vx(i), down = v.includes(String(i + 1)), c = n ? this.color(n) : 'ink';
      const y = cy - H(this) * (down ? .17 : .27); pen.line(x, y, x, cy - this.H * .12, { w: 2.4, c: down ? c : 'ink', a: down ? 1 : .7, wob: 0 });
      pen.fillEllipse(x, y, this.W * .026, this.H * .035, 0, { c: down ? c : 'ink', a: down ? .95 : .55 }); }
    if (n) { const k = decay(n, t, .3), x = this.x0 + this.W * .99, ycy = this.y0 + this.H * .48; for (let j = 1; j <= 3; j++) pen.ellipse(x + j * 10, ycy, 3 + j * 3, this.H * (.12 + j * .06), 0, { w: 1.4, c: this.color(n), a: (.7 - j * .18) * (.4 + .6 * k), a0: -1, a1: 1, wob: 0 }); }
  }
}
const H = o => o.H;
class Horn extends Inst {
  get aspect() { return 1.35; }
  get mono() { return true; }
  prepare() { for (const n of this.notes) n.valves = valveFingering(n.p + this.opts.trans, this.opts.fund, this.opts.partials); }
  tag(n) { return n.valves === null ? '' : n.valves ? 'valves ' + n.valves.split('').join('+') : 'open'; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 1.35) W = Hh * 1.35; else Hh = W / 1.35; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh; this.cx = this.x0 + W * .42; this.cy = this.y0 + Hh * .52; this.R = Hh * .36; }
  body(pen) {
    const { cx, cy, R, W, H: Hh, x0, y0 } = this;
    if (this.opts.tuba) { pen.rect(cx - R * .5, cy - R * 1.2, R, R * 2.2, { w: 2 }); pen.curve([[cx + R * .5, cy - R * 1.1], [cx + R * .8, cy - R * 1.3], [cx + R * 1.2, cy - R * 1.35]], { w: 2 }); pen.ellipse(cx + R * .9, cy - R * 1.3, R * .55, R * .12, 0, { w: 2 }); pen.ellipse(cx, cy + R * 1.0, R * .6, R * .3, 0, { w: 1.6 }); }
    else { for (const k of [1, .8, .62]) pen.circle(cx, cy, R * k, { w: k === 1 ? 2 : 1.4 });
      pen.curve([[cx + R * .9, cy + R * .4], [cx + R * 1.2, cy + R * .7], [x0 + W * .97, y0 + Hh * .88]], { w: 2 }); pen.ellipse(x0 + W * .9, y0 + Hh * .9, W * .1, Hh * .07, -.5, { w: 2 });
      pen.line(cx - R * .9, cy - R * .2, x0 + W * .02, cy - R * .5, { w: 1.6 }); pen.rect(x0, cy - R * .56, W * .03, R * .12, { w: 1.2 }); }
    for (let i = 0; i < 3; i++) { const [x, y] = this.lev(i); pen.circle(x, y + this.H * .09, this.H * .04, { w: 1.6 }); pen.text(String(i + 1), x, y - this.H * .03, { size: clamp(this.H * .07, 9, 14), align: 'center', a: .6 }); }
  }
  lev(i) { return [this.cx - this.R * .35 + i * this.R * .35, this.y0 + this.H * .08]; }
  play(pen, t, act) {
    const n = act.length ? act.reduce((a, b) => b.p > a.p ? b : a) : null, v = n?.valves || '';
    for (let i = 0; i < 3; i++) { const [x, y] = this.lev(i), down = v.includes(String(i + 1)), c = n ? this.color(n) : 'ink';
      pen.line(x, y, x + (down ? 0 : this.H * .05), y + this.H * (down ? .09 : .06), { w: 3, c: down ? c : 'ink', a: down ? 1 : .6, wob: 0 });
      if (down) pen.fillCircle(x, y + this.H * .09, this.H * .04, { c }); }
    if (n) pen.circle(this.cx, this.cy, this.R * (1 + .04 * hit(n, t)), { w: 2.4, c: this.color(n), a: .5 + .5 * decay(n, t), wob: 0 });
  }
}
class Trombone extends Inst {
  get aspect() { return 3.2; }
  get mono() { return true; }
  prepare() { const parts = [2, 3, 4, 5, 6, 8]; for (const n of this.notes) { let best = null; for (const k of parts) { const pp = 34 + Math.round(12 * Math.log2(k)), d = pp - n.p; if (d >= 0 && d <= 6 && (!best || d < best)) best = d; } n.pos = best === null ? null : best + 1; } }
  tag(n) { return n.pos ? `position ${n.pos}` : ''; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 3.2) W = Hh * 3.2; else Hh = W / 3.2; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh; }
  body(pen) { const { x0, y0, W, H: Hh } = this, cy = y0 + Hh * .5;
    pen.line(x0 + W * .05, cy - Hh * .08, x0 + W * .5, cy - Hh * .08, { w: 1.8 }); pen.line(x0 + W * .05, cy + Hh * .08, x0 + W * .5, cy + Hh * .08, { w: 1.8 });
    pen.curve([[x0 + W * .5, cy - Hh * .3], [x0 + W * .7, cy - Hh * .28], [x0 + W * .78, cy - Hh * .1], [x0 + W * .72, cy + Hh * .2], [x0 + W * .5, cy + Hh * .3]], { w: 1.8 });
    pen.curve([[x0 + W * .5, cy - Hh * .3], [x0 + W * .3, cy - Hh * .34], [x0 + W * .12, cy - Hh * .45]], { w: 2 }); pen.ellipse(x0 + W * .11, cy - Hh * .45, W * .01, Hh * .2, 0, { w: 1.8 });
    for (let p = 1; p <= 7; p++) { const x = this.slideX(p); pen.line(x, cy + Hh * .14, x, cy + Hh * .2, { w: 1, a: .5 }); pen.text(String(p), x, cy + Hh * .32, { size: clamp(Hh * .1, 8, 13), align: 'center', a: .5 }); } }
  slideX(p) { return this.x0 + this.W * (.5 - .06 * (p - 1)); }
  play(pen, t, act) { const n = act[0]; const cy = this.y0 + this.H * .5; let p = 1; if (n && n.pos) p = n.pos; else if (this.lastPos) p = this.lastPos; this.lastPos = p;
    const x = this.slideX(p) - this.W * .3, c = n ? this.color(n) : 'ink';
    pen.poly([[x + this.W * .32, cy - this.H * .1], [x, cy - this.H * .1], [x, cy + this.H * .1], [x + this.W * .32, cy + this.H * .1]], { w: 2.4, c, a: n ? 1 : .6, wob: 0 }); }
}

// ───────────────────────────── woodwinds (fingering charts)
// flute keys by concert pitch (Boehm system)
const FL = { 60: 'T 1 2 3 R1 R2 R3 C', 61: 'T 1 2 3 R1 R2 R3 C#', 62: 'T 1 2 3 R1 R2 R3', 63: 'T 1 2 3 R1 R2 R3 Eb', 64: 'T 1 2 3 R1 R2 Eb', 65: 'T 1 2 3 R1 Eb', 66: 'T 1 2 3 R3 Eb', 67: 'T 1 2 3 Eb', 68: 'T 1 2 3 G# Eb',
  69: 'T 1 2 Eb', 70: 'T 1 R1 Eb', 71: 'T 1 Eb', 72: '1 Eb', 73: 'Eb', 74: 'T 2 3 R1 R2 R3', 75: 'T 2 3 R1 R2 R3 Eb', 86: 'T 1 2 Eb', 87: 'T 1 2 3 R1 R2 R3 Eb', 88: 'T 1 2 R1 R2 Eb', 89: 'T 1 3 R1 Eb', 90: 'T 1 3 R3 Eb', 91: '1 2 3 Eb', 92: '2 3 G# Eb', 93: 'T 2 R1 Eb' };
for (let p = 76; p <= 85; p++) FL[p] = FL[p - 12];
class Flute extends Inst {
  get aspect() { return 7.5; }
  get mono() { return true; }
  prepare() { for (const n of this.notes) n.keys = FL[n.p + this.opts.trans] ?? null; }
  tag(n) { return n.keys === null ? '(no chart)' : ''; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 7.5) W = Hh * 7.5; else Hh = W / 7.5; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh; this.cy = this.y0 + Hh * .45;
    const u = x => this.x0 + W * x; this.K = { T: [u(.34), this.cy + Hh * .28, .045], 1: [u(.36), this.cy, .07], 2: [u(.42), this.cy, .07], 3: [u(.48), this.cy, .07], 'G#': [u(.52), this.cy + Hh * .2, .04],
      R1: [u(.6), this.cy, .07], R2: [u(.66), this.cy, .07], R3: [u(.72), this.cy, .07], Eb: [u(.77), this.cy + Hh * .2, .045], 'C#': [u(.86), this.cy + Hh * .2, .04], C: [u(.9), this.cy + Hh * .2, .04] }; }
  body(pen) { const { x0, W, H: Hh, cy } = this;
    pen.line(x0, cy - Hh * .1, x0 + W, cy - Hh * .1, { w: 1.8 }); pen.line(x0, cy + Hh * .1, x0 + W, cy + Hh * .1, { w: 1.8 }); pen.line(x0, cy - Hh * .1, x0, cy + Hh * .1, { w: 1.8 });
    pen.ellipse(x0 + W * .07, cy, W * .012, Hh * .05, 0, { w: 1.4 }); pen.text(this.opts.picc ? 'piccolo' : 'embouchure', x0 + W * .07, cy - Hh * .18, { size: clamp(Hh * .14, 8, 12), align: 'center', a: .45 });
    for (const x of [.26, .8]) pen.line(x0 + W * x, cy - Hh * .12, x0 + W * x, cy + Hh * .12, { w: 1, a: .6 });
    for (const [k, [x, y, r]] of Object.entries(this.K)) { pen.circle(x, y, this.W * r * .14, { w: 1.5 }); if (k.length <= 2) pen.text(k, x, y + this.H * .32 + (y > cy ? this.H * .05 : 0), { size: clamp(this.H * .12, 7, 11), align: 'center', a: .45 }); } }
  play(pen, t, act) { const n = act[0]; if (!n || !n.keys) return; const c = this.color(n);
    for (const k of n.keys.split(' ')) { const q = this.K[k]; if (q) pen.fillCircle(q[0], q[1], this.W * q[2] * .14, { c }); } }
}
// saxophone keys by written pitch
const SX = { 58: 'B A G F E D lBb', 59: 'B A G F E D lB', 60: 'B A G F E D lC', 61: 'B A G F E D lC#', 62: 'B A G F E D', 63: 'B A G F E D lEb', 64: 'B A G F E', 65: 'B A G F', 66: 'B A G E', 67: 'B A G', 68: 'B A G G#', 69: 'B A', 70: 'B bis', 71: 'B', 72: 'A', 73: '',
  86: 'O pD', 87: 'O pD pEb', 88: 'O pD pEb sE', 89: 'O pD pEb pF sE', 90: 'O pD pEb pF sE hF#' };
for (let p = 74; p <= 85; p++) SX[p] = ('O ' + SX[p - 12]).trim();
class Sax extends Inst {
  get aspect() { return 4.2; }
  get mono() { return true; }
  prepare() { for (const n of this.notes) { const w = n.p + this.opts.trans; n.keys = SX[w] ?? null; n.written = w; } }
  tag(n) { return n.keys === null ? '(out of range)' : `written ${this.sp(n.written).name}`; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 4.2) W = Hh * 4.2; else Hh = W / 4.2; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh;
    const cy = this.y0 + Hh * .48, u = x => this.x0 + W * x; this.cy = cy;
    this.K = { O: [u(.2), cy - Hh * .2, .5], pD: [u(.24), cy - Hh * .24, .45], pEb: [u(.27), cy - Hh * .27, .45], pF: [u(.3), cy - Hh * .3, .45], B: [u(.3), cy, 1], bis: [u(.33), cy, .45], A: [u(.36), cy, 1], G: [u(.42), cy, 1], 'G#': [u(.46), cy + Hh * .2, .55],
      lC: [u(.5), cy + Hh * .34, .5], lB: [u(.47), cy + Hh * .34, .5], lBb: [u(.44), cy + Hh * .34, .5], 'lC#': [u(.5), cy + Hh * .2, .5], sE: [u(.56), cy - Hh * .24, .45], 'hF#': [u(.6), cy - Hh * .26, .45], F: [u(.6), cy, 1], E: [u(.66), cy, 1], D: [u(.72), cy, 1], lEb: [u(.77), cy + Hh * .26, .55] }; }
  body(pen) { const { x0, W, H: Hh, cy } = this, curved = this.opts.look !== 'soprano';
    pen.poly([[x0 + W * .02, cy - Hh * .03], [x0 + W * .12, cy - Hh * .05], [x0 + W * .8, cy - Hh * .1], [x0 + W * .9, cy - Hh * .2], [x0 + W * .98, cy - Hh * (curved ? .4 : .2)]], { w: 2 });
    pen.poly([[x0 + W * .02, cy + Hh * .03], [x0 + W * .12, cy + Hh * .05], [x0 + W * .8, cy + Hh * .12], [x0 + W * .9, cy + Hh * .22], [x0 + W * .98, cy + Hh * (curved ? .42 : .22)]], { w: 2 });
    pen.ellipse(x0 + W * .98, cy + Hh * .01, W * .01, Hh * (curved ? .41 : .21), 0, { w: 1.8 }); pen.rect(x0, cy - Hh * .04, W * .04, Hh * .08, { w: 1.4 });
    for (const [k, [x, y, s]] of Object.entries(this.K)) { pen.circle(x, y, Hh * .055 * s, { w: 1.4 }); }
    pen.text('octave', this.K.O[0], this.K.O[1] - Hh * .12, { size: clamp(Hh * .1, 7, 11), align: 'center', a: .45 }); pen.text('palm', this.K.pEb[0] + 8, this.K.pF[1] - Hh * .12, { size: clamp(Hh * .1, 7, 11), align: 'center', a: .45 }); }
  play(pen, t, act) { const n = act[0]; if (!n || n.keys === null) return; const c = this.color(n);
    for (const k of n.keys.split(' ').filter(Boolean)) { const q = this.K[k]; if (q) pen.fillCircle(q[0], q[1], this.H * .055 * q[2], { c }); } }
}
// 10-hole diatonic harmonica (Richter tuning): the harp's key is chosen so that most notes play blow / draw / bent
const RICH_B = [0, 4, 7, 12, 16, 19, 24, 28, 31, 36], RICH_D = [2, 7, 11, 14, 17, 21, 23, 26, 29, 33];
const BENDS = { d: [[0, 1], [1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 1], [5, 1]], b: [[7, 1], [8, 1], [9, 1], [9, 2]] };
class Harmonica extends Inst {
  get aspect() { return 4.4; }
  get mono() { return false; }
  prepare() {
    let best = null;
    for (let key = 0; key < 12; key++) for (const base of [48, 60, 72]) { const root = base + key - (key > 7 ? 12 : 0); let ok = 0;
      for (const n of this.notes) if (this.map(n.p - root)) ok++; if (!best || ok > best.ok) best = { ok, root }; }
    this.root = best.root; for (const n of this.notes) n.h = this.map(n.p - this.root);
  }
  map(d) { let i = RICH_B.indexOf(d); if (i >= 0) return { hole: i, dir: 'b', bend: 0 }; i = RICH_D.indexOf(d); if (i >= 0) return { hole: i, dir: 'd', bend: 0 };
    for (const [h, k] of BENDS.d) if (RICH_D[h] - k === d) return { hole: h, dir: 'd', bend: k }; for (const [h, k] of BENDS.b) if (RICH_B[h] - k === d) return { hole: h, dir: 'b', bend: k }; return null; }
  subtitle() { return `${this.label} in ${NAMES[this.root % 12]} · Richter tuning`; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 4.4) W = Hh * 4.4; else Hh = W / 4.4; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh; }
  hx(i) { return this.x0 + this.W * (.1 + i * .085); }
  body(pen) { const { x0, y0, W, H: Hh } = this; pen.rect(x0 + W * .04, y0 + Hh * .28, W * .92, Hh * .44, { w: 2.2 }); pen.line(x0 + W * .04, y0 + Hh * .38, x0 + W * .96, y0 + Hh * .38, { w: 1.2, a: .6 }); pen.line(x0 + W * .04, y0 + Hh * .62, x0 + W * .96, y0 + Hh * .62, { w: 1.2, a: .6 });
    for (let i = 0; i < 10; i++) { const x = this.hx(i); pen.rect(x - W * .025, y0 + Hh * .43, W * .05, Hh * .14, { w: 1.4 }); pen.text(String(i + 1), x, y0 + Hh * .24, { size: clamp(Hh * .12, 8, 14), align: 'center', a: .6 });
      pen.text(NAMES[(this.root + RICH_B[i]) % 12], x, y0 + Hh * .12, { size: clamp(Hh * .09, 7, 11), align: 'center', a: .4 }); pen.text(NAMES[(this.root + RICH_D[i]) % 12], x, y0 + Hh * .86, { size: clamp(Hh * .09, 7, 11), align: 'center', a: .4 }); }
    pen.text('blow', x0, y0 + Hh * .12, { size: clamp(Hh * .09, 7, 11), a: .4 }); pen.text('draw', x0, y0 + Hh * .86, { size: clamp(Hh * .09, 7, 11), a: .4 }); }
  play(pen, t, act) { for (const n of act) { if (!n.h) continue; const x = this.hx(n.h.hole), c = this.color(n), y0 = this.y0, Hh = this.H;
    pen.fillRect(x - this.W * .025, y0 + Hh * .43, this.W * .05, Hh * .14, { c, a: .85 });
    const up = n.h.dir === 'b', ay = up ? y0 + Hh * .2 : y0 + Hh * .8; pen.line(x, y0 + Hh * (up ? .42 : .58), x, ay, { w: 2.4, c, wob: 0 }); pen.line(x - 5, ay + (up ? 6 : -6), x, ay, { w: 2.4, c, wob: 0 }); pen.line(x + 5, ay + (up ? 6 : -6), x, ay, { w: 2.4, c, wob: 0 });
    if (n.h.bend) pen.text('↶'.repeat(n.h.bend), x + 10, ay, { size: 17, c }); } }
}

// ───────────────────────────── bandoneon / button accordion: chromatic C-system rows (a row climbs in minor thirds)
class Bandoneon extends Inst {
  prepare() { let lo = 127, hi = 0; for (const n of this.notes) { lo = Math.min(lo, n.p); hi = Math.max(hi, n.p); } this.lo = Math.max(24, lo - (lo % 3)); this.cols = Math.ceil((hi - this.lo + 1) / 3) + 1; this.minDur = .14; }
  get aspect() { return 2.1; }
  geom(b) { let W = b.w, Hh = b.h; if (W / Hh > 2.1) W = Hh * 2.1; else Hh = W / 2.1; this.x0 = b.x + (b.w - W) / 2; this.y0 = b.y + (b.h - Hh) / 2; this.W = W; this.H = Hh; }
  btn(p) { const d = p - this.lo, row = ((d % 3) + 3) % 3, col = Math.floor(d / 3), gx = this.x0 + this.W * .64, gw = this.W * .32, gy = this.y0 + this.H * .2, gh = this.H * .6;
    return [gx + gw * (row + .5) / 3 + (col % 2 ? gw / 12 : 0), gy + gh * (1 - (col + .5) / this.cols), Math.min(gw / 9, gh / this.cols * .42)]; }
  body(pen) { const { x0, y0, W, H: Hh } = this;
    pen.rect(x0 + W * .6, y0 + Hh * .1, W * .4, Hh * .8, { w: 2.2 }); pen.rect(x0, y0 + Hh * .1, W * .3, Hh * .8, { w: 2.2 });
    for (let p = this.lo; p < this.lo + this.cols * 3; p++) { const [x, y, r] = this.btn(p); pen.circle(x, y, r, { w: 1.2, a: p % 12 === 0 ? 1 : .75 }); }
    for (let i = 0; i < 18; i++) { const x = x0 + W * .05 + (i % 3) * W * .09, y = y0 + Hh * (.22 + Math.floor(i / 3) * .1); pen.circle(x, y, W * .014, { w: 1, a: .4 }); }
    pen.text(this.opts.accordion ? 'treble buttons' : 'right hand', x0 + W * .8, y0 + Hh * .97, { size: clamp(Hh * .07, 8, 12), align: 'center', a: .45 }); }
  play(pen, t, act) {
    const breath = .5 + .5 * Math.sin(t * TAU / 7), bx0 = this.x0 + this.W * .3, bx1 = this.x0 + this.W * .6, fold = 9, y0 = this.y0 + this.H * (.14 - .02 * breath), y1 = this.y0 + this.H * (.86 + .02 * breath);
    const pts = []; for (let i = 0; i <= fold * 2; i++) pts.push([lerp(bx0, bx1, i / (fold * 2)), i % 2 ? y0 + 6 : y0]); pen.poly(pts, { w: 1.4, wob: 0, a: .8 });
    const pb = []; for (let i = 0; i <= fold * 2; i++) pb.push([lerp(bx0, bx1, i / (fold * 2)), i % 2 ? y1 - 6 : y1]); pen.poly(pb, { w: 1.4, wob: 0, a: .8 });
    for (let i = 0; i <= fold; i++) pen.line(lerp(bx0, bx1, i / fold), y0, lerp(bx0, bx1, i / fold), y1, { w: .8, a: .35, wob: 0 });
    for (const n of act) { const [x, y, r] = this.btn(n.p); pen.fillCircle(x, y, r * (1 + .2 * hit(n, t)), { c: this.color(n) }); }
  }
}

// ───────────────────────────── staff (choir, voices, anything without a better drawing): a scrolling grand staff
class Staff extends Inst {
  get aspect() { return 5.5; }
  geom(b) { this.b = b; this.gap = Math.min(b.h / 16, 11); this.mid = b.y + b.h / 2; this.px = b.x + b.w * .28; this.pps = b.w / 7; }
  yOf(step) { return this.mid - (step - 41) * this.gap / 2; }       // step 41 = C4 (middle C) sits between the staves
  body(pen) { const { b, gap } = this;
    for (let i = 0; i < 5; i++) { pen.line(b.x, this.yOf(43 + i * 2), b.x + b.w, this.yOf(43 + i * 2), { w: 1.1, wob: .2 }); pen.line(b.x, this.yOf(39 - i * 2), b.x + b.w, this.yOf(39 - i * 2), { w: 1.1, wob: .2 }); }
    pen.line(b.x, this.yOf(51), b.x, this.yOf(31), { w: 1.6 });
    pen.text('𝄞', b.x + 6, this.yOf(43) + gap * .9, { size: gap * 6.4, font: '"Noto Music", serif' }); pen.text('𝄢', b.x + 6, this.yOf(37) + gap * .2, { size: gap * 3.6, font: '"Noto Music", serif' });
    pen.line(this.px, this.yOf(53), this.px, this.yOf(29), { w: 1.4, a: .4 }); }
  draw(pen, t) {
    const { b, gap } = this, t0 = t - (this.px - b.x - gap * 5) / this.pps, t1 = t + (b.x + b.w - this.px) / this.pps;
    for (const n of this.notes) { if (n.t1 < t0) continue; if (n.t0 > t1) break;
      const s = this.sp(n.p), y = this.yOf(s.step), x = this.px + (n.t0 - t) * this.pps, xe = this.px + (n.t1 - t) * this.pps, on = t >= n.t0 && t < n.t1, c = on ? this.color(n) : 'ink';
      if (x < b.x + gap * 4) continue;
      pen.line(x, y, Math.min(xe, b.x + b.w), y, { w: gap * .5, c, a: on ? .5 : .18, wob: 0 });
      // ledger lines
      for (let st = 53; st <= s.step; st += 2) pen.line(x - gap, this.yOf(st), x + gap, this.yOf(st), { w: 1, a: .7, wob: 0 });
      for (let st = 29; st >= s.step; st -= 2) pen.line(x - gap, this.yOf(st), x + gap, this.yOf(st), { w: 1, a: .7, wob: 0 });
      if (s.step === 41) pen.line(x - gap, y, x + gap, y, { w: 1, a: .7, wob: 0 });
      pen.fillEllipse(x, y, gap * .62, gap * .45, -.35, { c, a: on ? 1 : .75 });
      if (s.acc) pen.text(s.acc > 0 ? '♯' : '♭', x - gap * 1.1, y + gap * .4, { size: gap * 1.6, c, align: 'right', font: '"Noto Music", serif' });
    }
  }
}

Mallets.prototype.lessonMark = function (pen, pcs, root) { for (let p = this.lo; p <= this.hi; p++) if (pcs.has(p % 12)) { const [x, y, w, h] = this.bar(p); pen.fillCircle(x + w / 2, y + h - w * .5, w * .18, { c: 'second' }); if (p % 12 === root) pen.circle(x + w / 2, y + h - w * .5, w * .34, { w: 1.2, c: 'second' }); } };
Bandoneon.prototype.lessonMark = function (pen, pcs, root) { for (let p = this.lo; p < this.lo + this.cols * 3; p++) if (pcs.has(p % 12)) { const [x, y, r] = this.btn(p); pen.circle(x, y, r * (p % 12 === root ? 1.5 : 1.25), { w: 1.2, c: 'second' }); } };
// ───────────────────────────── scrolling guitar tab: one line per string, fret numbers, a playhead
class Tab extends Inst {
  prepare() {
    const k = guessKind(this.tracks[0].track), fk = KINDS[k]?.cls === 'Fretted' ? k : 'electric';
    this.fr = new Fretted({ id: this.id + ':f', kind: fk, name: this.name, label: '', tracks: this.tracks, sp: this.sp, opts: { ...KINDS[fk].o }, useTab: this.useTab });
    this.tuning = this.fr.tuning; this.minDur = .1;
  }
  get aspect() { return 6.4; }
  subtitle() { return `Tab · ${this.tuning.length} strings · ${this.tuning.slice().reverse().map(p => OPEN_NAME[((p % 12) + 12) % 12]).join(' ')}`; }
  geom(b) { const n = this.tuning.length; this.b = b; this.gap = Math.min(b.h / (n + 1.2), 26); this.y0 = b.y + (b.h - this.gap * (n - 1)) / 2; this.px = b.x + b.w * .24; this.pps = b.w / 6.5; }
  body(pen) { const { b, gap, y0 } = this, n = this.tuning.length;
    for (let s = 0; s < n; s++) { pen.line(b.x + gap * 2.2, y0 + s * gap, b.x + b.w, y0 + s * gap, { w: 1.1, a: .8, wob: .2 }); pen.text(this.sp(this.tuning[s]).letter, b.x + gap * 1.6, y0 + s * gap + gap * .3, { size: gap * .8, align: 'right', a: .7 }); }
    ['T', 'A', 'B'].forEach((ch, i) => pen.text(ch, b.x + gap * 2.9, y0 + gap * (n - 1) * (.18 + i * .32) + gap * .35, { size: gap * 1.05, align: 'center' }));
    pen.line(b.x + gap * 2.2, y0, b.x + gap * 2.2, y0 + (n - 1) * gap, { w: 2 }); pen.line(this.px, y0 - gap * .7, this.px, y0 + (n - .3) * gap, { w: 1.4, a: .45 }); }
  draw(pen, t) {
    const { b, gap, y0 } = this, t0 = t - (this.px - b.x - gap * 4) / this.pps, t1 = t + (b.x + b.w - this.px) / this.pps, sz = gap * .95;
    for (const n of this.notes) { if (n.t1 < t0 - 1) continue; if (n.t0 > t1) break; if (n.s === undefined || n.s < 0) continue;
      const x = this.px + (n.t0 - t) * this.pps; if (x < b.x + gap * 4 || x > b.x + b.w - gap) continue;
      const on = t >= n.t0 && t < Math.max(n.t1, n.t0 + .12), y = y0 + n.s * gap, label = n.dead ? 'x' : String(n.f);
      pen.fillRect(x - sz * .32 * label.length, y - sz * .45, sz * .64 * label.length, sz * .9, { c: 'rgba(0,0,0,0)', a: 0 });
      pen.text(label, x, y + sz * .34, { size: sz, align: 'center', c: on ? this.color(n) : 'ink', a: on ? 1 : .85, weight: on ? 'bold' : '' });
      if (n.bend) pen.text('↗', x + sz * .6, y - sz * .3, { size: sz * .7, c: on ? this.color(n) : 'ink', a: .8 }); }
  }
}
const CLS = { Tab, Keyboard, Mallets, Fretted, Bowed, Section, Harp, Drums, Trumpet, Horn, Trombone, Flute, Sax, Harmonica, Bandoneon, Staff };
export function makeInstrument({ id, kind, name, tracks, sp, useTab, lesson }) {
  const k = KINDS[kind] || KINDS.staff;
  return new CLS[k.cls]({ id, kind, name, label: k.label, tracks, sp, opts: { ...k.o }, useTab, lesson });
}
export const FAMILY = { Fretted: 'guitars', Tab: 'tab', Keyboard: 'keys', Mallets: 'keys', Bowed: 'strings', Section: 'strings', Harp: 'strings', Drums: 'drums', Trumpet: 'winds', Horn: 'winds', Trombone: 'winds', Flute: 'winds', Sax: 'winds', Harmonica: 'winds', Bandoneon: 'winds', Staff: 'voices' };
export const familyOf = kind => { const c = KINDS[kind]?.cls; if (c === 'Fretted' && /bass|guitarron/.test(kind)) return 'basses'; return FAMILY[c] || 'voices'; };
export const SIZE_PRIORITY = { Drums: 9, Harp: 7, Horn: 6, Trumpet: 5, Bandoneon: 6, Trombone: 5 };
