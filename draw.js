// 字幕とモザイクを描く。プレビューと書き出しで同じ関数を使うので、見た目が必ず一致する。
import { FX, ease, moving, rnd } from './effects.js';
// 項目と意味はYMM4の字幕に合わせてある。長さはピクセル（短い辺を1080とした座標）、時間は秒、割合は%
export const DEF = {
  font: 'Noto Sans JP Bold', size: 80, lh: 115, ls: 0, ww: 'char', mw: 0, al: 'c', va: 'b', vert: false, color: '#ffffff', tg: false, tg2: '#ffb300', tga: 90, dk: 'border', w1: 8, c1: '#000000', bold: false, ital: false, und: false, strike: false,
  x: 50, y: 8, op: 100, zoom: 100, rot: 0, fi: 0, fo: 0, blend: 'source-over', inv: false, di: 0, dd: 'first', hi: 0, hd: 'first',
  an: {}, fx: []
};
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const canvas = (w = 1, h = 1) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const M = canvas().getContext('2d'), NO = '、。，．・！？!?,.」』）)】〉》ーぁぃぅぇぉっゃゅょァィゥェォッャュョ々〜～…';
const face = (s, q, fam) => `${s.ital || q.i ? 'italic ' : ''}${s.bold || q.b ? 700 : 400} ${s.size * (q.z ?? 1)}px "${fam}"`;
// 字幕の一部だけの飾り。d = [{ s, n, b太字, i斜め, u下線, st打ち消し, z大きさ, c色, dc装飾の色 }]
const NONE = {}, partAt = (d, i) => { let r = NONE; if (d) for (const p of d) if (i >= p.s && i < p.s + p.n) r = r === NONE ? p : { ...r, ...p }; return r; };
// 文章を書き換えたとき、変わっていない部分の飾りをそのまま残す
export function reparts(d, a, b) {
  if (!d?.length || a == b) return d; let p = 0, q = 0; const m = Math.min(a.length, b.length); while (p < m && a[p] == b[p]) p++; while (q < m - p && a[a.length - 1 - q] == b[b.length - 1 - q]) q++;
  const mv = (i, end) => i < p || i == p && !end ? i : i >= a.length - q ? i + b.length - a.length : end ? Math.max(p, b.length - q) : p, o = []; for (const x of d) { const s = mv(x.s), e = mv(x.s + x.n, true); if (e > s) o.push({ ...x, s, n: e - s }); } return o.length ? o : undefined;
}
const cw = (c, s, q, fam) => { M.font = face(s, q, fam); return M.measureText(c).width; };
// 同じ見た目が続くところは、まとめて測ってまとめて描く（英字の詰まり方を崩さないため）
function runs(cs, s, fam) {
  const o = [], one = +s.ls || s.vert || +s.di || +s.hi || perChar(s); for (const c of cs) { const z = o[o.length - 1]; if (z && !one && z.q === c.q) { z.t += c.c; z.n++; } else o.push({ t: c.c, q: c.q, i: c.i, n: 1 }); }
  if (s.vert) for (const r of o) r.w = s.size * (r.q.z ?? 1) * (/^[ -~]$/.test(r.t) && !/[A-Za-z0-9]/.test(r.t) ? .6 : 1); else if (one && !+s.ls) { let t = '', z = null, p = 0; for (const r of o) { if (z !== r.q) { t = ''; z = r.q; p = 0; } t += r.t; const w = cw(t, s, r.q, fam); r.w = w - p; p = w; } } else for (const r of o) r.w = cw(r.t, s, r.q, fam); return o;
}
const wide = (cs, s, fam) => runs(cs, s, fam).reduce((a, r) => a + r.w, 0) + s.ls * Math.max(0, cs.length - 1);
function wrap(L, s, max, fam) {
  if (s.ww == 'none') return L;
  return L.flatMap(p => { const full = wide(p, s, fam); if (full <= max) return [p]; const lim = Math.min(max, full / Math.ceil(full / max) + s.size), o = []; let l = [], w = 0; for (const c of p) { const x = wide([c], s, fam) + (l.length ? +s.ls : 0); if (l.length && w + x > lim && !NO.includes(c.c)) { o.push(l); l = []; w = 0; } l.push(c); w += l.length == 1 ? wide([c], s, fam) : x; } o.push(l); return o; });
}
const perChar = s => s.fx.some(f => f.on && (+f.sg > 0 || f.ch));
const HX = { l: 0, c: .5, r: 1 }, VY = { t: 0, m: .5, b: 1 };
// 字幕1つの大きさと位置。x は中心、y は下端。基準の点（文字揃え）は anchor で求める
export function measure(text, s, fam, W, H, d) {
  const st = text.length - text.trimStart().length, tx = text.trim(); let i = st, n = 0; const L = [[]]; for (const c of tx) { if (c == '\n') L.push([]); else L[L.length - 1].push({ c, q: partAt(d, i), i: n++ }); i += c.length; }
  s = { ...s, size: +s.size, ls: +s.ls }; const v = !!s.vert, max = +s.mw || (v ? H : W) * .92, rows = wrap(L, s, max, fam).map(cs => { const r = runs(cs, s, fam); return { r, w: r.reduce((a, q) => a + q.w, 0) + s.ls * Math.max(0, cs.length - 1), z: Math.max(cs.length ? 0 : 1, ...cs.map(c => c.q.z ?? 1)) * s.size }; });
  const long = Math.max(1, ...rows.map(l => l.w)), deep = rows.reduce((a, l, i) => a + (i ? l.z * s.lh / 100 : l.z), 0), w = v ? deep : long, h = v ? long : deep, G = [];
  let p = 0; rows.forEach((l, i) => { p += i ? l.z * s.lh / 100 : l.z; let a = v ? (h - l.w) * VY[s.va] : (w - l.w) * HX[s.al]; for (const r of l.r) { const z = s.size * (r.q.z ?? 1); G.push(v ? { ...r, x: w - p + (l.z - z) / 2, y: a, z } : { ...r, x: a, y: p - s.size * .12, z }); a += r.w + s.ls * r.n; } });
  const ed = (s.dk == 'border' ? +s.w1 : 0) + s.fx.reduce((a, f) => a + (!f.on ? 0 : f.t == 'line' ? +f.w : /box|frame/.test(f.t) ? Math.max(0, +f.py) : 0), 0); return { fam, s, G, n, w, h, pad: ed, x: W * s.x / 100 + w * (.5 - HX[s.al]), y: H * (1 - s.y / 100) + h * (1 - VY[s.va]) };
}
export const anchor = x => [x.x + x.w * (HX[x.s.al] - .5), x.y - x.h * (1 - VY[x.s.va])];
// 同時に出る字幕が重ならないようにずらす。画面の下半分なら上へ、上半分なら下へ。手で動かした字幕はそのまま
export function stack(list, H) {
  const done = [];
  for (const x of [...list.filter(x => !x.free), ...list.filter(x => x.free)]) {
    const up = x.y - x.h / 2 >= H / 2;
    if (x.free) for (let n = 0; n < 8; n++) {
      const q = done.find(q => q.a < x.b - .01 && x.a < q.b - .01 && Math.abs(q.x - x.x) < (q.w + x.w) / 2 && x.y > q.y - q.h - q.pad && x.y - x.h < q.y + q.pad);
      if (!q) break; x.y = up ? q.y - q.h - q.pad - x.pad - 6 : q.y + q.pad + x.h + x.pad + 6;
    }
    done.push(x);
  }
}
export const boxOf = x => { const p = x.s.size * .2; return { x: x.x - x.w / 2 - p * 1.4, y: x.y - x.h - p, w: x.w + p * 2.8, h: x.h + p * 2 }; };
// 拡大や回転をした字幕でも、指で触った場所を正しく見分ける
export function hit(x, px, py, m) { const [ax, ay] = anchor(x), b = boxOf(x), z = Math.max(.05, x.s.zoom / 100), a = -x.s.rot * Math.PI / 180, dx = (px - ax) / z, dy = (py - ay) / z, u = ax + (dx * Math.cos(a) - dy * Math.sin(a)) * (x.s.inv ? -1 : 1), v = ay + dx * Math.sin(a) + dy * Math.cos(a); m /= z; return u > b.x - m && u < b.x + b.w + m && v > b.y - m && v < b.y + b.h + m; }
function roundRect(g, b) { const { x, y, w, h } = b, r = Math.min(b.r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const TURN = 'ー〜～―…‥（）()「」『』【】［］[]〔〕｛｝{}《》〈〉<>=＝-−—–：:→←', SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';
const plain = f => f.t == 'line' && !+f.b && !+f.x && !+f.y && +f.z == 100 && !+f.r && !f.only;
const drop = c => { c.width = 0; };
// 色つきの絵をぼかす（Safariはcanvasのぼかしに対応していないので、縮めて伸ばす）
const TMP = []; // 途中の絵の置き場。毎回作ると、iPhoneで片づけが追いつかず動きが止まる
export function soften(c, r) {
  if (r < .6) return c; const n = Math.max(1, Math.round(Math.log2(r) + .6)), big = c.width * c.height > 2e6; let a = c, aw = c.width, ah = c.height;
  for (let i = 0; i < n * 2; i++) {
    const dn = i < n, end = i == n * 2 - 1, w = dn ? Math.max(1, Math.ceil(aw / 2)) : end ? c.width : aw * 2, h = dn ? Math.max(1, Math.ceil(ah / 2)) : end ? c.height : ah * 2; let b;
    if (end || big) b = canvas(w, h); else { b = TMP[i] ??= canvas(); if (b.width < w || b.height < h) { b.width = Math.max(b.width, w); b.height = Math.max(b.height, h); } }
    const g = b.getContext('2d'); g.globalCompositeOperation = 'copy'; g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, aw, ah, 0, 0, w, h); g.globalCompositeOperation = 'source-over'; if (big && a != c) drop(a); a = b; aw = w; ah = h;
  } return a;
}
export function coarse(c, r) { r = Math.max(1, r); const w = Math.max(1, Math.round(c.width / r)), h = Math.max(1, Math.round(c.height / r)), a = canvas(w, h), b = canvas(c.width, c.height), g = b.getContext('2d'); a.getContext('2d').drawImage(c, 0, 0, w, h); g.imageSmoothingEnabled = false; g.drawImage(a, 0, 0, c.width, c.height); drop(a); return b; }
// 形を外側へ太らせる。少しずつ大きくずらして重ねるので、太くても回数は少ない
function fatten(c, R, sq) { let a = canvas(c.width, c.height), done = 0; a.getContext('2d').drawImage(c, 0, 0); while (done < R - .01) { const r = Math.min(R - done, done + 1.2), n = sq ? 8 : clamp(Math.ceil(r * 2.4), 8, 28), b = canvas(c.width, c.height), g = b.getContext('2d'); g.drawImage(a, 0, 0); for (let i = 0; i < n; i++) { const t = 2 * Math.PI * i / n, m = sq ? r / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) : r; g.drawImage(a, Math.cos(t) * m, Math.sin(t) * m); } drop(a); a = b; done += r; } return a; }
const reach = f => { const e = (Math.abs(f.x) + Math.abs(f.y)) || 0; return f.t == 'line' ? +f.w + f.b * 2 + e : f.t == 'shadow' ? f.b * 2 + e : f.t == 'glow' ? f.b * 2.4 : f.t == 'long' || f.t == 'solid' ? +f.l : f.t == 'box' ? Math.max(0, f.px, f.py) : f.t == 'frame' ? Math.max(0, f.px, f.py) + +f.w : f.t == 'blur' ? f.b * 2.4 : f.t == 'mosaic' ? +f.b : 0; };
// 字幕を、必要な大きさの画像にしておく（毎コマ文字を描き直さないため）。lo番目からhi番目の手前までの文字を描く。
// エフェクトは、YMM4と同じく上から順に「そこまでの絵」に掛けていく。part: all=全部, text=背景と枠線は描かない, back=背景と枠線だけ
export function paint(x, k, lo = 0, hi = 1e9, part = 'all') {
  const s = x.s, [ax, ay] = anchor(x), X0 = x.x - x.w / 2, Y0 = x.y - x.h, w1 = s.dk == 'border' ? +s.w1 : 0, FXS = s.fx.filter(f => f.on && !/^[ir][A-Z]/.test(f.t) && (part == 'all' || (part == 'back') == /^(box|frame)$/.test(f.t))), L = x.G.filter(r => r.i >= lo && r.i < hi);
  let b = { x: X0, y: Y0, w: x.w, h: x.h }; if (part == 'text' && L.length) { let p = 1e9, q = 1e9, u = -1e9, v = -1e9; for (const r of L) { const c = s.vert ? [r.x, r.y, r.z, r.w] : [r.x, r.y - r.z * .88, r.w, r.z]; p = Math.min(p, c[0]); q = Math.min(q, c[1]); u = Math.max(u, c[0] + c[2]); v = Math.max(v, c[1] + c[3]); } b = { x: X0 + p, y: Y0 + q, w: u - p, h: v - q }; }
  const base = { ...b }, dia = Math.hypot(b.w, b.h); let m = w1 + s.size * .35 + (/shadow|soft/.test(s.dk) ? s.size * .3 : 0), low = 0; for (const f of FXS) { m += reach(f); if (f.z > 100) m += (f.z / 100 - 1) * (dia + (part == 'text' ? x.w : 0)); if (+f.r && /line|shadow/.test(f.t)) m += dia * .5; if (f.t == 'mirror') low += b.h + m + Math.max(0, +f.y); }
  k = Math.min(k, 4000 / (Math.max(b.w, b.h) + m * 2 + low)); const ox = b.x - m, oy = b.y - m, W = Math.max(1, Math.ceil((b.w + m * 2) * k)), H = Math.max(1, Math.ceil((b.h + m * 2 + low) * k));
  const setup = g => { g.setTransform(k, 0, 0, k, -ox * k, -oy * k); g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.miterLimit = 2; return g; }, sheet = () => { const c = canvas(W, H); return [c, setup(c.getContext('2d'))]; };
  const text = (g, w, col, ang) => {
    g.lineWidth = w * 2; g.lineJoin = ang ? 'miter' : 'round'; g.miterLimit = ang ? 2.5 : 2;
    for (const r of L) {
      g.font = face(s, r.q, x.fam); g.fillStyle = g.strokeStyle = typeof col == 'function' ? col(r.q) : col; const put = (px, py) => { if (w) g.strokeText(r.t, px, py); g.fillText(r.t, px, py); };
      if (s.vert) { const cx = X0 + r.x + r.z / 2, cy = Y0 + r.y + r.w / 2, tw = g.measureText(r.t).width; if (TURN.includes(r.t)) { g.save(); g.translate(cx, cy); g.rotate(Math.PI / 2); if ('ー〜～'.includes(r.t)) g.scale(1, -1); put(-tw / 2, r.z * .38); g.restore(); } else { const e = '、。，．'.includes(r.t) ? .6 : SMALL.includes(r.t) ? .1 : 0; put(cx - tw / 2 + e * r.z, cy + r.z * .38 - e * r.z); } continue; }
      const px = X0 + r.x, py = Y0 + r.y; put(px, py); const bar = y => { const h = r.z * .06, e = r.w + (s.ls > 0 ? s.ls : 0); g.fillRect(px - w, py + y - h / 2 - w, e + w * 2, h + w * 2); }; if (s.und || r.q.u) bar(r.z * .1); if (s.strike || r.q.st) bar(-r.z * .34);
    }
  };
  // グラデーションは、1文字ずつ描くときも字幕全体で1つに見えるように、全体の枠に合わせる
  const ink = (g, a, on, b2, deg, pad = 0) => { if (!on) return a; const t = deg * Math.PI / 180, cx = X0 + x.w / 2, cy = Y0 + x.h / 2, l = (Math.abs(Math.cos(t)) * x.w + Math.abs(Math.sin(t)) * x.h) / 2 + pad, q = g.createLinearGradient(cx - Math.cos(t) * l, cy - Math.sin(t) * l, cx + Math.cos(t) * l, cy + Math.sin(t) * l); q.addColorStop(0, a); q.addColorStop(1, b2); return q; };
  const wash = (c, st, op = 'source-in') => { const g = setup(c.getContext('2d')); g.globalCompositeOperation = op; g.fillStyle = typeof st == 'function' ? st(g) : st; g.fillRect(ox, oy, W / k, H / k); g.globalCompositeOperation = 'source-over'; return c; };
  // 絵 c を、ずらし・拡大・回転・ぼかしをつけて置く。1色の絵のぼかしは、画面の外に描いて「影だけ」を落とす（きれいで速い）
  const cast = (g, c, col, al, bl, dx, dy, z, rot) => { g.save(); const far = (W + H) * 3; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = al; const cx = (ax - ox) * k, cy = (ay - oy) * k, sh = bl > 0 && col; if (sh) { g.shadowColor = col; g.shadowBlur = bl * 1.7 * k; g.shadowOffsetX = far; } g.translate(cx + dx * k - (sh ? far : 0), cy + dy * k); if (rot) g.rotate(rot * Math.PI / 180); g.scale(z / 100, z / 100); const q = bl > 0 && !col ? soften(c, bl * k) : c; g.drawImage(q, -cx, -cy); if (q != c) drop(q); g.restore(); };
  let [cur, g] = sheet(); const dc = q => q.dc ?? s.c1, dw = s.size * .06;
  if (part != 'back') {
    if (s.dk == 'shadow' || s.dk == 'shadow2') { g.save(); g.translate(dw, dw); if (s.dk == 'shadow2') g.globalAlpha = .5; text(g, 0, dc); g.restore(); }
    else if (s.dk == 'soft') { const [c, q] = sheet(); text(q, dw * .6, dc); for (let i = 0; i < 2; i++) cast(g, c, s.c1, .9, s.size * .09, 0, dw * .5, 100, 0); drop(c); }
    else if (w1) text(g, w1, dc);
    if (s.tg) { const [c, q] = sheet(); text(q, 0, '#fff'); wash(c, g => ink(g, s.color, true, s.tg2, +s.tga)); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore(); drop(c); text(g, 0, q => q.c ?? 'transparent'); } else text(g, 0, q => q.c ?? s.color);
  }
  const under = f => { const [n, q] = sheet(); f(q, n); q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.drawImage(cur, 0, 0); drop(cur); cur = n; }, copy = () => { const c = canvas(W, H); c.getContext('2d').drawImage(cur, 0, 0); return c; };
  let vec = part != 'back' && !/shadow|soft/.test(s.dk), acc = w1; // vec: まだ文字と縁取りだけ。文字の輪郭から直接、なめらかな縁を描ける
  for (const f of FXS) {
    const al = clamp((f.op ?? 100) / 100, 0, 1);
    if (f.t == 'line') {
      if (!(f.w > 0)) continue; let c; if (vec) { let q; [c, q] = sheet(); acc += +f.w; text(q, acc, '#fff', f.ang); } else c = fatten(cur, f.w * k, f.ang); wash(c, g => ink(g, f.c, f.g, f.c2, +f.ga, acc)); if (f.only) { const q = c.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'destination-out'; q.drawImage(cur, 0, 0); drop(cur); cur = canvas(W, H); }
      under(g => cast(g, c, f.g ? null : f.c, al, +f.b, +f.x, +f.y, f.z, +f.r)); drop(c); if (!plain(f)) vec = false; continue;
    }
    vec = false;
    if (f.t == 'shadow') { const c = wash(copy(), f.c); under(g => cast(g, c, f.c, al, +f.b, +f.x, +f.y, f.z, +f.r)); drop(c); }
    else if (f.t == 'glow') { const c = wash(copy(), f.c); under(g => { for (let i = 0; i < f.w; i++) cast(g, c, f.c, 1, f.b * (1 - i * .12) + .1, 0, 0, 100, 0); }); drop(c); }
    else if (f.t == 'long' || f.t == 'solid') { let c = wash(copy(), f.c), n = 1; const l = f.l * k, t = f.a * Math.PI / 180; while (n < l) { const d = Math.min(n, l - n), q = canvas(W, H), z = q.getContext('2d'); z.drawImage(c, 0, 0); z.drawImage(c, Math.cos(t) * d, Math.sin(t) * d); drop(c); c = q; n += Math.max(d, .5); } under(g => cast(g, c, null, al, 0, 0, 0, 100, 0)); drop(c); }
    else if (f.t == 'box' || f.t == 'frame') { const e = { x: X0 - +f.px, y: Y0 - +f.py, w: Math.max(0, x.w + f.px * 2), h: Math.max(0, x.h + f.py * 2), r: +f.rr }; under(g => { g.globalAlpha = al; roundRect(g, e); if (f.t == 'box') { g.fillStyle = ink(g, f.c, f.g, f.c2, +f.ga, +f.px); g.fill(); } else if (f.w > 0) { g.strokeStyle = f.c; g.lineWidth = +f.w; g.stroke(); } }); }
    else if (f.t == 'tint') { const c = copy(), q = setup(c.getContext('2d')); q.globalCompositeOperation = f.m || 'source-over'; q.fillStyle = ink(q, f.c, f.g, f.c2, +f.ga); q.fillRect(ox, oy, W / k, H / k); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'destination-in'; q.drawImage(cur, 0, 0); const z = cur.getContext('2d'); z.save(); z.setTransform(1, 0, 0, 1, 0, 0); z.globalAlpha = al; z.drawImage(c, 0, 0); z.restore(); drop(c); }
    else if (f.t == 'blur' || f.t == 'mosaic') { const c = f.t == 'blur' ? soften(cur, f.b * k) : coarse(cur, f.b * k); if (c != cur) { drop(cur); cur = c; } }
    else if (f.t == 'mirror') { const y = (base.y + base.h + +f.y / 2 - oy) * k, c = canvas(W, H), q = c.getContext('2d'); q.save(); q.translate(0, y * 2); q.scale(1, -1); q.drawImage(cur, 0, 0); q.restore(); const z = q.createLinearGradient(0, y, 0, y + base.h * k); z.addColorStop(0, '#000'); z.addColorStop(1, '#0000'); q.globalCompositeOperation = 'destination-in'; q.fillStyle = z; q.fillRect(0, 0, W, H); under(g => cast(g, c, null, al, 0, 0, 0, 100, 0)); drop(c); }
  }
  return { cv: cur, x: ox, y: oy, w: W / k, h: H / k };
}
// t秒の時点での動き。whole=字幕全体にかかるもの、one(i)=i番目の文字だけにかかるもの
const still0 = () => ({ dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, sk: 0, al: 1, blur: 0, mos: 0, clip: null, hue: null, foot: false });
function act(o, f, i, n, x, t, W, H) {
  const d = t - x.a, r = x.b - t, big = x.pad + x.s.size * .6;
  if (FX[f.t].io) {
    let S = Math.max(.01, +f.s), g = +f.sg || 0; const q0 = Math.min(1, (x.b - x.a) / (f.in && f.out ? 2 : 1) / (S + g * (n - 1))); S *= q0; g *= q0; const a = d - i * g, b = r - (n - 1 - i) * g; if (f.in && a < 0 || f.out && b <= 0) { o.al = 0; return; }
    const p = Math.min(f.in ? a / S : 1, f.out ? b / S : 1); if (p >= 1) return; const e = ease(f.e, p), q = 1 - e; if (f.f && f.t != 'iFade') o.al *= Math.min(1, p * 1.6);
    if (f.t == 'iFade') o.al *= clamp(e, 0, 1); else if (f.t == 'iMove') { o.dx += f.x * q; o.dy += f.y * q; } else if (f.t == 'iOut') { if (f.d == 'up') o.dy -= (x.y + big) * q; else if (f.d == 'down') o.dy += (H - x.y + x.h + big) * q; else if (f.d == 'left') o.dx -= (x.x + x.w / 2 + big) * q; else o.dx += (W - x.x + x.w / 2 + big) * q; }
    else if (f.t == 'iZoom') { const z = Math.max(0, f.z / 100 + (1 - f.z / 100) * e); o.sx *= z; o.sy *= z; } else if (f.t == 'iRot') o.rot += f.r * q; else if (f.t == 'iPop') o.dy -= f.y * q; else if (f.t == 'iUp') { o.sy *= Math.max(0, e); o.foot = true; } else if (f.t == 'iFlip') o.sx *= Math.sin(clamp(e, 0, 1) * Math.PI / 2);
    else if (f.t == 'iSkew') { o.sk += f.r * q; o.dx += f.x * q; } else if (f.t == 'iBlur') o.blur += f.b * Math.max(0, q); else if (f.t == 'iMos') o.mos = Math.max(o.mos, f.b * q); else if (f.t == 'iWipe') o.clip = [f.d, clamp(e, 0, 1)]; else if (f.t == 'iStr') { o.sx *= Math.max(0, f.x / 100 + (1 - f.x / 100) * e); o.sy *= Math.max(0, f.y / 100 + (1 - f.y / 100) * e); }
    return;
  }
  const T = Math.max(.02, +f.T || 1), u = d - i * (+f.sg || 0), w = 2 * Math.PI * u / T;
  if (f.t == 'rMove') { o.dx += f.x * Math.sin(w); o.dy += f.y * Math.sin(w); } else if (f.t == 'rHop') o.dy -= f.y * Math.abs(Math.sin(w / 2)); else if (f.t == 'rZoom') { const z = Math.max(0, 1 + (f.z / 100 - 1) * (1 - Math.cos(w)) / 2); o.sx *= z; o.sy *= z; } else if (f.t == 'rRot') o.rot += f.r * Math.sin(w); else if (f.t == 'rSpin') o.rot += 360 * u / T * (f.back ? -1 : 1);
  else if (f.t == 'rShake') { const j = Math.floor(d / T) + i * 57; o.dx += f.x * rnd(j, 1); o.dy += f.y * rnd(j, 2); o.rot += f.r * rnd(j, 3); } else if (f.t == 'rBlink') { const v = f.soft ? (1 + Math.cos(w)) / 2 : ((u / T) % 1 + 1) % 1 < .5 ? 1 : 0; o.al *= f.op / 100 + (1 - f.op / 100) * v; } else if (f.t == 'rHue') o.hue = ((u / T * 360) % 360 + 360) % 360;
}
function reveal(x, t) { const s = x.s, d = Math.max(0, t - x.a), r = Math.max(0, x.b - t), n = x.n; let lo = 0, hi = n; if (+s.di) { const c = Math.min(n, Math.floor(d / s.di + 1e-6) + 1); if (s.dd == 'last') lo = n - c; else hi = c; } if (+s.hi) { const c = Math.min(n, Math.ceil(r / s.hi - 1e-6)); if (s.hd == 'last') hi = Math.min(hi, c); else lo = Math.max(lo, n - c); } return [lo, hi]; }
// 画像を1枚、動きをつけて置く。px,pyは回転や拡大の中心、foot は足もとの高さ
// ぼかしとモザイクの途中の絵は、細かい段階ごとに1度だけ作って使い回す（毎コマ作り直すとカクつくため）
const HUE = canvas(), hg = HUE.getContext('2d'); 
const step = (v, r) => r ** Math.round(Math.log(v) / Math.log(r));
function keep(x, key, make) {
  x.more ??= new Map(); let c = x.more.get(key); if (c) return c; x.more.set(key, c = make()); x.px = (x.px || 0) + c.cv.width * c.cv.height;
  for (const [q, d] of x.more) { if (x.px < 12e6 || q == key) break; x.px -= d.cv.width * d.cv.height; drop(d.cv); x.more.delete(q); } return c;
}
function put(g, c, o, px, py, foot, x, key) {
  if (o.al <= .001 || !o.sx || !o.sy) return; const y0 = o.foot ? foot : py; g.save(); g.globalAlpha *= clamp(o.al, 0, 1); g.translate(px + o.dx, y0 + o.dy); if (o.rot) g.rotate(o.rot * Math.PI / 180); if (o.sk) g.transform(1, 0, -Math.tan(clamp(o.sk, -85, 85) * Math.PI / 180), 1, 0, 0); if (o.sx != 1 || o.sy != 1) g.scale(o.sx, o.sy); g.translate(-px, -y0);
  if (o.clip) { const [d, p] = o.clip, w = c.w * p, h = c.h * p; g.beginPath(); g.rect(d == 'left' ? c.x + c.w - w : c.x, d == 'up' ? c.y + c.h - h : c.y, d == 'left' || d == 'right' ? w : c.w, d == 'up' || d == 'down' ? h : c.h); g.clip(); }
  const sc = c.cv.width / c.w; let q = c.cv, m = 0; const bl = o.blur > .3 ? step(o.blur, 1.25) : 0, mo = o.mos > 1 ? step(o.mos, 1.2) : 0;
  if (bl || mo) { const d = keep(x, `${key}|${bl}|${mo}`, () => { let z = c.cv, m = 0; const next = n => { if (n != z) { if (z != c.cv) drop(z); z = n; } }; if (bl) { m = Math.ceil(bl * 2.4 * sc); const p = canvas(z.width + m * 2, z.height + m * 2); p.getContext('2d').drawImage(z, m, m); next(p); next(soften(z, bl * sc)); } if (mo) next(coarse(z, mo * sc)); return { cv: z, m }; }); q = d.cv; m = d.m; }
  const w = q.width, h = q.height, D = [c.x - m / sc, c.y - m / sc, c.w + m * 2 / sc, c.h + m * 2 / sc];
  if (o.hue != null) { if (HUE.width < w || HUE.height < h) { HUE.width = Math.max(HUE.width, w); HUE.height = Math.max(HUE.height, h); } hg.globalCompositeOperation = 'copy'; hg.drawImage(q, 0, 0); hg.globalCompositeOperation = 'multiply'; hg.fillStyle = `hsl(${o.hue} 100% 66%)`; hg.fillRect(0, 0, w, h); hg.globalCompositeOperation = 'destination-in'; hg.drawImage(q, 0, 0); g.drawImage(HUE, 0, 0, w, h, ...D); }
  else g.drawImage(q, ...D); g.restore();
}
// x の、lo番目からhi番目の手前までの絵。1度作ったら使い回す
const isMove = f => f.on && /^[ir][A-Z]/.test(f.t), each = f => +f.sg > 0 || f.ch;
function scale(x, k) { const s = x.s, top = Math.max(+s.zoom, ...(s.an?.zoom?.m ? s.an.zoom.v : [0])) / 100, q = k * clamp(top, 1, 3); if (x.pk != q) { free(x); x.pk = q; } x.pics ??= new Map(); }
function pic(x, lo, hi, part) { const key = part + lo + ':' + hi; let c = x.pics.get(key); if (!c) { if (part == 'all') for (const [a, b] of x.pics) if (a.startsWith('all') && x.pics.size > 2) { drop(b.cv); x.pics.delete(a); } x.pics.set(key, c = paint(x, x.pk, lo, hi, part)); c.key = key; } return c; }
// これから出る字幕の絵を、まだなければ1枚だけ作る。作ったら true
export function warm(x, k) {
  const s = x.s; scale(x, k); const n = x.pics.size, M = s.fx.filter(isMove);
  if (!M.some(each)) { if (+s.di || +s.hi) return false; pic(x, 0, x.n, 'all'); return x.pics.size > n; }
  if (s.fx.some(f => f.on && /^(box|frame)$/.test(f.t))) pic(x, 0, 1e9, 'back'); if (x.pics.size > n) return true; for (const r of x.G) if (r.t != ' ' && r.t != '　') { pic(x, r.i, r.i + 1, 'text'); if (x.pics.size > n) return true; } return false;
}
// 字幕を1コマぶん描く。still なら動きの途中ではなく、出そろった姿で描く
export function show(g, x, t, k, W, H, still) {
  const s = x.s, d = t - x.a, D = x.b - x.a, V = q => still ? +s[q] : moving(+s[q], s.an?.[q], d, D), zm = Math.max(0, V('zoom')) / 100; let al = clamp(V('op') / 100, 0, 1), [lo, hi] = still ? [0, x.n] : reveal(x, t); if (!still) { if (+s.fi) al *= clamp(d / s.fi, 0, 1); if (+s.fo) al *= clamp((x.b - t) / s.fo, 0, 1); } if (al <= .001 || !zm || hi <= lo) return;
  scale(x, k);
  const M = still ? [] : s.fx.filter(isMove), A = M.filter(f => !each(f)), B = M.filter(each), o = still0(); for (const f of A) act(o, f, 0, 1, x, t, W, H);
  const [ax, ay] = anchor(x), rot = V('rot'), cx = x.x, cy = x.y - x.h / 2; g.save(); g.globalCompositeOperation = s.blend || 'source-over'; g.scale(k, k); g.translate(ax + (V('x') - s.x) / 100 * W, ay - (V('y') - s.y) / 100 * H); if (rot) g.rotate(rot * Math.PI / 180); g.scale(zm * (s.inv ? -1 : 1), zm); g.translate(-ax, -ay); g.globalAlpha = al;
  if (!B.length) { const c = pic(x, lo, hi, 'all'); put(g, c, o, cx, cy, x.y, x, c.key); }
  else {
    const X0 = x.x - x.w / 2, Y0 = x.y - x.h, L = x.G.filter(r => r.i >= lo && r.i < hi).map(r => { const p = still0(); for (const f of B) act(p, f, r.i, x.n, x, t, W, H); return { r, p }; }); if (s.fx.some(f => f.on && /^(box|frame)$/.test(f.t))) { const e = { ...o }; if (B.every(f => FX[f.t].io)) e.al *= Math.max(...L.map(q => clamp(q.p.al, 0, 1)), 0); put(g, pic(x, 0, 1e9, 'back'), e, cx, cy, x.y, x, 'back'); }
    // 全体の動きの中で、1文字ずつの動きをつける
    g.globalAlpha *= clamp(o.al, 0, 1); g.translate(cx + o.dx, (o.foot ? x.y : cy) + o.dy); if (o.rot) g.rotate(o.rot * Math.PI / 180); if (o.sk) g.transform(1, 0, -Math.tan(o.sk * Math.PI / 180), 1, 0, 0); g.scale(o.sx, o.sy); g.translate(-cx, -(o.foot ? x.y : cy)); if (o.clip) { const [d, p] = o.clip, e = x.pad + s.size, a = X0 - e, b = Y0 - e, w = x.w + e * 2, h = x.h + e * 2; g.beginPath(); g.rect(d == 'left' ? a + w * (1 - p) : a, d == 'up' ? b + h * (1 - p) : b, d == 'left' || d == 'right' ? w * p : w, d == 'up' || d == 'down' ? h * p : h); g.clip(); }
    for (const { r, p } of L) { if (p.al <= .001 || r.t == ' ' || r.t == '　') continue; if (o.hue != null) p.hue ??= o.hue; p.blur += o.blur; p.mos = Math.max(p.mos, o.mos); const px = X0 + r.x + (s.vert ? r.z : r.w) / 2, by = Y0 + r.y + (s.vert ? r.w : r.z * .1); put(g, pic(x, r.i, r.i + 1, 'text'), p, px, by - (s.vert ? r.w / 2 : r.z * .5), by, x, 't' + r.i); }
  }
  g.restore();
}
export function free(x) { if (x.pics) for (const p of x.pics.values()) p.cv.width = 0; if (x.more) for (const p of x.more.values()) p.cv.width = 0; x.pics = x.more = null; x.px = 0; }
// 選んでいる字幕の枠
export function frame(g, x, k) { const [ax, ay] = anchor(x), b = boxOf(x), z = x.s.zoom / 100; g.save(); g.translate(ax * k, ay * k); g.rotate(x.s.rot * Math.PI / 180); g.strokeRect((b.x - ax) * k * z * (x.s.inv ? -1 : 1), (b.y - ay) * k * z, b.w * k * z * (x.s.inv ? -1 : 1), b.h * k * z); g.restore(); }

// ---------- モザイク ----------
export const OX = 1.5, OY = 1.45; // 顔の枠に対する、隠す範囲の広さ
export function boxAt(b, t) { let i = b.findIndex(z => z[0] >= t); if (i < 0) return b[b.length - 1].slice(1); if (!i) return b[0].slice(1); const p = b[i - 1], n = b[i], u = (t - p[0]) / (n[0] - p[0] || 1); return [1, 2, 3, 4].map(j => p[j] + (n[j] - p[j]) * u); }
const A = canvas(64, 64), B = canvas(), a2 = A.getContext('2d'), b2 = B.getContext('2d');
// src=元の絵（動画など）、sw,sh=その大きさ。z={ox,oy,kw,kh}は絵を置いた場所
export function mosaic(g, src, sw, sh, z, list, cells, blur) {
  for (const q of list) {
    const f = q.f, cx = f[0] + f[2] / 2, cy = f[1] + f[3] / 2, rx = f[2] * OX / 2, ry = f[3] * OY / 2; if (rx <= 0 || ry <= 0) continue;
    const n = cells, nh = clamp(Math.round(n * ry * z.kh / (rx * z.kw)), 1, 64);
    // 画面の外にはみ出した部分は絵がないので、中に収まる範囲だけを縮めて使う
    const x0 = clamp(cx - rx, 0, 1), x1 = clamp(cx + rx, 0, 1), y0 = clamp(cy - ry, 0, 1), y1 = clamp(cy + ry, 0, 1); if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) continue;
    A.width = n * 4; A.height = nh * 4; a2.drawImage(src, x0 * sw, y0 * sh, (x1 - x0) * sw, (y1 - y0) * sh, 0, 0, n * 4, nh * 4);
    B.width = n; B.height = nh; b2.drawImage(A, 0, 0, n, nh);
    g.save(); g.beginPath(); if (q.rect) g.rect(z.ox + (cx - rx) * z.kw, z.oy + (cy - ry) * z.kh, rx * 2 * z.kw, ry * 2 * z.kh); else g.ellipse(z.ox + cx * z.kw, z.oy + cy * z.kh, rx * z.kw, ry * z.kh, 0, 0, 7); g.clip();
    g.imageSmoothingEnabled = !!blur; g.imageSmoothingQuality = 'high'; g.drawImage(B, z.ox + x0 * z.kw, z.oy + y0 * z.kh, (x1 - x0) * z.kw, (y1 - y0) * z.kh); g.restore();
  }
}
export const place = (mw, mh, W, H, fit) => { const k = (fit == 'cover' ? Math.max : Math.min)(W / mw, H / mh); return { kw: mw * k, kh: mh * k, ox: (W - mw * k) / 2, oy: (H - mh * k) / 2 }; };
