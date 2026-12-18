// App: library of songs, preview with transport, arrangement editor, sound and video settings, MP4 export (one or all).
import { STYLES, styleById } from './styles/library.js';
import { Board, planInstruments, trackId } from './engine.js';
import { KINDS, KIND_LIST, guessKind } from './instruments.js';
import { groupFiles, loadEntry, SF2, COLLECTIONS, libraryEntries } from './songs.js';
import { PRESETS, LivePlayer, partsFor, humanizeSong, loadSf2, SampleBank } from './audio.js';
const bank = new SampleBank();
import { exportMp4, exportSource, canExport, measure } from './export.js';
import { reelSource } from './reel.js';
import { fmtTime } from './theory.js';

const $ = id => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('chalkband:' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('chalkband:' + k, JSON.stringify(v)); } catch {} } };
const S = { entries: new Map(), order: [], cur: null, board: null, style: styleById(store.get('style', 'chalkboard')), playing: false, tv: 0, sf: null, sfName: '', exporting: null };
const opts = Object.assign({ tab: 'lead', exclude: [], res: 'auto', fps: '30', quality: '.07', intro: '2.5', preset: 'real', human: 50, useTab: true }, store.get('opts', {}));
const layouts = store.get('layouts', {}), kindsStore = store.get('kinds', {});
const view = $('view'), vctx = view.getContext('2d', { alpha: false }), over = $('overlay'), octx = over.getContext('2d');
const live = new LivePlayer(); let audioEl = null;
const say = (t, err) => { $('msg').textContent = t; $('msg').style.color = err ? '#ff8c78' : ''; };

// ───────── fonts for the looks
const loadedFonts = new Set(['Gochi Hand', 'Inter', 'Noto Music']);
async function ensureFont(fam) {
  if (!fam || loadedFonts.has(fam)) return; loadedFonts.add(fam);
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, '+')}&display=swap`; document.head.appendChild(l);
  await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 4000); });
  try { await document.fonts.load(`40px "${fam}"`); } catch {}
}

// ───────── style picker (grouped by category)
{ const sel = $('style'), cats = [...new Set(STYLES.map(s => s.cat))];
  sel.innerHTML = cats.map(c => `<optgroup label="${c}">${STYLES.filter(s => s.cat === c).map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</optgroup>`).join('');
  sel.value = S.style.id;
  sel.onchange = async () => { S.style = styleById(sel.value); store.set('style', S.style.id); await ensureFont(S.style.fontFamily); rebuild(); }; }
$('preset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('');
for (const k of ['res', 'fps', 'quality', 'intro', 'preset']) { $(k).value = opts[k]; $(k).onchange = () => { opts[k] = $(k).value; store.set('opts', opts); if (k === 'intro') rebuild(); if (k === 'preset' && S.playing) restartAudio(); }; }
$('human').value = opts.human; $('humv').textContent = opts.human + '%';
$('human').oninput = () => { opts.human = +$('human').value; $('humv').textContent = opts.human + '%'; store.set('opts', opts); };
$('tabMode').value = opts.tab; $('tabMode').onchange = () => { opts.tab = $('tabMode').value; store.set('opts', opts); rebuild(); };
{ const F = [['guitars', 'Guitars'], ['basses', 'Basses'], ['tab', 'Guitar tab'], ['keys', 'Keys & mallets'], ['strings', 'Strings & harp'], ['winds', 'Winds & brass'], ['drums', 'Drums'], ['voices', 'Voices & score']];
  $('families').innerHTML = F.map(([k, t]) => `<label><input type="checkbox" value="${k}"${opts.exclude.includes(k) ? '' : ' checked'}> ${t}</label>`).join('');
  $('families').onchange = () => { opts.exclude = [...$('families').querySelectorAll('input')].filter(i => !i.checked).map(i => i.value); store.set('opts', opts); rebuild(); }; }
$('useTab').checked = opts.useTab; $('useTab').onchange = () => { opts.useTab = $('useTab').checked; store.set('opts', opts); rebuild(); };
if (!canExport()) { $('codecNote').textContent = 'This browser cannot make MP4 files (no WebCodecs). Use a recent Chrome, Edge or Safari.'; $('export').disabled = $('exportAll').disabled = true; }

// ───────── import
async function addFiles(list) {
  const files = [...list];
  for (const f of files.filter(f => SF2.test(f.name))) await useSoundFont(f);
  const before = new Set(S.entries.keys());
  groupFiles(files, S.entries);
  for (const [k, e] of S.entries) if (!before.has(k)) { if (!e.files.midi && !e.files.gp) continue; S.order.push(k); e.status = 'new'; }
  // a recording dropped alone joins the song of the same name
  S.order = [...new Set(S.order)].filter(k => S.entries.get(k).gen || S.entries.get(k).files.midi || S.entries.get(k).files.gp);
  S.order.sort((a, b) => { const A = S.entries.get(a), B = S.entries.get(b); if (!!A.gen !== !!B.gen) return A.gen ? 1 : -1; return A.gen ? 0 : A.name.localeCompare(B.name, undefined, { numeric: true }); });
  refreshFilter(); renderList();
  if (!S.cur && S.order.length) select(S.order[0]);
  else if (S.cur) { const e = S.entries.get(S.cur); if (e.files.audio && !e.audioFile) { e.audioFile = e.files.audio; renderSound(); } }
}
$('files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('folder').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
const drop = $('drop');
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); });
document.addEventListener('drop', async e => {
  const items = [...(e.dataTransfer.items || [])], out = [];
  const walk = async entry => { if (!entry) return; if (entry.isFile) await new Promise(r => entry.file(f => { out.push(f); r(); }, r)); else if (entry.isDirectory) { const rd = entry.createReader(); let batch; do { batch = await new Promise(r => rd.readEntries(r, () => r([]))); for (const x of batch) await walk(x); } while (batch.length); } };
  const ents = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (ents.length) { for (const en of ents) await walk(en); } else out.push(...e.dataTransfer.files);
  addFiles(out);
});
$('clear').onclick = () => { stop(); S.entries.clear(); S.order = []; S.cur = null; S.board = null; renderList(); renderTracks(); drawIdle(); };

let shown = 200;
function visibleKeys() {
  const col = $('colFilter').value, q = $('search').value.trim().toLowerCase();
  return S.order.filter(k => { const e = S.entries.get(k); if (col === 'imported' ? e.gen : col && e.col !== col) return false; return !q || (e.name + ' ' + (e.sub || '')).toLowerCase().includes(q); });
}
function renderList() {
  const vis = visibleKeys();
  $('count').textContent = S.order.length ? `${vis.length === S.order.length ? '' : vis.length + ' of '}${S.order.length} song${S.order.length > 1 ? 's' : ''}` : 'No songs yet'; $('clear').hidden = !S.order.length;
  const ol = $('songs'); ol.replaceChildren(...vis.slice(0, shown).map(k => { const e = S.entries.get(k), li = document.createElement('li');
    li.className = k === S.cur ? 'sel' : ''; li.tabIndex = 0;
    const b = document.createElement('b'); b.textContent = e.song?.title || e.name;
    const sm = document.createElement('small'); const parts = e.gen ? [e.sub] : [e.files.midi ? 'MIDI' : '', e.files.gp ? e.files.gp.name.split('.').pop().toUpperCase() : '', e.files.audio || e.audioFile ? '♪ recording' : ''].filter(Boolean);
    sm.textContent = parts.join(' · ') + (e.song ? ` · ${e.song.tracks.length} tracks · ${fmtTime(e.song.duration)}` : '');
    const st = document.createElement('small'); st.className = e.error ? 'err' : 'st'; st.textContent = e.error || (e.done ? '✓ exported' : e.status === 'exporting' ? 'exporting…' : '');
    li.append(b, sm); if (st.textContent) li.append(st);
    li.onclick = () => select(k); li.onkeydown = ev => { if (ev.key === 'Enter') select(k); };
    return li; }));
  $('more').hidden = vis.length <= shown; $('more').textContent = `Show more (${vis.length - shown} more)`;
}
$('more').onclick = () => { shown += 300; renderList(); };
$('search').oninput = () => { shown = 200; renderList(); };
$('colFilter').onchange = () => { shown = 200; renderList(); };
{ const cp = $('colPick'); cp.innerHTML = Object.entries(COLLECTIONS).map(([k, c]) => `<option value="${k}">${c.name} (${c.count})</option>`).join('');
  $('colAdd').onclick = () => { const col = cp.value; let added = 0; for (const e of libraryEntries(col)) if (!S.entries.has(e.stem)) { S.entries.set(e.stem, e); S.order.push(e.stem); added++; }
    refreshFilter(); $('colFilter').value = col; shown = 200; renderList(); say(added ? `Added ${added} from ${COLLECTIONS[col].name}.` : 'That collection is already in the list.'); if (!S.cur && S.order.length) select(visibleKeys()[0]); }; }
function refreshFilter() { const f = $('colFilter'), cur = f.value, cols = [...new Set(S.order.map(k => S.entries.get(k).col).filter(Boolean))], hasImp = S.order.some(k => !S.entries.get(k).gen);
  f.innerHTML = '<option value="">All songs</option>' + (hasImp ? '<option value="imported">Imported files</option>' : '') + cols.map(c => `<option value="${c}">${COLLECTIONS[c].name}</option>`).join(''); f.value = [...f.options].some(o => o.value === cur) ? cur : ''; }

// ───────── song selection and board
const lineupKey = song => song.tracks.map(t => t.name.trim().toLowerCase()).join('|');
async function ensureSong(e) {
  if (e.song) return e.song;
  e.song = await loadEntry(e); e.error = null;
  if (e.files.audio) e.audioFile = e.files.audio;
  return e.song;
}
async function select(k) {
  stop(); if (audioEl) { audioEl.removeAttribute('src'); audioEl.load(); audioEl.dataset.f = ''; } S.tv = 0; S.cur = k; renderList(); const e = S.entries.get(k);
  busy('Reading ' + e.name + '…');
  try { await ensureSong(e); } catch (err) { e.error = err.message; busy(); say(err.message, true); renderList(); return; }
  busy(); rebuild(); renderList(); renderSound();
  say(`${e.song.sourceNote || ''}${e.song.tabFrom ? '' : ''}`);
}
function overridesFor(song) {
  const o = {}, ks = kindsStore[lineupKey(song)] || {};
  song.tracks.forEach((t, i) => { const id = trackId(t, i); if (ks[id]) o[id] = { ...ks[id] }; });
  return o;
}
function rebuild() {
  const e = S.entries.get(S.cur); if (!e?.song) { drawIdle(); return; }
  const song = e.song, lk = lineupKey(song);
  S.board = new Board(song, S.style, { overrides: overridesFor(song), layout: (layouts[lk] || {})[S.style.area.w + 'x' + S.style.area.h] || layouts[lk]?.any || {}, intro: +opts.intro, useTab: opts.useTab, tab: opts.tab, exclude: opts.exclude });
  S.tv = Math.min(S.tv, S.board.videoDuration);
  renderTracks(); draw();
}
function renderTracks() {
  const ul = $('tracks'), e = S.entries.get(S.cur); if (!e?.song) { ul.replaceChildren(); return; }
  const song = e.song, lk = lineupKey(song), ks = kindsStore[lk] ||= {}, specs = planInstruments(song, overridesFor(song));
  const opt = KIND_LIST.map(k => `<option value="${k}">${KINDS[k].label}</option>`).join('');
  ul.replaceChildren(...song.tracks.map((t, i) => {
    const id = trackId(t, i), li = document.createElement('li'), cb = document.createElement('input'), b = document.createElement('b'), sel = document.createElement('select');
    cb.type = 'checkbox'; cb.checked = !(ks[id]?.hidden); cb.title = 'Show this track'; b.textContent = t.name;
    const merged = !specs.find(s => s.id === id); if (merged) b.textContent += ' (joined with the other hand)';
    sel.innerHTML = opt; sel.value = ks[id]?.kind || guessKind(t); sel.setAttribute('aria-label', 'Instrument for ' + t.name);
    cb.onchange = () => { ks[id] = { ...(ks[id] || {}), hidden: !cb.checked }; store.set('kinds', kindsStore); rebuild(); };
    sel.onchange = () => { ks[id] = { ...(ks[id] || {}), kind: sel.value }; store.set('kinds', kindsStore); rebuild(); };
    li.append(cb, b, sel); return li; }));
}

// ───────── sound selection
async function useSoundFont(f) { busy('Loading SoundFont…'); try { S.sf = await loadSf2(await f.arrayBuffer()); S.sfName = f.name; say('SoundFont loaded: ' + f.name); } catch (err) { say(err.message, true); } busy(); renderSound(); }
$('addSf').onchange = e => { if (e.target.files[0]) useSoundFont(e.target.files[0]); e.target.value = ''; };
$('addAudio').onchange = e => { const f = e.target.files[0], en = S.entries.get(S.cur); if (f && en) { en.audioFile = f; en.audioBuf = null; en.src = 'file'; renderSound(); renderList(); } e.target.value = ''; };
function renderSound() {
  const e = S.entries.get(S.cur), sel = $('audioSrc'), o = [];
  if (e?.audioFile) o.push(['file', '♪ ' + e.audioFile.name]);
  o.push(['sampled', 'Sampled instruments (FluidR3 GM, from the notes)']); o.push(['synth', 'Built-in synth (from the notes, offline)']); if (S.sf) o.push(['sf', 'SoundFont: ' + S.sfName]); o.push(['none', 'Silent']);
  sel.innerHTML = o.map(([v, t]) => `<option value="${v}"></option>`).join(''); [...sel.options].forEach((op, i) => op.textContent = o[i][1]);
  sel.value = e?.src && o.some(x => x[0] === e.src) ? e.src : o[0][0]; if (e) e.src = sel.value;
  $('offset').value = e?.offset || 0; $('offv').textContent = (e?.offset || 0) + ' ms';
}
$('audioSrc').onchange = () => { const e = S.entries.get(S.cur); if (e) e.src = $('audioSrc').value; if (S.playing) restartAudio(); };
$('offset').oninput = () => { const e = S.entries.get(S.cur); if (e) e.offset = +$('offset').value; $('offv').textContent = $('offset').value + ' ms'; };
$('offset').onchange = () => { if (S.playing) restartAudio(); };
async function decodeFile(e) {
  if (e.audioBuf) return e.audioBuf;
  const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 48000, 48000);
  e.audioBuf = await ac.decodeAudioData(await e.audioFile.arrayBuffer()); return e.audioBuf;
}
function synthOpts(board, src = S.src) { const parts = partsFor(board); humanizeSong(parts, opts.human / 100, 7); return { parts, preset: opts.preset, sf: src === 'sf' ? S.sf : src === 'sampled' ? { bank } : null }; }
async function prepareSamples(parts) { const n = await bank.prepare(parts, (d, t) => busy(`Loading sampled instruments… ${d}/${t}`)); busy(); if (!n && parts.some(p => !p.drum)) say('Sampled instruments could not be loaded (offline?) — using the built-in synth.', true); }

// ───────── preview transport
let clock0 = 0, tv0 = 0, raf = 0, audioStarted = false;
function scale() { return view.width / 1920; }
function sizeCanvas() { const r = $('screen').getBoundingClientRect(), w = Math.min(1920, Math.round(r.width * Math.min(2, devicePixelRatio || 1))); const W = Math.max(640, Math.round(w / 2) * 2), H = Math.round(W * 9 / 16 / 2) * 2;
  if (view.width !== W) { view.width = over.width = W; view.height = over.height = H; if (S.board) S.board.baked = null; draw(); drawOverlay(); } }
new ResizeObserver(sizeCanvas).observe($('screen'));
function draw() { if (!S.board) return drawIdle(); try { S.board.render(vctx, S.tv, scale()); } catch (err) { console.error(err); say('Drawing failed: ' + err.message, true); } updateTime(); }
function drawIdle() { const s = S.style, k = scale(); vctx.setTransform(k, 0, 0, k, 0, 0); s.init(); s.background(vctx);
  vctx.fillStyle = `rgba(${s.palette.ink.join(',')},.85)`; vctx.font = `44px ${s.font}`; vctx.textAlign = 'center'; vctx.fillText('Drop a MIDI or Guitar Pro file to start', 960, 520);
  vctx.font = `26px ${s.font}`; vctx.globalAlpha = .6; vctx.fillText('or a whole folder of them, with recordings of the same name', 960, 570); vctx.globalAlpha = 1; vctx.textAlign = 'left'; vctx.setTransform(1, 0, 0, 1, 0, 0); updateTime(); }
function updateTime() { const d = S.board ? S.board.duration : 0, t = S.board ? S.tv - S.board.intro : 0; $('time').textContent = `${fmtTime(t)} / ${fmtTime(d)}`; $('seek').value = S.board ? Math.round(S.tv / S.board.videoDuration * 1000) : 0; }
async function startAudio() {
  const e = S.entries.get(S.cur), b = S.board, st = S.tv - b.intro; audioStarted = true; S.src = e.src;
  if (e.src === 'file') { if (!audioEl) audioEl = new Audio(); if (audioEl.dataset.f !== e.audioFile.name) { if (audioEl.src) URL.revokeObjectURL(audioEl.src); audioEl.src = URL.createObjectURL(e.audioFile); audioEl.dataset.f = e.audioFile.name; }
    audioEl.currentTime = Math.max(0, st + (e.offset || 0) / 1000); try { await audioEl.play(); } catch (err) { say('Press play again to allow sound.', true); } }
  else if (e.src === 'synth' || e.src === 'sf' || e.src === 'sampled') { const so = synthOpts(b); if (e.src === 'sampled') { const was = S.playing; await prepareSamples(so.parts); if (!S.playing || !was) return; tv0 = S.tv; clock0 = performance.now(); } live.start(b, so, Math.max(0, S.tv - b.intro)); }
}
function stopAudio() { audioStarted = false; live.stop(); if (audioEl) { audioEl.pause(); } }
function restartAudio() { stopAudio(); clock0 = performance.now(); tv0 = S.tv; }
function loop() {
  if (!S.playing) return;
  const b = S.board, e = S.entries.get(S.cur);
  let tv = tv0 + (performance.now() - clock0) / 1000;
  if (audioStarted && e.src === 'file' && audioEl && !audioEl.paused) tv = audioEl.currentTime - (e.offset || 0) / 1000 + b.intro;
  else if (audioStarted && (e.src === 'synth' || e.src === 'sf' || e.src === 'sampled') && live.ctx) tv = live.time() + b.intro;
  if (!audioStarted && tv >= b.intro) { S.tv = tv; startAudio(); }
  S.tv = Math.min(tv, b.videoDuration);
  draw();
  if (S.tv >= b.videoDuration) { stop(); return; }
  raf = requestAnimationFrame(loop);
}
function play() { if (!S.board || S.exporting) return; if (S.tv >= S.board.videoDuration - .05) S.tv = 0; S.playing = true; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Pause'); clock0 = performance.now(); tv0 = S.tv; audioStarted = false; if (S.tv > S.board.intro) startAudio(); loop(); }
function stop() { S.playing = false; cancelAnimationFrame(raf); stopAudio(); $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play'); }
$('play').onclick = () => S.playing ? stop() : play();
document.addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); S.playing ? stop() : play(); } });
$('seek').oninput = () => { if (!S.board) return; const was = S.playing; stop(); S.tv = $('seek').value / 1000 * S.board.videoDuration; draw(); if (was) play(); };

// ───────── arrangement editor
let drag = null;
$('edit').onchange = () => { const on = $('edit').checked; $('screen').classList.toggle('editing', on); document.body.classList.toggle('editing-on', on); drawOverlay(); };
function toBoard(ev) { const r = over.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * 1920, (ev.clientY - r.top) / r.height * 1080]; }
function drawOverlay() {
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, over.width, over.height);
  if (!$('edit').checked || !S.board) return; const k = scale(); octx.setTransform(k, 0, 0, k, 0, 0);
  for (const it of S.board.insts) { const r = S.board.rects[it.id]; octx.strokeStyle = drag?.id === it.id ? '#ff8f42' : 'rgba(255,220,130,.9)'; octx.lineWidth = 2; octx.setLineDash([10, 6]); octx.strokeRect(r.x, r.y, r.w, r.h); octx.setLineDash([]);
    octx.fillStyle = '#ff8f42'; octx.fillRect(r.x + r.w - 16, r.y + r.h - 16, 16, 16); octx.fillRect(r.x, r.y, 16, 16); }
}
over.addEventListener('pointerdown', ev => { if (!$('edit').checked || !S.board) return; const [x, y] = toBoard(ev);
  const hitIt = [...S.board.insts].reverse().find(it => { const r = S.board.rects[it.id]; return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }); if (!hitIt) return;
  const r = { ...S.board.rects[hitIt.id] }; drag = { id: hitIt.id, x, y, r, mode: x > r.x + r.w - 24 && y > r.y + r.h - 24 ? 'size' : 'move' }; over.setPointerCapture(ev.pointerId); });
over.addEventListener('pointermove', ev => { if (!drag) { if ($('edit').checked && S.board) { const [x, y] = toBoard(ev); const it = S.board.insts.find(i => { const r = S.board.rects[i.id]; return x > r.x + r.w - 24 && x <= r.x + r.w && y > r.y + r.h - 24 && y <= r.y + r.h; }); over.style.cursor = it ? 'nwse-resize' : 'move'; } return; }
  const [x, y] = toBoard(ev), dx = x - drag.x, dy = y - drag.y, r = drag.r, snap = v => Math.round(v / 8) * 8;
  const nr = drag.mode === 'move' ? { x: snap(r.x + dx), y: snap(r.y + dy), w: r.w, h: r.h } : { x: r.x, y: r.y, w: Math.max(120, snap(r.w + dx)), h: Math.max(60, snap(r.h + dy)) };
  const custom = { ...S.board.rects, [drag.id]: nr }; S.board.relayout(custom); draw(); drawOverlay(); });
over.addEventListener('pointerup', () => { if (!drag) return; drag = null; saveLayout(); drawOverlay(); });
function saveLayout() { const e = S.entries.get(S.cur); if (!e?.song) return; const lk = lineupKey(e.song); layouts[lk] = { any: { ...S.board.rects } }; store.set('layouts', layouts); }
$('resetLayout').onclick = () => { const e = S.entries.get(S.cur); if (!e?.song) return; delete layouts[lineupKey(e.song)]; store.set('layouts', layouts); rebuild(); drawOverlay(); };

// ───────── busy / progress
function busy(t) { $('busy').hidden = !t; if (t) $('busy').firstElementChild.textContent = t; }
function progress(show, frac = 0, text = '') { $('prog').hidden = !show; $('prog').querySelector('i').style.width = (frac * 100).toFixed(1) + '%'; $('prog').querySelector('span').textContent = text; }

// ───────── export
const safeName = s => s.replace(/[\\/:*?"<>|#&']+/g, ' ').replace(/\s+/g, ' ').trim() || 'video';
async function saveBlob(blob, name) {
  try { const dl = await window.claude?.use?.('downloads'); if (dl) { await dl.save({ filename: name, data: blob }); return; } } catch (err) { if (err?.code === 'declined') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function exportEntry(k, dir) {
  const e = S.entries.get(k); await ensureSong(e);
  const lk = lineupKey(e.song), board = new Board(e.song, S.style, { overrides: overridesFor(e.song), layout: layouts[lk]?.any || {}, intro: +opts.intro, useTab: opts.useTab, tab: opts.tab, exclude: opts.exclude });
  await ensureFont(S.style.fontFamily);
  let src = e.src || (e.audioFile ? 'file' : 'sampled'); if (src === 'file' && !e.audioFile) src = 'sampled';
  S.src = src;
  let audio = null; if (src === 'file') audio = { kind: 'file', buffer: await decodeFile(e), offset: (e.offset || 0) / 1000 }; else if (src !== 'none') { const so = synthOpts(board, src); if (src === 'sampled') await prepareSamples(so.parts); audio = { kind: 'synth', opts: so }; }
  const name = safeName(e.song.title || e.name) + '.mp4';
  let width = +opts.res, fps = +opts.fps;
  if (opts.res === 'auto') { const pl = await planSize(board, audio); width = pl.width; fps = pl.fps; }
  let writable = null;
  if (dir) { const fh = await dir.getFileHandle(name, { create: true }); writable = await fh.createWritable(); }
  else if (board.videoDuration > 900 && window.showSaveFilePicker && !window.claude) { try { const fh = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); writable = await fh.createWritable(); } catch (err) { if (err.name === 'AbortError') throw err; } }
  const ctrl = new AbortController(); S.exporting = ctrl; e.status = 'exporting'; renderList();
  const blob = await exportMp4(board, { width, fps, bitrate: Math.round(width * width * 9 / 16 * fps * +opts.quality), audio, writable, signal: ctrl.signal,
    onProgress: (f, sec) => { const eta = f > .02 ? sec / f * (1 - f) : 0; progress(true, f, `${e.song.title || e.name}: ${(f * 100).toFixed(0)}%${eta ? ' · about ' + fmtTime(eta) + ' left' : ''}`); } });
  if (blob) await saveBlob(blob, name);
  e.done = true; e.status = ''; renderList();
}
// pick the largest size / frame rate whose estimated export time fits in five minutes on this computer
const BUDGET = 300;
async function planSize(board, audio) {
  const tries = [[1920, +opts.fps], [1600, +opts.fps], [1280, +opts.fps], [1280, 24], [960, 24], [854, 24], [640, 24]];
  const m = await measure(board, audio, 1920), d = board.videoDuration;
  for (const [w, f] of tries) { const ms = m.frameMs * Math.pow(w / 1920, 1.6) + 1.5, est = d * f * ms / 1000 + d * m.audioRatio; if (est <= BUDGET * .85) { say(`Exporting at ${Math.round(w * 9 / 16)}p ${f} fps (about ${fmtTime(est)} on this computer).`); return { width: w, fps: f }; } }
  say('This one is long for a 5-minute export; using the smallest size.'); return { width: 640, fps: 24 };
}
async function runExport(keys) {
  if (S.exporting || !keys.length) return; stop();
  let dir = null;
  if (keys.length > 1 && window.showDirectoryPicker && !window.claude) { try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch (err) { if (err.name === 'AbortError') return; } }
  $('export').disabled = $('exportAll').disabled = true;
  let ok = 0;
  try { for (const k of keys) { try { await exportEntry(k, dir); ok++; } catch (err) { if (err.name === 'AbortError') throw err; const e = S.entries.get(k); e.error = 'Export failed: ' + err.message; e.status = ''; renderList(); console.error(err); } }
    say(ok === keys.length ? `Done: ${ok} video${ok > 1 ? 's' : ''}${dir ? ' saved in ' + dir.name : ''}.` : `${ok} of ${keys.length} exported; see the list for errors.`, ok !== keys.length); }
  catch (err) { say('Export cancelled.'); }
  finally { S.exporting = null; progress(false); $('export').disabled = $('exportAll').disabled = !canExport(); for (const k of keys) { const e = S.entries.get(k); if (e.status === 'exporting') e.status = ''; } renderList(); }
}
$('export').onclick = () => S.cur && runExport([S.cur]);
$('exportAll').onclick = () => runExport(visibleKeys());
$('exportReel').onclick = async () => {
  if (S.exporting) return; const cur = S.entries.get(S.cur); if (!cur) return say('Pick a song first.', true);
  const keys = S.order.filter(k => cur.gen ? S.entries.get(k).col === cur.col : !S.entries.get(k).gen), entries = keys.map(k => S.entries.get(k));
  const name = cur.gen ? COLLECTIONS[cur.col].name : 'Imported songs'; stop();
  const ctrl = new AbortController(); S.exporting = ctrl; $('export').disabled = $('exportAll').disabled = $('exportReel').disabled = true;
  try {
    busy('Preparing the reel…');
    const src = await reelSource(entries, S.style, { name, boardOpts: { tab: opts.tab, exclude: opts.exclude }, loadSong: async e => { await ensureSong(e); return e.song; }, preset: opts.preset, human: opts.human / 100, sf: { bank }, prepare: parts => bank.prepare(parts), layoutFor: song => layouts[lineupKey(song)]?.any });
    busy();
    const width = opts.res === 'auto' ? 1280 : +opts.res, fps = opts.res === 'auto' ? 30 : +opts.fps;
    const blob = await exportSource(src, { width, fps, hasAudio: true, bitrate: Math.round(width * width * 9 / 16 * fps * +opts.quality), signal: ctrl.signal,
      onProgress: (f, sec) => { const eta = f > .02 ? sec / f * (1 - f) : 0; progress(true, f, `${name} reel: ${(f * 100).toFixed(0)}%${eta ? ' · about ' + fmtTime(eta) + ' left' : ''}`); } });
    await saveBlob(blob, safeName(name + ' - reel') + '.mp4'); say('Reel exported.');
  } catch (err) { busy(); say(err.name === 'AbortError' ? 'Export cancelled.' : 'Reel failed: ' + err.message, err.name !== 'AbortError'); console.error(err); }
  finally { S.exporting = null; progress(false); $('export').disabled = $('exportAll').disabled = $('exportReel').disabled = !canExport(); }
};
$('cancel').onclick = () => S.exporting?.abort();

document.fonts.addEventListener?.('loadingdone', () => { if (S.board) { S.board.baked = null; draw(); } });
// ───────── start
(async () => { await ensureFont(S.style.fontFamily); await document.fonts.ready; sizeCanvas(); drawIdle(); renderSound(); })();
// ───────── reset everything: settings, layouts, look, imported songs
$('resetAll').onclick = () => {
  if (!confirm('Reset everything? This removes imported songs and recordings from the list and restores all settings, layouts and the look to their defaults.')) return;
  try { stop(); } catch {}
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('chalkband:')) localStorage.removeItem(k); } catch {}
  location.reload();
};
window.__app = { S, addFiles, select, exportEntry, runExport, opts, visibleKeys, renderList };
