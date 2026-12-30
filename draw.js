// 字幕とモザイクを描く。プレビューと書き出しで同じ関数を使うので、見た目が必ず一致する。
// 項目と意味はYMM4の字幕に合わせてある。長さはピクセル（短い辺を1080とした座標）、時間は秒、割合は%
export const DEF = {
  font: 'Noto Sans JP Bold', size: 80, lh: 115, ls: 0, ww: 'char', mw: 0, al: 'c', va: 'b', vert: false, color: '#ffffff', dk: 'border', w1: 8, c1: '#000000', bold: false, ital: false, und: false, strike: false,
  x: 50, y: 8, op: 100, zoom: 100, rot: 0, fi: 0, fo: 0, blend: 'source-over', inv: false,
  di: 0, dd: 'first', hi: 0, hd: 'first',
  w2: 0, c2: '#ffffff', oBlur: 0, oX: 0, oY: 0, oOp: 100, oZ: 100, oR: 0, oOnly: false, oAng: false,
  sh: false, shC: '#000000', shOp: 60, shBlur: 10, shX: 0, shY: 6, shZ: 100, shA: 0,
  box: false, boxC: '#000000', boxOp: 60, boxP: 22, boxR: 18,
  ek: '', eIn: true, eOut: true, eS: .3, eX: 0, eY: 120, eZ: 50, eR: 90, eD: 'down', eF: true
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
  const o = [], one = +s.ls || s.vert || +s.di || +s.hi; for (const c of cs) { const z = o[o.length - 1]; if (z && !one && z.q === c.q) { z.t += c.c; z.n++; } else o.push({ t: c.c, q: c.q, i: c.i, n: 1 }); }
  if (s.vert) for (const r of o) r.w = s.size * (r.q.z ?? 1) * (/^[ -~]$/.test(r.t) && !/[A-Za-z0-9]/.test(r.t) ? .6 : 1); else if (one && !+s.ls) { let t = '', z = null, p = 0; for (const r of o) { if (z !== r.q) { t = ''; z = r.q; p = 0; } t += r.t; const w = cw(t, s, r.q, fam); r.w = w - p; p = w; } } else for (const r of o) r.w = cw(r.t, s, r.q, fam); return o;
}
const wide = (cs, s, fam) => runs(cs, s, fam).reduce((a, r) => a + r.w, 0) + s.ls * Math.max(0, cs.length - 1);
function wrap(L, s, max, fam) {
  if (s.ww == 'none') return L;
  return L.flatMap(p => { const full = wide(p, s, fam); if (full <= max) return [p]; const lim = Math.min(max, full / Math.ceil(full / max) + s.size), o = []; let l = [], w = 0; for (const c of p) { const x = wide([c], s, fam) + (l.length ? +s.ls : 0); if (l.length && w + x > lim && !NO.includes(c.c)) { o.push(l); l = []; w = 0; } l.push(c); w += l.length == 1 ? wide([c], s, fam) : x; } o.push(l); return o; });
}
const HX = { l: 0, c: .5, r: 1 }, VY = { t: 0, m: .5, b: 1 };
// 字幕1つの大きさと位置。x は中心、y は下端。基準の点（文字揃え）は anchor で求める
export function measure(text, s, fam, W, H, d) {
  const st = text.length - text.trimStart().length, tx = text.trim(); let i = st, n = 0; const L = [[]]; for (const c of tx) { if (c == '\n') L.push([]); else L[L.length - 1].push({ c, q: partAt(d, i), i: n++ }); i += c.length; }
  s = { ...s, size: +s.size, ls: +s.ls }; const v = !!s.vert, max = +s.mw || (v ? H : W) * .92, rows = wrap(L, s, max, fam).map(cs => { const r = runs(cs, s, fam); return { r, w: r.reduce((a, q) => a + q.w, 0) + s.ls * Math.max(0, cs.length - 1), z: Math.max(cs.length ? 0 : 1, ...cs.map(c => c.q.z ?? 1)) * s.size }; });
  const long = Math.max(1, ...rows.map(l => l.w)), deep = rows.reduce((a, l, i) => a + (i ? l.z * s.lh / 100 : l.z), 0), w = v ? deep : long, h = v ? long : deep, G = [];
  let p = 0; rows.forEach((l, i) => { p += i ? l.z * s.lh / 100 : l.z; let a = v ? (h - l.w) * VY[s.va] : (w - l.w) * HX[s.al]; for (const r of l.r) { const z = s.size * (r.q.z ?? 1); G.push(v ? { ...r, x: w - p + (l.z - z) / 2, y: a, z } : { ...r, x: a, y: p - s.size * .12, z }); a += r.w + s.ls * r.n; } });
  const ed = (s.dk == 'border' ? +s.w1 : 0) + +s.w2; return { fam, s, G, n, w, h, pad: ed + (s.box ? +s.boxP : 0), x: W * s.x / 100 + w * (.5 - HX[s.al]), y: H * (1 - s.y / 100) + h * (1 - VY[s.va]) };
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
export const boxOf = x => { const p = x.s.box ? +x.s.boxP : x.s.size * .2; return { x: x.x - x.w / 2 - p * 1.4, y: x.y - x.h - p, w: x.w + p * 2.8, h: x.h + p * 2, r: +x.s.boxR }; };
// 拡大や回転をした字幕でも、指で触った場所を正しく見分ける
export function hit(x, px, py, m) { const [ax, ay] = anchor(x), b = boxOf(x), z = Math.max(.05, x.s.zoom / 100), a = -x.s.rot * Math.PI / 180, dx = (px - ax) / z, dy = (py - ay) / z, u = ax + (dx * Math.cos(a) - dy * Math.sin(a)) * (x.s.inv ? -1 : 1), v = ay + dx * Math.sin(a) + dy * Math.cos(a); m /= z; return u > b.x - m && u < b.x + b.w + m && v > b.y - m && v < b.y + b.h + m; }
const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
function roundRect(g, b) { const { x, y, w, h } = b, r = Math.min(b.r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const TURN = 'ー〜～―…‥（）()「」『』【】［］[]〔〕｛｝{}《》〈〉<>=＝-−—–：:→←', SMALL = 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ';
// 字幕1つを、必要な大きさの画像にしておく（毎コマ文字を描き直さないため）。lo番目からhi番目の手前までの文字だけを描く
export function paint(x, k, lo = 0, hi = 1e9) {
  const s = x.s, b = boxOf(x), [ax, ay] = anchor(x), far0 = Math.hypot(b.w, b.h), w1 = s.dk == 'border' ? +s.w1 : 0, w2 = +s.w2, grow = (z, r) => Math.max(0, z / 100 - 1) * far0 + (r ? far0 * .5 : 0), blur = s.sh ? +s.shBlur * 2 : 0;
  const m = x.pad + s.size * .5 + (/shadow|soft/.test(s.dk) ? s.size * .3 : 0) + (w2 ? +s.oBlur * 2 + Math.max(Math.abs(s.oX), Math.abs(s.oY)) + grow(s.oZ, s.oR) : 0) + (s.sh ? blur + Math.max(Math.abs(s.shX), Math.abs(s.shY)) + grow(s.shZ, s.shA) : 0);
  k = Math.min(k, 4000 / (Math.max(b.w, b.h) + m * 2)); const ox = b.x - m, oy = b.y - m, W = Math.max(1, Math.ceil((b.w + m * 2) * k)), H = Math.max(1, Math.ceil((b.h + m * 2) * k)), out = canvas(W, H), g = out.getContext('2d'), X0 = x.x - x.w / 2, Y0 = x.y - x.h, tmp = [];
  const setup = g => { g.setTransform(k, 0, 0, k, -ox * k, -oy * k); g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.miterLimit = 2; return g; }, sheet = () => { const c = canvas(W, H); tmp.push(c); return [c, setup(c.getContext('2d'))]; };
  const text = (g, w, col, ang) => {
    g.lineWidth = w * 2; g.lineJoin = ang ? 'miter' : 'round'; g.miterLimit = ang ? 2.5 : 2;
    for (const r of x.G) {
      if (r.i < lo || r.i >= hi) continue; g.font = face(s, r.q, x.fam); g.fillStyle = g.strokeStyle = typeof col == 'function' ? col(r.q) : col; const put = (px, py) => { if (w) g.strokeText(r.t, px, py); g.fillText(r.t, px, py); };
      if (s.vert) { const cx = X0 + r.x + r.z / 2, cy = Y0 + r.y + r.w / 2, tw = g.measureText(r.t).width; if (TURN.includes(r.t)) { g.save(); g.translate(cx, cy); g.rotate(Math.PI / 2); if ('ー〜～'.includes(r.t)) g.scale(1, -1); put(-tw / 2, r.z * .38); g.restore(); } else { const e = '、。，．'.includes(r.t) ? .6 : SMALL.includes(r.t) ? .1 : 0; put(cx - tw / 2 + e * r.z, cy + r.z * .38 - e * r.z); } continue; }
      const px = X0 + r.x, py = Y0 + r.y; put(px, py); const bar = y => { const h = r.z * .06, e = r.w + (s.ls > 0 ? s.ls : 0); g.fillRect(px - w, py + y - h / 2 - w, e + w * 2, h + w * 2); }; if (s.und || r.q.u) bar(r.z * .1); if (s.strike || r.q.st) bar(-r.z * .34);
    }
  };
  // 1色で塗った形 c を、ぼかし・ずらし・拡大・回転をつけて置く。Safariはcanvasのぼかしに対応していないので、画面の外に描いて「影だけ」を落とす
  const cast = (g, c, col, al, bl, dx, dy, z, rot) => { g.save(); const far = (W + H) * 3; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = al; const cx = (ax - ox) * k, cy = (ay - oy) * k; if (bl > 0) { g.shadowColor = col; g.shadowBlur = bl * 1.7 * k; g.shadowOffsetX = far; } g.translate(cx + dx * k - (bl > 0 ? far : 0), cy + dy * k); if (rot) g.rotate(rot * Math.PI / 180); g.scale(z / 100, z / 100); g.drawImage(c, -cx, -cy); g.restore(); };
  setup(g); const dc = q => q.dc ?? s.c1, dw = s.size * .06;
  if (s.box && hi > lo) { g.fillStyle = hexA(s.boxC, s.boxOp / 100); roundRect(g, b); g.fill(); }
  // 文字と「装飾」をひとまとまりにした形。縁取りと影は、この形のまわりにつく
  const body = (g, one) => {
    if (s.dk == 'shadow' || s.dk == 'shadow2') { g.save(); g.translate(dw, dw); if (s.dk == 'shadow2') g.globalAlpha *= .5; text(g, 0, one ?? dc); g.restore(); }
    else if (s.dk == 'soft') { const [c, q] = sheet(); text(q, dw * .6, one ?? dc); for (let i = 0; i < 2; i++) cast(g, c, one ?? s.c1, .9, s.size * .09, 0, dw * .5, 100, 0); }
    else if (w1) text(g, w1, one ?? dc);
    text(g, 0, one ?? (q => q.c ?? s.color));
  };
  const line = (g, one) => { if (w2) { const [c, q] = sheet(); text(q, w1 + w2, one ?? s.c2, s.oAng); if (s.oOnly) { q.globalCompositeOperation = 'destination-out'; text(q, w1, '#000'); } cast(g, c, one ?? s.c2, s.oOp / 100, +s.oBlur, +s.oX, +s.oY, s.oZ, +s.oR); } if (!(w2 && s.oOnly)) body(g, one); };
  if (s.sh) { const [c, q] = sheet(); line(q, s.shC); cast(g, c, s.shC, s.shOp / 100, +s.shBlur, +s.shX, +s.shY, s.shZ, +s.shA); }
  line(g); for (const c of tmp) c.width = 0;
  return { cv: out, x: ox, y: oy, w: W / k, h: H / k };
}
// t秒の時点での、動き・濃さ・見えている文字の範囲
const ease = p => 1 - (1 - p) ** 3, back = p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2;
export function pose(x, t, W, H) {
  const s = x.s, d = Math.max(0, t - x.a), r = Math.max(0, x.b - t), n = x.n, o = { al: s.op / 100, dx: 0, dy: 0, sc: 1, rot: 0, lo: 0, hi: n };
  if (+s.fi) o.al *= clamp(d / s.fi, 0, 1); if (+s.fo) o.al *= clamp(r / s.fo, 0, 1);
  if (+s.di) { const c = Math.min(n, Math.floor(d / s.di + 1e-6) + 1); if (s.dd == 'last') o.lo = n - c; else o.hi = c; }
  if (+s.hi) { const c = Math.min(n, Math.ceil(r / s.hi - 1e-6)); if (s.hd == 'last') o.hi = Math.min(o.hi, c); else o.lo = Math.max(o.lo, n - c); }
  if (s.ek && +s.eS) {
    const S = Math.min(+s.eS, (x.b - x.a) / (s.eIn && s.eOut ? 2 : 1)), i = s.eIn && d < S ? d / S : 1, u = s.eOut && r < S ? r / S : 1, p = Math.min(i, u), q = 1 - ease(p);
    if (p < 1) {
      if (s.eF && s.ek != 'out') o.al *= Math.min(1, p * 1.6);
      if (s.ek == 'move') { o.dx = s.eX * q; o.dy = s.eY * q; } else if (s.ek == 'zoom') o.sc = 1 + (s.eZ / 100 - 1) * q; else if (s.ek == 'rot') o.rot = s.eR * q; else if (s.ek == 'pop') o.sc = Math.max(0, back(p));
      else if (s.ek == 'out') { const g = x.pad + x.s.size * .4; if (s.eD == 'up') o.dy = -(x.y + g) * q; else if (s.eD == 'down') o.dy = (H - x.y + x.h + g) * q; else if (s.eD == 'left') o.dx = -(x.x + x.w / 2 + g) * q; else o.dx = (W - x.x + x.w / 2 + g) * q; }
    }
  }
  return o;
}
// 字幕を1コマぶん描く。still なら動きの途中ではなく、出そろった姿で描く
export function show(g, x, t, k, W, H, still) {
  const s = x.s, o = still ? { al: s.op / 100, dx: 0, dy: 0, sc: 1, rot: 0, lo: 0, hi: x.n } : pose(x, t, W, H), z = s.zoom / 100 * o.sc; if (o.al <= 0 || z <= 0 || o.hi <= o.lo) return;
  const q = k * clamp(s.zoom / 100, 1, 3); if (x.pk != q) { free(x); x.pk = q; } x.pics ??= new Map(); const key = o.lo + ':' + o.hi; let c = x.pics.get(key); if (!c) { if (x.pics.size > 2) { const [a, b] = x.pics.entries().next().value; b.cv.width = 0; x.pics.delete(a); } x.pics.set(key, c = paint(x, q, o.lo, o.hi)); }
  const [ax, ay] = anchor(x); g.save(); g.globalAlpha = o.al; g.globalCompositeOperation = s.blend || 'source-over'; g.translate((ax + o.dx) * k, (ay + o.dy) * k); const rot = +s.rot + o.rot; if (rot) g.rotate(rot * Math.PI / 180); g.scale(z * k * (s.inv ? -1 : 1), z * k); g.drawImage(c.cv, c.x - ax, c.y - ay, c.w, c.h); g.restore();
}
export function free(x) { if (x.pics) for (const p of x.pics.values()) p.cv.width = 0; x.pics = null; }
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
