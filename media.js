// 動画と音の読み込み、書き出し。読み書きには mediabunny と、ブラウザの WebCodecs を使う。
import * as MB from './lib/mediabunny.min.mjs';
import { canvas, clamp, place, mosaic, boxAt, show, free } from './draw.js';
export class Cancelled extends Error {}
const stopIf = s => { if (s?.aborted) throw new Cancelled(); };
const open = f => new MB.Input({ source: new MB.BlobSource(f), formats: MB.ALL_FORMATS });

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
// 音の速さ（標本化周波数）を変える。折り返しの雑音が出ないように、窓つきsincで補間する
class Resampler {
  constructor(from, to, ch) { this.r = from / to; this.ch = ch; const c = Math.min(1, to / from) * .94, R = this.R = Math.ceil(12 / c), P = this.P = 128; this.tab = Array.from({ length: P + 1 }, (_, p) => { const t = new Float32Array(R * 2); let s = 0; for (let i = 0; i < R * 2; i++) { const x = i - R + 1 - p / P, w = Math.abs(x) >= R ? 0 : .5 + .5 * Math.cos(Math.PI * x / R); s += t[i] = (x ? Math.sin(Math.PI * x * c) / (Math.PI * x) : c) * w; } for (let i = 0; i < t.length; i++) t[i] /= s; return t; }); this.buf = Array.from({ length: ch }, () => new Float32Array(R)); this.base = -R; this.n = 0; }
  push(inp, end) {
    const { r, R, P, tab, ch } = this, len = inp[0].length + (end ? R + 1 : 0);
    this.buf = this.buf.map((b, c) => { const o = new Float32Array(b.length + len); o.set(b); o.set(inp[c], b.length); return o; });
    const top = this.base + this.buf[0].length; let cnt = 0; while (Math.floor((this.n + cnt) * r) + R < top) cnt++;
    const out = Array.from({ length: ch }, () => new Float32Array(cnt));
    for (let i = 0; i < cnt; i++) { const p = (this.n + i) * r, q = Math.floor(p), t = tab[Math.round((p - q) * P)], a = q - R + 1 - this.base; for (let c = 0; c < ch; c++) { const b = this.buf[c]; let s = 0; for (let j = 0; j < t.length; j++) s += b[a + j] * t[j]; out[c][i] = s; } }
    this.n += cnt; const drop = clamp(Math.floor(this.n * r) - R - this.base, 0, this.buf[0].length); this.buf = this.buf.map(b => b.slice(drop)); this.base += drop; return out;
  }
}
// iOS 26より前のiPhoneには AudioDecoder がないので、音の部分だけを取り出して decodeAudioData で読む
const oldWay = async a => !await a.canDecode() && ['aac', 'mp3'].includes(await a.getCodec()), canHear = async a => await a.canDecode() || await oldWay(a);
async function* buffersOld(track, from, to) {
  const codec = await track.getCodec(), sr = await track.getSampleRate(), sink = new MB.EncodedPacketSink(track), cfg = await track.getDecoderConfig(); let p = await sink.getPacket(from) ?? await sink.getFirstPacket();
  while (p && p.timestamp < to) {
    const L = []; for (let q = p; q && q.timestamp < to && L.length < 1000; q = await sink.getNextPacket(q)) L.push(q);
    // 切れ目で音が乱れないように、前後に少し余分につけて読み、あとで落とす
    const z = L[L.length - 1], next = await sink.getNextPacket(z), first = L[0].timestamp, end = z.timestamp + z.duration, all = []; for (let q = await sink.getPacket(first - .1); q && q.timestamp < first; q = await sink.getNextPacket(q)) all.push(q); all.push(...L); if (next) all.push(next);
    const out = new MB.Output({ format: codec == 'aac' ? new MB.AdtsOutputFormat() : new MB.Mp3OutputFormat({ xingHeader: false }), target: new MB.BufferTarget() }), src = new MB.EncodedAudioPacketSource(codec); out.addAudioTrack(src); await out.start(); const t0 = all[0].timestamp; let k = 0; for (const q of all) await src.add(q.clone({ timestamp: Math.max(0, q.timestamp - t0) }), k++ ? undefined : { decoderConfig: cfg }); await out.finalize();
    const b = await new OfflineAudioContext(1, 1, sr).decodeAudioData(out.target.buffer), a = Math.round((first - t0) * sr), n = Math.min(b.length - a, Math.round((end - first) * sr));
    if (n > 0) { const o = new AudioBuffer({ length: n, numberOfChannels: b.numberOfChannels, sampleRate: sr }); for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).subarray(a, a + n), c); yield { buffer: o, timestamp: first }; }
    p = next;
  }
}
// from秒からの音を、すきまを無音で埋めながら、決まった速さ（rate）で順に返す
async function* pcm(track, from, to, rate, ch) {
  const list = await oldWay(track) ? buffersOld(track, from, to) : new MB.AudioBufferSink(track).buffers(from, to); let rs = null, sr = 0, pos = 0;
  for await (const { buffer: b, timestamp: ts } of list) {
    if (!rs) { sr = b.sampleRate; rs = new Resampler(sr, rate, ch); }
    let a = Math.round((ts - from) * sr), cut = 0; if (a < pos) { cut = pos - a; a = pos; } if (cut >= b.length) continue;
    if (a > pos + 64) { yield rs.push(Array.from({ length: ch }, () => new Float32Array(a - pos))); pos = a; }
    const src = Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c).subarray(cut)); let d;
    if (ch == 1) { d = [new Float32Array(src[0].length)]; const n = Math.min(2, src.length); for (let c = 0; c < n; c++) for (let i = 0; i < d[0].length; i++) d[0][i] += src[c][i] / n; }
    else if (src.length >= 6) d = [0, 1].map(k => src[k].map((v, i) => .7 * v + .5 * src[2][i] + .4 * src[4 + k][i])); else d = [src[0], src[1] ?? src[0]];
    pos += d[0].length; yield rs.push(d);
  }
  if (rs) yield rs.push(Array.from({ length: ch }, () => new Float32Array(0)), true);
}
// 文字起こし用の音（16kHz・モノラル）と、波形の表示に使う大きさ
export async function voice16k(file, m, signal, prog) {
  const inp = open(file), out = new Float32Array(Math.ceil(m.dur * 16000)); let n = 0;
  try { for await (const [b] of pcm(await inp.getPrimaryAudioTrack(), 0, m.dur, 16000, 1)) { stopIf(signal); const c = Math.min(b.length, out.length - n); if (c <= 0) break; out.set(c < b.length ? b.subarray(0, c) : b, n); n += c; prog?.(n / out.length); } } finally { inp.dispose(); }
  return out;
}
export function peaksOf(x) { const o = []; for (let i = 0; i < x.length; i += 800) { let p = 0; for (let j = i; j < Math.min(x.length, i + 800); j += 2) p = Math.max(p, Math.abs(x[j])); o.push(+Math.sqrt(p).toFixed(2)); } return o; }

const RATE = 48000;
// 音の高さを変えずに速さを変える（WSOLA）。readは「n個ぶんの音」を返す関数
function stretch(read, speed) {
  if (Math.abs(speed - 1) < .001) return read;
  const N = 1920, H = N / 2, SK = 420, win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)); let buf = [new Float32Array(0), new Float32Array(0)], base = 0, k = 0, prev = null, tail = [new Float32Array(H), new Float32Array(H)], ready = [new Float32Array(0), new Float32Array(0)];
  const need = async e => { if (base + buf[0].length < e) { const x = await read(Math.max(9600, e - base - buf[0].length)); buf = buf.map((b, c) => { const o = new Float32Array(b.length + x[c].length); o.set(b); o.set(x[c], b.length); return o; }); } };
  const step = async () => {
    const ideal = Math.round(k * H * speed); await need(ideal + SK + N * 2); let at = ideal;
    if (prev != null) { const ref = prev + H - base; let best = -Infinity; const sc = d => { const p = ideal + d - base; if (p < 0) return -Infinity; let ab = 0, bb = 1e-6; for (let i = 0; i < H; i += 6) { const u = buf[0][ref + i] + buf[1][ref + i], v = buf[0][p + i] + buf[1][p + i]; ab += u * v; bb += v * v; } return ab / Math.sqrt(bb); }; let bd = 0; for (let d = -SK; d <= SK; d += 6) { const s = sc(d); if (s > best) { best = s; bd = d; } } for (let d = bd - 5; d <= bd + 5; d++) { const s = sc(d); if (s > best) { best = s; bd = d; } } at = ideal + bd; }
    const p = at - base, o = [0, 1].map(c => { const r = new Float32Array(H); for (let i = 0; i < H; i++) { r[i] = tail[c][i] + buf[c][p + i] * (prev == null ? 1 : win[i]); tail[c][i] = buf[c][p + H + i] * win[H + i]; } return r; });
    prev = at; k++; const drop = Math.max(0, Math.min(at, Math.round(k * H * speed) - SK) - base - 10); if (drop > 48000) { buf = buf.map(b => b.slice(drop)); base += drop; } return o;
  };
  return async n => { while (ready[0].length < n) { const s = [ready]; let c = ready[0].length; while (c < n) { const o = await step(); s.push(o); c += H; } ready = [0, 1].map(ch => { const r = new Float32Array(c); let p = 0; for (const o of s) { r.set(o[ch], p); p += o[ch].length; } return r; }); } const r = ready.map(b => b.slice(0, n)); ready = ready.map(b => b.slice(n)); return r; };
}
// 素材の from秒から、必要な数だけ順に音を取り出す。loopなら終わりまで来たら頭に戻る
function reader(file, from, dur, loop) {
  const inp = open(file); let it = null, q = [new Float32Array(0), new Float32Array(0)], over = false;
  const next = async () => { it ??= pcm(await inp.getPrimaryAudioTrack(), from, dur, RATE, 2); const r = await it.next(); if (!r.done) return r.value; if (loop && from < dur) { from = 0; it = null; return null; } over = true; return null; };
  return { async read(n) { const parts = [q]; let c = q[0].length; while (c < n && !over) { const b = await next(); if (b) { parts.push(b); c += b[0].length; } } const all = [0, 1].map(ch => { const o = new Float32Array(Math.max(c, n)); let p = 0; for (const x of parts) { o.set(x[ch], p); p += x[ch].length; } return o; }); q = all.map(b => b.slice(n, Math.max(c, n))); return all.map(b => b.subarray(0, n)); }, async close() { try { await it?.return(); } catch {} inp.dispose(); } };
}
// 音割れしないように、大きすぎるところだけ下げる
function limiter() { let g = 1; const S = 240; return ([l, r]) => { const n = Math.ceil(l.length / S), t = new Float32Array(n + 1).fill(1); for (let i = 0; i < n; i++) { let p = 0; for (let j = i * S; j < Math.min(l.length, (i + 1) * S); j++) p = Math.max(p, Math.abs(l[j]), Math.abs(r[j])); const w = p > .97 ? .97 / p : 1; t[i] = Math.min(t[i], w); if (i) t[i - 1] = Math.min(t[i - 1], w); } for (let i = 0; i < n; i++) { const to = Math.min(t[i], g + .02), a = g; for (let j = 0; j < S && i * S + j < l.length; j++) { const k = to < a ? Math.min(a, a + (to - a) * Math.min(1, j / 48)) : a + (to - a) * j / S, x = i * S + j; l[x] = clamp(l[x] * k, -.99, .99); r[x] = clamp(r[x] * k, -.99, .99); } g = to; } }; }

// ---------- 書き出し ----------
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
  const tracks = [...segs.map(({ c, f0, n }) => ({ a: Math.round(f0 / fps * RATE), b: Math.round((f0 + n) / fps * RATE), vol: c.vol, make: () => c.m.audio && c.vol > 0 ? reader(c.file, c.in, c.m.dur) : null, speed: c.speed })), ...job.audio.map(q => { const a = Math.round(q.t * RATE), span = q.loop ? len - a : Math.min(len - a, Math.round((q.out - q.in) * RATE)); return { a, b: a + span, vol: q.vol, fi: q.fi * RATE, fo: q.fo * RATE, speed: 1, make: () => reader(q.file, q.in, q.loop ? q.m.dur : q.out, q.loop) }; })].filter(q => q.b > q.a);
  const lim = limiter(); let done = 0;
  const sound = async to => { // toまでの音をまぜて渡す
    while (done < Math.min(to, len)) {
      stopIf(signal); const n = Math.min(RATE, len - done), mix = [new Float32Array(n), new Float32Array(n)];
      for (const q of tracks) { const a = Math.max(q.a, done), b = Math.min(q.b, done + n); if (b <= a) continue; if (!q.go) { q.rd = q.make(); q.go = q.rd ? stretch(k => q.rd.read(k), q.speed) : async () => null; } const x = await q.go(b - a); if (x) for (let i = 0; i < b - a; i++) { const d = a + i - q.a; let v = q.vol; if (q.fi) v *= Math.min(1, d / q.fi); if (q.fo) v *= clamp((q.b - q.a - d) / q.fo, 0, 1); if (!q.fi && !q.fo) v *= Math.min(1, d / 96, (q.b - q.a - d) / 96); mix[0][a - done + i] += x[0][i] * v; mix[1][a - done + i] += x[1][i] * v; } if (q.b <= done + n) { await q.rd?.close(); q.rd = null; } }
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
