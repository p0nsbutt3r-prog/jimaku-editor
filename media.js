// 動画と音の読み込み、書き出し。読み書きには mediabunny と、ブラウザの WebCodecs を使う。
import * as MB from './lib/mediabunny.min.mjs';
import { canvas, clamp, place, mosaic, boxAt, show, free } from './draw.js';
import { open, canHear, pcm, RATE, stretch, reader, limiter, blend } from './sound.js';
export class Cancelled extends Error {}
const stopIf = s => { if (s?.aborted) throw new Cancelled(); };

// ---------- 調べる ----------
export async function probe(file) {
  const inp = open(file);
  try {
    const v = await inp.getPrimaryVideoTrack(), a = await inp.getPrimaryAudioTrack(), dur = await inp.computeDuration();
    if (!v && !a || !(dur > 0)) throw 0;
    const m = { dur, video: !!v, audio: !!a, w: 0, h: 0, fps: 30 };
    if (v) { m.w = await v.getDisplayWidth(); m.h = await v.getDisplayHeight(); if (!await v.canDecode()) throw Error('この動画の形式（' + (await v.getCodec() ?? '不明') + '）は、このスマホでは読み込めません'); try { m.fps = (await v.computePacketStats(120)).averagePacketRate; } catch {} }
    if (a && !await canHear(a)) { if (!v) throw Error('この音の形式は、このスマホでは読み込めません'); m.audio = false; m.noSound = true; }
    return m;
  } catch (e) { throw e instanceof Error && /[ぁ-ん]/.test(e.message) ? e : Error('このファイルは動画や音として読み込めませんでした'); } finally { inp.dispose(); }
}
// タイムラインに並べる小さな絵を、1枚の画像にまとめて作る
export async function strip(file, m, signal, prog) {
  const inp = open(file), n = clamp(Math.ceil(m.dur / 2), 1, 80), h = 56, w = Math.max(16, Math.round(h * m.w / m.h)), cv = canvas(w * n, h), g = cv.getContext('2d');
  try { const sink = new MB.CanvasSink(await inp.getPrimaryVideoTrack(), { width: w * 2, height: h * 2, fit: 'fill', poolSize: 2 }), ts = Array.from({ length: n }, (_, i) => Math.min(m.dur - .05, (i + .3) * m.dur / n)); let i = 0; for await (const c of sink.canvasesAtTimestamps(ts)) { stopIf(signal); if (c) g.drawImage(c.canvas, i * w, 0, w, h); i++; prog?.(i / n); } }
  finally { inp.dispose(); }
  return { n, w, h, url: cv.toDataURL('image/jpeg', .7) };
}
// 動画のコマを順に読む。cb(ImageData, 時刻) が false を返したら終わり
export async function frames(file, m, times, side, short, signal, cb) {
  const inp = open(file), k = Math.min(1, short ? side / Math.min(m.w, m.h) : side / Math.max(m.w, m.h)), w = Math.round(m.w * k / 2) * 2, h = Math.round(m.h * k / 2) * 2, cv = canvas(w, h), g = cv.getContext('2d', { willReadFrequently: true });
  try { const sink = new MB.VideoSampleSink(await inp.getPrimaryVideoTrack()); let i = 0; for await (const s of sink.samplesAtTimestamps(times)) { const t = times[i++]; if (!s) continue; try { stopIf(signal); s.draw(g, 0, 0, w, h); } finally { s.close(); } if (await cb(g.getImageData(0, 0, w, h), t, i / times.length) === false) break; } } finally { inp.dispose(); }
}

// 場面の切り替わりを探す。PySceneDetect の AdaptiveDetector と同じ考え方で、前のコマとの色の差が、まわりのコマより飛び抜けて大きいところを選ぶ
export async function scenes(file, m, signal, prog) {
  const fps = clamp(m.fps || 30, 10, 60), n = Math.max(1, Math.floor(m.dur * fps)), ts = Array.from({ length: n }, (_, i) => (i + .5) / fps), sc = []; let last = null;
  await frames(file, m, ts, 128, false, signal, ({ data: d }, t, p) => {
    const N = d.length / 4, x = new Uint8Array(N * 3); for (let i = 0; i < N; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], v = Math.max(r, g, b), c = v - Math.min(r, g, b); x[i * 3] = c ? ((v == r ? (g - b) / c : v == g ? 2 + (b - r) / c : 4 + (r - g) / c) * 30 + 180) % 180 : 0; x[i * 3 + 1] = v ? 255 * c / v : 0; x[i * 3 + 2] = v; }
    let s = 0; if (last) { for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - last[i]); s /= x.length; } last = x; sc.push([t - .5 / fps, s]); prog?.(p);
  });
  const o = []; for (let i = 1; i < sc.length; i++) { const s = sc[i][1]; if (s < 15) continue; let a = 0, c = 0; for (let j = Math.max(1, i - 2); j <= Math.min(sc.length - 1, i + 2); j++) if (j != i) { a += sc[j][1]; c++; } if (s >= 3 * Math.max(a / Math.max(1, c), 1e-3) && sc[i][0] - (o.at(-1) ?? 0) >= .6) o.push(sc[i][0]); } return o;
}

// ---------- 音 ----------
// 1/30秒ごとの、いちばん大きい音（無音カット用）
export function loud(x) { const o = new Float32Array(Math.ceil(x.length / 533.34)); for (let i = 0; i < x.length; i++) { const q = i / 533.34 | 0, v = Math.abs(x[i]); if (v > o[q]) o[q] = v; } return o; }
// 文字起こし用の音（16kHz・モノラル）と、波形の表示に使う大きさ
export async function voice16k(file, m, signal, prog) {
  const inp = open(file), out = new Float32Array(Math.ceil(m.dur * 16000)); let n = 0;
  try { for await (const [b] of pcm(await inp.getPrimaryAudioTrack(), 0, m.dur, 16000, 1)) { stopIf(signal); const c = Math.min(b.length, out.length - n); if (c <= 0) break; out.set(c < b.length ? b.subarray(0, c) : b, n); n += c; prog?.(n / out.length); } } finally { inp.dispose(); }
  return out;
}
export function peaksOf(x) { const o = []; for (let i = 0; i < x.length; i += 800) { let p = 0; for (let j = i; j < Math.min(x.length, i + 800); j += 2) p = Math.max(p, Math.abs(x[j])); o.push(+Math.sqrt(p).toFixed(2)); } return o; }

// ---------- 書き出し ----------
// Claudeに渡す軽いコピー。1秒に2コマの小さな映像と、聞き取りに足りる音だけにして、5分ごとのMP4に分ける。時刻は元の動画と同じ
export const PART = 300;
export const parts = m => Math.max(1, Math.ceil((m.dur - .5) / PART));
export async function light(file, m, signal, prog, done, skip = 0) {
  const n = parts(m), k = Math.min(1, 360 / Math.min(m.w || 360, m.h || 360)), w = Math.round(m.w * k / 2) * 2, h = Math.round(m.h * k / 2) * 2, cfg = { numberOfChannels: 1, sampleRate: 48000, bitrate: 64000 };
  if (m.audio && !await MB.canEncodeAudio('aac', cfg)) { globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = new URL('lib/mediabunny-aac-encoder.worker.js', location.href).href; (await import('./lib/mediabunny-aac-encoder.min.mjs')).registerAacEncoder(); }
  for (let i = skip; i < n; i++) {
    const a = i * PART, b = i == n - 1 ? m.dur : a + PART, t = new MB.BufferTarget(), out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: t }), inp = open(file); let vs, as, cv, sink, ts;
    try {
      if (m.video) { cv = canvas(w, h); vs = new MB.CanvasSource(cv, { codec: 'avc', bitrate: 130000, keyFrameInterval: 10, latencyMode: 'quality' }); out.addVideoTrack(vs, { frameRate: 2 }); }
      if (m.audio) { as = new MB.AudioBufferSource({ codec: 'aac', bitrate: 64000 }); out.addAudioTrack(as); } await out.start();
      const sound = (async () => { if (!as) return; for await (const [x] of pcm(await inp.getPrimaryAudioTrack(), a, b, 48000, 1)) { stopIf(signal); if (!x.length) continue; const q = new AudioBuffer({ length: x.length, numberOfChannels: 1, sampleRate: 48000 }); q.copyToChannel(x, 0); await as.add(q); } as.close(); })();
      const pic = (async () => { if (!vs) return; ts = Array.from({ length: Math.ceil((b - a) * 2) }, (_, j) => Math.min(a + j / 2, m.dur - .01)); const g = cv.getContext('2d', { alpha: false }); let j = 0; for await (const s of new MB.VideoSampleSink(await inp.getPrimaryVideoTrack()).samplesAtTimestamps(ts)) { stopIf(signal); if (s) { s.draw(g, 0, 0, w, h); s.close(); } await vs.add(j / 2, .5); j++; prog?.((a + j / 2) / m.dur); } vs.close(); })();
      await Promise.all([sound, pic]); await out.finalize(); await done(new Uint8Array(t.buffer), i, n);
    } catch (e) { try { await out.cancel(); } catch {} throw e; } finally { inp.dispose(); }
  }
}
// YMM4のプロジェクトで動画のない時間を埋める、真っ黒で音のない動画
export async function black(sec, signal, prog) {
  const cv = canvas(320, 180), g = cv.getContext('2d', { alpha: false }), t = new MB.BufferTarget(), out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: 'in-memory' }), target: t }), vs = new MB.CanvasSource(cv, { codec: 'avc', bitrate: 1e5, keyFrameInterval: 2 }), n = Math.ceil(sec * 10);
  out.addVideoTrack(vs, { frameRate: 10 }); await out.start(); g.fillRect(0, 0, 320, 180); for (let i = 0; i < n; i++) { stopIf(signal); await vs.add(i / 10, .1); if (i % 50 == 0) prog?.(i / n); } vs.close(); await out.finalize(); return new File([t.buffer], 'black.mp4', { type: 'video/mp4' });
}
export async function support() {
  const no = []; if (!('VideoDecoder' in self) || !('VideoEncoder' in self)) no.push('映像'); return no;
}
/* job = {W,H,fps,fit, clips:[{file,m,in,out,speed,vol,tracks}], audio:[{file,m,t,in,out,vol,loop,fi,fo}], caps:[配置済みの字幕], unit:1080座標からの倍率, cells, blur} */
export async function render(job, signal, prog) {
  const { W, H, fps } = job, cv = canvas(W, H), g = cv.getContext('2d', { alpha: false }), px = W * H;
  const rate = Math.round(clamp(px * fps * .12, 4e6, 60e6)), full = { width: W, height: H, bitrate: rate };
  const codec = await MB.canEncodeVideo('avc', full) ? 'avc' : await MB.canEncodeVideo('hevc', full) ? 'hevc' : null; if (!codec) throw Error('このスマホでは、この画質の動画を書き出せません。画質を下げて試してください。');
  // 音はかならずAACにする（写真アプリやSNSで開けるMP4にするため）。端末にAACの書き出しがなければ、付属のものを使う
  const ac = 'aac', aacOk = () => MB.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 192000 }); if (!await aacOk()) { globalThis[Symbol.for('@mediabunny/aac-encoder:workerUrl')] = new URL('lib/mediabunny-aac-encoder.worker.js', location.href).href; (await import('./lib/mediabunny-aac-encoder.min.mjs')).registerAacEncoder(); if (!await aacOk()) throw Error('このスマホでは、動画の音を書き出せませんでした。'); }
  // 長い動画でもメモリが足りなくならないように、できあがりは端末の一時保存領域へ直接書く
  let target, file = null, ws = null; const name = 'export.mp4';
  try { const dir = await navigator.storage.getDirectory(); await dir.removeEntry(name).catch(() => {}); file = await dir.getFileHandle(name, { create: true }); ws = await file.createWritable(); target = new MB.StreamTarget(ws, { chunked: true, chunkSize: 4 << 20 }); } catch { file = null; target = new MB.BufferTarget(); }
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: false }), target }), vs = new MB.CanvasSource(cv, { codec, bitrate: rate, keyFrameInterval: 2, latencyMode: 'quality' }), as = new MB.AudioBufferSource({ codec: ac, bitrate: 192000 });
  out.addVideoTrack(vs, { frameRate: fps }); out.addAudioTrack(as);
  const segs = []; let t = 0, end = 0; for (const c of job.clips) { end += (c.out - c.in) / c.speed; const n = Math.max(1, Math.round(end * fps) - t); segs.push({ c, f0: t, n }); t += n; } const total = t, len = Math.round(total / fps * RATE);
  const tracks = [...segs.map(({ c, f0, n }) => ({ a: Math.round(f0 / fps * RATE), b: Math.round((f0 + n) / fps * RATE), vol: c.vol, make: () => c.m.audio && c.vol > 0 ? reader(c.file, c.in, c.m.dur) : null, speed: c.speed })), ...job.audio.map(q => { const a = Math.round(q.t * RATE), span = Math.min(len - a, q.loop ? Math.round((q.len ?? 1e6) * RATE) : Math.round((q.out - q.in) * RATE)); return { a, b: a + span, vol: q.vol, fi: q.fi * RATE, fo: q.fo * RATE, speed: 1, make: () => reader(q.file, q.in, q.loop ? q.m.dur : q.out, q.loop) }; })].filter(q => q.b > q.a);
  const lim = limiter(); let done = 0;
  const sound = async to => { // toまでの音をまぜて渡す
    while (done < Math.min(to, len)) {
      stopIf(signal); const n = Math.min(RATE, len - done), mix = await blend(tracks, done, n);
      lim(mix); const ab = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: RATE }); ab.copyToChannel(mix[0], 0); ab.copyToChannel(mix[1], 1); await as.add(ab); done += n;
    }
  };
  const [CW, CH] = job.base, caps = job.caps.map(x => ({ ...x, pics: null, pk: 0 }));
  try {
    await out.start(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    const held = canvas(W, H), hg = held.getContext('2d', { alpha: false });
    for (const { c, f0, n } of segs) {
      const inp = open(c.file), z = place(c.m.w, c.m.h, W, H, job.fit), ts = Array.from({ length: n }, (_, i) => clamp(c.in + i / fps * c.speed, 0, Math.max(0, c.m.dur - .001))); let i = 0;
      try {
        for await (const s of new MB.VideoSampleSink(await inp.getPrimaryVideoTrack()).samplesAtTimestamps(ts)) {
          stopIf(signal); const T = (f0 + i) / fps;
          if (s) { hg.fillStyle = '#000'; hg.fillRect(0, 0, W, H); s.draw(hg, z.ox, z.oy, z.kw, z.kh); s.close(); }
          g.drawImage(held, 0, 0);
          const L = c.tracks.filter(q => ts[i] >= q.s && ts[i] <= q.e).map(q => ({ rect: q.rect, f: boxAt(q.b, ts[i]) }));
          if (L.length) { const ref = view(held, z); mosaic(g, ref.src, ref.w, ref.h, z, L, job.cells, job.blur); }
          for (const k of caps) { const on = T >= k.a - 1e-4 && T < k.b - 1e-4; if (on) show(g, k, T, job.unit, CW, CH); else if (k.pics) free(k); }
          await sound((T + 1) * RATE); await vs.add(T, 1 / fps); i++; prog?.((f0 + i) / total);
        }
      } finally { inp.dispose(); }
    }
    await sound(len); vs.close(); as.close(); await out.finalize();
  } catch (e) { for (const q of tracks) await q.rd?.close(); try { await out.cancel(); } catch {} if (e instanceof Cancelled) throw e; if (/quota|space/i.test(e.name + e.message)) throw Error('スマホの空き容量が足りません。空きを増やしてから、もう一度書き出してください。'); throw e; }
  if (file) { const f = await file.getFile(); return f.slice(0, f.size, 'video/mp4'); } return new Blob([target.buffer], { type: 'video/mp4' });
}
// 置いたあとの画面全体から、元の絵の範囲だけを切り出したもの（はみ出す合わせ方でも位置がずれないように）
let V = null;
function view(held, z) { V ??= canvas(); const w = Math.round(z.kw), h = Math.round(z.kh); if (V.width != w || V.height != h) { V.width = w; V.height = h; } V.getContext('2d').drawImage(held, -z.ox, -z.oy); return { src: V, w, h }; }
