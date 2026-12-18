// MP4 export in the browser: frames from the board → WebCodecs H.264, sound → AAC (or Opus), muxed with mp4-muxer
// (vendor/mp4-muxer.mjs, MIT, Vanilagy). Long videos can stream straight to a file on disk (File System Access API).
import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from '../vendor/mp4-muxer.mjs';
import { renderSegment } from './audio.js';

export function canExport() { return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'; }
async function pickVideoConfig(w, h, fps, bitrate) {
  const lv = w * h > 2073600 ? ['640033', '4d0033'] : w * h > 921600 ? ['640028', '4d0028', '42e028'] : ['64001f', '4d001f', '42e01f'];
  for (const p of lv) for (const hw of ['prefer-hardware', 'no-preference', 'prefer-software']) {
    const cfg = { codec: 'avc1.' + p, width: w, height: h, bitrate, framerate: fps, hardwareAcceleration: hw, avc: { format: 'avc' }, latencyMode: 'quality' };
    try { const s = await VideoEncoder.isConfigSupported(cfg); if (s.supported) return cfg; } catch {}
  }
  throw new Error('This browser cannot encode H.264 video. Use a recent Chrome, Edge or Safari.');
}
async function pickAudioConfig(sr) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [codec, mux, rate] of [['mp4a.40.2', 'aac', sr], ['mp4a.40.2', 'aac', 44100], ['opus', 'opus', 48000]]) {
    const cfg = { codec, sampleRate: rate, numberOfChannels: 2, bitrate: 192000 };
    try { const s = await AudioEncoder.isConfigSupported(cfg); if (s.supported) return { cfg, mux }; } catch {}
  }
  return null;
}
function resample(buf, sr) {   // AudioBuffer → AudioBuffer at sr (offline)
  if (buf.sampleRate === sr) return Promise.resolve(buf);
  const ctx = new OfflineAudioContext(2, Math.ceil(buf.duration * sr), sr), s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(); return ctx.startRendering();
}

// A frame source: { duration, render(ctx, tv, scale), audio(t0, n, sr) → [L, R] or null }
export function boardSource(board, audio, sr = 48000) {
  let fileBuf = null, seg = { from: -1, to: -1, buf: null };
  return {
    duration: board.videoDuration, intro: board.intro,
    render: (ctx, tv, scale) => board.render(ctx, tv, scale),
    async prepare(sr2) { if (audio?.kind === 'file') fileBuf = await resample(audio.buffer, sr2); },
    async audio(t0, n, sr2) {
      if (!audio) return null; const L = new Float32Array(n), R = new Float32Array(n), intro = board.intro;
      if (fileBuf) { const off = Math.round((t0 - intro + (audio.offset || 0)) * sr2), a = fileBuf.getChannelData(0), b = fileBuf.numberOfChannels > 1 ? fileBuf.getChannelData(1) : a;
        for (let i = 0; i < n; i++) { const k = off + i; if (k >= 0 && k < a.length) { L[i] = a[k]; R[i] = b[k]; } } }
      else if (audio.kind === 'synth') {
        for (let i = 0; i < n;) { const ts = t0 - intro + i / sr2; if (ts < 0) { i++; continue; } if (ts >= board.duration + 2) break;
          if (!(ts >= seg.from && ts < seg.to)) { const from = Math.floor(ts / 20) * 20; seg = { from, to: from + 20, buf: await renderSegment(board, audio.opts, from, from + 20, sr2) }; }
          const a = seg.buf.getChannelData(0), b = seg.buf.getChannelData(1), base = Math.round((ts - seg.from) * sr2), m = Math.min(n - i, a.length - base);
          if (m <= 0) { seg.to = seg.from; continue; } L.set(a.subarray(base, base + m), i); R.set(b.subarray(base, base + m), i); i += m; } }
      return [L, R];
    },
  };
}
// board: Board; o: {width, fps, bitrate, audio, writable?, onProgress, signal}
export async function exportMp4(board, o) { return exportSource(boardSource(board, o.audio), { ...o, hasAudio: !!o.audio }); }
export async function exportSource(src, o) {
  const scale = o.width / 1920, W = Math.round(1920 * scale / 2) * 2, H = Math.round(1080 * scale / 2) * 2, fps = o.fps || 30;
  const vcfg = await pickVideoConfig(W, H, fps, o.bitrate || Math.round(W * H * fps * .07));
  const acfg = o.hasAudio ? await pickAudioConfig(48000) : null, sr = acfg ? acfg.cfg.sampleRate : 48000;
  await src.prepare?.(sr);
  const target = o.writable ? new FileSystemWritableFileStreamTarget(o.writable) : new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, audio: acfg ? { codec: acfg.mux, numberOfChannels: 2, sampleRate: sr } : undefined,
    fastStart: o.writable ? false : 'in-memory', firstTimestampBehavior: 'offset' });
  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => err = e }); venc.configure(vcfg);
  let aenc = null; if (acfg) { aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => err = e }); aenc.configure(acfg.cfg); }
  const total = src.duration, frames = Math.ceil(total * fps);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d', { alpha: false });
  let audioDone = 0;
  const pushAudio = async upto => { if (!aenc) return; while (audioDone < Math.min(upto, total) - 1e-6) { const n = Math.min(sr, Math.ceil((total - audioDone) * sr)); if (n <= 0) break;
    const lr = await src.audio(audioDone, n, sr), data = new Float32Array(n * 2); if (lr) { data.set(lr[0], 0); data.set(lr[1], n); }
    const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(audioDone * 1e6), data });
    aenc.encode(ad); ad.close(); audioDone += n / sr; } };
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) { try { venc.close(); aenc?.close(); } catch {} throw new DOMException('Export cancelled', 'AbortError'); }
    if (err) throw err;
    const tv = i / fps; await pushAudio(tv + 1);
    src.render(ctx, tv, scale);
    const vf = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
    venc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
    while (venc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 0));
    if (i % 15 === 0) { o.onProgress?.(i / frames, (performance.now() - t0) / 1000); await new Promise(r => setTimeout(r, 0)); }
  }
  await pushAudio(total);
  await venc.flush(); if (aenc) await aenc.flush();
  if (err) throw err;
  muxer.finalize(); venc.close(); aenc?.close();
  o.onProgress?.(1, (performance.now() - t0) / 1000);
  if (o.writable) { await o.writable.close(); return null; }
  return new Blob([target.buffer], { type: 'video/mp4' });
}
// how fast this computer makes this video: render a few frames, and time the sound for a few seconds
export async function measure(board, audio, width) {
  const scale = width / 1920, c = document.createElement('canvas'); c.width = Math.round(1920 * scale); c.height = Math.round(1080 * scale); const x = c.getContext('2d', { alpha: false });
  board.render(x, board.intro + 1, scale); let t = performance.now(); for (let i = 0; i < 12; i++) board.render(x, board.intro + 5 + i / 30, scale); const frameMs = (performance.now() - t) / 12;
  let audioRatio = 0; if (audio?.kind === 'synth') { t = performance.now(); await renderSegment(board, audio.opts, Math.min(10, board.duration / 3), Math.min(10, board.duration / 3) + 4, 48000); audioRatio = (performance.now() - t) / 1000 / 4; }
  return { frameMs: frameMs * 1.35 + 2, audioRatio };        // encoding adds about a third
}
