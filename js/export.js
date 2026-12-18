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

// board: Board; o: {width, fps, bitrate, audio: {kind:'file', buffer, offset} | {kind:'synth', opts} | null, writable?, onProgress, signal}
export async function exportMp4(board, o) {
  const scale = o.width / 1920, W = Math.round(1920 * scale / 2) * 2, H = Math.round(1080 * scale / 2) * 2, fps = o.fps || 30;
  const vcfg = await pickVideoConfig(W, H, fps, o.bitrate || Math.round(W * H * fps * .07));
  let acfg = o.audio ? await pickAudioConfig(48000) : null;
  const sr = acfg ? acfg.cfg.sampleRate : 48000;
  const target = o.writable ? new FileSystemWritableFileStreamTarget(o.writable) : new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, audio: acfg ? { codec: acfg.mux, numberOfChannels: 2, sampleRate: sr } : undefined,
    fastStart: o.writable ? false : 'in-memory', firstTimestampBehavior: 'offset' });
  let err = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => err = e }); venc.configure(vcfg);
  let aenc = null; if (acfg) { aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: e => err = e }); aenc.configure(acfg.cfg); }
  const total = board.videoDuration, frames = Math.ceil(total * fps);
  // sound source
  let fileBuf = null, segCache = { from: -1, to: -1, buf: null };
  if (o.audio?.kind === 'file') fileBuf = await resample(o.audio.buffer, sr);
  const audioAt = async (t0, n) => {        // n frames of stereo audio from video time t0
    const L = new Float32Array(n), R = new Float32Array(n), intro = board.intro;
    if (fileBuf) { const off = Math.round((t0 - intro + (o.audio.offset || 0)) * sr), a = fileBuf.getChannelData(0), b = fileBuf.numberOfChannels > 1 ? fileBuf.getChannelData(1) : a;
      for (let i = 0; i < n; i++) { const k = off + i; if (k >= 0 && k < a.length) { L[i] = a[k]; R[i] = b[k]; } } }
    else if (o.audio?.kind === 'synth') {
      for (let i = 0; i < n;) { const ts = t0 - intro + i / sr; if (ts < 0) { i++; continue; }
        if (!(ts >= segCache.from && ts < segCache.to)) { const from = Math.floor(ts / 20) * 20; segCache = { from, to: from + 20, buf: await renderSegment(board, o.audio.opts, from, from + 20, sr) }; }
        const a = segCache.buf.getChannelData(0), b = segCache.buf.getChannelData(1), base = Math.round((ts - segCache.from) * sr);
        const m = Math.min(n - i, a.length - base); if (m <= 0) { segCache.to = segCache.from; continue; }
        L.set(a.subarray(base, base + m), i); R.set(b.subarray(base, base + m), i); i += m; } }
    return [L, R];
  };
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const ctx = canvas.getContext('2d', { alpha: false });
  let audioDone = 0; const CH = sr;            // audio is encoded one second ahead of the picture
  const pushAudio = async upto => { if (!aenc) return; while (audioDone < Math.min(upto, total)) { const n = Math.min(CH, Math.ceil((total - audioDone) * sr)); if (n <= 0) break;
    const [L, R] = await audioAt(audioDone, n), data = new Float32Array(n * 2); data.set(L, 0); data.set(R, n);
    const ad = new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(audioDone * 1e6), data });
    aenc.encode(ad); ad.close(); audioDone += n / sr; } };
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    if (o.signal?.aborted) { try { venc.close(); aenc?.close(); } catch {} throw new DOMException('Export cancelled', 'AbortError'); }
    if (err) throw err;
    const tv = i / fps; await pushAudio(tv + 1);
    board.render(ctx, tv, scale);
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
