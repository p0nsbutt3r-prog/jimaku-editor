// フォント。はじめから入っているもの、ネットから読むもの（Google Fonts）、自分で追加したものを扱う。
import * as S from './store.js';
const G = (name, ja, w, ...alias) => ({ key: 'g:' + name, name: ja, fam: name, alias: [name, ...alias], css: `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}${w ? ':wght@' + w : ''}&display=swap`, wt: w || 400, src: 'net' });
export let list = [
  { key: 'b1', name: 'Noto Sans JP Bold', fam: 'Jimaku Noto', alias: ['Noto Sans JP', 'Noto Sans CJK JP Bold', '源ノ角ゴシック'], url: 'lib/NotoSansJP-Bold.woff2', src: 'in' },
  { key: 'b2', name: 'Rounded Mplus 1c ExtraBold', fam: 'Jimaku Rounded', alias: ['Rounded M+ 1c', 'M PLUS Rounded 1c ExtraBold', 'Rounded Mplus 1c'], url: 'lib/MPLUSRounded1c-ExtraBold.woff2', src: 'in' },
  G('Zen Maru Gothic', 'Zen丸ゴシック', 900), G('Kosugi Maru', '小杉丸ゴシック'), G('Kiwi Maru', 'キウイ丸', 500), G('Mochiy Pop One', 'モッチーポップ'), G('Dela Gothic One', 'デラゴシック'), G('RocknRoll One', 'ロックンロール'), G('Reggae One', 'レゲエ'), G('Potta One', 'ポッタ'), G('Rampart One', 'ランパート'), G('Stick', 'ステッキ'), G('Yusei Magic', '油性マジック'), G('Hachi Maru Pop', 'はちまるポップ'), G('Cherry Bomb One', 'チェリーボム'), G('Yomogi', 'よもぎ'), G('Klee One', 'クレー', 600), G('Zen Kurenaido', 'Zen紅道'), G('DotGothic16', 'ドットゴシック'), G('Shippori Mincho', 'しっぽり明朝', 800), G('Zen Antique', 'Zenアンチック'), G('Kaisei Decol', '解星デコール', 700)
];
const norm = n => String(n ?? '').normalize('NFKC').replace(/\s/g, '').toLowerCase();
export const find = n => { const k = norm(n); return k ? list.find(f => norm(f.name) == k || f.alias.some(a => norm(a) == k)) : undefined; };
const ok = new Map(), wait = new Map();
export const isReady = (f, text = '') => f.src == 'net' ? [...text].every(c => ok.get(f.key)?.has(c)) : ok.has(f.key);
// 使う文字ぶんだけ読み込む。読み込み終わったら true
export function need(f, text = 'あ') {
  if (isReady(f, text)) return Promise.resolve(true);
  const id = f.key + (f.src == 'net' ? '|' + text : ''); if (wait.has(id)) return wait.get(id);
  const p = (async () => {
    try {
      if (f.src == 'net') {
        await (f.link ??= new Promise((y, n) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.crossOrigin = 'anonymous'; l.href = f.css; l.onload = y; l.onerror = () => { l.remove(); f.link = null; n(); }; document.head.append(l); }));
        const r = await document.fonts.load(`${f.wt} 40px "${f.fam}"`, text); if (!r.length) throw 0; const s = ok.get(f.key) ?? new Set(); for (const c of text) s.add(c); ok.set(f.key, s);
      } else { const ff = new FontFace(f.fam, f.data ?? `url(${f.url})`); await ff.load(); document.fonts.add(ff); f.data = f.data ? 1 : undefined; ok.set(f.key, 1); }
      return true;
    } catch { return false; } finally { setTimeout(() => wait.delete(id), 4000); }
  })(); wait.set(id, p); return p;
}
function names(d, off = 0) {
  const n = d.getUint16(off + 4); let a = []; let show, en;
  for (let i = 0; i < n; i++) { const p = off + 12 + i * 16; if (d.getUint32(p) != 0x6e616d65) continue; const o = d.getUint32(p + 8), c = d.getUint16(o + 2), st = o + d.getUint16(o + 4);
    for (let j = 0; j < c; j++) { const q = o + 6 + j * 12, pl = d.getUint16(q), lang = d.getUint16(q + 4), id = d.getUint16(q + 6), len = d.getUint16(q + 8), at = st + d.getUint16(q + 10); if (![1, 4, 6, 16].includes(id) || pl != 3 && pl != 0) continue; let s = ''; for (let k = 0; k < len; k += 2) s += String.fromCharCode(d.getUint16(at + k)); s = s.trim(); if (!s) continue; if (!a.includes(s)) a.push(s); if (id == 4) { if (lang == 0x411) show = s; else en ??= s; } } }
  return { name: show ?? en ?? a[0], alias: a };
}
// ttc（複数のフォントが入ったファイル）から1つを取り出して、ふつうのフォントに組み直す
function pick(buf, off) { const d = new DataView(buf), n = d.getUint16(off + 4); let size = 12 + n * 16; const t = []; for (let i = 0; i < n; i++) { const p = off + 12 + i * 16, len = d.getUint32(p + 12); t.push([d.getUint32(p), d.getUint32(p + 4), d.getUint32(p + 8), len, size]); size += len + 3 & ~3; } const out = new Uint8Array(size), o = new DataView(out.buffer); out.set(new Uint8Array(buf, off, 12)); t.forEach(([tag, sum, src, len, to], i) => { const p = 12 + i * 16; o.setUint32(p, tag); o.setUint32(p + 4, sum); o.setUint32(p + 8, to); o.setUint32(p + 12, len); out.set(new Uint8Array(buf, src, len), to); }); return out.buffer; }
async function unzip(buf) {
  const d = new DataView(buf), out = []; let e = buf.byteLength - 22; while (e >= 0 && d.getUint32(e, true) != 0x06054b50) e--; if (e < 0) return out;
  let p = d.getUint32(e + 16, true); for (let i = d.getUint16(e + 10, true); i--;) { const m = d.getUint16(p + 10, true), cs = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), nm = new TextDecoder().decode(new Uint8Array(buf, p + 46, nl)), h = d.getUint32(p + 42, true), at = h + 30 + d.getUint16(h + 26, true) + d.getUint16(h + 28, true); if (/\.(ttf|otf|ttc|otc)$/i.test(nm) && !/__MACOSX/.test(nm)) { const raw = buf.slice(at, at + cs); out.push(m == 8 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : raw); } p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true); }
  return out;
}
const entry = (key, r, data) => ({ key, name: r.name, fam: 'U' + key.replace(/\W/g, ''), alias: r.alias, data, src: 'user' });
export async function add(file) {
  const buf = await file.arrayBuffer(), bufs = /\.zip$/i.test(file.name) ? await unzip(buf) : [buf], got = [];
  for (const b of bufs) try { const d = new DataView(b), ttc = d.getUint32(0) == 0x74746366; for (let i = 0; i < (ttc ? d.getUint32(8) : 1); i++) { const off = ttc ? d.getUint32(12 + i * 4) : 0, r = names(d, off); if (!r.name) continue; const data = ttc ? pick(b, off) : b, key = 'font:' + r.name; await new FontFace('test', data.slice(0)).load(); await S.put(key, { ...r, data }); list = [entry(key, r, data), ...list.filter(f => f.key != key)]; ok.delete(key); got.push(r.name); } } catch {}
  return got;
}
export async function restore() { for (const k of await S.keys('font:')) { const r = await S.get(k); if (r) list = [entry(k, r, r.data), ...list]; } }
export async function remove(f) { await S.del(f.key); list = list.filter(x => x != f); }
