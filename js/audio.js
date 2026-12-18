// Sound for songs without a recording: a small instrument engine on Web Audio, with the "make MIDI sound real"
// treatment of EasyMix Studio (by Jack Orville Rose Jr) re-built as a Web Audio chain: human timing / velocity /
// length, smoothing EQ, instrument body, slow human volume drift, a real room, ensemble width, analog pitch drift,
// glue compression and a limiter. A General MIDI SoundFont (.sf2) can be loaded for sampled instruments.
import { KINDS } from './instruments.js';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
function rng(seed) { let a = seed >>> 0 || 1; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => { let u = 0, v = 0; while (!u) u = r(); v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// EasyMix instrument models (partials, attack, decay, sustain, detune, vibrato)
const MODELS = {
  piano: { p: [[1, 1], [2, .5], [3, .28], [4, .14], [5, .07], [6, .04]], atk: .004, dec: 3.5, sus: 0, det: .0007, vib: 0, lp: 5200, lpEnv: 2500 },
  epiano: { p: [[1, 1], [2, .25], [3, .05], [14, .03]], atk: .003, dec: 2.2, sus: .1, det: .001, vib: 0, lp: 4000, lpEnv: 1500 },
  organ: { p: [[1, 1], [2, .8], [3, .6], [4, .5], [6, .3], [8, .25], [10, .15]], atk: .012, dec: 0, sus: 1, det: .0015, vib: .002, lp: 7000 },
  pad: { p: [[1, 1], [2, .4], [3, .2], [4, .1]], atk: .18, dec: .4, sus: .85, det: .004, vib: 0, lp: 3500 },
  synth: { p: [1, 2, 3, 4, 5, 6, 7, 8].map(k => [k, 1 / k]), atk: .008, dec: 1.5, sus: .6, det: .002, vib: 0, lp: 4500, lpEnv: 3000 },
  pluck: { p: [[1, 1], [2, .6], [3, .4], [4, .3], [5, .2], [6, .1], [7, .06]], atk: .002, dec: 6, sus: 0, det: .0008, vib: 0, lp: 3600, lpEnv: 4200, pluck: true },
  dist: { p: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => [k, 1 / Math.pow(k, .7)]), atk: .003, dec: 1.2, sus: .55, det: .003, vib: .002, lp: 3200, drive: 4 },
  bass: { p: [[1, 1], [2, .5], [3, .25], [4, .12]], atk: .004, dec: 3, sus: .2, det: 0, vib: 0, lp: 1800, lpEnv: 1500 },
  strings: { p: [1, 2, 3, 4, 5, 6, 7, 8].map(k => [k, 1 / Math.pow(k, .8)]), atk: .12, dec: .6, sus: .8, det: .003, vib: .004, lp: 4200 },
  brass: { p: [1, 2, 3, 4, 5, 6, 7].map(k => [k, 1 / Math.pow(k, .55)]), atk: .04, dec: .8, sus: .75, det: .001, vib: .003, lp: 2400, lpEnv: 2600 },
  reed: { p: [[1, 1], [3, .5], [5, .25], [2, .2], [4, .1], [7, .08]], atk: .03, dec: .5, sus: .8, det: .001, vib: .004, lp: 3800 },
  flute: { p: [[1, 1], [2, .18], [3, .06]], atk: .05, dec: .3, sus: .85, det: 0, vib: .005, lp: 6000, breath: .06 },
  voice: { p: [[1, 1], [2, .45], [3, .3], [4, .12], [5, .08]], atk: .14, dec: .4, sus: .85, det: .003, vib: .006, lp: 2800 },
  bell: { p: [[1, 1], [2.76, .35], [5.4, .12], [8.9, .05]], atk: .001, dec: 5, sus: 0, det: 0, vib: 0, lp: 9000 },
};
const FAMILY = { Keyboard: 'piano', Mallets: 'bell', Fretted: 'pluck', Bowed: 'strings', Section: 'strings', Harp: 'pluck', Trumpet: 'brass', Horn: 'brass', Trombone: 'brass',
  Flute: 'flute', Sax: 'reed', Harmonica: 'reed', Bandoneon: 'reed', Staff: 'voice' };
export function modelFor(kind, program) {
  const cls = KINDS[kind]?.cls;
  if (kind === 'epiano') return 'epiano'; if (kind === 'organ') return 'organ'; if (kind === 'synth') return program >= 88 && program <= 95 ? 'pad' : 'synth';
  if (kind === 'electric' && program >= 29 && program <= 30) return 'dist';
  if (['bass', 'fretless', 'uprightbass', 'guitarron'].includes(kind)) return 'bass';
  if (kind === 'uprightbass' || kind === 'contrabass') return kind === 'contrabass' ? 'strings' : 'bass';
  if (kind === 'choir') return 'voice';
  return FAMILY[cls] || 'piano';
}
const WAVES = new WeakMap();
function wave(ctx, name) { let m = WAVES.get(ctx); if (!m) WAVES.set(ctx, m = {}); if (m[name]) return m[name];
  const P = MODELS[name].p.filter(([r]) => Number.isInteger(r)), n = Math.max(...P.map(p => p[0])) + 1, re = new Float32Array(n), im = new Float32Array(n);
  for (const [r, a] of P) im[r] = a; return (m[name] = ctx.createPeriodicWave(re, im)); }
let NOISE = new WeakMap();
function noise(ctx) { let b = NOISE.get(ctx); if (b) return b; b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0), r = rng(9); for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1; NOISE.set(ctx, b); return b; }

// ───────── realism presets (EasyMix recipes)
export const PRESETS = {
  real: { name: 'Make MIDI sound real', smooth: 60, body: 50, dyn: [1.5, .6], room: [30, 26], glue: 40 },
  concert: { name: 'Concert hall', smooth: 50, body: 55, room: [80, 35] },
  cozy: { name: 'Cozy warm room', smooth: 75, ensemble: 25, room: [22, 26] },
  vintage: { name: 'Vintage synth on tape', drift: 55, sat: 40, room: [20, 20], dull: 35 },
  orchestra: { name: 'Wide orchestral', smooth: 50, ensemble: 75, room: [85, 38] },
  band: { name: 'Live band feel', soften: 55, dyn: [2, .8], glue: 55, room: [18, 20] },
  dry: { name: 'Dry (no treatment)' },
};
function impulse(ctx, size, damp = .58) {
  const sec = .3 + size / 100 * 3.6, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate), r = rng(5);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp = lp + (1 - damp * .9 - t * .3) * ((r() * 2 - 1) - lp); d[i] = lp * Math.pow(1 - t, 2.2 + damp) * (i < ctx.sampleRate * .004 ? i / (ctx.sampleRate * .004) : 1); } }
  return b;
}
function shaper(ctx, drive) { const ws = ctx.createWaveShaper(), n = 2048, c = new Float32Array(n), k = 1 + drive / 70; for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } ws.curve = c; ws.oversample = 'none'; return ws; }
function eq(ctx, type, f, g, q = .8) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = g; b.Q.value = q; return b; }
// returns {input, output}; the chain also gets slow LFOs for human dynamics and pitch drift
export function buildChain(ctx, presetId = 'real', t0 = 0) {
  const P = PRESETS[presetId] || PRESETS.real, input = ctx.createGain(); let node = input; const chain = n => { node.connect(n); node = n; return n; };
  if (P.smooth) { const a = P.smooth / 100; chain(eq(ctx, 'lowpass', 17000 - 8500 * a, 0, .7)); chain(eq(ctx, 'peaking', 3600, -3 * a, 1)); chain(eq(ctx, 'peaking', 7500, -2 * a, 1.2)); chain(eq(ctx, 'lowshelf', 220, 1.5 * a)); }
  if (P.soften) { chain(eq(ctx, 'lowpass', 18000 - 5000 * P.soften / 100, 0, .7)); }
  if (P.body) { const a = P.body / 100; chain(eq(ctx, 'peaking', 190, 2.5 * a, 1.3)); chain(eq(ctx, 'peaking', 520, -1.5 * a, 1.5)); chain(eq(ctx, 'peaking', 900, 1.8 * a, 2)); chain(eq(ctx, 'peaking', 2300, 1.2 * a, 1.5)); chain(shaper(ctx, 10 + 25 * a)); }
  if (P.sat) chain(shaper(ctx, P.sat));
  if (P.dull) chain(eq(ctx, 'lowpass', 12000 - 80 * P.dull, 0, .7));
  if (P.drift) { const a = P.drift / 100, d = ctx.createDelay(.05); d.delayTime.value = .01; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = .27; g.gain.value = (.35 * a + .02) / 1000; o.connect(g); g.connect(d.delayTime); o.start(t0); chain(d); }
  if (P.ensemble) { const a = P.ensemble / 100, mix = ctx.createGain(), dry = ctx.createGain(); dry.gain.value = 1 - .45 * a; node.connect(dry); dry.connect(mix);
    for (let i = 0; i < 3; i++) { const d = ctx.createDelay(.06), o = ctx.createOscillator(), g = ctx.createGain(), w = ctx.createGain(), p = ctx.createStereoPanner(); d.delayTime.value = (14 + 7 * i) / 1000; o.frequency.value = .23 + .17 * i; g.gain.value = (.6 + 1.6 * a) / 1000; o.connect(g); g.connect(d.delayTime); o.start(t0); w.gain.value = .9 * a / 3; p.pan.value = [-.7, 0, .7][i]; node.connect(d); d.connect(w); w.connect(p); p.connect(mix); }
    node = mix; }
  if (P.dyn) { const g = ctx.createGain(); g.gain.value = 1; const r = rng(17); for (const [f, a] of [[P.dyn[1], 1], [P.dyn[1] * 2.3, .5]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = f * (.8 + .4 * r()); og.gain.value = (Math.pow(10, P.dyn[0] / 20) - 1) * a * .7; o.connect(og); og.connect(g.gain); o.start(t0); } chain(g); }
  if (P.room) { const [size, wet] = P.room, cv = ctx.createConvolver(), wg = ctx.createGain(), dg = ctx.createGain(), sum = ctx.createGain(); cv.buffer = impulse(ctx, size); wg.gain.value = wet / 100 * 1.2; dg.gain.value = 1 - wet / 100 * .5;
    node.connect(dg); node.connect(cv); cv.connect(wg); dg.connect(sum); wg.connect(sum); node = sum; }
  if (P.glue) { const a = P.glue / 100, c = ctx.createDynamicsCompressor(); c.threshold.value = -12 - 14 * a; c.ratio.value = 2 + 2 * a; c.attack.value = .02; c.release.value = .2; c.knee.value = 8; chain(c); chain(shaper(ctx, 10 + 25 * a)); chain(eq(ctx, 'lowshelf', 180, 1.5 * a)); chain(eq(ctx, 'highshelf', 9000, -1.5 * a)); }
  const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -8; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .1; lim.knee.value = 0; chain(lim);
  const out = ctx.createGain(); out.gain.value = .6; chain(out);
  return { input, output: out };
}

// ───────── SoundFont 2 (sampled instruments)
export async function loadSf2(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf), str = (p, n) => { let s = ''; for (let i = 0; i < n; i++) { const c = u8[p + i]; if (!c) break; s += String.fromCharCode(c); } return s; };
  if (str(0, 4) !== 'RIFF' || str(8, 4) !== 'sfbk') throw new Error('Not a SoundFont (.sf2) file');
  const chunks = {}; let smpl = null;
  const walk = (p, end) => { while (p < end - 8) { const id = str(p, 4), len = d.getUint32(p + 4, true); if (id === 'LIST') walk(p + 12, p + 8 + len); else if (id === 'smpl') smpl = [p + 8, len]; else chunks[id] = [p + 8, len]; p += 8 + len + (len & 1); } };
  walk(12, buf.byteLength);
  const recs = (id, size, fn) => { const [p, len] = chunks[id]; const out = []; for (let i = 0; i < len / size; i++) out.push(fn(p + i * size)); return out; };
  const phdr = recs('phdr', 38, p => ({ name: str(p, 20), prog: d.getUint16(p + 20, true), bank: d.getUint16(p + 22, true), bag: d.getUint16(p + 24, true) }));
  const pbag = recs('pbag', 4, p => d.getUint16(p, true)), ibag = recs('ibag', 4, p => d.getUint16(p, true));
  const gen = id => recs(id, 4, p => [d.getUint16(p, true), d.getInt16(p + 2, true), u8[p + 2], u8[p + 3]]);
  const pgen = gen('pgen'), igen = gen('igen');
  const inst = recs('inst', 22, p => ({ name: str(p, 20), bag: d.getUint16(p + 20, true) }));
  const shdr = recs('shdr', 46, p => ({ name: str(p, 20), start: d.getUint32(p + 20, true), end: d.getUint32(p + 24, true), ls: d.getUint32(p + 28, true), le: d.getUint32(p + 32, true), rate: d.getUint32(p + 36, true), key: u8[p + 40], corr: d.getInt8(p + 41) }));
  const zones = (bags, gens, first, last) => { const out = []; let global = null;
    for (let b = first; b < last; b++) { const g = {}; for (let k = bags[b]; k < bags[b + 1]; k++) { const [op, v, lo, hi] = gens[k]; g[op] = op === 43 || op === 44 ? [lo, hi] : v; }
      if (g[41] === undefined && g[53] === undefined) { if (b === first) global = g; continue; } out.push(g); }
    return { zones: out, global: global || {} }; };
  const pcm = new Int16Array(buf.slice(smpl[0], smpl[0] + smpl[1] - (smpl[1] & 1)));
  const presets = phdr.slice(0, -1).map((ph, i) => ({ ...ph, ...zones(pbag, pgen, ph.bag, phdr[i + 1].bag) }));
  const insts = inst.slice(0, -1).map((it, i) => ({ ...it, ...zones(ibag, igen, it.bag, inst[i + 1].bag) }));
  return { presets, insts, shdr, pcm, cache: new WeakMap() };
}
const tc = v => Math.pow(2, (v ?? -12000) / 1200);
function sf2Regions(sf, prog, bank, key, vel) {
  let ps = sf.presets.find(p => p.prog === prog && p.bank === bank) || (bank === 128 ? sf.presets.find(p => p.bank === 128) : null) || sf.presets.find(p => p.prog === prog) || sf.presets[0];
  const out = [];
  for (const pz of ps.zones) { const pg = { ...ps.global, ...pz }; if (pg[43] && (key < pg[43][0] || key > pg[43][1])) continue; if (pg[44] && (vel < pg[44][0] || vel > pg[44][1])) continue;
    const it = sf.insts[pg[41]]; if (!it) continue;
    for (const iz of it.zones) { const g = { ...it.global, ...iz }; if (g[43] && (key < g[43][0] || key > g[43][1])) continue; if (g[44] && (vel < g[44][0] || vel > g[44][1])) continue;
      const sum = { ...g }; for (const k of [8, 15, 16, 17, 21, 22, 25, 26, 27, 28, 29, 30, 34, 35, 36, 38, 48, 51, 52]) if (pg[k] !== undefined && typeof pg[k] === 'number') sum[k] = (sum[k] ?? 0) + pg[k];
      out.push(sum); } }
  return out;
}
function sf2Buffer(ctx, sf, si) {
  let m = sf.cache.get(ctx); if (!m) sf.cache.set(ctx, m = {}); if (m[si]) return m[si];
  const h = sf.shdr[si], n = Math.max(1, h.end - h.start), b = ctx.createBuffer(1, n, Math.max(3000, h.rate)), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = sf.pcm[h.start + i] / 32768; return (m[si] = b);
}
function sf2Note(ctx, dest, sf, prog, bank, key, vel, t, dur, gainMul) {
  for (const g of sf2Regions(sf, prog, bank, key, vel)) {
    const si = g[53]; if (si === undefined) continue; const h = sf.shdr[si], src = ctx.createBufferSource(); src.buffer = sf2Buffer(ctx, sf, si);
    const root = g[58] !== undefined && g[58] >= 0 ? g[58] : h.key, cents = (key - root) * 100 * ((g[56] ?? 100) / 100) + (g[51] ?? 0) * 100 + (g[52] ?? 0) + (h.corr || 0);
    src.playbackRate.value = Math.pow(2, cents / 1200) * h.rate / src.buffer.sampleRate;
    const loop = (g[54] ?? 0) & 1; if (loop && h.le > h.ls) { src.loop = true; src.loopStart = (h.ls - h.start) / h.rate; src.loopEnd = (h.le - h.start) / h.rate; }
    const atten = Math.pow(10, -((g[48] ?? 0) / 10) / 20), amp = atten * Math.pow(vel / 127, 1.6) * gainMul;
    const A = tc(g[34]), D = tc(g[36]), S = Math.pow(10, -((g[37] ?? 0) / 10) / 20), R = Math.min(3, tc(g[38]));
    const env = ctx.createGain(); env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(amp, t + Math.max(.001, A)); env.gain.setTargetAtTime(amp * S, t + A, Math.max(.01, D / 3));
    const off = t + Math.max(dur, .05); env.gain.cancelScheduledValues(off); env.gain.setTargetAtTime(0, off, Math.max(.02, R / 4));
    const pan = ctx.createStereoPanner(); pan.pan.value = clamp((g[17] ?? 0) / 500, -1, 1);
    src.connect(env); env.connect(pan); pan.connect(dest); src.start(t); src.stop(off + Math.max(.1, R) + .05);
  }
}

// ───────── sampled instruments: the FluidR3 General MIDI set (Frank Wen, CC BY 3.0), one recorded sample per key,
// as packaged by github.com/gleitz/midi-js-soundfonts. Loaded per instrument, only the keys a song uses are decoded.
const GM = ["acoustic_grand_piano", "bright_acoustic_piano", "electric_grand_piano", "honkytonk_piano", "electric_piano_1", "electric_piano_2", "harpsichord", "clavinet", "celesta", "glockenspiel", "music_box", "vibraphone", "marimba", "xylophone", "tubular_bells", "dulcimer", "drawbar_organ", "percussive_organ", "rock_organ", "church_organ", "reed_organ", "accordion", "harmonica", "tango_accordion", "acoustic_guitar_nylon", "acoustic_guitar_steel", "electric_guitar_jazz", "electric_guitar_clean", "electric_guitar_muted", "overdriven_guitar", "distortion_guitar", "guitar_harmonics", "acoustic_bass", "electric_bass_finger", "electric_bass_pick", "fretless_bass", "slap_bass_1", "slap_bass_2", "synth_bass_1", "synth_bass_2", "violin", "viola", "cello", "contrabass", "tremolo_strings", "pizzicato_strings", "orchestral_harp", "timpani", "string_ensemble_1", "string_ensemble_2", "synth_strings_1", "synth_strings_2", "choir_aahs", "voice_oohs", "synth_choir", "orchestra_hit", "trumpet", "trombone", "tuba", "muted_trumpet", "french_horn", "brass_section", "synth_brass_1", "synth_brass_2", "soprano_sax", "alto_sax", "tenor_sax", "baritone_sax", "oboe", "english_horn", "bassoon", "clarinet", "piccolo", "flute", "recorder", "pan_flute", "blown_bottle", "shakuhachi", "whistle", "ocarina", "lead_1_square", "lead_2_sawtooth", "lead_3_calliope", "lead_4_chiff", "lead_5_charang", "lead_6_voice", "lead_7_fifths", "lead_8_bass__lead", "pad_1_new_age", "pad_2_warm", "pad_3_polysynth", "pad_4_choir", "pad_5_bowed", "pad_6_metallic", "pad_7_halo", "pad_8_sweep", "fx_1_rain", "fx_2_soundtrack", "fx_3_crystal", "fx_4_atmosphere", "fx_5_brightness", "fx_6_goblins", "fx_7_echoes", "fx_8_scifi", "sitar", "banjo", "shamisen", "koto", "kalimba", "bagpipe", "fiddle", "shanai", "tinkle_bell", "agogo", "steel_drums", "woodblock", "taiko_drum", "melodic_tom", "synth_drum", "reverse_cymbal", "guitar_fret_noise", "breath_noise", "seashore", "bird_tweet", "telephone_ring", "helicopter", "applause", "gunshot"];
const SAMPLE_BASES = ['https://gleitz.github.io/midi-js-soundfonts/FluidR3_GM/', 'https://raw.githubusercontent.com/gleitz/midi-js-soundfonts/gh-pages/FluidR3_GM/'];
const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export class SampleBank {
  constructor() { this.raw = new Map(); this.buf = new Map(); this.failed = new Set(); this.dec = null; }
  async fetchProgram(prog) {
    if (this.raw.has(prog)) return this.raw.get(prog); if (this.failed.has(prog)) return null;
    for (const base of SAMPLE_BASES) { try { const r = await fetch(base + GM[prog] + '-mp3.js'); if (!r.ok) continue; const txt = await r.text(), map = {};
      for (const m of txt.matchAll(/"([A-G]b?-?\d)":\s*"data:audio\/mpeg;base64,([^"]+)"|"([A-G]b?-?\d)":\s*"data:audio\/mp3;base64,([^"]+)"/g)) map[m[1] || m[3]] = m[2] || m[4];
      if (Object.keys(map).length) { this.raw.set(prog, map); return map; } } catch {} }
    this.failed.add(prog); return null;
  }
  // parts: [{program, drum, notes}] → decode what is needed; onProgress(done, total)
  async prepare(parts, onProgress) {
    const need = new Map(); for (const pt of parts) { if (pt.drum) continue; const s = need.get(pt.program) || new Set(); for (const n of pt.notes) s.add(Math.max(21, Math.min(108, n.p))); need.set(pt.program, s); }
    let done = 0; const total = need.size;
    this.dec ||= new OfflineAudioContext(1, 1, 44100);
    for (const [prog, keys] of need) {
      const map = await this.fetchProgram(prog);
      if (map) await Promise.all([...keys].map(async p => { const id = prog + ':' + p; if (this.buf.has(id)) return; const nm = FL[p % 12] + (Math.floor(p / 12) - 1), b64 = map[nm]; if (!b64) return;
        const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); try { this.buf.set(id, await this.dec.decodeAudioData(bin.buffer)); } catch {} }));
      onProgress?.(++done, total);
    }
    return [...need.keys()].filter(p => this.raw.has(p)).length;
  }
  has(prog, p) { return this.buf.has(prog + ':' + Math.max(21, Math.min(108, p))); }
}
function sampledNote(ctx, dest, bank, prog, p, vel, t, dur, sustained) {
  const b = bank.buf.get(prog + ':' + Math.max(21, Math.min(108, p))); if (!b) return false;
  const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; if (p < 21 || p > 108) src.playbackRate.value = Math.pow(2, (p - Math.max(21, Math.min(108, p))) / 12);
  const amp = Math.pow(vel / 127, 1.4) * .75, end = t + Math.max(dur, .06), rel = sustained ? .12 : .3;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + .004); g.gain.setValueAtTime(amp, end); g.gain.setTargetAtTime(0, end, rel / 3);
  src.connect(g); g.connect(dest); src.start(t); src.stop(Math.min(t + b.duration, end + rel * 2));
  return true;
}
// ───────── one note on the built-in engine
function synthNote(ctx, dest, model, p, vel, t, dur, vib) {
  const M = MODELS[model], f = mtof(p), v = Math.pow(vel / 127, 1.2), sus = M.sus, rel = sus < .3 ? .12 : .25;
  const ring = sus < .05 ? Math.min(M.dec * .6, 3) : 0, end = t + dur + rel + ring;
  const env = ctx.createGain();
  const peak = .16 * v, dec = M.dec ? 1 / M.dec : 1e9;
  env.gain.setValueAtTime(0, t); env.gain.linearRampToValueAtTime(peak, t + M.atk);
  if (M.dec) env.gain.setTargetAtTime(peak * sus, t + M.atk, dec);
  if (sus >= .05) { env.gain.setValueAtTime(peak * (sus + (1 - sus) * Math.exp(-dur * (M.dec || 0))), t + Math.max(dur, M.atk + .01)); env.gain.linearRampToValueAtTime(0, t + Math.max(dur, M.atk + .01) + rel); }
  else env.gain.setTargetAtTime(0, t + Math.max(dur, M.atk + .01), .12);
  let into = env;
  if (M.lpEnv) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .7; const cut = Math.min(16000, M.lp * (.6 + .6 * v) + (p - 60) * 25);
    lp.frequency.setValueAtTime(cut + M.lpEnv * v, t); lp.frequency.setTargetAtTime(cut, t + .005, M.pluck ? .08 : .25); lp.connect(env); into = lp; }
  const dets = M.det > .002 ? [-M.det, M.det] : [0];
  for (const dd of dets) { const o = ctx.createOscillator(); o.setPeriodicWave(wave(ctx, model)); o.frequency.value = f * (1 + dd);
    if (vib && M.vib) vib.connect(o.detune);
    if (dets.length > 1) { const g = ctx.createGain(); g.gain.value = .5; o.connect(g); g.connect(into); } else o.connect(into);
    o.start(t); o.stop(end); }
  if (M.breath) { const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain(); n.buffer = noise(ctx); bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 2; ng.gain.value = M.breath; n.connect(bp); bp.connect(ng); ng.connect(into); n.start(t, (p * .37) % 1.5, Math.min(dur + rel, .5)); }
  env.connect(dest);
}
function drumNote(ctx, dest, p, vel, t) {
  const v = Math.pow(vel / 127, 1.2) * .8, g = ctx.createGain(); g.connect(dest);
  const tone = (f0, f1, d, a = 1) => { const o = ctx.createOscillator(), e = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d * .6); e.gain.setValueAtTime(a * v, t); e.gain.exponentialRampToValueAtTime(.001, t + d); o.connect(e); e.connect(g); o.start(t); o.stop(t + d + .02); };
  const hiss = (type, f, q, d, a = 1) => { const n = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), e = ctx.createGain(); n.buffer = noise(ctx); fl.type = type; fl.frequency.value = f; fl.Q.value = q; e.gain.setValueAtTime(a * v, t); e.gain.exponentialRampToValueAtTime(.001, t + d); n.connect(fl); fl.connect(e); e.connect(g); n.start(t, (p * .113) % 1.5); n.stop(t + d + .02); };
  if (p === 35 || p === 36) { tone(160, 48, .32, 1.1); hiss('lowpass', 2500, .7, .01, .3); }
  else if (p === 38 || p === 40 || p === 37) { tone(220, 180, .12, p === 37 ? .3 : .55); if (p !== 37) hiss('highpass', 1500, .7, .18, .55); else hiss('bandpass', 3500, 3, .03, .4); }
  else if (p === 39) hiss('bandpass', 1200, 1.5, .12, .7);
  else if ([41, 43, 45, 47, 48, 50].includes(p)) { const f = { 41: 80, 43: 95, 45: 115, 47: 135, 48: 160, 50: 190 }[p]; tone(f * 1.5, f, .4, .8); }
  else if (p === 42 || p === 44) hiss('highpass', 8000, .7, p === 44 ? .05 : .06, .32);
  else if (p === 46) hiss('highpass', 7000, .7, .35, .3);
  else if ([49, 57, 52, 55].includes(p)) hiss('highpass', 5000, .5, p === 55 ? .8 : 1.6, .3);
  else if ([51, 59, 53].includes(p)) { hiss('bandpass', 6500, 1.2, .7, .18); tone(p === 53 ? 1200 : 800, p === 53 ? 1180 : 790, .5, .05); }
  else if (p === 54 || p === 69 || p === 70 || p === 82) hiss('highpass', 6000, 1, .12, .25);
  else if (p === 56) tone(560, 540, .2, .25);
  else if (p === 76 || p === 77) tone(p === 76 ? 1900 : 1450, p === 76 ? 1850 : 1400, .06, .5);                       // woodblock (and the metronome)
  else if (p === 75) tone(2500, 2450, .05, .45);                                                                          // claves
  else if (p >= 60 && p <= 64) { const f = { 60: 420, 61: 330, 62: 300, 63: 260, 64: 200 }[p]; tone(f * 1.3, f, p === 62 ? .06 : .22, .55); if (p === 62) hiss('bandpass', 2000, 2, .04, .2); }   // bongos, congas
  else if (p === 65 || p === 66) { tone(p === 65 ? 520 : 400, p === 65 ? 480 : 360, .25, .45); hiss('bandpass', 4000, 1, .08, .25); }   // timbales
  else if (p === 67 || p === 68) tone(p === 67 ? 900 : 700, p === 67 ? 890 : 690, .18, .3);                              // agogo
  else if (p === 80 || p === 81) { tone(4200, 4200, p === 81 ? .9 : .12, .12); tone(6100, 6100, p === 81 ? .7 : .1, .06); }   // triangle
  else if (p === 73 || p === 74) hiss('bandpass', 3000, 2, p === 74 ? .3 : .12, .3);                                      // guiro
  else if (p === 85) tone(2800, 2700, .04, .35);                                                                          // castanets
  else hiss('bandpass', 400 + (p % 12) * 150, 4, .15, .35);
}

// ───────── schedule notes of a song into a destination
// parts: [{notes, model, program, drum, gain, pan, sfBank}], window [from, to) in song seconds, `at` = ctx time of song second 0
export function humanizeSong(parts, amount, seed = 1) {
  const r = rng(seed); for (const pt of parts) for (const n of pt.notes) { if (pt.drum || !amount) { n.hs = n.t0; n.hv = n.v; n.hd = (n.sus ?? n.t1) - n.t0; continue; }
    n.hs = Math.max(0, n.t0 + gauss(r) * .012 * amount); n.hv = clamp(n.v * (1 + gauss(r) * .12 * amount), 1, 127); n.hd = Math.max(.03, ((n.sus ?? n.t1) - n.t0) * (1 + gauss(r) * .06 * amount)); }
}
export function scheduleParts(ctx, dest, parts, from, to, at, sf, rate = 1) {
  for (const pt of parts) {
    if (!pt._nodes || pt._nodes.ctx !== ctx || pt._nodes.dest !== dest) {           // per part: level, pan, one tone filter, one shared vibrato
      const pan = ctx.createStereoPanner(), g = ctx.createGain(); pan.pan.value = pt.pan; g.gain.value = pt.gain; g.connect(pan); pan.connect(dest);
      let input = g, vib = null; const M = MODELS[pt.model];
      if (!pt.drum && !sf && M) {   // tone shaping only for the built-in synth
        if (!M.lpEnv) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = M.lp; lp.Q.value = .5; lp.connect(input); input = lp; }
        if (M.drive) { const ws = shaper(ctx, M.drive * 60), pre = ctx.createGain(); pre.gain.value = 2.2; pre.connect(ws); ws.connect(input); input = pre; }
        if (M.vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.3; lg.gain.value = M.vib * 1731 * .6; l.connect(lg); l.start(); vib = lg; }
      }
      pt._nodes = { ctx, dest, input, vib };
    }
    const { input, vib } = pt._nodes;
    for (const n of pt.notes) { const s = n.hs ?? n.t0; if (s < from || s >= to) continue; const tt = at + s / rate; if (tt < ctx.currentTime - .01) continue;
      const vel = n.hv ?? n.v, dur = (n.hd ?? ((n.sus ?? n.t1) - n.t0)) / rate, when = Math.max(tt, ctx.currentTime);
      if (sf && sf.bank) { if (pt.drum) drumNote(ctx, input, n.p, vel, when); else if (!sampledNote(ctx, input, sf.bank, pt.program, n.p, vel, when, dur, ['strings', 'pad', 'organ', 'brass', 'reed', 'flute', 'voice'].includes(pt.model))) synthNote(ctx, input, pt.model, n.p, vel, when, dur, vib); }
      else if (sf) sf2Note(ctx, input, sf, pt.drum ? 0 : pt.program, pt.drum ? 128 : 0, n.p, vel, when, dur, pt.drum ? 1.4 : 1.1);
      else if (pt.drum) drumNote(ctx, input, n.p, vel, when);
      else synthNote(ctx, input, pt.model, n.p, vel, when, dur, vib); }
  }
}
// o: { mute: [instrument ids heard as silent], click: metronome on every beat }
export function partsFor(board, o = {}) {
  const mute = new Set(o.mute || []), list = board.insts.filter(it => it.kind !== 'tab' && !mute.has(it.id)), n = list.length; let i = 0;
  const parts = list.flatMap(it => it.tracks.map(tr => { const t = tr.track, drum = t.isDrum || it.kind === 'drums';
    const model = modelFor(it.kind, t.program); const gain = (drum ? .9 : model === 'bass' ? 1 : model === 'pad' || model === 'strings' ? .55 : .75) * (t.vol ?? 1);
    return { notes: t.notes, model, program: t.program, drum, gain: gain / Math.sqrt(Math.max(1, n / 3)), pan: drum ? 0 : t.pan != null ? clamp(t.pan * .8, -.8, .8) : clamp(((i++ % 5) - 2) * .22, -.6, .6) }; }));
  if (o.click && board.beats) parts.push({ notes: board.beats().map(([t, down]) => ({ t0: t, t1: t + .05, p: down ? 76 : 77, v: down ? 110 : 80 })), model: 'drums', program: 0, drum: true, gain: .7, pan: 0 });
  return parts;
}
// render [from,to) seconds of a song offline (with a pre-roll so rooms and compressors are warm), returns AudioBuffer of to-from
export async function renderSegment(board, opts, from, to, sr = 48000) {
  const pre = from > 0 ? 6 : 0, len = Math.ceil((to - from + pre) * sr);
  const ctx = new OfflineAudioContext(2, len, sr), chain = buildChain(ctx, opts.preset, 0); chain.output.connect(ctx.destination);
  const parts = opts.parts; scheduleParts(ctx, chain.input, parts, from - pre - 8, to, -(from - pre), opts.sf);
  const buf = await ctx.startRendering();
  if (!pre) return buf;
  const out = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil((to - from) * sr), sampleRate: sr });
  for (let c = 0; c < 2; c++) out.getChannelData(c).set(buf.getChannelData(c).subarray(Math.floor(pre * sr), Math.floor(pre * sr) + out.length));
  return out;
}
// live preview: schedule ahead while playing
export class LivePlayer {
  constructor() { this.ctx = null; this.timer = null; }
  // rate < 1 plays slower for practice (same pitch: the notes are made at their own pitch, only later)
  start(board, opts, songTime, rate = 1, volume = 1) {
    this.stop(); if (this.ctx) { try { this.ctx.close(); } catch {} } const ctx = this.ctx = new AudioContext({ latencyHint: 'playback' }); ctx.resume();
    const chain = buildChain(ctx, opts.preset, ctx.currentTime), vol = this.vol = ctx.createGain(); vol.gain.value = volume; chain.output.connect(vol); vol.connect(ctx.destination); this.chain = chain; this.rate = rate;
    const at = ctx.currentTime + .15 - songTime / rate; this.at = at; let done = songTime;
    const tick = () => { const now = (ctx.currentTime - at) * rate, until = now + .6 * rate; if (until > done) { scheduleParts(ctx, chain.input, opts.parts, done, until, at, opts.sf, rate); done = until; } };
    tick(); this.timer = setInterval(tick, 120);
  }
  setVolume(v) { if (this.vol) this.vol.gain.setTargetAtTime(v, this.ctx.currentTime, .03); }
  time() { return this.ctx ? (this.ctx.currentTime - this.at) * (this.rate || 1) : 0; }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.chain) { try { this.chain.output.disconnect(); } catch {} this.chain = null; } if (this.ctx) { try { this.ctx.close(); } catch {} this.ctx = null; } }
}
