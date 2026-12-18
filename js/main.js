// App: library of songs, preview with transport, board and arrangement editor, sound and video settings, MP4 export.
import { STYLES, styleById } from './styles/library.js';
import { Board, planInstruments, trackId } from './engine.js';
import { KINDS, KIND_LIST, guessKind } from './instruments.js';
import { groupFiles, loadEntry, SF2, COLLECTIONS, libraryEntries } from './songs.js';
import { PRESETS, LivePlayer, partsFor, humanizeSong, loadSf2, SampleBank } from './audio.js';
import { exportMp4, exportSource, boardSource, canExport, measure } from './export.js';
import { reelSource } from './reel.js';
import { fmtTime } from './theory.js';
import { unzipAll } from './parse-gpif.js';
import { songToMidi } from './midi-write.js';
const bank = new SampleBank();

const $ = id => document.getElementById(id);
const store = { get(k, d) { try { const v = localStorage.getItem('chalkband:' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('chalkband:' + k, JSON.stringify(v)); } catch {} } };
const S = { entries: new Map(), order: [], cur: null, board: null, style: styleById(store.get('style', 'chalkboard')), playing: false, tv: 0, sf: null, sfName: '', exporting: null };
const opts = Object.assign({ tab: 'lead', exclude: [], res: 'auto', fps: '30', quality: '.07', intro: '2.5', preset: 'real', human: 50, useTab: true, volume: 90, speed: '1', after: 'stop', click: false, clip: 'all', skipDone: true, outro: '2', view: {} }, store.get('opts', {}));
const saveOpts = () => store.set('opts', opts);
const layouts = store.get('layouts', {}), kindsStore = store.get('kinds', {}), favs = new Set(store.get('favs', [])), titles = store.get('titles', {});
const view = $('view'), vctx = view.getContext('2d', { alpha: false }), over = $('overlay'), octx = over.getContext('2d');
const live = new LivePlayer(); let audioEl = null, muted = false;
let msgTimer = 0;
const say = (t, err) => { clearTimeout(msgTimer); $('msg').textContent = t || ''; $('msg').style.color = err ? '#ff8c78' : ''; if (t && !err) msgTimer = setTimeout(() => { if ($('msg').textContent === t) $('msg').textContent = ''; }, 12000); };
window.addEventListener('error', e => say('Something went wrong: ' + (e.message || e.error), true));
window.addEventListener('unhandledrejection', e => { if (e.reason?.name !== 'AbortError') say('Something went wrong: ' + (e.reason?.message || e.reason), true); });

// ───────── fonts for the looks
const loadedFonts = new Set(['Gochi Hand', 'Patrick Hand', 'Inter', 'Noto Music']);
async function ensureFont(fam) {
  if (!fam || loadedFonts.has(fam)) return; loadedFonts.add(fam);
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, '+')}&display=swap`; document.head.appendChild(l);
  await new Promise(r => { l.onload = r; l.onerror = r; setTimeout(r, 4000); });
  try { await document.fonts.load(`40px "${fam}"`); } catch {}
}

// ───────── looks: picker grouped by category, previous / next / random
{ const sel = $('style'), cats = [...new Set(STYLES.map(s => s.cat))];
  sel.innerHTML = cats.map(c => `<optgroup label="${c}">${STYLES.filter(s => s.cat === c).map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</optgroup>`).join('');
  sel.value = S.style.id; sel.onchange = () => setLook(sel.value); }
async function setLook(id) { S.style = styleById(id); $('style').value = S.style.id; store.set('style', S.style.id); await ensureFont(S.style.fontFamily); rebuild(); renderColors(); }
const stepLook = d => { const i = STYLES.findIndex(s => s.id === S.style.id); setLook(STYLES[(i + d + STYLES.length) % STYLES.length].id); };
$('lookPrev').onclick = () => stepLook(-1); $('lookNext').onclick = () => stepLook(1);
$('lookRand').onclick = () => setLook(STYLES[Math.floor(Math.random() * STYLES.length)].id);

// ───────── simple settings
$('preset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('');
for (const k of ['res', 'fps', 'quality', 'intro', 'preset', 'clip', 'outro', 'after']) { $(k).value = opts[k]; $(k).onchange = () => { opts[k] = $(k).value; saveOpts(); if (k === 'intro' || k === 'outro') rebuild(); if (k === 'preset' && S.playing) restartAudio(); }; }
$('human').value = opts.human; $('humv').textContent = opts.human + '%';
$('human').oninput = () => { opts.human = +$('human').value; $('humv').textContent = opts.human + '%'; saveOpts(); };
$('tabMode').value = opts.tab; $('tabMode').onchange = () => { opts.tab = $('tabMode').value; saveOpts(); rebuild(); };
$('skipDone').checked = opts.skipDone; $('skipDone').onchange = () => { opts.skipDone = $('skipDone').checked; saveOpts(); };
{ const F = [['guitars', 'Guitars'], ['basses', 'Basses'], ['tab', 'Guitar tab'], ['keys', 'Keys & mallets'], ['strings', 'Strings & harp'], ['winds', 'Winds & brass'], ['drums', 'Drums'], ['voices', 'Voices & score']];
  $('families').innerHTML = F.map(([k, t]) => `<label><input type="checkbox" value="${k}"${opts.exclude.includes(k) ? '' : ' checked'}> ${t}</label>`).join('');
  $('families').onchange = () => { opts.exclude = [...$('families').querySelectorAll('input')].filter(i => !i.checked).map(i => i.value); saveOpts(); rebuild(); }; }
$('useTab').checked = opts.useTab; $('useTab').onchange = () => { opts.useTab = $('useTab').checked; saveOpts(); rebuild(); };
if (!canExport()) { $('codecNote').textContent = 'This browser cannot make MP4 files (no WebCodecs). Use a recent Chrome, Edge or Safari.'; $('export').disabled = $('exportAll').disabled = $('exportReel').disabled = true; }
// side panels remember whether they are open
for (const d of document.querySelectorAll('details[data-k]')) { const open = store.get('panel:' + d.dataset.k, true); d.open = open; d.ontoggle = () => store.set('panel:' + d.dataset.k, d.open); }

// ───────── Board panel: what the board shows, sizes, colours, title
const VIEW = [['title', 'Title'], ['meta', 'Details line'], ['chords', 'Chord names'], ['clock', 'Clock'], ['counter', 'Bar & beat'], ['section', 'Section names'], ['progress', 'Progress line'],
  ['names', 'Instrument names'], ['details', 'Instrument details'], ['tags', 'Note names'], ['turn', '“Your turn”'], ['lyrics', 'Lyrics (karaoke)']];
const V = opts.view;
$('viewChecks').innerHTML = VIEW.map(([k, t]) => `<label><input type="checkbox" value="${k}"${V[k] === false ? '' : ' checked'}> ${t}</label>`).join('');
$('viewChecks').onchange = e => { V[e.target.value] = e.target.checked; saveOpts(); rebuild(); };
const pct = (id, out, key) => { $(id).value = Math.round((V[key] || 1) * 100); $(out).textContent = $(id).value + '%'; $(id).oninput = () => { $(out).textContent = $(id).value + '%'; }; $(id).onchange = () => { V[key] = $(id).value / 100; saveOpts(); rebuild(); }; };
pct('textScale', 'tsv', 'textScale'); pct('lineScale', 'lsv', 'lineScale');
$('chordCount').value = V.chordCount || 5; $('chordCount').onchange = () => { V.chordCount = +$('chordCount').value; saveOpts(); draw(); };
const toHex = c => '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
function renderColors() { $('cInk').value = V.ink || toHex(S.style.palette.ink); $('cAccent').value = V.accent || toHex(S.style.palette.accent); $('cSecond').value = V.second || toHex(S.style.palette.second || S.style.palette.accent); }
for (const [id, k] of [['cInk', 'ink'], ['cAccent', 'accent'], ['cSecond', 'second']]) $(id).onchange = () => { V[k] = $(id).value; saveOpts(); rebuild(); };
$('cReset').onclick = () => { delete V.ink; delete V.accent; delete V.second; saveOpts(); renderColors(); rebuild(); };
const titleKey = () => S.cur;
function renderTitleFields() { const t = titles[titleKey()] || {}; $('cTitle').value = t.t || ''; $('cSub').value = t.s || ''; }
for (const [id, k] of [['cTitle', 't'], ['cSub', 's']]) $(id).onchange = () => { if (!S.cur) return; const t = titles[titleKey()] ||= {}; t[k] = $(id).value.trim(); if (!t.t && !t.s) delete titles[titleKey()]; store.set('titles', titles); rebuild(); };
const boardOpts = (song, key = S.cur) => ({ overrides: overridesFor(song), intro: +opts.intro, outro: +opts.outro, useTab: opts.useTab, tab: opts.tab, exclude: opts.exclude,
  view: { ...V, customTitle: titles[key]?.t || '', customSub: titles[key]?.s || '' } });

// ───────── import: files, folders and zip archives
const SKIP = /(^|[\\/])(\.|__MACOSX)|desktop\.ini$|thumbs\.db$/i;
async function addFiles(list) {
  let files = [...list].filter(f => !SKIP.test(f.webkitRelativePath || f.name)), zips = 0;
  for (const z of files.filter(f => /\.zip$/i.test(f.name))) { busy('Opening ' + z.name + '…'); try { const inner = await unzipAll(await z.arrayBuffer(), n => /\.(mid|midi|kar|rmi|gp3|gp4|gp5|gp|gpif|mp3|wav|ogg|m4a|flac|sf2)$/i.test(n)); files.push(...inner.map(x => new File([x.bytes], x.name.split('/').pop()))); zips++; } catch (err) { say(z.name + ': ' + err.message, true); } }
  busy(); files = files.filter(f => !/\.zip$/i.test(f.name));
  for (const f of files.filter(f => SF2.test(f.name))) await useSoundFont(f);
  const before = new Set(S.entries.keys());
  groupFiles(files, S.entries);
  let songs = 0, recs = 0;
  for (const [k, e] of S.entries) if (!before.has(k)) { if (!e.files.midi && !e.files.gp) continue; S.order.push(k); e.status = 'new'; songs++; }
  for (const f of files) if (/\.(mp3|wav|ogg|m4a|flac|aac)$/i.test(f.name)) recs++;
  const skipped = [...list].length - files.length + zips - [...list].filter(f => /\.zip$/i.test(f.name)).length;
  S.order = [...new Set(S.order)].filter(k => S.entries.get(k).gen || S.entries.get(k).files.midi || S.entries.get(k).files.gp);
  S.order.sort((a, b) => { const A = S.entries.get(a), B = S.entries.get(b); if (!!A.gen !== !!B.gen) return A.gen ? 1 : -1; return A.gen ? 0 : A.name.localeCompare(B.name, undefined, { numeric: true }); });
  refreshFilter(); renderList();
  if (!S.cur && S.order.length) await select(S.order[0]);
  else if (S.cur) { const e = S.entries.get(S.cur); if (e.files.audio && !e.audioFile) { e.audioFile = e.files.audio; renderSound(); } }
  if (songs || recs) say(`Added ${songs} song${songs === 1 ? '' : 's'}${recs ? `, ${recs} recording${recs === 1 ? '' : 's'}` : ''}${zips ? ` from ${zips} zip${zips > 1 ? 's' : ''}` : ''}${skipped > 0 ? ` · ${skipped} other file${skipped > 1 ? 's' : ''} skipped` : ''}.`);
  else if (files.length) say('No MIDI, Guitar Pro or recordings found in what was dropped.', true);
}
$('files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('folder').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
const drop = $('drop');
for (const ev of ['dragenter', 'dragover']) document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); document.body.classList.add('dragging'); });
for (const ev of ['dragleave', 'drop']) document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); document.body.classList.remove('dragging'); });
document.addEventListener('drop', async e => {
  const items = [...(e.dataTransfer.items || [])], out = [];
  const walk = async entry => { if (!entry) return; if (entry.isFile) await new Promise(r => entry.file(f => { out.push(f); r(); }, r)); else if (entry.isDirectory) { const rd = entry.createReader(); let batch; do { batch = await new Promise(r => rd.readEntries(r, () => r([]))); for (const x of batch) await walk(x); } while (batch.length); } };
  const ents = items.map(i => i.webkitGetAsEntry?.()).filter(Boolean);
  if (ents.length) { for (const en of ents) await walk(en); } else out.push(...e.dataTransfer.files);
  addFiles(out);
});
$('clear').onclick = () => { if (S.order.length > 20 && !confirm(`Remove all ${S.order.length} songs from the list?`)) return; stop(); S.entries.clear(); S.order = []; S.cur = null; S.board = null; refreshFilter(); renderList(); renderTracks(); drawIdle(); setHash(''); };

// ───────── the song list: filter, search, sort, favourites, keyboard
let shown = 200;
function visibleKeys() {
  const col = $('colFilter').value, q = $('search').value.trim().toLowerCase(), sort = $('sort').value;
  const ks = S.order.filter(k => { const e = S.entries.get(k);
    if (col === 'imported' ? e.gen : col === 'favs' ? !favs.has(k) : col && e.col !== col) return false;
    return !q || (e.name + ' ' + (e.sub || '') + ' ' + (e.col ? COLLECTIONS[e.col].name : 'imported')).toLowerCase().includes(q); });
  if (sort) { const nm = k => S.entries.get(k).name.replace(/^\d+\s+/, ''); ks.sort((a, b) => nm(a).localeCompare(nm(b)) * (sort === 'za' ? -1 : 1)); }
  return ks;
}
function renderList() {
  const vis = visibleKeys();
  $('count').textContent = S.order.length ? `${vis.length === S.order.length ? '' : vis.length + ' of '}${S.order.length} song${S.order.length > 1 ? 's' : ''}` : 'No songs yet'; $('clear').hidden = $('randomSong').hidden = !S.order.length;
  $('welcome').hidden = !!S.order.length;
  const ol = $('songs');
  if (!vis.length && S.order.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'No songs match.'; ol.replaceChildren(li); $('more').hidden = true; return; }
  ol.replaceChildren(...vis.slice(0, shown).map(k => { const e = S.entries.get(k), li = document.createElement('li');
    li.className = (k === S.cur ? 'sel' : '') + (k === S.cur && S.playing ? ' playing' : ''); li.tabIndex = k === S.cur || (!S.cur && k === vis[0]) ? 0 : -1; li.dataset.k = k;
    const b = document.createElement('b'); b.textContent = (k === S.cur && S.playing ? '♪ ' : '') + (titles[k]?.t || e.song?.title || e.name);
    const sm = document.createElement('small'); const parts = e.gen ? [e.sub] : [e.files.midi ? 'MIDI' : '', e.files.gp ? e.files.gp.name.split('.').pop().toUpperCase() : '', e.files.audio || e.audioFile ? '♪ recording' : ''].filter(Boolean);
    sm.textContent = parts.join(' · ') + (e.song ? ` · ${e.song.tracks.length} tracks · ${fmtTime(e.song.duration)}` : '');
    const st = document.createElement('small'); st.className = e.error ? 'err' : 'st'; st.textContent = e.error || (e.done ? '✓ exported' : e.status === 'exporting' ? 'exporting…' : '');
    const star = document.createElement('button'); star.className = 'star' + (favs.has(k) ? ' on' : ''); star.textContent = favs.has(k) ? '★' : '☆'; star.title = favs.has(k) ? 'Remove from favourites' : 'Add to favourites'; star.setAttribute('aria-label', star.title); star.tabIndex = -1;
    star.onclick = ev => { ev.stopPropagation(); favs.has(k) ? favs.delete(k) : favs.add(k); store.set('favs', [...favs]); refreshFilter(); renderList(); };
    li.append(star, b, sm); if (st.textContent) li.append(st);
    if (!e.gen) { const x = document.createElement('button'); x.className = 'rm'; x.textContent = '×'; x.title = 'Remove from the list'; x.setAttribute('aria-label', x.title); x.tabIndex = -1;
      x.onclick = ev => { ev.stopPropagation(); if (k === S.cur) { stop(); S.cur = null; S.board = null; drawIdle(); renderTracks(); } S.entries.delete(k); S.order = S.order.filter(o => o !== k); refreshFilter(); renderList(); }; li.append(x); }
    li.onclick = () => select(k);
    li.onkeydown = ev => { if (ev.key === 'Enter') select(k); else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); const sib = ev.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling; if (sib?.dataset.k) { sib.tabIndex = 0; li.tabIndex = -1; sib.focus(); } } };
    return li; }));
  $('more').hidden = vis.length <= shown; $('more').textContent = `Show more (${vis.length - shown} more)`;
}
const scrollToCur = () => document.querySelector('#songs li.sel')?.scrollIntoView({ block: 'nearest' });
$('more').onclick = () => { shown += 300; renderList(); };
$('search').oninput = () => { shown = 200; renderList(); };
$('colFilter').onchange = () => { shown = 200; renderList(); };
$('sort').onchange = () => { shown = 200; renderList(); };
{ const cp = $('colPick'); cp.innerHTML = Object.entries(COLLECTIONS).map(([k, c]) => `<option value="${k}">${c.name} (${c.count})</option>`).join('') + `<option value="*">Every collection (${Object.values(COLLECTIONS).reduce((s, c) => s + c.count, 0)})</option>`;
  cp.value = store.get('colPick', 'andalusian'); if (!cp.value) cp.value = 'andalusian'; cp.onchange = () => store.set('colPick', cp.value);
  $('colAdd').onclick = () => { const cols = cp.value === '*' ? Object.keys(COLLECTIONS) : [cp.value]; let added = 0;
    for (const col of cols) added += addCollection(col);
    refreshFilter(); $('colFilter').value = cols.length > 1 ? '' : cols[0]; shown = 200; renderList();
    say(added ? `Added ${added} from ${cols.length > 1 ? 'every collection' : COLLECTIONS[cols[0]].name}.` : 'Already in the list.'); if (!S.cur && S.order.length) select(visibleKeys()[0]); }; }
function addCollection(col) { let added = 0; for (const e of libraryEntries(col)) if (!S.entries.has(e.stem)) { S.entries.set(e.stem, e); S.order.push(e.stem); added++; } return added; }
function refreshFilter() { const f = $('colFilter'), cur = f.value, cnt = {}; let imp = 0, fav = 0;
  for (const k of S.order) { const e = S.entries.get(k); if (e.col) cnt[e.col] = (cnt[e.col] || 0) + 1; else imp++; if (favs.has(k)) fav++; }
  f.innerHTML = '<option value="">All songs</option>' + (fav ? `<option value="favs">★ Favourites (${fav})</option>` : '') + (imp ? `<option value="imported">Imported files (${imp})</option>` : '') + Object.keys(cnt).map(c => `<option value="${c}">${COLLECTIONS[c].name} (${cnt[c]})</option>`).join('');
  f.value = [...f.options].some(o => o.value === cur) ? cur : ''; }
$('randomSong').onclick = () => { const v = visibleKeys(); if (v.length) select(v[Math.floor(Math.random() * v.length)], true); };
$('demo').onclick = () => { const cols = ['jazz', 'andalusian', 'blues', 'rock', 'funk', 'latin', 'bluegrass', 'celtic'], col = cols[Math.floor(Math.random() * cols.length)]; addCollection(col); refreshFilter(); $('colFilter').value = col; renderList(); const v = visibleKeys(); select(v[Math.floor(Math.random() * v.length)], true); };

// ───────── song selection and board
const lineupKey = song => song.tracks.map(t => t.name.trim().toLowerCase()).join('|');
async function ensureSong(e) {
  if (e.song) return e.song;
  e.song = await loadEntry(e); e.error = null;
  if (e.files.audio) e.audioFile = e.files.audio;
  return e.song;
}
let selecting = 0;
async function select(k, autoplay = false) {
  const my = ++selecting;
  stop(); if (audioEl) { audioEl.removeAttribute('src'); audioEl.load(); audioEl.dataset.f = ''; } S.tv = 0; S.cur = k; renderList(); scrollToCur(); const e = S.entries.get(k);
  if (!e) return;
  busy('Reading ' + e.name + '…');
  try { await ensureSong(e); } catch (err) { e.error = err.message; busy(); say(err.message, true); renderList(); return; }
  if (my !== selecting) return;
  busy(); rebuild(); renderList(); renderSound(); renderTitleFields();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches && S.board) { S.tv = S.board.intro; draw(); }
  say(e.song.sourceNote || ''); if (e.song.lyrics) say((e.song.sourceNote || '') + ' · with lyrics');
  if (e.gen) { setHash(k); store.set('last', k); }
  updateMediaSession(); if (autoplay) play();
  // read the next song ahead so switching is instant
  const v = visibleKeys(), nx = S.entries.get(v[v.indexOf(k) + 1]); if (nx && !nx.song) setTimeout(() => ensureSong(nx).catch(() => {}), 400);
}
function neighbour(d) { const v = visibleKeys(); if (!v.length) return null; const i = v.indexOf(S.cur); return v[(i + d + v.length) % v.length]; }
$('nextSong').onclick = () => { const k = neighbour(1); if (k) select(k, S.playing); };
$('prevSong').onclick = () => { const k = neighbour(-1); if (k) select(k, S.playing); };
function overridesFor(song) {
  const o = {}, ks = kindsStore[lineupKey(song)] || {};
  song.tracks.forEach((t, i) => { const id = trackId(t, i); if (ks[id]) o[id] = { ...ks[id] }; });
  return o;
}
const muteIds = song => { const ks = kindsStore[lineupKey(song)] || {}; return Object.keys(ks).filter(id => ks[id].mute); };
function rebuild() {
  const e = S.entries.get(S.cur); if (!e?.song) { drawIdle(); return; }
  const song = e.song, lk = lineupKey(song);
  S.board = new Board(song, S.style, { ...boardOpts(song), layout: (layouts[lk] || {})[S.style.area.w + 'x' + S.style.area.h] || layouts[lk]?.any || {} });
  S.tv = Math.min(S.tv, S.board.videoDuration);
  renderTracks(); draw(); drawOverlay();
  if (S.playing) restartAudio();
}
function renderTracks() {
  const ul = $('tracks'), e = S.entries.get(S.cur); if (!e?.song) { ul.replaceChildren(); return; }
  const song = e.song, lk = lineupKey(song), ks = kindsStore[lk] ||= {}, specs = planInstruments(song, overridesFor(song));
  const opt = KIND_LIST.map(k => `<option value="${k}">${KINDS[k].label}</option>`).join('');
  ul.replaceChildren(...song.tracks.map((t, i) => {
    const id = trackId(t, i), li = document.createElement('li'), cb = document.createElement('input'), b = document.createElement('b'), sel = document.createElement('select'), mu = document.createElement('button');
    cb.type = 'checkbox'; cb.checked = !(ks[id]?.hidden); cb.title = 'Show this track'; b.textContent = t.name;
    const merged = !specs.find(s => s.id === id); if (merged) b.textContent += ' (joined with the other hand)';
    mu.className = 'mute' + (ks[id]?.mute ? ' on' : ''); mu.textContent = ks[id]?.mute ? '🔇' : '🔈'; mu.title = ks[id]?.mute ? 'Muted: shown but not heard (click to hear it)' : 'Mute this track (keep it on the board)';
    sel.innerHTML = opt; sel.value = ks[id]?.kind || guessKind(t); sel.setAttribute('aria-label', 'Instrument for ' + t.name);
    cb.onchange = () => { ks[id] = { ...(ks[id] || {}), hidden: !cb.checked }; store.set('kinds', kindsStore); rebuild(); };
    mu.onclick = () => { ks[id] = { ...(ks[id] || {}), mute: !ks[id]?.mute }; store.set('kinds', kindsStore); renderTracks(); if (S.playing) restartAudio(); };
    sel.onchange = () => { ks[id] = { ...(ks[id] || {}), kind: sel.value }; store.set('kinds', kindsStore); rebuild(); };
    li.append(cb, b, mu, sel); return li; }));
}
const allTracks = f => { const e = S.entries.get(S.cur); if (!e?.song) return; const ks = kindsStore[lineupKey(e.song)] ||= {}; e.song.tracks.forEach((t, i) => { const id = trackId(t, i); ks[id] = f({ ...(ks[id] || {}) }); }); store.set('kinds', kindsStore); rebuild(); };
$('showAll').onclick = () => allTracks(o => ({ ...o, hidden: false })); $('hideAll').onclick = () => allTracks(o => ({ ...o, hidden: true })); $('unmuteAll').onclick = () => allTracks(o => ({ ...o, mute: false }));

// ───────── sound selection
async function useSoundFont(f) { busy('Loading SoundFont…'); try { S.sf = await loadSf2(await f.arrayBuffer()); S.sfName = f.name; say('SoundFont loaded: ' + f.name); } catch (err) { say(err.message, true); } busy(); renderSound(); }
$('addSf').onchange = e => { if (e.target.files[0]) useSoundFont(e.target.files[0]); e.target.value = ''; };
$('addAudio').onchange = e => { const f = e.target.files[0], en = S.entries.get(S.cur); if (f && en) { en.audioFile = f; en.audioBuf = null; en.src = 'file'; renderSound(); renderList(); } e.target.value = ''; };
function renderSound() {
  const e = S.entries.get(S.cur), sel = $('audioSrc'), o = [];
  if (e?.audioFile) o.push(['file', '♪ ' + e.audioFile.name]);
  o.push(['sampled', 'Sampled instruments (FluidR3 GM, from the notes)']); o.push(['synth', 'Built-in synth (from the notes, offline)']); if (S.sf) o.push(['sf', 'SoundFont: ' + S.sfName]); o.push(['none', 'Silent']);
  sel.innerHTML = o.map(([v]) => `<option value="${v}"></option>`).join(''); [...sel.options].forEach((op, i) => op.textContent = o[i][1]);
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
function synthOpts(board, src = S.src) { const parts = partsFor(board, { mute: muteIds(board.song), click: opts.click }); humanizeSong(parts, opts.human / 100, 7); return { parts, preset: opts.preset, sf: src === 'sf' ? S.sf : src === 'sampled' ? { bank } : null }; }
async function prepareSamples(parts) { const n = await bank.prepare(parts, (d, t) => busy(`Loading sampled instruments… ${d}/${t}`)); busy(); if (!n && parts.some(p => !p.drum)) say('Sampled instruments could not be loaded (offline?) — using the built-in synth.', true); }

// ───────── volume, speed, metronome, after a song
const vol = () => muted ? 0 : opts.volume / 100;
$('volume').value = opts.volume; $('volume').oninput = () => { opts.volume = +$('volume').value; muted = false; applyVolume(); saveOpts(); };
function applyVolume() { live.setVolume(vol()); if (audioEl) audioEl.volume = vol(); $('volume').parentElement.firstChild.textContent = muted || !opts.volume ? '🔇' : '🔊'; }
$('speed').value = opts.speed; $('speed').onchange = () => { opts.speed = $('speed').value; saveOpts(); if (S.playing) restartAudio(); };
const speed = () => +opts.speed || 1;
$('click').checked = opts.click; $('click').onchange = () => { opts.click = $('click').checked; saveOpts(); if (S.playing) restartAudio(); };

// ───────── preview transport
let clock0 = 0, tv0 = 0, raf = 0, audioStarted = false, showLeft = false;
function scale() { return view.width / 1920; }
function sizeCanvas() { const r = $('screen').getBoundingClientRect(), w = Math.min(1920, Math.round(r.width * Math.min(2, devicePixelRatio || 1))); const W = Math.max(640, Math.round(w / 2) * 2), H = Math.round(W * 9 / 16 / 2) * 2;
  if (view.width !== W) { view.width = over.width = W; view.height = over.height = H; if (S.board) S.board.baked = null; draw(); drawOverlay(); } }
new ResizeObserver(sizeCanvas).observe($('screen'));
function draw() { if (!S.board) return drawIdle(); try { S.board.render(vctx, !S.playing && S.tv < S.board.intro ? S.board.intro : S.tv, scale()); } catch (err) { console.error(err); say('Drawing failed: ' + err.message, true); } updateTime(); }
function drawIdle() { const s = S.style, k = scale(); vctx.setTransform(k, 0, 0, k, 0, 0); s.init(); s.background(vctx);
  vctx.fillStyle = `rgba(${s.palette.ink.join(',')},.9)`; vctx.font = `48px ${s.font}`; vctx.textAlign = 'center'; vctx.fillText('Drop a MIDI or Guitar Pro file to start', 960, 500);
  vctx.font = `30px ${s.smallFont || s.font}`; vctx.globalAlpha = .75; vctx.fillText('or a folder or zip of them — or press “Try a demo song” below', 960, 556); vctx.fillText('thousands of built-in songs and lessons are in the Built-in library', 960, 600); vctx.globalAlpha = 1; vctx.textAlign = 'left'; vctx.setTransform(1, 0, 0, 1, 0, 0); updateTime(); }
function updateTime() { const d = S.board ? S.board.duration : 0, t = S.board ? Math.max(0, S.tv - S.board.intro) : 0; $('time').textContent = showLeft ? `−${fmtTime(Math.max(0, d - t))} / ${fmtTime(d)}` : `${fmtTime(Math.min(t, d))} / ${fmtTime(d)}`; $('seek').value = S.board ? Math.round(S.tv / S.board.videoDuration * 1000) : 0; }
$('time').onclick = () => { showLeft = !showLeft; updateTime(); };
async function startAudio() {
  const e = S.entries.get(S.cur), b = S.board; audioStarted = true; S.src = e.src;
  if (e.src === 'file') { if (!audioEl) audioEl = new Audio(); if (audioEl.dataset.f !== e.audioFile.name) { if (audioEl.src) URL.revokeObjectURL(audioEl.src); audioEl.src = URL.createObjectURL(e.audioFile); audioEl.dataset.f = e.audioFile.name; }
    audioEl.playbackRate = speed(); audioEl.preservesPitch = true; audioEl.volume = vol();
    audioEl.currentTime = Math.max(0, S.tv - b.intro + (e.offset || 0) / 1000); try { await audioEl.play(); } catch (err) { say('Press play again to allow sound.', true); } }
  else if (e.src === 'synth' || e.src === 'sf' || e.src === 'sampled') { const so = synthOpts(b); if (e.src === 'sampled') { const was = S.playing; await prepareSamples(so.parts); if (!S.playing || !was) return; tv0 = S.tv; clock0 = performance.now(); } live.start(b, so, Math.max(0, S.tv - b.intro), speed(), vol()); }
}
function stopAudio() { audioStarted = false; live.stop(); if (audioEl) { audioEl.pause(); } }
function restartAudio() { stopAudio(); clock0 = performance.now(); tv0 = S.tv; }
function loop() {
  if (!S.playing) return;
  const b = S.board, e = S.entries.get(S.cur);
  let tv = tv0 + (performance.now() - clock0) / 1000 * speed();
  if (audioStarted && e.src === 'file' && audioEl && !audioEl.paused) tv = audioEl.currentTime - (e.offset || 0) / 1000 + b.intro;
  else if (audioStarted && (e.src === 'synth' || e.src === 'sf' || e.src === 'sampled') && live.ctx) tv = live.time() + b.intro;
  if (!audioStarted && tv >= b.intro) { S.tv = tv; startAudio(); }
  S.tv = Math.min(tv, b.videoDuration);
  draw();
  if (S.tv >= b.videoDuration) { stop(); songEnded(); return; }
  raf = requestAnimationFrame(loop);
}
function songEnded() {
  if (opts.after === 'repeat') { S.tv = 0; play(); }
  else if (opts.after === 'next') { const k = neighbour(1); if (k && k !== S.cur) select(k, true); }
  else if (opts.after === 'shuffle') { const v = visibleKeys(); if (v.length > 1) { let k; do k = v[Math.floor(Math.random() * v.length)]; while (k === S.cur); select(k, true); } }
}
function play() { if (!S.board || S.exporting) return; if (S.tv >= S.board.videoDuration - .05) S.tv = 0; S.playing = true; $('play').textContent = '❚❚'; $('play').setAttribute('aria-label', 'Pause'); clock0 = performance.now(); tv0 = S.tv; audioStarted = false; if (S.tv > S.board.intro) startAudio(); loop(); markPlaying(); }
function stop() { const was = S.playing; S.playing = false; cancelAnimationFrame(raf); stopAudio(); $('play').textContent = '▶'; $('play').setAttribute('aria-label', 'Play'); if (was) markPlaying(); }
function markPlaying() { const e = S.entries.get(S.cur); document.title = (S.playing && e ? '▶ ' + (e.song?.title || e.name) + ' — ' : '') + 'Chalk Band'; if ('mediaSession' in navigator) navigator.mediaSession.playbackState = S.playing ? 'playing' : 'paused'; renderList(); }
const seekTo = tv => { if (!S.board) return; const was = S.playing; stop(); S.tv = Math.max(0, Math.min(S.board.videoDuration, tv)); draw(); if (was) play(); };
$('play').onclick = () => S.playing ? stop() : play();
$('seek').oninput = () => { if (S.board) seekTo($('seek').value / 1000 * S.board.videoDuration); };
$('seek').onmousemove = ev => { if (!S.board) return; const r = $('seek').getBoundingClientRect(), f = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); $('seek').title = fmtTime(Math.max(0, f * S.board.videoDuration - S.board.intro)); };
over.addEventListener('click', () => { if (!$('edit').checked) S.playing ? stop() : play(); });
$('screen').addEventListener('click', e => { if (e.target === view && !$('edit').checked) S.playing ? stop() : play(); });
const fullscreen = () => { const el = $('screen'); if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {}); };
$('full').onclick = fullscreen;
document.addEventListener('fullscreenchange', () => sizeCanvas());
function updateMediaSession() {
  if (!('mediaSession' in navigator)) return; const e = S.entries.get(S.cur); if (!e) return;
  try { navigator.mediaSession.metadata = new MediaMetadata({ title: titles[S.cur]?.t || e.song?.title || e.name, artist: e.song?.artist || (e.col ? COLLECTIONS[e.col].name : ''), album: 'Chalk Band' });
    const M = navigator.mediaSession; M.setActionHandler('play', play); M.setActionHandler('pause', stop); M.setActionHandler('nexttrack', () => $('nextSong').click()); M.setActionHandler('previoustrack', () => $('prevSong').click());
    M.setActionHandler('seekto', d => S.board && seekTo(d.seekTime + S.board.intro)); } catch {}
}

// ───────── keyboard
document.addEventListener('keydown', e => {
  const tag = document.activeElement?.tagName, typing = /TEXTAREA|SELECT/.test(tag) || (tag === 'INPUT' && !/range|checkbox|radio|color|button/.test(document.activeElement.type));
  if (typing || e.altKey || $('help').open) return;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { if ($('edit').checked) { e.preventDefault(); undoLayout(); } return; }
  if (e.ctrlKey || e.metaKey) return;
  if ($('edit').checked && lastId && k.startsWith('Arrow') && document.activeElement?.closest?.('#songs') == null) { e.preventDefault(); nudge(k, e.shiftKey ? 32 : 8); return; }
  if (e.code === 'Space') { if (tag === 'BUTTON' && document.activeElement !== $('play')) return; e.preventDefault(); S.playing ? stop() : play(); }
  else if (k === 'ArrowRight' || k === 'ArrowLeft') { if (tag === 'INPUT' || document.activeElement?.closest?.('#songs')) return; e.preventDefault(); seekTo(S.tv + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 15 : 5)); }
  else if (k === 'Home') { e.preventDefault(); seekTo(0); } else if (k === 'End') { e.preventDefault(); if (S.board) seekTo(S.board.videoDuration - .1); }
  else if (k === 'n' || k === 'N') $('nextSong').click(); else if (k === 'p' || k === 'P') $('prevSong').click();
  else if (k === 'm' || k === 'M') { muted = !muted; applyVolume(); say(muted ? 'Muted' : 'Sound on'); }
  else if (k === 'c' || k === 'C') { $('click').click(); }
  else if (k === 'f' || k === 'F') fullscreen();
  else if (k === ',') stepLook(-1); else if (k === '.') stepLook(1);
  else if (k === '/') { e.preventDefault(); $('search').focus(); }
  else if (k === '?') $('help').showModal();
});
$('helpBtn').onclick = () => $('help').showModal();

// ───────── arrangement editor: drag, resize, nudge, undo, double-click to put back
let drag = null, lastId = null; const undo = [];
$('edit').onchange = () => { const on = $('edit').checked; $('screen').classList.toggle('editing', on); document.body.classList.toggle('editing-on', on); drawOverlay(); };
function toBoard(ev) { const r = over.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * 1920, (ev.clientY - r.top) / r.height * 1080]; }
function drawOverlay() {
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, over.width, over.height);
  if (!$('edit').checked || !S.board) return; const k = scale(); octx.setTransform(k, 0, 0, k, 0, 0);
  for (const it of S.board.insts) { const r = S.board.rects[it.id]; octx.strokeStyle = drag?.id === it.id || lastId === it.id ? '#ff8f42' : 'rgba(255,220,130,.9)'; octx.lineWidth = 2; octx.setLineDash([10, 6]); octx.strokeRect(r.x, r.y, r.w, r.h); octx.setLineDash([]);
    octx.fillStyle = '#ff8f42'; octx.fillRect(r.x + r.w - 16, r.y + r.h - 16, 16, 16); octx.fillRect(r.x, r.y, 16, 16); }
  $('undoLayout').hidden = !undo.length;
}
const hit = (x, y) => [...S.board.insts].reverse().find(it => { const r = S.board.rects[it.id]; return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; });
over.addEventListener('pointerdown', ev => { if (!$('edit').checked || !S.board) return; const [x, y] = toBoard(ev);
  const hitIt = hit(x, y); if (!hitIt) return; undo.push({ ...S.board.rects }); if (undo.length > 50) undo.shift();
  const r = { ...S.board.rects[hitIt.id] }; lastId = hitIt.id; drag = { id: hitIt.id, x, y, r, mode: x > r.x + r.w - 24 && y > r.y + r.h - 24 ? 'size' : 'move' }; over.setPointerCapture(ev.pointerId); });
over.addEventListener('pointermove', ev => { if (!drag) { if ($('edit').checked && S.board) { const [x, y] = toBoard(ev); const it = S.board.insts.find(i => { const r = S.board.rects[i.id]; return x > r.x + r.w - 24 && x <= r.x + r.w && y > r.y + r.h - 24 && y <= r.y + r.h; }); over.style.cursor = it ? 'nwse-resize' : 'move'; } return; }
  const [x, y] = toBoard(ev), dx = x - drag.x, dy = y - drag.y, r = drag.r, snap = v => Math.round(v / 8) * 8;
  const nr = drag.mode === 'move' ? { x: snap(r.x + dx), y: snap(r.y + dy), w: r.w, h: r.h } : { x: r.x, y: r.y, w: Math.max(120, snap(r.w + dx)), h: Math.max(60, snap(r.h + dy)) };
  S.board.relayout({ ...S.board.rects, [drag.id]: nr }); draw(); drawOverlay(); });
over.addEventListener('pointerup', () => { if (!drag) return; const moved = JSON.stringify(drag.r) !== JSON.stringify(S.board.rects[drag.id]); drag = null; if (moved) saveLayout(); else undo.pop(); drawOverlay(); });
over.addEventListener('dblclick', ev => { if (!$('edit').checked || !S.board) return; const [x, y] = toBoard(ev), it = hit(x, y); if (!it) return; undo.push({ ...S.board.rects }); const r = { ...S.board.rects }; r[it.id] = S.board.auto[it.id]; S.board.relayout(r); saveLayout(); draw(); drawOverlay(); });
function nudge(k, d) { const r = { ...S.board.rects[lastId] }; undo.push({ ...S.board.rects }); if (k === 'ArrowLeft') r.x -= d; if (k === 'ArrowRight') r.x += d; if (k === 'ArrowUp') r.y -= d; if (k === 'ArrowDown') r.y += d; S.board.relayout({ ...S.board.rects, [lastId]: r }); saveLayout(); draw(); drawOverlay(); }
function undoLayout() { const r = undo.pop(); if (!r || !S.board) return; S.board.relayout(r); saveLayout(); draw(); drawOverlay(); }
$('undoLayout').onclick = undoLayout;
function saveLayout() { const e = S.entries.get(S.cur); if (!e?.song) return; const lk = lineupKey(e.song); layouts[lk] = { any: { ...S.board.rects } }; store.set('layouts', layouts); }
$('resetLayout').onclick = () => { const e = S.entries.get(S.cur); if (!e?.song) return; undo.push({ ...S.board.rects }); delete layouts[lineupKey(e.song)]; store.set('layouts', layouts); rebuild(); drawOverlay(); };

// ───────── busy / progress
function busy(t) { $('busy').hidden = !t; if (t) $('busy').firstElementChild.textContent = t; }
function progress(show, frac = 0, text = '') { $('prog').hidden = !show; $('prog').querySelector('i').style.width = (frac * 100).toFixed(1) + '%'; $('prog').querySelector('span').textContent = text; document.title = show ? `${(frac * 100).toFixed(0)}% exporting — Chalk Band` : 'Chalk Band'; }

// ───────── export
const safeName = s => s.replace(/[\\/:*?"<>|#&'()]+/g, ' ').replace(/\s+/g, ' ').trim() || 'video';
const mb = n => (n / 1048576).toFixed(n > 1e7 ? 0 : 1) + ' MB';
async function saveBlob(blob, name) {
  try { const dl = await window.claude?.use?.('downloads'); if (dl) { await dl.save({ filename: name, data: blob }); return; } } catch (err) { if (err?.code === 'declined') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
let wake = null;
async function keepAwake(on) { try { if (on && navigator.wakeLock && !wake) wake = await navigator.wakeLock.request('screen'); else if (!on && wake) { await wake.release(); wake = null; } } catch {} }
window.addEventListener('beforeunload', e => { if (S.exporting) { e.preventDefault(); e.returnValue = ''; } });
function chime() { try { const c = new AudioContext(), t = c.currentTime; [880, 1320].forEach((f, i) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, t + i * .14); g.gain.exponentialRampToValueAtTime(.2, t + i * .14 + .02); g.gain.exponentialRampToValueAtTime(.0001, t + i * .14 + .5); o.connect(g); g.connect(c.destination); o.start(t + i * .14); o.stop(t + i * .14 + .55); }); setTimeout(() => c.close(), 1500); } catch {} }
// a part of the video: [start, start + len) in video seconds
function clipRange(board) { const c = opts.clip, d = board.videoDuration; if (c === 'all') return null; const len = c.endsWith('30') ? 30 : 60, start = c.startsWith('here') ? Math.min(S.tv, Math.max(0, d - len)) : 0; return [start, Math.min(len, d - start)]; }
function clipSource(src, [start, len]) { return { ...src, duration: len, render: (ctx, tv, sc) => src.render(ctx, start + tv, sc), audio: (t0, n, sr) => src.audio(start + t0, n, sr) }; }
async function exportEntry(k, dir, single = false) {
  const e = S.entries.get(k); await ensureSong(e);
  const lk = lineupKey(e.song), board = new Board(e.song, S.style, { ...boardOpts(e.song, k), layout: layouts[lk]?.any || {} });
  await ensureFont(S.style.fontFamily);
  let src = e.src || (e.audioFile ? 'file' : 'sampled'); if (src === 'file' && !e.audioFile) src = 'sampled';
  S.src = src;
  let audio = null; if (src === 'file') audio = { kind: 'file', buffer: await decodeFile(e), offset: (e.offset || 0) / 1000 }; else if (src !== 'none') { const so = synthOpts(board, src); if (src === 'sampled') await prepareSamples(so.parts); audio = { kind: 'synth', opts: so }; }
  const range = single ? clipRange(board) : null;
  const name = safeName(titles[k]?.t || e.song.title || e.name) + (range ? ` - ${fmtTime(Math.max(0, range[0] - board.intro))} clip` : '') + '.mp4';
  let width = +opts.res, fps = +opts.fps;
  if (opts.res === 'auto') { const pl = await planSize(board, audio, range ? range[1] : null); width = pl.width; fps = pl.fps; }
  let writable = null;
  if (dir) { const fh = await dir.getFileHandle(name, { create: true }); writable = await fh.createWritable(); }
  else if (board.videoDuration > 900 && !range && window.showSaveFilePicker && !window.claude) { try { const fh = await showSaveFilePicker({ suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); writable = await fh.createWritable(); } catch (err) { if (err.name === 'AbortError') throw err; } }
  const ctrl = new AbortController(); S.exporting = ctrl; e.status = 'exporting'; renderList();
  const o = { width, fps, bitrate: Math.round(width * width * 9 / 16 * fps * +opts.quality), audio, writable, signal: ctrl.signal,
    onProgress: (f, sec) => { const eta = f > .02 ? sec / f * (1 - f) : 0; progress(true, f, `${e.song.title || e.name}: ${(f * 100).toFixed(0)}%${eta ? ' · about ' + fmtTime(eta) + ' left' : ''}`); } };
  const blob = range ? await exportSource(clipSource(boardSource(board, audio), range), { ...o, hasAudio: !!audio }) : await exportMp4(board, o);
  if (blob) { await saveBlob(blob, name); e.size = blob.size; }
  e.done = true; e.status = ''; renderList();
  return blob?.size || 0;
}
// pick the largest size / frame rate whose estimated export time fits in five minutes on this computer
const BUDGET = 300;
async function planSize(board, audio, dur) {
  const tries = [[1920, +opts.fps], [1600, +opts.fps], [1280, +opts.fps], [1280, 24], [960, 24], [854, 24], [640, 24]];
  const m = await measure(board, audio, 1920), d = dur || board.videoDuration;
  for (const [w, f] of tries) { const ms = m.frameMs * Math.pow(w / 1920, 1.6) + 1.5, est = d * f * ms / 1000 + d * m.audioRatio; if (est <= BUDGET * .85) { say(`Exporting at ${Math.round(w * 9 / 16)}p ${f} fps (about ${fmtTime(est)} on this computer).`); return { width: w, fps: f }; } }
  say('This one is long for a 5-minute export; using the smallest size.'); return { width: 640, fps: 24 };
}
async function runExport(keys, single = false) {
  if (S.exporting || !keys.length) return; stop();
  if (!single && opts.skipDone) { const left = keys.filter(k => !S.entries.get(k).done); if (left.length < keys.length) say(`Skipping ${keys.length - left.length} already exported.`); keys = left; if (!keys.length) return say('Every listed song is already exported (untick “Skip songs already exported” to make them again).'); }
  let dir = null;
  if (keys.length > 1 && window.showDirectoryPicker && !window.claude) { try { dir = await showDirectoryPicker({ mode: 'readwrite' }); } catch (err) { if (err.name === 'AbortError') return; } }
  $('export').disabled = $('exportAll').disabled = true; keepAwake(true);
  let ok = 0, bytes = 0;
  try { for (const k of keys) { try { bytes += await exportEntry(k, dir, single); ok++; } catch (err) { if (err.name === 'AbortError') throw err; const e = S.entries.get(k); e.error = 'Export failed: ' + err.message; e.status = ''; renderList(); console.error(err); } }
    say(ok === keys.length ? `Done: ${ok} video${ok > 1 ? 's' : ''}${bytes ? ' (' + mb(bytes) + ')' : ''}${dir ? ' saved in ' + dir.name : ''}.` : `${ok} of ${keys.length} exported; see the list for errors.`, ok !== keys.length); if (ok) chime(); }
  catch (err) { say('Export cancelled.'); }
  finally { S.exporting = null; progress(false); keepAwake(false); $('export').disabled = $('exportAll').disabled = !canExport(); for (const k of keys) { const e = S.entries.get(k); if (e.status === 'exporting') e.status = ''; } renderList(); }
}
$('export').onclick = () => S.cur && runExport([S.cur], true);
$('exportAll').onclick = () => runExport(visibleKeys());
$('exportReel').onclick = async () => {
  if (S.exporting) return; const cur = S.entries.get(S.cur); if (!cur) return say('Pick a song first.', true);
  const keys = S.order.filter(k => cur.gen ? S.entries.get(k).col === cur.col : !S.entries.get(k).gen), entries = keys.map(k => S.entries.get(k));
  const name = cur.gen ? COLLECTIONS[cur.col].name : 'Imported songs'; stop();
  const ctrl = new AbortController(); S.exporting = ctrl; $('export').disabled = $('exportAll').disabled = $('exportReel').disabled = true; keepAwake(true);
  try {
    busy('Preparing the reel…');
    const src = await reelSource(entries, S.style, { name, boardOpts: { tab: opts.tab, exclude: opts.exclude, view: V }, loadSong: async e => { await ensureSong(e); return e.song; }, preset: opts.preset, human: opts.human / 100, sf: { bank }, prepare: parts => bank.prepare(parts), layoutFor: song => layouts[lineupKey(song)]?.any });
    busy();
    const width = opts.res === 'auto' ? 1280 : +opts.res, fps = opts.res === 'auto' ? 30 : +opts.fps;
    const blob = await exportSource(src, { width, fps, hasAudio: true, bitrate: Math.round(width * width * 9 / 16 * fps * +opts.quality), signal: ctrl.signal,
      onProgress: (f, sec) => { const eta = f > .02 ? sec / f * (1 - f) : 0; progress(true, f, `${name} reel: ${(f * 100).toFixed(0)}%${eta ? ' · about ' + fmtTime(eta) + ' left' : ''}`); } });
    await saveBlob(blob, safeName(name + ' - reel') + '.mp4'); say(`Reel exported (${mb(blob.size)}).`); chime();
  } catch (err) { busy(); say(err.name === 'AbortError' ? 'Export cancelled.' : 'Reel failed: ' + err.message, err.name !== 'AbortError'); console.error(err); }
  finally { S.exporting = null; progress(false); keepAwake(false); $('export').disabled = $('exportAll').disabled = $('exportReel').disabled = !canExport(); }
};
$('cancel').onclick = () => S.exporting?.abort();
// a still, the song as MIDI, the chords as text, a link
const curName = () => { const e = S.entries.get(S.cur); return safeName(titles[S.cur]?.t || e?.song?.title || e?.name || 'song'); };
$('savePng').onclick = () => { if (!S.board) return say('Pick a song first.', true); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; S.board.render(c.getContext('2d', { alpha: false }), S.tv, 1); S.board.baked = null; draw();
  c.toBlob(b => { saveBlob(b, curName() + '.png'); say('Picture saved.'); }, 'image/png'); };
$('saveMidi').onclick = () => { const e = S.entries.get(S.cur); if (!e?.song) return say('Pick a song first.', true); saveBlob(songToMidi(e.song), curName() + '.mid'); say('MIDI file saved.'); };
$('saveChords').onclick = () => { const b = S.board; if (!b) return say('Pick a song first.', true); if (!b.chords.length) return say('No chords found in this song.', true);
  const bars = new Map(); for (const c of b.chords) { const [bar] = b.where(c.t0 + .01); if (!bars.has(bar)) bars.set(bar, []); const l = bars.get(bar); if (l[l.length - 1] !== c.name) l.push(c.name); }
  const lines = [`${titles[S.cur]?.t || b.song.title}`, `${b.sp.keyName}${b.song.tempos?.[0] ? ' · ' + Math.round(b.song.tempos[0].bpm) + ' bpm' : ''}${b.song.timeSigs?.[0] ? ' · ' + b.song.timeSigs[0].num + '/' + b.song.timeSigs[0].den : ''}`, ''];
  let row = []; const last = Math.max(...bars.keys());
  for (let i = 1; i <= last; i++) { row.push((bars.get(i) || ['%']).join(' ').padEnd(14)); if (row.length === 4) { lines.push(`${String(i - 3).padStart(3)} | ${row.join('| ')}|`); row = []; } }
  if (row.length) lines.push(`${String(last - row.length + 1).padStart(3)} | ${row.join('| ')}|`);
  saveBlob(new Blob([lines.join('\n') + '\n'], { type: 'text/plain' }), curName() + ' - chords.txt'); say('Chord chart saved.'); };
$('copyLink').onclick = async () => { const e = S.entries.get(S.cur); if (!e?.gen) return say('Links work for built-in songs; your own files stay on your computer.', true);
  const url = location.href.split('#')[0] + '#song=' + encodeURIComponent(S.cur); try { await navigator.clipboard.writeText(url); say('Link copied.'); } catch { say(url); } };
function setHash(k) { try { history.replaceState(null, '', k ? '#song=' + encodeURIComponent(k) : location.pathname + location.search); } catch {} }
async function openKey(k) { const m = /^lib:([a-z]+):(\d+)$/.exec(k || ''); if (!m || !COLLECTIONS[m[1]] || +m[2] >= COLLECTIONS[m[1]].count) return false; addCollection(m[1]); refreshFilter(); $('colFilter').value = m[1]; renderList(); await select(k); return true; }
window.addEventListener('hashchange', () => { const k = decodeURIComponent((location.hash.match(/song=([^&]+)/) || [])[1] || ''); if (k && k !== S.cur) openKey(k); });

document.fonts.addEventListener?.('loadingdone', () => { if (S.board) { S.board.baked = null; draw(); } });
// ───────── start: restore the song from the link or from last time
(async () => { await ensureFont(S.style.fontFamily); await document.fonts.ready; sizeCanvas(); drawIdle(); renderSound(); renderColors(); renderList(); applyVolume();
  const fromHash = decodeURIComponent((location.hash.match(/song=([^&]+)/) || [])[1] || '');
  if (!(await openKey(fromHash))) await openKey(store.get('last', ''));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {}); })();
// ───────── reset everything: settings, layouts, look, imported songs
$('resetAll').onclick = () => {
  if (!confirm('Reset everything? This removes imported songs and recordings from the list and restores all settings, layouts, favourites and the look to their defaults.')) return;
  try { stop(); } catch {}
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('chalkband:')) localStorage.removeItem(k); } catch {}
  location.replace(location.pathname + location.search);
};
window.__app = { S, addFiles, select, exportEntry, runExport, opts, visibleKeys, renderList, openKey };
