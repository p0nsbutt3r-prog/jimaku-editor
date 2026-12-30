// AIの処理（文字起こし、声と顔の見分け）。画面が固まらないように別の場所（Worker）で動かす。
// 使い終わったら画面側がWorkerごと閉じて、メモリをすべて返す。
'use strict';
// iPhoneでは、AI用のメモリを4GBまで伸ばせる形で頼むと断られることがあるので、上限を下げて頼む
{ const O = WebAssembly.Memory; const M = function (o) { if (!o?.shared || !(o.maximum > 20000)) return new O(o); let e; for (const maximum of [24576, 16384, 12288, 8192]) try { const m = new O({ ...o, maximum }); m.buffer; self.pages = maximum; return m; } catch (x) { e = x; } throw e; }; M.prototype = O.prototype; WebAssembly.Memory = M; }
importScripts('lib/ort.wasm.min.js');
ort.env.wasm.numThreads = +new URLSearchParams(location.search).get('t') || 1; ort.env.logLevel = 'error';
ort.env.wasm.wasmPaths = new URL('lib/', location.href).href;
const SR = 16000;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- モデルの読み込み ----------
const FILES = {
  hear: [['hear-graph.onnx.gz.bin'], 5567106, ['hear.onnx.0', 'hear.onnx.1', 'hear.onnx.2', 'hear.onnx.3', 'hear.onnx.4', 'hear.onnx.5'], 154670139], // 重みは別に渡すと、使うメモリが半分で済む
  hearDec: [['hear-dec.onnx.bin'], 2959337], hearJoin: [['hear-join.onnx.bin'], 2696970],
  voice: [['voice.onnx.bin'], 28281165], overlap: [['voice-overlap.onnx.bin'], 5986908], separate: [['voice-separate.onnx.bin'], 9074302],
  faceDet: [['face-detect.onnx.bin'], 232589], faceId: [['face-id.onnx.0.bin', 'face-id.onnx.1.bin'], 38696353]
};
const loaded = {};
let report = () => {};
async function grab(name, onBytes) {
  const url = new URL('ai/' + name, location.href).href;
  let store = null;
  try { store = await caches.open('jimaku-ai-1'); const hit = await store.match(url); if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); onBytes(b.length, true); return b; } } catch { store = null; }
  for (let tryN = 0; ; tryN++) {
    let got = 0;
    try {
      const r = await fetch(url);
      if (!r.ok) throw Error(String(r.status));
      const parts = [], rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onBytes(value.length, false); }
      const out = new Uint8Array(got); let p = 0; for (const x of parts) { out.set(x, p); p += x.length; }
      if (store) try { await store.put(url, new Response(out)); } catch {}
      return out;
    } catch (e) {
      onBytes(-got, false);
      if (tryN >= 3) throw Error('AIのダウンロードに失敗しました。通信できる場所で、もう一度押してください。続きから始まります。');
      await new Promise(r => setTimeout(r, 1500 * (tryN + 1)));
    }
  }
}
async function need(...names) {
  names = names.filter(n => !loaded[n]);
  const total = names.reduce((s, n) => s + FILES[n][1] + (FILES[n][3] ?? 0), 0); let done = 0, net = false;
  for (const n of names) {
    let buf = new Uint8Array(FILES[n][1]), p = 0, ext = []; const count = (k, cached) => { done += k; net ||= !cached; report(net ? 100 * done / total : null, net ? `AIをダウンロードしています（初回だけ）${Math.round(done / 1e6)} / ${Math.round(total / 1e6)} MB` : 'AIを準備しています'); };
    for (const f of FILES[n][0]) {
      const b = FILES[n][0].length > 1 ? await grab(f, count) : (buf = await grab(f, count));
      if (FILES[n][0].length == 1) { p = b.length; break; }
      if (p + b.length > buf.length) throw Error('AIのファイルが正しく読み込めませんでした');
      buf.set(b, p); p += b.length;
    }
    if (p != FILES[n][1]) throw Error('AIのファイルが正しく読み込めませんでした');
    for (const f of FILES[n][2] ?? []) ext.push({ path: f, data: await grab(f + '.bin', count) });
    if (ext.length && ext.reduce((s, x) => s + x.data.length, 0) != FILES[n][3]) throw Error('AIのファイルが正しく読み込めませんでした');
    if (FILES[n][0][0].endsWith('.gz.bin')) buf = new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    report(null, 'AIを準備しています');
    loaded[n] = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: n != 'separate', ...(ext.length ? { externalData: ext } : {}), ...(n == 'separate' ? { executionMode: 'parallel' } : {}) /* parallelにしないと、このAIだけ準備に40秒以上かかる */ });
    buf = ext = null;
  }
}
async function release(...names) { for (const n of names) if (loaded[n]) { await loaded[n].release(); delete loaded[n]; } }
const F = (d, s) => new ort.Tensor('float32', d, s);
const I = (d, s) => new ort.Tensor('int64', BigInt64Array.from(d, BigInt), s);
async function run(name, feeds) { const r = await loaded[name].run(feeds); for (const k in feeds) feeds[k].dispose(); return r; }

// ---------- ベクトル ----------
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const norm = v => { const n = Math.sqrt(dot(v, v)); return n < 1e-9 ? v : v.map(x => x / n); };
function mean(items) { let s = null; for (const [v, w] of items) { s ??= new Float32Array(v.length); for (let i = 0; i < s.length; i++) s[i] += v[i] * w; } return s ? norm(s) : null; }
const maxBy = (l, f) => { let b, s = -Infinity; for (const x of l) { const v = f(x); if (v > s) { s = v; b = x; } } return b; };
const sum = (l, f) => l.reduce((s, x) => s + f(x), 0);
const L = r => r.e - r.s;

// ---------- 音の特徴量（Kaldi互換 80次元） ----------
const WIN = Float32Array.from({ length: 400 }, (_, i) => (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 399)) ** 0.85);
const FC = new Float32Array(256), FS = new Float32Array(256), REV = new Uint16Array(512);
for (let i = 0; i < 256; i++) { FC[i] = Math.cos(-2 * Math.PI * i / 512); FS[i] = Math.sin(-2 * Math.PI * i / 512); }
for (let i = 0; i < 512; i++) { let r = 0; for (let b = 0; b < 9; b++) if (i >> b & 1) r |= 1 << (8 - b); REV[i] = r; }
const banks = {};
function bank(high) {
  return banks[high] ??= (() => {
    const mel = f => 1127 * Math.log(1 + f / 700), lo = mel(20), st = (mel(high) - lo) / 81, out = [];
    for (let b = 0; b < 80; b++) { const l = lo + b * st, c = l + st, r = c + st, w = []; let k0 = -1; for (let k = 0; k < 256; k++) { const m = mel(k * SR / 512); if (m <= l || m >= r) continue; if (k0 < 0) k0 = k; w.push(m <= c ? (m - l) / st : (r - m) / st); } out.push([Math.max(0, k0), Float32Array.from(w)]); }
    return out;
  })();
}
function fbank(x, forHear) {
  const N = x.length, T = forHear ? Math.floor((N + 80) / 160) : N < 400 ? 0 : 1 + Math.floor((N - 400) / 160), out = new Float32Array(T * 80);
  const re = new Float32Array(512), im = new Float32Array(512), pw = new Float32Array(257), b = new Float32Array(400), mb = bank(forHear ? 7600 : 8000);
  for (let t = 0; t < T; t++) {
    const o = forHear ? t * 160 + 80 - 200 : t * 160; let m = 0;
    for (let i = 0; i < 400; i++) { let j = o + i; if (j < 0) j = -j - 1; if (j >= N) j = 2 * N - 1 - j; m += b[i] = x[clamp(j, 0, N - 1)]; }
    m /= 400; for (let i = 0; i < 400; i++) b[i] -= m;
    for (let i = 399; i > 0; i--) b[i] -= .97 * b[i - 1]; b[0] -= .97 * b[0];
    re.fill(0); im.fill(0); for (let i = 0; i < 400; i++) re[REV[i]] = b[i] * WIN[i];
    for (let n = 2; n <= 512; n <<= 1) { const h = n >> 1, s = 512 / n; for (let i = 0; i < 512; i += n) for (let k = 0; k < h; k++) { const wr = FC[k * s], wi = FS[k * s], p = i + k, q = p + h, ur = re[q] * wr - im[q] * wi, ui = re[q] * wi + im[q] * wr; re[q] = re[p] - ur; im[q] = im[p] - ui; re[p] += ur; im[p] += ui; } }
    for (let k = 0; k < 257; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
    for (let k = 0; k < 80; k++) { const [a, w] = mb[k]; let s = 0; for (let i = 0; i < w.length; i++) s += w[i] * pw[a + i]; out[t * 80 + k] = Math.log(Math.max(s, 1.1920929e-7)); }
  }
  if (!forHear) for (let k = 0; k < 80 && T; k++) { let m = 0; for (let t = 0; t < T; t++) m += out[t * 80 + k]; m /= T; for (let t = 0; t < T; t++) out[t * 80 + k] -= m; }
  return [out, T];
}

// ---------- 音量をそろえる ----------
function level(x) {
  const B = 1600, n = Math.floor(x.length / B); if (!n) return x;
  const lv = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0; for (let j = i * B; j < (i + 1) * B; j++) s += x[j] * x[j]; lv[i] = Math.sqrt(s / B); }
  const so = lv.filter(v => v > 1e-5).sort(); if (!so.length) return x;
  const lim = Math.min(60, Math.max(.004 / Math.max(so[Math.floor(so.length / 10)], 1e-5), 1)), g = new Float32Array(n), sm = new Float32Array(n);
  for (let i = 0; i < n; i++) { let l = 1e-5; for (let j = Math.max(0, i - 5); j <= Math.min(n - 1, i + 5); j++) l = Math.max(l, lv[j]); g[i] = Math.log(clamp(.08 / l, .1, lim)); }
  for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++, w++) s += g[j]; sm[i] = Math.exp(s / w); }
  for (let i = 0; i < x.length; i++) { const p = clamp((i - B / 2) / B, 0, n - 1), k = p | 0; x[i] = clamp(x[i] * (sm[k] + (sm[Math.min(k + 1, n - 1)] - sm[k]) * (p - k)), -1, 1); }
  return x;
}

// ---------- いつ、何人が話しているか ----------
async function speechMap(x, prog) {
  const W = SR * 10, H = SR * 5; let sp, ov, wt, step;
  for (let a = 0; a == 0 || a + W - H < x.length; a += H) {
    prog?.(a / x.length);
    const y = new Float32Array(W); y.set(x.subarray(a, Math.min(x.length, a + W)));
    const r = await run('overlap', { [loaded.overlap.inputNames[0]]: F(y, [1, 1, W]) }), o = r[loaded.overlap.outputNames[0]], n = o.dims[1], c = o.dims[2], d = o.data;
    if (!sp) { step = 10 / n; const k = Math.floor(x.length / SR / step) + n * 2; sp = new Float32Array(k); ov = new Float32Array(k); wt = new Float32Array(k); }
    const off = Math.round(a / SR / step);
    for (let i = 0; i < n; i++) { const e = Math.min(1, (Math.min(i, n - 1 - i) + 1) / (n * .2)), q = i * c; sp[off + i] += (1 - Math.exp(d[q])) * e; ov[off + i] += (Math.exp(d[q + 4]) + Math.exp(d[q + 5]) + Math.exp(d[q + 6])) * e; wt[off + i] += e; }
  }
  for (let i = 0; i < wt.length; i++) if (wt[i] > 0) { sp[i] /= wt[i]; ov[i] /= wt[i]; }
  const find = (v, enter, leave, gap, least) => { const f = []; let from = null; for (let i = 0; i < v.length; i++) { if (from == null && v[i] >= enter) from = i * step; if (from == null || v[i] >= leave && i < v.length - 1) continue; const z = f[f.length - 1]; if (z && from - z.e < gap) z.e = i * step; else f.push({ s: from, e: i * step }); from = null; } return f.filter(r => L(r) >= least); };
  const D = x.length / SR;
  return { at: t => sp[clamp(Math.floor(t / step), 0, sp.length - 1)], overlaps: () => find(ov, .4, .25, .25, .3), speech: () => join(find(sp, .35, .15, .2, .05).map(r => ({ s: Math.max(0, r.s - .25), e: Math.min(D, r.e + .25) })), .05) };
}

// ---------- 声が鳴っている時刻を細かく調べる ----------
const ST = .01, PAUSE = .55, BEFORE = .03, AFTER = .08;
function levels(x, from, to) {
  const out = new Float64Array(Math.max(1, Math.floor((to - from) / 160)));
  for (let i = 0; i < out.length; i++) { const c = from + i * 160 + 80, a = Math.max(1, c - 160), b = Math.min(x.length, c + 160); let s = 0; for (let k = a; k < b; k++) { const v = x[k] - .95 * x[k - 1]; s += v * v; } out[i] = 10 * Math.log10(s / Math.max(1, b - a) + 1e-10); }
  return out;
}
function voiced(lv, below = 24) {
  const B = 50, n = Math.ceil(lv.length / B), pc = (a, b, r) => { const s = lv.slice(Math.max(0, a) * B, Math.min(lv.length, (b + 1) * B)).sort(); return s[Math.floor((s.length - 1) * r)]; }, nz = [], ld = [];
  for (let i = 0; i < n; i++) { nz.push(pc(i - 8, i + 8, .1)); ld.push(pc(i - 2, i + 2, .95)); }
  return Array.from(lv, (v, i) => { const k = Math.floor(i / B); return v >= Math.max(Math.min(nz[k] + 7, ld[k] - 10), ld[k] - below); });
}
function join(r, pause = PAUSE) { const o = []; for (const x of r) { const z = o[o.length - 1]; if (z && x.s - z.e < pause) z.e = Math.max(z.e, x.e); else o.push({ s: x.s, e: x.e }); } return o; }
function tighten(x, speech, map) {
  const lv = levels(x, 0, x.length), vo = voiced(lv, 36), out = [];
  const grp = (a, b, f) => { const l = []; for (let i = a; i < b; i++) if (f(i)) l.push({ s: i * ST, e: (i + 1) * ST }); return join(l).filter(r => L(r) >= .08); };
  for (const r of speech) {
    const a = Math.floor(r.s / ST), b = Math.min(lv.length, Math.ceil(r.e / ST)); if (b <= a) continue;
    const lk = []; let top = 0; for (let i = a; i < b; i++) { const p = map.at(i * ST); lk.push(p); top = Math.max(top, p); }
    if (top < .2) continue;
    const parts = grp(a, b, i => vo[i] && lk[i - a] >= .2);
    for (const h of grp(a, b, i => lk[i - a] >= .5)) if (L(h) >= .3 && !parts.some(q => q.s < h.e && h.s < q.e)) parts.push(h);
    if (!parts.length && top >= .5) parts.push(...grp(a, b, i => lk[i - a] >= .2));
    out.push(...parts.map(q => ({ s: Math.max(r.s, q.s - BEFORE), e: Math.min(r.e, q.e + AFTER) })));
  }
  return join(out.sort((p, q) => p.s - q.s), PAUSE - BEFORE - AFTER);
}
// 言葉の切れ目の近くにある、声が途切れている区間
function pauseNear(v, idx, reach = 40) {
  reach = Math.min(reach, 40); let b = [idx, idx, 0];
  for (let i = Math.max(1, idx - reach); i < Math.min(v.length, idx + reach); i++) {
    if (v[i] || !v[i - 1]) continue; let n = i; while (n < v.length && !v[n]) n++;
    if (n == v.length || n - i < 8) continue;
    const d = idx < i ? i - idx : idx > n ? idx - n : 0, s = Math.min(n - i, 40) - d * .6 + 20; if (s > b[2]) b = [i, n, s];
  }
  return b;
}

// ---------- 声の見分け ----------
async function encode(x) { x = x.subarray(0, SR * 10); const [f, T] = fbank(x); if (T < 20) return null; const r = await run('voice', { x: F(f, [1, T, 80]) }); return norm(Float32Array.from(r[loaded.voice.outputNames[0]].data)); }
function encodeAt(x, s, e) { if (e - s < .5) { const c = (s + e) / 2; s = c - .25; e = c + .25; } const a = clamp(Math.floor(s * SR), 0, x.length); return encode(x.subarray(a, clamp(Math.floor(e * SR), a, x.length))); }
function quietest(x, t, rad) { let b = t, bp = Infinity; for (let p = Math.floor((t - rad) * SR); p <= (t + rad) * SR; p += 160) { if (p < 320 || p + 320 > x.length) continue; let s = 0; for (let i = p - 320; i < p + 320; i++) s += x[i] * x[i]; if (s < bp) { bp = s; b = p / SR; } } return b; }
async function splitByVoice(x, r) {
  const cuts = [], out = [];
  if (L(r) >= 1.6) {
    // 1秒ずつの声の特徴を0.25秒おきに取り、隣どうしを比べる（同じ区間は使い回す）
    const pt = [], mem = new Map(), at = (a, b) => { const k = a.toFixed(3) + b.toFixed(3); if (!mem.has(k)) mem.set(k, encodeAt(x, a, b)); return mem.get(k); };
    for (let t = r.s + .75; t <= r.e - .6; t += .25) { const a = await at(Math.max(r.s, t - 1), t), b = await at(t, Math.min(r.e, t + 1)); pt.push([t, a && b ? dot(a, b) : 1]); }
    for (let i = 0; i < pt.length; i++) { if (pt[i][1] >= .18) continue; let ok = true; for (let j = Math.max(0, i - 3); j <= Math.min(pt.length - 1, i + 3); j++) if (j != i && pt[j][1] <= pt[i][1]) ok = false; if (ok) cuts.push(quietest(x, pt[i][0], .2)); }
  }
  let s = r.s;
  for (const e of [...cuts, r.e]) { let q = { s, e }; while (L(q) > 12) { const c = quietest(x, q.s + 9, 2.4); out.push({ s: q.s, e: c }); q = { s: c, e: q.e }; } out.push(q); s = e; }
  return out;
}
const center = l => mean(l.map(t => [t.v, Math.min(L(t), 5)]));
const best = (v, known) => { if (!v || !known.length) return [null, -1]; const b = maxBy(known, k => dot(v, k.v)); return [b, dot(v, b.v)]; };
function assign(turns, known) {
  const pend = []; for (const t of turns) { const [b, s] = best(t.v, known); if (s >= .3) { t.who = b.id; t.known = true; } else pend.push(t); }
  let cl = pend.filter(t => t.v && L(t) >= .7).map(t => [t]), ce = cl.map(center);
  while (cl.length > 1) { let b = [0, 0, .6]; for (let i = 0; i < cl.length; i++) for (let j = i + 1; j < cl.length; j++) { const s = dot(ce[i], ce[j]); if (s > b[2]) b = [i, j, s]; } if (b[0] == b[1]) break; cl[b[0]].push(...cl[b[1]]); ce[b[0]] = center(cl[b[0]]); cl.splice(b[1], 1); ce.splice(b[1], 1); }
  // 声の近い人どうしを混ぜないよう厳しめにまとめてから、短いまとまり（雑音の多い声など）だけを、近い人に寄せる
  { const all = sum(cl.flat(), L), big = cl.filter(c => sum(c, L) >= Math.max(3, all * .06)); if (big.length) { const bc = big.map(center); for (const c of cl) if (!big.includes(c)) { const m = center(c); let i = -1, s = .3; bc.forEach((q, j) => { const d = dot(m, q); if (d > s) { s = d; i = j; } }); if (i >= 0) big[i].push(...c); else big.push(c); } cl = big; } }
  cl = cl.filter(c => { const [b, s] = best(center(c), known); if (s < .42) return true; for (const t of c) { t.who = b.id; t.known = true; } return false; });
  const vs = known.map(k => ({ id: k.id, v: k.v, known: true }));
  cl.sort((a, b) => sum(b, L) - sum(a, L)).filter((c, i) => sum(c, L) >= 1.5 || !known.length && !i).forEach((c, i) => { const id = '#' + i; vs.push({ id, v: center(c), known: false }); for (const t of c) t.who = id; });
  if (!vs.length) { for (const t of turns) t.who = '#0'; return; }
  let prev = turns.find(t => t.who) ?? { who: vs[0].id, known: vs[0].known };
  for (const t of turns) { if (!t.who) { const b = t.v && maxBy(vs, k => dot(t.v, k.v)); if (b && dot(t.v, b.v) >= .12) { t.who = b.id; t.known = b.known; } else { t.who = prev.who; t.known = prev.known; } } prev = t; }
}
function byWho(turns) { const m = new Map(); for (const t of turns) if (t.v) { if (!m.has(t.who)) m.set(t.who, []); m.get(t.who).push(t); } return m; }
async function diarize(x, speech, known, prog) {
  const turns = [];
  for (let i = 0; i < speech.length; i++) { prog(i / speech.length); for (const p of await splitByVoice(x, speech[i])) turns.push({ ...p, v: await encodeAt(x, p.s, p.e), who: '', known: false }); }
  assign(turns, known);
  // 間を空けずに話す人が変わる場所を、声がいちばんはっきり分かれる位置に合わせ直す
  const vs = new Map([...byWho(turns)].map(([k, l]) => [k, center(l)])); for (const k of known) if (vs.has(k.id)) vs.set(k.id, k.v);
  for (let i = 1; i < turns.length; i++) {
    const a = turns[i - 1], b = turns[i], l = vs.get(a.who), r = vs.get(b.who); if (b.s - a.e > .02 || a.who == b.who || !l || !r) continue;
    let bt = [a.e, -Infinity];
    const lo = Math.max(a.s + .4, a.e - .7), hi = Math.min(b.e - .4, a.e + .7), look = async t => { const f = Math.max(a.s, t - 1.2), g = Math.min(b.e, t + 1.2), p = await encodeAt(x, f, t), q = await encodeAt(x, t, g); if (!p || !q) return; const s = (t - f) * (dot(p, l) - dot(p, r)) + (g - t) * (dot(q, r) - dot(q, l)); if (s > bt[1]) bt = [t, s]; }; for (let t = lo; t <= hi; t += .3) await look(t); { const c = bt[0]; if (bt[1] > -Infinity) for (const d of [-.2, -.1, .1, .2]) if (c + d >= lo && c + d <= hi) await look(c + d); }
    if (bt[1] <= 0) continue; a.e = b.s = clamp(quietest(x, bt[0], .08), a.s + .2, Math.max(a.s + .2, b.e - .2)); a.v = await encodeAt(x, a.s, a.e); b.v = await encodeAt(x, b.s, b.e);
  }
  const out = [];
  for (const t of turns) { const z = out[out.length - 1]; if (z && z.who == t.who && t.s - z.e < .2 && t.e - z.s < 6) { z.v = z.v && t.v ? mean([[z.v, L(z)], [t.v, L(t)]]) : z.v ?? t.v; z.e = t.e; } else out.push(t); }
  return out;
}

// ---------- 同時に話している声を分ける ----------
async function separate(x, s, e) {
  const from = clamp(Math.floor(s * SR), 0, x.length), len = clamp(Math.floor(e * SR), from, x.length) - from, fr = Math.ceil(((len + 960 - 640) / 160 + 1) / 16) * 16, y = new Float32Array((fr - 1) * 160 + 640); let pk = 0;
  for (let i = 0; i < y.length; i++) { const a = from - 480 + i; if (a >= 0 && a < x.length) { y[i] = x[a]; pk = Math.max(pk, Math.abs(y[i])); } }
  if (pk < 1e-6) return [new Float32Array(len), new Float32Array(len)];
  for (let i = 0; i < y.length; i++) y[i] /= pk;
  const n = y.length, r = await run('separate', { mix: F(y, [1, n]) }), d = r[loaded.separate.outputNames[0]].data;
  return [0, 1].map(k => Float32Array.from({ length: len }, (_, i) => d[k * n + 480 + i] * pk));
}
function powers(t) { const o = new Float64Array(Math.floor(t.length / 160) + 1); for (let i = 0; i < o.length; i++) { const a = Math.max(0, i * 160 - 240), b = Math.min(t.length, i * 160 + 240); let s = 0; for (let k = a; k < b; k++) s += t[k] * t[k]; o[i] = s / Math.max(1, b - a); } return o; }
function active(own, oth) {
  const loud = own.slice().sort()[Math.floor((own.length - 1) * .97)], o = [];
  for (let i = 0; i < own.length; i++) { if (own[i] < 1e-8 || own[i] < loud * .01 || own[i] < oth[i] * .03) continue; const f = Math.max(0, i * ST - .03), t = Math.min((own.length - 1) * ST, i * ST + .05), z = o[o.length - 1]; if (z && f - z.e < PAUSE) z.e = t; else o.push({ s: f, e: t }); }
  return o.filter(r => L(r) >= .25);
}
async function splitOverlaps(x, turns, overlaps, known, prog) {
  const vs = [...byWho(turns)].map(([id, l]) => ({ id, v: center(l), known: l[0].known })).filter(v => !known.some(k => k.id == v.id)).concat(known.map(k => ({ id: k.id, v: k.v, known: true })));
  const spans = [];
  for (const o of overlaps) {
    const t = turns.filter(t => Math.min(t.e, o.e) - Math.max(t.s, o.s) > .1); if (!t.length) continue;
    let sp = { s: Math.min(...t.map(t => t.s)), e: Math.max(...t.map(t => t.e)) };
    const b = turns.findLast(t => t.s < sp.s && sp.s - t.e < .15), a = turns.find(t => t.e > sp.e && t.s - sp.e < .15);
    if (b && sp.e - b.s < 14) sp.s = b.s; if (a && a.e - sp.s < 14) sp.e = a.e;
    const z = spans[spans.length - 1];
    if (z && sp.s < z.e) { if (sp.e <= z.e) continue; if (sp.e - z.s <= 20) { z.e = sp.e; continue; } sp.s = z.e; }
    spans.push(sp);
  }
  let out = turns.slice();
  for (let i = 0; i < spans.length; i++) { prog(i / spans.length); const sp = spans[i], r = await splitSpan(x, sp, overlaps, vs); if (!r) continue; out = out.filter(t => { const m = (t.s + t.e) / 2; return !(m > sp.s && m < sp.e); }).concat(r); }
  return out.sort((a, b) => a.s - b.s);
}
async function splitSpan(x, sp, overlaps, vs) {
  const org = Math.max(0, sp.s - .3), tr = await separate(x, org, sp.e + .3), pw = tr.map(powers), rg = [active(pw[0], pw[1]), active(pw[1], pw[0])];
  const both = sum(rg[0], a => sum(rg[1], b => sum(overlaps, o => Math.max(0, Math.min(a.e, b.e, o.e - org + .2) - Math.max(a.s, b.s, o.s - org - .2))))); if (both < .25) return null;
  const pr = []; for (let i = 0; i < 2; i++) { /* 音声の値を push(...) で渡すと、iPhoneでは数秒ぶんで呼び出しの上限を超えて止まる */ const g = rg[i].map(r => tr[i].subarray(Math.floor(r.s * SR), Math.floor(r.e * SR))), y = new Float32Array(sum(g, q => q.length)); let o = 0; for (const q of g) { y.set(q, o); o += q.length; } pr.push(await encode(y)); }
  if (!pr[0] || !pr[1] || dot(pr[0], pr[1]) > .55) return null;
  const sec = rg.map(l => sum(l, L)), sc = (i, v) => v ? dot(pr[i], v.v) : sec[i] >= 1.5 ? .2 : -1; let b = [null, null, -Infinity];
  for (const p of [...vs, null]) for (const q of [...vs, null]) { if (p && p == q) continue; const s = sc(0, p) + sc(1, q); if (s > b[2]) b = [p, q, s]; }
  const own = [0, 1].map(i => { if (b[i]) return b[i]; let n = 0; while (vs.some(v => v.id == '#' + n)) n++; const v = { id: '#' + n, v: pr[i], known: false }; vs.push(v); return v; });
  if ([0, 1].some(i => sec[i] < 1.5 && dot(pr[i], own[i].v) < .25)) return null;
  const out = [];
  for (let i = 0; i < 2; i++) for (const r of rg[i]) for (const p of await splitByVoice(tr[i], r)) {
    const v = await encodeAt(tr[i], p.s, p.e); let o = own[i];
    if (v && L(p) >= 1) { const m = maxBy(vs, k => dot(v, k.v)), s = dot(v, m.v); if (s > .4 && s > dot(v, o.v) + .25) o = m; }
    const alone = !rg[1 - i].some(q => Math.min(q.e, p.e) - Math.max(q.s, p.s) > .1);
    out.push({ s: org + p.s, e: org + p.e, v, who: o.id, known: o.known, track: alone ? null : tr[i], org: alone ? 0 : org });
  }
  return out;
}

// ---------- 文字起こし ----------
let words = null;
async function hear(y) {
  const [f, T] = fbank(y, true); if (T < 9) return [];
  const r = await run('hear', { x: F(f, [1, T, 80]), x_lens: I([T], [1]) }), eo = r.encoder_out, n = Number(r.encoder_out_lens.data[0]), D = eo.dims[2], ed = eo.data, out = [];
  let h = [0, 0], dec = (await run('hearDec', { y: I(h, [1, 2]) })).decoder_out.data;
  for (let t = 0; t < n; t++) {
    const j = (await run('hearJoin', { encoder_out: F(ed.slice(t * D, (t + 1) * D), [1, D]), decoder_out: F(dec.slice(), [1, D]) })).logit.data; let b = 0; for (let i = 1; i < j.length; i++) if (j[i] > j[b]) b = i;
    if (b && words[b] != '<unk>') { let m = 0; for (let i = 0; i < j.length; i++) m += Math.exp(j[i] - j[b]); out.push({ c: words[b].replace(/▁/g, ' '), t: t * .04, p: 1 / m }); h = [h[1], b]; dec = (await run('hearDec', { y: I(h, [1, 2]) })).decoder_out.data; }
  }
  return out;
}
const PART = ['けど', 'から', 'ので', 'のに', 'って', 'たら', 'ても', 'では', 'には', 'とか', 'は', 'が', 'を', 'に', 'で', 'と', 'も', 'て', 'ね', 'よ', 'の', 'へ', 'や'];
const width = s => sum([...s], c => c < '\u2e80' || c >= '\uff61' && c <= '\uff9f' ? .5 : 1);
const clean = s => s.trim().replace(/^[、。,，]+|[、。,，]+$/g, '').trim();
const kind = c => /[ぁ-ゟ]/.test(c) ? 0 : /[゠-ヿ]/.test(c) ? 1 : /[一-鿿々]/.test(c) ? 2 : /[\p{L}\p{N}]/u.test(c) ? 3 : 4;
function boundary(s, i) {
  const b = s[i - 1], a = s[i]; if ('、。,， 　！？!?'.includes(b)) return 10; if ('ーぁぃぅぇぉっゃゅょァィゥェォッャュョん、。！？!?」』）)々'.includes(a)) return -10; if ('っッ「『（('.includes(b)) return -8;
  const p = kind(b), q = kind(a), h = s.slice(0, i), r = s.slice(i); let v = 0; if (p == q && p) return -6; if (!p && q) v += 3; if (p && !q) v -= 9; if (PART.some(x => h.endsWith(x))) v += !p && q ? 3 : 1; if (!p && !q && PART.some(x => r.startsWith(x))) v -= 1.5; return v;
}
// 文字の時刻（tm）も手がかりにして、息つぎのところで切る。戻り値は切る位置
function cuts(s, limit, tm) {
  const res = [];
  const go = (a, z) => {
    // はっきり息をついたところは、文の切れ目とみなす
    let m = 0, g = .42; for (let i = a + 1; i < z; i++) { const d = tm[i] - tm[i - 1]; if (d > g && width(s.slice(a, i)) >= 5 && width(s.slice(i, z)) >= 5 && boundary(s, i) > -6) { g = d; m = i; } } if (m) { go(a, m); res.push(m); go(m, z); return; }
    const p = s.slice(a, z), w = width(clean(p)); if (w <= limit) return;
    const ideal = w / Math.ceil(w / limit); let b = [-1, -Infinity], u = 0;
    for (let i = 1; i < p.length; i++) { u += width(p[i - 1]); if (u > limit) break; const gap = clamp(((tm[a + i] ?? 0) - (tm[a + i - 1] ?? 0) - .2) * 25, 0, 7); let v = boundary(p, i) + gap - Math.abs(u - ideal) / limit * 6; if (width(clean(p.slice(0, i))) < 4 || width(clean(p.slice(i))) < 3) v -= 12; if (v > b[1]) b = [i, v]; }
    if (b[0] <= 0) return; res.push(a + b[0]); go(a + b[0], z);
  };
  let a = 0; for (let i = 0; i < s.length; i++) if ('。！？!?'.includes(s[i]) && !'。！？!?」』）)'.includes(s[i + 1] ?? '。')) { go(a, i + 1); res.push(i + 1); a = i + 1; } go(a, s.length);
  return res.sort((p, q) => p - q);
}
async function captions(x, turns, limit, prog) {
  const out = [];
  for (let i = 0; i < turns.length; i++) {
    prog(i / turns.length);
    const t = turns[i], src = t.track ?? x, org = t.track ? t.org : 0, PAD = .25;
    // 前後の人の声に入らない範囲で少し広げ、前後に無音をつけて聞かせる
    let a = t.s - PAD, b = t.e + PAD; if (!t.track) { if (i) a = Math.max(a, (turns[i - 1].e + t.s) / 2); if (i + 1 < turns.length) b = Math.min(b, (t.e + turns[i + 1].s) / 2); } a = Math.max(org, Math.min(a, t.s)); b = Math.max(b, t.e);
    const p = clamp(Math.floor((a - org) * SR), 0, src.length), q = clamp(Math.floor((b - org) * SR), p, src.length), lead = 8000, y = new Float32Array(q - p + lead + 9600); let e = 0; for (let k = p; k < q; k++) e += src[k] * src[k];
    const g = e ? clamp(.08 / Math.sqrt(e / (q - p)), .5, 12) : 1; for (let k = p; k < q; k++) y[k - p + lead] = clamp(src[k] * g, -1, 1);
    const tk = await hear(y); if (!tk.length || sum(tk, k => k.p) / tk.length < .35) continue;
    let s = '', tm = []; for (const k of tk) for (const c of k.c) { s += c; tm.push(k.t - .5 + a); }
    if (!/[\p{L}\p{N}]/u.test(s)) continue;
    const vo = voiced(levels(src, clamp(Math.floor((t.s - org) * SR), 0, src.length), clamp(Math.floor((t.e - org) * SR), 0, src.length))); let from = 0, st = t.s; const cs = [...cuts(s, limit, tm), s.length];
    for (const c of cs) {
      const tx = clean(s.slice(from, c)), least = Math.min(.35, width(tx) * .08); let stop = t.e, next = t.e;
      if (c < s.length) { const at = clamp(tm[c] - .04, st, t.e), [m, n] = pauseNear(vo, clamp(Math.floor((at - t.s) / ST), 0, vo.length - 1), 30); stop = m == n ? at : t.s + m * ST + .03; next = m == n ? at : t.s + n * ST - BEFORE; }
      const end = Math.max(stop, st + least); if (tx) out.push({ s: +st.toFixed(2), e: +end.toFixed(2), t: tx, v: t.v && L(t) >= .7 ? Array.from(t.v, a => +a.toFixed(4)) : null, ...(t.known ? { p: t.who } : { g: +t.who.slice(1) }) }); st = Math.max(next, st + least); from = c;
    }
  }
  return out.sort((p, q) => p.s - q.s);
}
const knownVoices = people => people.filter(p => p.v.length).map(p => ({ id: p.id, v: mean(p.v.map(v => [Float32Array.from(v), 1])) }));

// ---------- 顔 ----------
const S = 640; let faceIn = null;
function bil(im, x, y, o) { const w = im.w, h = im.h, d = im.d; x = clamp(x, 0, w - 1); y = clamp(y, 0, h - 1); const x0 = x | 0, y0 = y | 0, x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1), fx = x - x0, fy = y - y0, a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4, p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, s = fx * fy; o[0] = d[a] * p + d[b] * q + d[c] * r + d[e] * s; o[1] = d[a + 1] * p + d[b + 1] * q + d[c + 1] * r + d[e + 1] * s; o[2] = d[a + 2] * p + d[b + 2] * q + d[c + 2] * r + d[e + 2] * s; }
const inter = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const iou = (a, b) => { const i = inter(a, b); return i / (a.w * a.h + b.w * b.h - i + 1e-9); };
async function scanAt(im, L0, T0, sc, out, th) {
  const inp = faceIn ??= new Float32Array(3 * S * S), P = S * S, o = [0, 0, 0]; inp.fill(0); const n = sc < .75 ? 2 : 1, n2 = n * n;
  for (let y = 0; y < S; y++) { if (T0 + y / sc > im.h) break; for (let x = 0; x < S; x++) { if (L0 + x / sc > im.w) break; let r = 0, g = 0, b = 0; for (let s = 0; s < n2; s++) { const sx = L0 + (x + (s % n + .5) / n) / sc - .5, sy = T0 + (y + ((s / n | 0) + .5) / n) / sc - .5; if (sx > im.w - .5 || sy > im.h - .5) continue; bil(im, sx, sy, o); r += o[0]; g += o[1]; b += o[2]; } const i = y * S + x; inp[i] = b / n2; inp[P + i] = g / n2; inp[2 * P + i] = r / n2; } }
  const R = await run('faceDet', { input: F(inp.slice(), [1, 3, S, S]) });
  for (const st of [8, 16, 32]) {
    const c = S / st, cls = R['cls_' + st].data, ob = R['obj_' + st].data, bb = R['bbox_' + st].data, kp = R['kps_' + st].data;
    for (let i = 0; i < c * c; i++) { const s = Math.sqrt(clamp(cls[i], 0, 1) * clamp(ob[i], 0, 1)); if (s < th) continue; const cx = i % c, cy = i / c | 0, w = Math.exp(bb[i * 4 + 2]) * st / sc, h = Math.exp(bb[i * 4 + 3]) * st / sc, k = []; for (let j = 0; j < 5; j++) k.push((kp[i * 10 + j * 2] + cx) * st / sc + L0, (kp[i * 10 + j * 2 + 1] + cy) * st / sc + T0); out.push({ x: (cx + bb[i * 4]) * st / sc + L0 - w / 2, y: (cy + bb[i * 4 + 1]) * st / sc + T0 - h / 2, w, h, s, k }); }
  }
}
// live があるときは、全体と、追いかけ中の小さい顔があるところだけを見る（速くするため）
async function detect(im, fine = true, th = .6, live = null) {
  const f = [], wh = S / Math.max(im.w, im.h); await scanAt(im, 0, 0, wh, f, th);
  const sh = Math.min(im.w, im.h), lg = Math.max(im.w, im.h), sc = S / sh, wide = im.w >= im.h;
  if (fine && sc > wh * 1.2) {
    const n = Math.ceil((lg - sh * .2) / (sh * .8)); let at = Array.from({ length: n }, (_, i) => n == 1 ? 0 : (lg - sh) * i / (n - 1));
    if (live) { const p = live.filter(q => Math.min(q.w, q.h) * wh < 32).map(q => wide ? [q.x, q.x + q.w] : [q.y, q.y + q.h]).sort((a, b) => a[0] - b[0]), o = []; while (p.length) { const a = p[0][0], g = []; while (p.length && p[0][1] - a < sh * .9) g.push(p.shift()); if (!g.length) g.push(p.shift()); o.push(clamp((a + Math.max(...g.map(q => q[1]))) / 2 - sh / 2, 0, lg - sh)); } if (o.length < n) at = o; }
    for (const o of at) await scanAt(im, wide ? o : 0, wide ? 0 : o, sc, f, th);
  }
  const keep = []; for (const a of f.sort((p, q) => q.s - p.s)) if (keep.every(b => iou(a, b) < .3 && inter(a, b) / Math.min(a.w * a.h, b.w * b.h) < .7)) keep.push(a); return keep;
}
const TPL = [38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041];
async function faceVec(im, f) {
  let mx = 0, my = 0, ux = 0, uy = 0; for (let i = 0; i < 5; i++) { mx += TPL[i * 2] / 5; my += TPL[i * 2 + 1] / 5; ux += f.k[i * 2] / 5; uy += f.k[i * 2 + 1] / 5; }
  let d = 0, c = 0, n = 0; for (let i = 0; i < 5; i++) { const px = TPL[i * 2] - mx, py = TPL[i * 2 + 1] - my, qx = f.k[i * 2] - ux, qy = f.k[i * 2 + 1] - uy; d += px * qx + py * qy; c += px * qy - py * qx; n += px * px + py * py; }
  const a = d / n, b = c / n, tx = ux - a * mx + b * my, ty = uy - b * mx - a * my, N = 112, y = new Float32Array(3 * N * N), o = [0, 0, 0];
  for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { bil(im, a * u - b * v + tx, b * u + a * v + ty, o); const i = v * N + u; y[i] = o[0]; y[N * N + i] = o[1]; y[2 * N * N + i] = o[2]; }
  const r = await run('faceId', { [loaded.faceId.inputNames[0]]: F(y, [1, 3, N, N]) }); return norm(Float32Array.from(r[loaded.faceId.outputNames[0]].data));
}
function picture(im, f, P = 120) { const sd = Math.max(f.w, f.h) * 1.6, l = f.x + f.w / 2 - sd / 2, t = f.y + f.h / 2 - sd / 2, d = new Uint8ClampedArray(P * P * 4), o = [0, 0, 0]; for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { bil(im, l + (x + .5) * sd / P, t + (y + .5) * sd / P, o); const i = (y * P + x) * 4; d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; d[i + 3] = 255; } return d; }
function frontal(f) { const p = f.k, e = Math.abs(p[2] - p[0]) + Math.abs(p[3] - p[1]); if (e < 1) return 0; return clamp(1 - Math.abs(p[4] - (p[0] + p[2]) / 2) / e, 0, 1) * clamp(e / f.w / .4, 0, 1); }
let scan = null;
const diffFrame = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 844, n++) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / n / 3; };
function near(tr, f, t) { const [lt, l] = tr.hits[tr.hits.length - 1], o = iou(l, f); if (o > .15) return 1 + o; const z = (l.w + f.w) / 2, d = Math.hypot(l.x + l.w / 2 - f.x - f.w / 2, l.y + l.h / 2 - f.y - f.h / 2) / z; return d < 1.2 && Math.min(l.w, f.w) / Math.max(l.w, f.w) > .6 && t - lt < .4 ? 1 - d / 1.2 : 0; }
async function scanFrame(im, t) {
  const q = scan; if (q.prev && diffFrame(q.prev, im.d) > 30) q.live = [], q.n = 0; q.prev = im.d; q.w = im.w; q.h = im.h;
  q.live = q.live.filter(k => t - k.hits[k.hits.length - 1][0] <= .8);
  const fs = await detect(im, q.fine, .6, q.n++ % 4 ? q.live.map(k => k.hits[k.hits.length - 1][1]) : null), pr = []; for (const k of q.live) for (const f of fs) { const s = near(k, f, t); if (s > 0) pr.push([s, k, f]); } pr.sort((a, b) => b[0] - a[0]);
  const used = new Set(), m = new Map(); for (const [, k, f] of pr) if (!used.has(k) && !used.has(f)) { used.add(k); used.add(f); m.set(f, k); }
  for (const f of fs) {
    let k = m.get(f); const begin = () => { k = { hits: [], v: [], last: -9, bq: 0, bs: 0, img: null }; q.live.push(k); q.all.push(k); };
    if (Math.min(f.w, f.h) >= 28 && frontal(f) > .2 && (!k || t - k.last >= .4 || iou(k.hits[k.hits.length - 1][1], f) < .5)) {
      const v = await faceVec(im, f), c = k && k.v.length && mean(k.v);
      if (c && dot(c, v) < .35) { const un = k.hits.filter(h => h[0] > k.last); q.live = q.live.filter(z => z != k); begin(); k.hits.push(...un); }
      if (!k) begin(); const Q = frontal(f) * f.s * Math.min(1, Math.min(f.w, f.h) / 90); k.v.push([v, Q]); k.last = t; k.bs = Math.max(k.bs, f.s); if (Q > k.bq) { k.bq = Q; k.img = picture(im, f); }
    }
    if (!k) begin(); if (!k.img) k.img = picture(im, f); k.hits.push([t, f]);
  }
  return q.all.length;
}
function labelTracks(tr, people) {
  const known = people.filter(p => p.f.length), gs = [];
  for (const k of tr) { k.p = null; k.g = null; if (!k.v) continue; const sc = known.map(p => { const s = p.f.map(f => dot(f, k.v)).sort((a, b) => b - a).slice(0, 2); return [p.id, sum(s, x => x) / s.length]; }).sort((a, b) => b[1] - a[1]); if (sc[0]?.[1] >= .42 && (sc.length < 2 || sc[0][1] - sc[1][1] >= .05)) k.p = sc[0][0]; }
  for (const k of tr.filter(k => !k.p && k.v).sort((a, b) => b.q * b.n - a.q * a.n)) { let b = -1, s = .4; gs.forEach((g, i) => { const v = dot(g.c, k.v); if (v >= s) { s = v; b = i; } }); if (b < 0) { gs.push({ m: [], c: null }); b = gs.length - 1; } gs[b].m.push(k); gs[b].c = mean(gs[b].m.map(k => [k.v, k.n])); k.g = b; }
  // 手などの見まちがいは、人の一覧には並べない（モザイクはかける）
  gs.forEach(g => { if (Math.max(...g.m.map(k => k.sure)) < .75) for (const k of g.m) k.g = null; }); return tr;
}
function scanEnd(people) {
  const { w, h } = scan, tr = scan.all.filter(k => k.hits.length >= 2 || k.hits[0][1].s >= .8).map((k, i) => { const c = k.v.length ? mean(k.v) : null; return { id: i, b: k.hits.map(([t, f]) => [+t.toFixed(2), +(f.x / w).toFixed(4), +(f.y / h).toFixed(4), +(f.w / w).toFixed(4), +(f.h / h).toFixed(4)]), v: c && Array.from(c, x => +x.toFixed(4)), n: Math.min(5, k.v.length), q: k.bq, sure: k.bs, pic: k.img }; });
  scan = null; return labelTracks(tr, people);
}

// ---------- 手で置いたモザイクの追跡 ----------
const G = 24; let fol = null;
function patch(im, cx, cy, w, h, o) { for (let r = 0; r < G; r++) for (let c = 0; c < G; c++) { const x = clamp(cx + ((c + .5) / G - .5) * w | 0, 0, im.w - 1), y = clamp(cy + ((r + .5) / G - .5) * h | 0, 0, im.h - 1), i = (y * im.w + x) * 4; o[r * G + c] = im.d[i] * .299 + im.d[i + 1] * .587 + im.d[i + 2] * .114; } }
const IN = Array.from({ length: G * G }, (_, i) => ((i % G + .5) / G * 2 - 1) ** 2 + (((i / G | 0) + .5) / G * 2 - 1) ** 2 <= 1);
function like(a, b) { let ma = 0, mb = 0, n = 0; for (let i = 0; i < a.length; i++) if (IN[i]) { ma += a[i]; mb += b[i]; n++; } ma /= n; mb /= n; let ab = 0, aa = 0, bb = 0; for (let i = 0; i < a.length; i++) if (IN[i]) { const u = a[i] - ma, v = b[i] - mb; ab += u * v; aa += u * u; bb += v * v; } return aa < n || bb < n ? Math.abs(ma - mb) < 6 ? .6 : 0 : ab / Math.sqrt(aa * bb); }
async function followFrame(im) {
  let q = fol; const first = !q.a;
  if (first) { Object.assign(q, { x: (q.box[0] + q.box[2] / 2) * im.w, y: (q.box[1] + q.box[3] / 2) * im.h, w: q.box[2] * im.w, h: q.box[3] * im.h, vx: 0, vy: 0, a: new Float32Array(G * G), r: new Float32Array(G * G), n: 0 }); patch(im, q.x, q.y, q.w, q.h, q.a); q.r.set(q.a); }
  else {
    const z = new Float32Array(G * G); let b = [q.x + q.vx, q.y + q.vy, 1, -Infinity]; const go = (cx, cy, s) => { patch(im, cx, cy, q.w * s, q.h * s, z); const v = Math.max(like(z, q.r), like(z, q.a) * .95) - Math.abs(s - 1) * .1; if (v > b[3]) b = [cx, cy, s, v]; };
    let reach = Math.max(q.w, q.h) * .45; for (let st = Math.max(2, Math.min(q.w, q.h) / 12); ; st /= 2) { const c = b.slice(); for (let dy = -reach; dy <= reach; dy += st) for (let dx = -reach; dx <= reach; dx += st) go(c[0] + dx, c[1] + dy, c[2]); if (st <= 1) break; reach = st; }
    for (const s of [.94, 1, 1.06]) go(b[0], b[1], s);
    q.miss = b[3] < .55;
    if (!q.miss) { q.vx = (b[0] - q.x) * .7; q.vy = (b[1] - q.y) * .7; q.x = b[0]; q.y = b[1]; q.w *= b[2]; q.h *= b[2]; patch(im, q.x, q.y, q.w, q.h, z); for (let i = 0; i < z.length; i++) q.r[i] = q.r[i] * .85 + z[i] * .15; }
  }
  // 顔なら、顔の検出で位置を合わせ直す
  if (q.face !== false && (q.n % 2 == 0 || q.miss)) { const me = { x: q.x - q.w / 2, y: q.y - q.h / 2, w: q.w, h: q.h }, f = maxBy(await detect(im, false, .5), f => iou(f, me)), hit = f && iou(f, me) > .25; if (first) q.face = !!hit; else if (hit) { q.x += (f.x + f.w / 2 - q.x) * .5; q.y += (f.y + f.h / 2 - q.y) * .5; q.w += (f.w - q.w) * .5; q.h += (f.h - q.h) * .5; q.miss = false; } }
  q.n++; if (q.miss || q.x < 0 || q.y < 0 || q.x > im.w || q.y > im.h) return null;
  return [(q.x - q.w / 2) / im.w, (q.y - q.h / 2) / im.h, q.w / im.w, q.h / im.h].map(v => +v.toFixed(4));
}

// ---------- 画面側からの依頼 ----------
const DO = {
  // 字幕を作る。声の区間を調べ、だれの声かで分け、重なった声を分けてから、ひとりずつ聞き取る
  async transcribe({ x, people, chars, overlap = true }) {
    if (!words) words = new TextDecoder().decode(await grab('hear-tokens.txt', () => {})).split('\n').map(l => l.replace(/\s+\d+$/, ''));
    await need('overlap', 'voice'); level(x); const known = knownVoices(people);
    const map = await speechMap(x, p => report(12 * p, '声を探しています')); await release('overlap');
    const speech = tighten(x, map.speech(), map); if (!speech.length) return { L: [], bad: '' };
    let turns = await diarize(x, speech, known, p => report(12 + 28 * p, 'だれの声か見分けています')); const ov = map.overlaps();
    let bad = ''; // 声を分けられなくても、字幕づくりは最後まで続ける
    if (overlap && ov.length) { try { await need('separate'); turns = await splitOverlaps(x, turns, ov, known, p => report(40 + 20 * p, '重なった声を分けています')); } catch (e) { console.warn(e); bad = `${e?.name ?? ''} ${e?.message ?? e} ${String(e?.stack ?? '').split('\n').slice(0, 3).join(' ')}`; } await release('separate'); }
    await release('voice'); await need('hear', 'hearDec', 'hearJoin');
    return { L: await captions(x, turns, chars, p => report(60 + 40 * p, '話している内容を聞き取っています')), bad };
  },
  async identify({ x, people, caps }) { await need('voice'); level(x); const t = []; for (let i = 0; i < caps.length; i++) { report(100 * i / caps.length, 'だれの声か見分けています'); const c = caps[i]; t.push({ id: c.id, s: c.s, e: c.e, v: await encodeAt(x, c.s, c.e), who: '', known: false }); } assign(t, knownVoices(people)); return t.map(q => q.known ? { id: q.id, p: q.who } : { id: q.id, g: +q.who.slice(1) }); },
  // 複数の処理を同時に動かせるかを、小さいAIで確かめる
  async ping() { await need('faceDet'); await run('faceDet', { input: F(new Float32Array(3 * S * S), [1, 3, S, S]) }); return ort.env.wasm.numThreads; },
  async learn({ x, ranges }) { await need('voice'); level(x); const o = []; for (const r of ranges) { const v = await encodeAt(x, r.s, r.e); if (v) o.push({ k: r.k, v: Array.from(v, a => +a.toFixed(4)) }); } return o; },
  async scanStart({ fine }) { await need('faceDet', 'faceId'); scan = { live: [], all: [], prev: null, fine, n: 0 }; },
  scanFrame: ({ d, w, h, t }) => scanFrame({ d, w, h }, t),
  scanEnd: ({ people }) => scanEnd(people),
  label: ({ tracks, people }) => labelTracks(tracks, people),
  async snap({ d, w, h }) { await need('faceDet', 'faceId'); const im = { d, w, h }, o = []; for (const f of await detect(im)) if (f.w >= 24) o.push({ b: [f.x / w, f.y / h, f.w / w, f.h / h], v: Array.from(await faceVec(im, f), a => +a.toFixed(4)), pic: picture(im, f) }); return o; },
  async followStart({ box }) { await need('faceDet'); fol = { box }; },
  followFrame: ({ d, w, h }) => followFrame({ d, w, h })
};
let chain = Promise.resolve();
onmessage = ({ data: { id, cmd, args } }) => { chain = chain.then(async () => { report = (pct, msg) => postMessage({ id, pct, msg }); try { postMessage({ id, ok: 1, r: await DO[cmd](args ?? {}) }); } catch (e) { postMessage({ id, ok: 0, e: String(e?.message ?? e), at: `${cmd} ${ort.env.wasm.numThreads}本 上限${(self.pages ?? 0) / 16}MB ${Object.keys(loaded).join('+')} ${String(e?.name ?? '')}` }); } }); };
