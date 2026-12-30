// 字幕とモザイクを描く。プレビューと書き出しで同じ関数を使うので、見た目が必ず一致する。
export const DEF = { font: 'Noto Sans JP Bold', size: 80, bold: false, color: '#ffffff', op: 100, w1: 8, c1: '#000000', w2: 0, c2: '#ffffff', sh: false, shC: '#000000', shOp: 60, shBlur: 10, shX: 0, shY: 6, box: false, boxC: '#000000', boxOp: 60, lh: 115, ls: 0, x: 50, y: 8 };
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const canvas = (w = 1, h = 1) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const M = canvas().getContext('2d');
const face = (s, fam) => `${s.bold ? 700 : 400} ${s.size}px "${fam}"`;
const lineW = (t, s) => M.measureText(t).width + s.ls * Math.max(0, [...t].length - 1);
function wrap(t, s, max) {
  const no = '、。，．・！？!?,.」』）)】〉》ーぁぃぅぇぉっゃゅょァィゥェォッャュョ々〜～…';
  return t.split('\n').flatMap(p => { const full = lineW(p, s); if (full <= max) return [p]; const lim = Math.min(max, full / Math.ceil(full / max) + s.size), o = []; let l = ''; for (const c of p) { if (l && lineW(l + c, s) > lim && !no.includes(c)) { o.push(l); l = ''; } l += c; } o.push(l); return o; });
}
// 字幕1つの大きさと位置。短い辺を1080とした座標。yは最後の行の下端
export function measure(text, s, fam, W, H) {
  M.font = face(s, fam);
  const ls = wrap(text.trim(), s, W * .92), step = s.size * s.lh / 100;
  return { fam, s, ls, step, w: Math.max(...ls.map(l => lineW(l, s))), h: (ls.length - 1) * step + s.size, pad: +s.w1 + +s.w2 + (s.box ? s.size * .22 : 0), x: W * s.x / 100, y: H * (1 - s.y / 100) };
}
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
export const boxOf = x => { const p = x.s.size * .22; return { x: x.x - x.w / 2 - p * 1.4, y: x.y - x.h - p, w: x.w + p * 2.8, h: x.h + p * 2, r: x.s.size * .18 }; };
const hexA = (h, a) => `rgba(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)},${a})`;
function roundRect(g, b) { const { x, y, w, h } = b, r = Math.min(b.r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
// 字幕1つを、必要な大きさの画像にしておく（毎コマ文字を描き直さないため）
export function paint(x, k) {
  const s = x.s, b = boxOf(x), blur = s.sh ? +s.shBlur * 2 : 0, m = x.pad + s.size * .35 + (s.sh ? blur + Math.max(Math.abs(s.shX), Math.abs(s.shY)) : 0), ox = b.x - m, oy = b.y - m, W = Math.ceil((b.w + m * 2) * k), H = Math.ceil((b.h + m * 2) * k), out = canvas(W, H), g = out.getContext('2d');
  const setup = (g, dx = 0) => { g.setTransform(k, 0, 0, k, -ox * k + dx, -oy * k); g.font = face(s, x.fam); g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.miterLimit = 2; };
  const text = (g, w, col) => { g.fillStyle = g.strokeStyle = col; g.lineWidth = w * 2; x.ls.forEach((l, i) => { const y = x.y - (x.ls.length - 1 - i) * x.step - s.size * .12; g.font = face(s, x.fam); const tw = g.measureText(l).width; let px = x.x - (tw + s.ls * ([...l].length - 1)) / 2; const put = (t, q) => { if (w) g.strokeText(t, q, y); g.fillText(t, q, y); }; if (!+s.ls) put(l, px); else for (const c of l) { put(c, px); px += g.measureText(c).width + +s.ls; } }); };
  setup(g);
  if (s.box) { g.fillStyle = hexA(s.boxC, s.boxOp / 100); roundRect(g, b); g.fill(); }
  const w1 = +s.w1, w2 = +s.w2;
  if (s.sh) {
    // 影は、画面の外に描いた文字の「影だけ」を中に落とす（Safariはcanvasのぼかしフィルタに対応していないため）
    g.save(); const far = W + 50; g.shadowColor = s.shC; g.shadowBlur = s.shBlur * 1.7 * k; g.shadowOffsetX = far + s.shX * k; g.shadowOffsetY = s.shY * k; const t = canvas(W, H), q = t.getContext('2d'); setup(q); text(q, w1 + w2, s.shC); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = s.shOp / 100; g.drawImage(t, -far, 0); g.restore(); setup(g); t.width = 0;
  }
  if (w2) text(g, w1 + w2, s.c2); if (w1) text(g, w1, s.c1);
  if (+s.op < 100) { g.globalAlpha = s.op / 100; } text(g, 0, s.color); g.globalAlpha = 1;
  return { cv: out, x: ox * k, y: oy * k };
}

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
