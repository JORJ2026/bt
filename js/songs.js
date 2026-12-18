// Importing: files (or whole folders) → song entries. Files of one song are matched by name: a MIDI, a Guitar Pro
// file and a recording with the same name become one song (MIDI timing, Guitar Pro fingering, the recording's sound).
import { parseMidi } from './parse-midi.js';
import { parseGpBinary } from './parse-gp.js';
import { parseGpif } from './parse-gpif.js';
import { progEntry, buildProg, PROG_COLLECTIONS } from './gen/progressions.js';
import { lessonEntry, buildLesson, LESSON_COLLECTIONS } from './gen/lessons.js';
import { carolEntry, buildCarol, CAROL_COLLECTION } from './gen/carols.js';
export const COLLECTIONS = { christmas: CAROL_COLLECTION, ...PROG_COLLECTIONS, ...LESSON_COLLECTIONS };
// built-in library entries: generated on demand from their number
export function libraryEntries(col) {
  const out = [], isProg = !!PROG_COLLECTIONS[col];
  for (let n = 0; n < COLLECTIONS[col].count; n++) { const d = col === 'christmas' ? carolEntry(n) : isProg ? progEntry(col, n) : lessonEntry(col, n);
    out.push({ stem: `lib:${col}:${n}`, name: d.title, sub: d.sub, files: {}, gen: d, col }); }
  return out;
}

export const NOTATION = /\.(mid|midi|kar|rmi|gp3|gp4|gp5|gp|gpif)$/i, AUDIO = /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i, SF2 = /\.sf2$/i;
export const stemOf = name => name.replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '').toLowerCase().replace(/^[0-9a-f]{8}-/, '').replace(/[^a-z0-9]+/g, ' ').trim();

// files: File[] (with webkitRelativePath when from a folder) → Map stem → {midi, gp, audio}
export function groupFiles(files, into = new Map()) {
  for (const f of files) {
    const n = f.name; let kind = null;
    if (/\.(mid|midi|kar|rmi)$/i.test(n)) kind = 'midi'; else if (/\.(gp3|gp4|gp5|gp|gpif)$/i.test(n)) kind = 'gp'; else if (AUDIO.test(n)) kind = 'audio'; else continue;
    const st = stemOf(n); if (!into.has(st)) into.set(st, { stem: st, name: n.replace(/\.[^.]+$/, ''), files: {} });
    const e = into.get(st); if (!e.files[kind]) e.files[kind] = f;
  }
  return into;
}
export async function readSong(file) {
  const buf = await file.arrayBuffer(), n = file.name;
  if (/\.(mid|midi|kar|rmi)$/i.test(n)) return parseMidi(buf, n);
  if (/\.gpif$/i.test(n)) return parseGpif(buf, n, false);
  if (/\.gp$/i.test(n)) return parseGpif(buf, n, true);
  const head = new Uint8Array(buf, 0, 4);
  if (head[0] === 0x50 && head[1] === 0x4b) return parseGpif(buf, n, true);           // a zip by another name
  if (String.fromCharCode(...head) === 'BCFZ' || String.fromCharCode(...head) === 'BCFS') throw new Error('Guitar Pro 6 (.gpx) files are not supported yet: open it in Guitar Pro and save as .gp5 or .gp');
  return parseGpBinary(buf, n);
}
// MIDI timing + Guitar Pro string/fret: match each track's notes by position (in quarter notes) and pitch
export function mergeTab(mid, gp) {
  let matched = 0, total = 0;
  const used = new Set();
  mid.tracks.forEach((mt, i) => {
    if (mt.isDrum) return;
    let gt = gp.tracks.find((t, j) => !used.has(j) && !t.isDrum && t.name.trim().toLowerCase() === mt.name.trim().toLowerCase());
    if (!gt) gt = gp.tracks.filter((t, j) => !used.has(j) && !t.isDrum)[0];
    if (!gt || !gt.tuning) return; used.add(gp.tracks.indexOf(gt));
    const byP = new Map(); for (const n of gt.notes) if (n.s !== undefined) { if (!byP.has(n.p)) byP.set(n.p, []); byP.get(n.p).push(n); }
    for (const l of byP.values()) l.sort((a, b) => a.q - b.q);
    const taken = new Set();
    for (const n of mt.notes) { total++; const l = byP.get(n.p); if (!l) continue;
      let lo = 0, hi = l.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].q < n.q) lo = m + 1; else hi = m; }
      let best = null; for (let j = Math.max(0, lo - 3); j < Math.min(l.length, lo + 3); j++) { const d = Math.abs(l[j].q - n.q); if (d < .2 && !taken.has(l[j]) && (!best || d < best.d)) best = { d, g: l[j] }; }
      if (best) { taken.add(best.g); n.s = best.g.s; n.f = best.g.f; if (best.g.bend) n.bend = best.g.bend; matched++; } }
    mt.tuning = gt.tuning.slice(); mt.tabMatch = mt.notes.length ? mt.notes.filter(n => n.s !== undefined).length / mt.notes.length : 0;
    // too few matches: this Guitar Pro track is not the same part; let the solver finger it
    if (mt.tabMatch < .6) for (const n of mt.notes) { delete n.s; delete n.f; }
  });
  mid.tabFrom = gp.source; mid.artist = mid.artist || gp.artist; if (gp.title && /^\d+\s/.test(mid.title) === false) mid.title = mid.title || gp.title;
  return { matched, total };
}
// entry → song (parsed and merged)
export async function loadEntry(e, prefer = 'both') {
  if (e.gen) { const song = e.gen.col === 'christmas' ? buildCarol(e.gen) : PROG_COLLECTIONS[e.gen.col] ? buildProg(e.gen) : buildLesson(e.gen); return song; }
  const { midi, gp } = e.files; let song;
  if (midi && gp && prefer === 'both') { song = await readSong(midi); try { const g = await readSong(gp); mergeTab(song, g); song.sourceNote = `MIDI timing + ${g.source.toUpperCase()} fingering`; } catch (err) { song.sourceNote = 'MIDI (Guitar Pro file could not be read: ' + err.message + ')'; } }
  else if (gp && (prefer === 'gp' || !midi)) { song = await readSong(gp); song.sourceNote = song.source.toUpperCase(); }
  else if (midi) { song = await readSong(midi); song.sourceNote = 'MIDI'; }
  else throw new Error('No MIDI or Guitar Pro file');
  song.title = (song.title || e.name).replace(/^\d{2,4}\s+/, m => m);
  return song;
}
