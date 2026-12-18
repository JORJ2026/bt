// A collection reel: a title card, short clips of lessons/songs spread across the whole collection, then a scrolling
// index of every title in it. Exported like any song.
import { Board } from './engine.js';
import { Pen } from './pen.js';
import { renderSegment, partsFor, humanizeSong } from './audio.js';
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export async function reelSource(entries, style, o) {
  const { loadSong, name, clips = 24, clipSec = 5, preset = 'real', human = .5, layoutFor } = o;
  const pickIdx = []; for (let k = 0; k < Math.min(clips, entries.length); k++) pickIdx.push(Math.round(k * (entries.length - 1) / Math.max(1, Math.min(clips, entries.length) - 1)));
  const segs = []; let t = 4;
  for (const i of pickIdx) {
    const e = entries[i], song = await loadSong(e), board = new Board(song, style, { intro: 0, layout: layoutFor?.(song) || {}, ...(o.boardOpts || {}) });
    const from = Math.min(Math.max(0, song.duration * .12), Math.max(0, song.duration - clipSec)), dur = Math.min(clipSec, song.duration);
    segs.push({ board, from, dur, start: t, e }); t += dur;
  }
  const indexStart = t, indexDur = Math.max(14, Math.min(40, entries.length * .04)), total = indexStart + indexDur;
  const titles = entries.map(e => e.name);
  let bg = null, bgScale = 0;
  const layer = { c: null };
  const card = (ctx, scale, draw, tv) => {
    if (!bg || bgScale !== scale) { bg = mk(Math.round(1920 * scale), Math.round(1080 * scale)); const b = bg.getContext('2d'); b.setTransform(scale, 0, 0, scale, 0, 0); style.init(); style.background(b); bgScale = scale; layer.c = mk(bg.width, bg.height); layer.t = mk(bg.width, bg.height); }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(bg, 0, 0);
    const lc = layer.c.getContext('2d'); lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, layer.c.width, layer.c.height); lc.setTransform(scale, 0, 0, scale, 0, 0);
    const tl = layer.t.getContext('2d'); tl.setTransform(1, 0, 0, 1, 0, 0); tl.clearRect(0, 0, layer.t.width, layer.t.height); tl.setTransform(scale, 0, 0, scale, 0, 0);
    const pen = new Pen(lc, style.palette, style.font, false, style.lineW || 1, !!style.clean); pen.tctx = tl; pen.smallFont = style.smallFont; draw(pen, lc); style.finish(layer.c, ctx, scale, tv);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.drawImage(layer.t, 0, 0); ctx.restore();
  };
  return {
    duration: total,
    render(ctx, tv, scale) {
      if (tv < 4) return card(ctx, scale, pen => {
        pen.text(name, 960, 470, { size: 72, align: 'center' });
        pen.text(`${entries.length} ${/lesson/i.test(name) ? 'lessons' : 'songs'} · a tour, then the full list`, 960, 545, { size: 32, align: 'center', a: .7 });
        pen.line(660, 580, 1260, 580, { w: 2, c: 'accent', a: .8 });
      }, tv);
      if (tv >= indexStart) return card(ctx, scale, (pen, lc) => {
        const u = (tv - indexStart) / indexDur, cols = 4, rowsPer = Math.ceil(titles.length / cols), lh = 24, h = rowsPer * lh, view = 820, off = Math.max(0, h - view) * Math.min(1, u * 1.08);
        pen.text(`All ${titles.length} in ${name}`, 96, 92, { size: 40 }); pen.line(96, 112, 1824, 112, { w: 1.4, a: .4 });
        lc.save(); lc.beginPath(); lc.rect(80, 130, 1760, view); lc.clip();
        for (let i = 0; i < titles.length; i++) { const c = Math.floor(i / rowsPer), rr = i % rowsPer, y = 150 + rr * lh - off; if (y < 120 || y > 980) continue;
          pen.text(titles[i].length > 46 ? titles[i].slice(0, 45) + '…' : titles[i], 96 + c * 438, y, { size: 17, a: .85 }); }
        lc.restore();
      }, tv);
      const s = segs.find(x => tv >= x.start && tv < x.start + x.dur) || segs[segs.length - 1];
      s.board.render(ctx, s.from + (tv - s.start), scale);
    },
    async audio(t0, n, sr) {
      const L = new Float32Array(n), R = new Float32Array(n);
      for (const s of segs) {
        const a0 = Math.max(t0, s.start), a1 = Math.min(t0 + n / sr, s.start + s.dur); if (a1 <= a0) continue;
        if (!s.buf) { const parts = partsFor(s.board); humanizeSong(parts, human, 7); await o.prepare?.(parts); s.buf = await renderSegment(s.board, { parts, preset, sf: o.sf || null }, s.from, s.from + s.dur, sr); }
        const l = s.buf.getChannelData(0), r = s.buf.getChannelData(1), fade = Math.round(.04 * sr), len = l.length;
        for (let k = Math.round((a0 - t0) * sr); k < Math.round((a1 - t0) * sr) && k < n; k++) { const j = Math.round((t0 - s.start) * sr) + k; if (j < 0 || j >= len) continue;
          const g = Math.min(1, j / fade, (len - j) / fade); L[k] += l[j] * g; R[k] += r[j] * g; }
        if (t0 + n / sr > s.start + s.dur + 1) s.buf = s.buf;           // keep (small)
      }
      return [L, R];
    },
  };
}
