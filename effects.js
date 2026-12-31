// 字幕エフェクトの一覧。画面の設定欄も、描き方も、ここを見て決める。長さはpx（短い辺を1080）、時間は秒、割合は%
// p = [名前, 表示名, 種類または最小, 最大, 刻み, 出す条件]
const TIME = [['in', '登場時', 'on'], ['out', '退場時', 'on'], ['s', '効果時間', 0, 3, .01], ['e', '加減速', 'ease'], ['f', 'フェードを重ねる', 'on'], ['sg', '1文字ごとの遅れ', 0, .5, .01]], IO = { in: true, out: true, s: .4, e: 'out', f: true, sg: 0 };
const EDGE = [['x', 'X', -200, 200, .1], ['y', 'Y', -200, 200, .1], ['op', '不透明度', 0, 100, .1], ['z', '拡大率', 50, 200, .1], ['r', '回転角', -180, 180, .1]], WAVE = [['T', '周期', .05, 5, .01], ['sg', '1文字ごとの遅れ', 0, .5, .01]];
export const EASE = [['out', '減速'], ['in', '加速'], ['io', '加減速'], ['lin', '一定'], ['back', '行き過ぎて戻る'], ['ela', 'ばね'], ['bou', '弾む']], DIR = [['down', '下'], ['up', '上'], ['left', '左'], ['right', '右']];
const two = [['g', 'グラデーション', 'on'], ['c2', '2色目', 'color', 0, 0, 'g'], ['ga', 'グラデーションの角度', -180, 180, 1, 'g']];
export const FX = {
  line: { n: '縁取り', k: '装飾', p: [['w', '太さ', 0, 100, .1], ['c', '色', 'color'], ...two, ['b', 'ぼかし', 0, 100, .1], ...EDGE, ['only', '縁のみ', 'on'], ['ang', '縁を角ばらせる', 'on']], d: { w: 6, c: '#ffffff', g: false, c2: '#ff6fae', ga: 90, b: 0, x: 0, y: 0, op: 100, z: 100, r: 0, only: false, ang: false } },
  shadow: { n: '影', k: '装飾', p: [['c', '色', 'color'], ['b', 'ぼかし', 0, 100, .1], ...EDGE], d: { c: '#000000', b: 7, x: 6, y: 6, op: 70, z: 100, r: 0 } },
  glow: { n: '発光', k: '装飾', p: [['c', '色', 'color'], ['b', '広がり', 0, 100, .1], ['w', '強さ', 1, 6, 1]], d: { c: '#4aa8ff', b: 18, w: 3 } },
  long: { n: '伸びる影', k: '装飾', p: [['c', '色', 'color'], ['l', '長さ', 0, 500, 1], ['a', '角度', -180, 180, 1], ['op', '不透明度', 0, 100, .1]], d: { c: '#000000', l: 120, a: 45, op: 40 } },
  solid: { n: '立体化', k: '装飾', p: [['c', '側面の色', 'color'], ['l', '厚み', 0, 100, .5], ['a', '角度', -180, 180, 1], ['op', '不透明度', 0, 100, .1]], d: { c: '#0071e3', l: 12, a: 60, op: 100 } },
  box: { n: '背景塗りつぶし', k: '装飾', p: [['c', '色', 'color'], ...two, ['op', '不透明度', 0, 100, .1], ['px', '余白（横）', -100, 300, .5], ['py', '余白（縦）', -100, 300, .5], ['rr', '角の丸み', 0, 200, .5]], d: { c: '#000000', g: false, c2: '#0a84ff', ga: 0, op: 60, px: 30, py: 20, rr: 18 } },
  frame: { n: '枠線', k: '装飾', p: [['c', '色', 'color'], ['w', '太さ', 0, 60, .1], ['op', '不透明度', 0, 100, .1], ['px', '余白（横）', -100, 300, .5], ['py', '余白（縦）', -100, 300, .5], ['rr', '角の丸み', 0, 200, .5]], d: { c: '#ffffff', w: 5, op: 100, px: 34, py: 24, rr: 20 } },
  tint: { n: '前景塗りつぶし', k: '加工', p: [['c', '色', 'color'], ...two, ['op', '不透明度', 0, 100, .1], ['m', '合成モード', 'blend']], d: { c: '#ff6fae', g: true, c2: '#4aa8ff', ga: 0, op: 100, m: 'multiply' } },
  blur: { n: 'ぼかし', k: '加工', p: [['b', 'ぼかし', 0, 60, .1]], d: { b: 6 } },
  mosaic: { n: 'モザイク', k: '加工', p: [['b', '粗さ', 1, 80, 1]], d: { b: 12 } },
  mirror: { n: '反射', k: '加工', p: [['op', '不透明度', 0, 100, .1], ['y', 'すきま', -50, 100, .5]], d: { op: 40, y: 0 } },
  iFade: { n: 'フェードしながら登場退場', k: '登場と退場', io: 1, p: TIME.filter(q => q[0] != 'f'), d: { ...IO, e: 'lin' } },
  iMove: { n: '移動しながら登場退場', k: '登場と退場', io: 1, p: [['x', 'X', -1500, 1500, 1], ['y', 'Y', -1500, 1500, 1], ...TIME], d: { ...IO, x: 0, y: 120 } },
  iOut: { n: '画面外から登場退場', k: '登場と退場', io: 1, p: [['d', '向き', 'dir'], ...TIME], d: { ...IO, d: 'down', f: false, s: .5 } },
  iZoom: { n: '拡大縮小しながら登場退場', k: '登場と退場', io: 1, p: [['z', '拡大率', 0, 500, 1], ...TIME], d: { ...IO, z: 0, e: 'back' } },
  iRot: { n: '回転しながら登場退場', k: '登場と退場', io: 1, p: [['r', '回転角', -1080, 1080, 1], ...TIME], d: { ...IO, r: 180 } },
  iPop: { n: '跳ねながら登場退場', k: '登場と退場', io: 1, p: [['y', '高さ', 0, 800, 1], ...TIME], d: { ...IO, y: 160, e: 'bou', s: .7 } },
  iUp: { n: '起き上がりながら登場退場', k: '登場と退場', io: 1, p: TIME, d: { ...IO, e: 'back' } },
  iFlip: { n: '裏返りながら登場退場', k: '登場と退場', io: 1, p: TIME, d: { ...IO, sg: .04 } },
  iSkew: { n: '傾きながら登場退場', k: '登場と退場', io: 1, p: [['r', '傾き', -80, 80, 1], ['x', 'X', -1500, 1500, 1], ...TIME], d: { ...IO, r: 45, x: -200 } },
  iBlur: { n: 'ぼかしながら登場退場', k: '登場と退場', io: 1, p: [['b', 'ぼかし', 0, 100, 1], ...TIME], d: { ...IO, b: 30 } },
  iMos: { n: 'モザイクから登場退場', k: '登場と退場', io: 1, p: [['b', '粗さ', 2, 100, 1], ...TIME], d: { ...IO, b: 50, e: 'lin', f: false } },
  iWipe: { n: 'ワイプしながら登場退場', k: '登場と退場', io: 1, p: [['d', '向き', 'dir'], ...TIME.filter(q => q[0] != 'f')], d: { ...IO, d: 'right', f: false, e: 'io' } },
  iStr: { n: '伸び縮みしながら登場退場', k: '登場と退場', io: 1, p: [['x', '横の拡大率', 0, 500, 1], ['y', '縦の拡大率', 0, 500, 1], ...TIME], d: { ...IO, x: 250, y: 20 } },
  rMove: { n: '反復移動', k: 'くり返しの動き', p: [['x', 'X', -500, 500, 1], ['y', 'Y', -500, 500, 1], ...WAVE], d: { x: 0, y: 14, T: 1, sg: .08 } },
  rHop: { n: '跳ね続ける', k: 'くり返しの動き', p: [['y', '高さ', 0, 500, 1], ...WAVE], d: { y: 40, T: .6, sg: .06 } },
  rZoom: { n: '反復拡大縮小', k: 'くり返しの動き', p: [['z', '拡大率', 0, 300, 1], ...WAVE], d: { z: 112, T: .8, sg: 0 } },
  rRot: { n: '反復回転', k: 'くり返しの動き', p: [['r', '回転角', -180, 180, 1], ...WAVE], d: { r: 6, T: .8, sg: 0 } },
  rSpin: { n: '回転し続ける', k: 'くり返しの動き', p: [['T', '1回転の時間', .1, 20, .1], ['back', '逆回り', 'on'], ['sg', '1文字ごとの遅れ', 0, .5, .01]], d: { T: 3, back: false, sg: 0 } },
  rShake: { n: 'ランダム移動（震える）', k: 'くり返しの動き', p: [['x', 'X', 0, 300, .5], ['y', 'Y', 0, 300, .5], ['r', '回転角', 0, 90, .5], ['T', '間隔', .02, 1, .01], ['ch', '1文字ずつ', 'on']], d: { x: 6, y: 6, r: 0, T: .05, ch: true } },
  rBlink: { n: '点滅', k: 'くり返しの動き', p: [['op', '薄いときの不透明度', 0, 100, 1], ['soft', 'なめらかに', 'on'], ...WAVE], d: { op: 0, soft: false, T: .5, sg: 0 } },
  rHue: { n: '虹色に変わる', k: 'くり返しの動き', p: WAVE, d: { T: 2, sg: .08 } }
};
export const make = (t, o) => ({ t, on: true, ...FX[t].d, ...o });
const back = p => 1 + 2.7 * (p - 1) ** 3 + 1.7 * (p - 1) ** 2, bou = p => p < 1 / 2.75 ? 7.5625 * p * p : p < 2 / 2.75 ? 7.5625 * (p -= 1.5 / 2.75) * p + .75 : p < 2.5 / 2.75 ? 7.5625 * (p -= 2.25 / 2.75) * p + .9375 : 7.5625 * (p -= 2.625 / 2.75) * p + .984375;
export const ease = (e, p) => p <= 0 ? 0 : p >= 1 ? 1 : e == 'lin' ? p : e == 'in' ? p ** 3 : e == 'io' ? (p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2) : e == 'back' ? back(p) : e == 'ela' ? 1 + 2 ** (-10 * p) * Math.sin((p * 10 - .75) * 2 * Math.PI / 3) : e == 'bou' ? bou(p) : 1 - (1 - p) ** 3;
// 時間で動かす数値（YMM4の「直線移動」など）
export const MOVES = [['', 'なし'], ['lin', '直線移動'], ['io', '加減速移動'], ['in', '加速移動'], ['out', '減速移動'], ['step', '瞬間移動'], ['rep', '反復移動'], ['rand', 'ランダム移動']];
export const rnd = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
export function moving(v0, a, t, len) {
  if (!a?.m) return v0; const V = [v0, ...a.v];
  if (a.m == 'rep') { const p = (1 - Math.cos(2 * Math.PI * t / Math.max(.02, a.t))) / 2 * (V.length - 1), i = Math.min(V.length - 2, Math.floor(p)); return V[i] + (V[i + 1] - V[i]) * (p - i); }
  if (a.m == 'rand') { const q = t / Math.max(.02, a.t), i = Math.floor(q), f = q - i, w = f * f * (3 - 2 * f), lo = Math.min(...V), hi = Math.max(...V), z = j => lo + (hi - lo) * (rnd(j, lo) + 1) / 2; return z(i) + (z(i + 1) - z(i)) * w; }
  const p = Math.max(0, Math.min(1, t / Math.max(.01, len))) * (V.length - 1), i = Math.min(V.length - 2, Math.floor(p)), f = p - i; return a.m == 'step' ? V[Math.min(V.length - 1, Math.floor(p + 1e-9))] : V[i] + (V[i + 1] - V[i]) * ease(a.m, f);
}
// 前の版の設定（縁取り1つ、影1つ…）を、エフェクトの並びに直す
const OLD = { w2: 0, c2: '#ffffff', oBlur: 0, oX: 0, oY: 0, oOp: 100, oZ: 100, oR: 0, oOnly: false, oAng: false, sh: false, shC: '#000000', shOp: 60, shBlur: 10, shX: 0, shY: 6, shZ: 100, shA: 0, box: false, boxC: '#000000', boxOp: 60, boxP: 22, boxR: 18, ek: '', eIn: true, eOut: true, eS: .3, eX: 0, eY: 120, eZ: 50, eR: 90, eD: 'down', eF: true };
export const oldOf = s => { const o = {}; for (const q in s ?? {}) if (q in OLD) o[q] = s[q]; return o; };
export function modern(s, under) {
  if (!s || !Object.keys(s).some(q => q in OLD)) return s; const o = { ...OLD, ...under, ...s }, r = {}, fx = []; for (const q in s) if (!(q in OLD)) r[q] = s[q]; if (s.fx) return r;
  if (+o.w2) fx.push(make('line', { w: +o.w2, c: o.c2, b: +o.oBlur, x: +o.oX, y: +o.oY, op: +o.oOp, z: +o.oZ, r: +o.oR, only: !!o.oOnly, ang: !!o.oAng })); if (o.sh) fx.push(make('shadow', { c: o.shC, b: +o.shBlur, x: +o.shX, y: +o.shY, op: +o.shOp, z: +o.shZ, r: +o.shA })); if (o.box) fx.push(make('box', { c: o.boxC, op: +o.boxOp, px: o.boxP * 1.4, py: +o.boxP, rr: +o.boxR }));
  const t = { move: 'iMove', out: 'iOut', zoom: 'iZoom', rot: 'iRot', pop: 'iZoom' }[o.ek]; if (t) fx.push(make(t, { in: o.eIn, out: o.eOut, s: +o.eS, f: o.eF, ...(t == 'iMove' ? { x: +o.eX, y: +o.eY } : t == 'iOut' ? { d: o.eD, f: false } : t == 'iRot' ? { r: +o.eR } : o.ek == 'pop' ? { z: 0, e: 'back' } : { z: +o.eZ, e: 'out' }) })); r.fx = fx; return r;
}
