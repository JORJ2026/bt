// Guitar Pro 7/8 (.gp: a zip holding Content/score.gpif) and plain .gpif XML → the song model.
import { finishGp } from './parse-gp.js';
import { keyFromSig } from './parse-midi.js';

// minimal zip reader: central directory + DecompressionStream('deflate-raw')
export async function unzipEntry(buf, wanted) {
  const u = new Uint8Array(buf), d = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let e = u.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a zip archive');
  const n = d.getUint16(e + 10, true); let p = d.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), lo = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    if (wanted.test(name)) {
      const ln = d.getUint16(lo + 26, true), lx = d.getUint16(lo + 28, true), start = lo + 30 + ln + lx, data = u.subarray(start, start + csize);
      if (method === 0) return data;
      if (method !== 8) throw new Error('Unsupported zip compression');
      const ds = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(ds).arrayBuffer());
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error('No score inside this .gp file');
}

// every file in a zip archive: [{ name, bytes }] (folders and macOS metadata skipped)
export async function unzipAll(buf, keep = () => true) {
  const u = new Uint8Array(buf), d = new DataView(u.buffer, u.byteOffset, u.byteLength), out = [];
  let e = u.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Not a zip archive');
  const n = d.getUint16(e + 10, true); let p = d.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    const method = d.getUint16(p + 10, true), csize = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), lo = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (name.endsWith('/') || /(^|\/)(__MACOSX|\.)/.test(name) || !keep(name)) continue;
    const ln = d.getUint16(lo + 26, true), lx = d.getUint16(lo + 28, true), start = lo + 30 + ln + lx, data = u.subarray(start, start + csize);
    if (method === 0) out.push({ name, bytes: data.slice() });
    else if (method === 8) out.push({ name, bytes: new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) });
  }
  return out;
}

const NV = { Whole: 4, Half: 2, Quarter: 1, Eighth: .5, '16th': .25, '32nd': .125, '64th': .0625, '128th': .03125, '256th': .015625 };
const DYN = { PPP: 15, PP: 31, P: 47, MP: 63, MF: 79, F: 95, FF: 111, FFF: 127 };
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export async function parseGpif(buf, fileName = '', isZip = true) {
  const bytes = isZip ? await unzipEntry(buf, /score\.gpif$/i) : new Uint8Array(buf);
  const xml = new TextDecoder('utf-8').decode(bytes);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('Could not read the score XML');
  const root = doc.documentElement;
  const kid = (el, tag) => { if (!el) return null; for (const c of el.children) if (c.tagName === tag) return c; return null; };
  const kids = (el, tag) => el ? [...el.children].filter(c => c.tagName === tag) : [];
  const txt = (el, tag) => (kid(el, tag)?.textContent ?? '').trim();
  const ints = s => s.trim() ? s.trim().split(/\s+/).map(Number) : [];
  const score = kid(root, 'Score');
  const info = { title: txt(score, 'Title'), artist: txt(score, 'Artist') };
  const byId = tag => { const m = new Map(); for (const el of kids(kid(root, tag), tag.slice(0, -1))) m.set(el.getAttribute('id'), el); return m; };
  const bars = byId('Bars'), voices = byId('Voices'), beats = byId('Beats'), notes = byId('Notes'), rhythms = byId('Rhythms');
  const rq = new Map();
  for (const [id, r] of rhythms) {
    let q = NV[txt(r, 'NoteValue')] ?? 1;
    const dots = +(kid(r, 'AugmentationDot')?.getAttribute('count') || 0); let add = q; for (let i = 0; i < dots; i++) { add /= 2; q += add; }
    for (const tt of ['PrimaryTuplet', 'SecondaryTuplet']) { const t = kid(r, tt); if (t) q *= +t.getAttribute('den') / +t.getAttribute('num'); }
    rq.set(id, q);
  }
  // tracks
  const trackEls = kids(kid(root, 'Tracks'), 'Track');
  const tracks = trackEls.map((t, i) => {
    const props = new Map(); for (const p of t.getElementsByTagName('Property')) if (!props.has(p.getAttribute('name'))) props.set(p.getAttribute('name'), p);
    const tun = props.get('Tuning') ? ints(kid(props.get('Tuning'), 'Pitches')?.textContent || '') : [];
    const capo = +(props.get('CapoFret')?.textContent || 0) || 0;
    const prog = +(t.getElementsByTagName('Program')[0]?.textContent ?? 0) || 0;
    const ch = +(kid(kid(t, 'MidiConnection'), 'PrimaryChannel')?.textContent ?? kid(kid(t, 'GeneralMidi'), 'PrimaryChannel')?.textContent ?? i);
    const itype = txt(kid(t, 'InstrumentSet'), 'Type') || '';
    const isDrum = ch === 9 || /drum|percussion/i.test(itype);
    const arts = [...(kid(kid(t, 'InstrumentSet'), 'Elements')?.getElementsByTagName('Articulation') || [])].map(a => +(txt(a, 'OutputMidiNumber') || 0));
    // GPIF lists strings low → high; the song model counts from the highest string
    const tuning = tun.length && !isDrum ? tun.slice().reverse().map(v => v + capo) : null;
    return { name: txt(t, "Name") || `Track ${i + 1}`, channel: ch, program: isDrum ? 0 : prog, isDrum, tuning, frets: 24, gpType: itype, arts, notes: [], _bars: [] };
  });
  const mbs = kids(kid(root, 'MasterBars'), 'MasterBar');
  const heads = [], tempoEv = [];
  mbs.forEach((mb, bi) => {
    const [num, den] = (txt(mb, 'Time') || '4/4').split('/').map(Number);
    const rep = kid(mb, 'Repeat'), alt = ints(txt(mb, 'AlternateEndings'));
    heads.push({ num, den, open: rep?.getAttribute('start') === 'true', close: rep?.getAttribute('end') === 'true' ? Math.max(1, +rep.getAttribute('count') - 1) : 0, alt: alt.reduce((a, n) => a | (1 << (n - 1)), 0) });
    const barIds = ints(txt(mb, 'Bars'));
    tracks.forEach((tr, ti) => {
      const bar = bars.get(String(barIds[ti])), vs = [];
      if (bar) for (const vid of ints(txt(bar, 'Voices'))) {
        if (vid < 0) continue;
        const v = voices.get(String(vid)), list = []; let q = 0;
        for (const bid of ints(txt(v, 'Beats'))) {
          const b = beats.get(String(bid)); if (!b) continue;
          const isGrace = !!kid(b, 'GraceNotes'), dq = rq.get(kid(b, 'Rhythm')?.getAttribute('ref')) ?? 1;
          const vel = DYN[txt(b, 'Dynamic')] ?? 95, ns = [];
          for (const nid of ints(txt(b, 'Notes'))) {
            const n = notes.get(String(nid)); if (!n) continue;
            const np = new Map(); for (const p of kids(kid(n, 'Properties'), 'Property')) np.set(p.getAttribute('name'), p);
            const tie = kid(n, 'Tie'), out = { vel, type: tie?.getAttribute('destination') === 'true' ? 2 : 1 };
            const midi = np.get('Midi') ? +np.get('Midi').textContent : null;
            const str = np.get('String') ? +np.get('String').textContent : null, fret = np.get('Fret') ? +np.get('Fret').textContent : null;
            if (tr.isDrum) {
              out.p = midi ?? tr.arts[+(txt(n, 'InstrumentArticulation') || 0)] ?? 38;
            } else {
              if (str !== null && tr.tuning) { out.s = tr.tuning.length - 1 - str; out.fret = fret ?? 0; }
              if (midi !== null) out.p = midi;
              else if (str !== null && tr.tuning) out.p = tr.tuning[out.s] + (fret ?? 0);
              else { const cp = np.get('ConcertPitch'); if (cp) { const st = cp.getElementsByTagName('Step')[0]?.textContent || 'C', ac = cp.getElementsByTagName('Accidental')[0]?.textContent || '', oc = +(cp.getElementsByTagName('Octave')[0]?.textContent || 4);
                out.p = (oc + 1) * 12 + STEP[st] + (ac.match(/#/g) || []).length - (ac.match(/b/g) || []).length; } }
              if (np.get('Muted')) out.type = 3;
              if (np.get('Bended')) {
                const g = k => +(np.get(k)?.textContent || 0);
                out.bend = [[g('BendOriginOffset') / 100, g('BendOriginValue') / 50], [g('BendMiddleOffset1') / 100, g('BendMiddleValue') / 50], [(g('BendDestinationOffset') || 100) / 100, g('BendDestinationValue') / 50]];
              }
              if (np.get('Slide')) out.slide = 1;
            }
            if (out.p === undefined || out.p === null || isNaN(out.p)) continue;
            if (out.s === undefined) delete out.s;
            ns.push(out);
          }
          if (isGrace) { for (const x of ns) list.push({ q: Math.max(0, q - .125), dq: .125, notes: [x], stroke: 0 }); continue; }
          list.push({ q, dq, notes: ns, stroke: 0 }); q += dq;
        }
        vs.push(list);
      }
      tr._bars.push(vs);
    });
  });
  // tempo automations
  for (const a of root.getElementsByTagName('Automation')) {
    if (txt(a, 'Type') !== 'Tempo' || a.parentElement?.parentElement?.tagName !== 'MasterTrack') continue;
    const [bpm, unit] = txt(a, 'Value').split(/\s+/).map(Number);
    const f = { 1: .5, 2: 1, 3: 1.5, 4: 2, 5: 3 }[unit] ?? 1;
    tempoEv.push({ bar: +txt(a, 'Bar'), pos: +txt(a, 'Position') || 0, bpm: bpm * f });
  }
  const order = []; {
    let start = 0, b = 0, guard = 0; const played = new Map();
    while (b < heads.length && guard++ < 200000) {
      const h = heads[b]; if (h.open) start = b;
      const pass = (played.get(start) || 0) + 1;
      if (h.alt && !(h.alt & (1 << (pass - 1)))) { b++; continue; }
      order.push(b);
      if (h.close > 0) { if (pass <= h.close) { played.set(start, pass); b = start; continue; } played.set(start, 0); }
      b++;
    }
  }
  const barStartQ = []; let acc = 0; for (const b of order) { barStartQ.push(acc); acc += heads[b].num * 4 / heads[b].den; }
  const tq = [{ q: 0, bpm: tempoEv.find(e => e.bar === 0)?.bpm ?? 120 }];
  order.forEach((b, i) => { for (const e of tempoEv) if (e.bar === b) tq.push({ q: barStartQ[i] + e.pos * heads[b].num * 4 / heads[b].den, bpm: e.bpm }); });
  // the binary reader's string index counts from the highest string: convert our notes' fret info
  for (const tr of tracks) for (const vs of tr._bars) for (const list of vs) for (const bt of list) for (const n of bt.notes) if (n.s === undefined && !tr.isDrum && tr.tuning) {
    // no string info: leave for the fret solver
  }
  const song = finishGp({ info, fileName, tracks, order, heads, barStartQ, tempoMap: tq, source: 'gp7' });
  const k0 = mbs[0] && kid(mbs[0], 'Key'); if (k0) song.keySig = keyFromSig(+txt(k0, 'AccidentalCount') || 0, /minor/i.test(txt(k0, 'Mode')));
  return song;
}
