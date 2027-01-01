// 音の読み込み、速さの変更、まぜ合わせ。画面のない裏方（mix.js）からも使うので、画面の機能は使わない
import * as MB from './lib/mediabunny.min.mjs';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const open = f => new MB.Input({ source: new MB.BlobSource(f), formats: MB.ALL_FORMATS });
// 音の速さ（標本化周波数）を変える。折り返しの雑音が出ないように、窓つきsincで補間する
class Resampler {
  constructor(from, to, ch) { this.r = from / to; this.ch = ch; const c = Math.min(1, to / from) * .94, R = this.R = Math.ceil(12 / c), P = this.P = 128; this.tab = Array.from({ length: P + 1 }, (_, p) => { const t = new Float32Array(R * 2); let s = 0; for (let i = 0; i < R * 2; i++) { const x = i - R + 1 - p / P, w = Math.abs(x) >= R ? 0 : .5 + .5 * Math.cos(Math.PI * x / R); s += t[i] = (x ? Math.sin(Math.PI * x * c) / (Math.PI * x) : c) * w; } for (let i = 0; i < t.length; i++) t[i] /= s; return t; }); this.buf = Array.from({ length: ch }, () => new Float32Array(R)); this.base = -R; this.n = 0; }
  push(inp, end) {
    if (this.r == 1) return inp;
    const { r, R, P, tab, ch } = this, len = inp[0].length + (end ? R + 1 : 0);
    this.buf = this.buf.map((b, c) => { const o = new Float32Array(b.length + len); o.set(b); o.set(inp[c], b.length); return o; });
    const top = this.base + this.buf[0].length; let cnt = 0; while (Math.floor((this.n + cnt) * r) + R < top) cnt++;
    const out = Array.from({ length: ch }, () => new Float32Array(cnt));
    for (let i = 0; i < cnt; i++) { const p = (this.n + i) * r, q = Math.floor(p), t = tab[Math.round((p - q) * P)], a = q - R + 1 - this.base; for (let c = 0; c < ch; c++) { const b = this.buf[c]; let s = 0; for (let j = 0; j < t.length; j++) s += b[a + j] * t[j]; out[c][i] = s; } }
    this.n += cnt; const drop = clamp(Math.floor(this.n * r) - R - this.base, 0, this.buf[0].length); this.buf = this.buf.map(b => b.slice(drop)); this.base += drop; return out;
  }
}
// iOS 26より前のiPhoneには AudioDecoder がないので、音の部分だけを取り出して decodeAudioData で読む
export const oldWay = async a => !await a.canDecode() && ['aac', 'mp3'].includes(await a.getCodec()), canHear = async a => await a.canDecode() || await oldWay(a);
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
// 復号した音を、扱いやすい形で順に返す
async function* decoded(track, from, to) { for await (const s of new MB.AudioSampleSink(track).samples(from, to)) { const D = Array.from({ length: s.numberOfChannels }, (_, c) => { const o = new Float32Array(s.numberOfFrames); s.copyTo(o, { planeIndex: c, format: 'f32-planar' }); return o; }), b = { sampleRate: s.sampleRate, length: s.numberOfFrames, numberOfChannels: s.numberOfChannels, getChannelData: c => D[c] }, timestamp = s.timestamp; s.close(); yield { buffer: b, timestamp }; } }
export async function* pcm(track, from, to, rate, ch) {
  const list = await oldWay(track) ? buffersOld(track, from, to) : decoded(track, from, to); let rs = null, sr = 0, pos = 0;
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

export const RATE = 48000;
// 音の高さを変えずに速さを変える（WSOLA）。readは「n個ぶんの音」を返す関数
export function stretch(read, speed) {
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
const KEEP = new WeakMap(); // プレビューでは、同じファイルを何度も開き直さない
export function reader(file, from, dur, loop, keep) {
  let inp = keep ? KEEP.get(file) : null; if (!inp) { inp = open(file); if (keep) KEEP.set(file, inp); } let it = null, q = [new Float32Array(0), new Float32Array(0)], over = false;
  const next = async () => { it ??= pcm(await inp.getPrimaryAudioTrack(), from, dur, RATE, 2); const r = await it.next(); if (!r.done) return r.value; if (loop && from < dur) { from = 0; it = null; return null; } over = true; return null; };
  return { async read(n) { const parts = [q]; let c = q[0].length; while (c < n && !over) { const b = await next(); if (b) { parts.push(b); c += b[0].length; } } const all = [0, 1].map(ch => { const o = new Float32Array(Math.max(c, n)); let p = 0; for (const x of parts) { o.set(x[ch], p); p += x[ch].length; } return o; }); q = all.map(b => b.slice(n, Math.max(c, n))); return all.map(b => b.subarray(0, n)); }, async close() { try { await it?.return(); } catch {} if (!keep) inp.dispose(); } };
}
// 音割れしないように、大きすぎるところだけ下げる
export function limiter() { let g = 1; const S = 240; return ([l, r]) => { const n = Math.ceil(l.length / S), t = new Float32Array(n + 1).fill(1); for (let i = 0; i < n; i++) { let p = 0; for (let j = i * S; j < Math.min(l.length, (i + 1) * S); j++) p = Math.max(p, Math.abs(l[j]), Math.abs(r[j])); const w = p > .97 ? .97 / p : 1; t[i] = Math.min(t[i], w); if (i) t[i - 1] = Math.min(t[i - 1], w); } for (let i = 0; i < n; i++) { const to = Math.min(t[i], g + .02), a = g; for (let j = 0; j < S && i * S + j < l.length; j++) { const k = to < a ? Math.min(a, a + (to - a) * Math.min(1, j / 48)) : a + (to - a) * j / S, x = i * S + j; l[x] = clamp(l[x] * k, -.99, .99); r[x] = clamp(r[x] * k, -.99, .99); } g = to; } }; }

// 重なった音をまぜる。tracks = [{a, b（始まりと終わり、サンプル数）, vol, fi, fo, speed, make(頭から何サンプル目か)}]
export async function blend(tracks, done, n) {
  const mix = [new Float32Array(n), new Float32Array(n)];
  for (const q of tracks) { const a = Math.max(q.a, done), b = Math.min(q.b, done + n); if (b <= a) continue; if (!q.go) { q.rd = q.make(a - q.a); q.go = q.rd ? stretch(k => q.rd.read(k), q.speed) : async () => null; } const x = await q.go(b - a); if (x) for (let i = 0; i < b - a; i++) { const d = a + i - q.a; let v = q.vol; if (q.fi) v *= Math.min(1, d / q.fi); if (q.fo) v *= clamp((q.b - q.a - d) / q.fo, 0, 1); if (!q.fi && !q.fo) v *= Math.min(1, d / 96, (q.b - q.a - d) / 96); mix[0][a - done + i] += x[0][i] * v; mix[1][a - done + i] += x[1][i] * v; } if (q.b <= done + n) { await q.rd?.close(); q.rd = null; } }
  return mix;
}
// プレビューの音。書き出しと同じ方法で、from秒から先を少しずつまぜて返す。カットのつなぎ目も1サンプルのずれもなく続く
export function mixer(clips, audio, total, from) {
  const len = Math.round(total * RATE), tracks = [], lim = limiter(); let t = 0, done = Math.round(from * RATE), shut = false;
  for (const c of clips) { const a = Math.round(t * RATE); t += (c.out - c.in) / c.speed; tracks.push({ a, b: Math.round(t * RATE), vol: c.vol, speed: c.speed, make: o => c.file && c.m.audio && c.vol > 0 ? reader(c.file, c.in + o / RATE * c.speed, c.m.dur, false, true) : null }); }
  for (const q of audio) { const a = Math.round(q.t * RATE), span = Math.min(len - a, q.loop ? Math.round((q.len ?? 1e6) * RATE) : Math.round((q.out - q.in) * RATE)); tracks.push({ a, b: a + span, vol: q.vol, fi: q.fi * RATE, fo: q.fo * RATE, speed: 1, make: o => q.file ? reader(q.file, q.loop ? (q.in + o / RATE) % q.m.dur : q.in + o / RATE, q.loop ? q.m.dur : q.out, q.loop, true) : null }); }
  return { async next(sec) { const n = Math.min(Math.round(sec * RATE), len - done); if (n <= 0 || shut) return null; const mix = await blend(tracks, done, n); lim(mix); done += n; return mix; }, async close() { shut = true; for (const q of tracks) { await q.rd?.close(); q.rd = null; } } };
}

