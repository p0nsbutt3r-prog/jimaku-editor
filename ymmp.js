// YMM4のプロジェクト（.ymmp）との行き来。画面には触らない
// 読み込んだプロジェクトは元のJSONを残しておき、書き出すときはスマホで変えた項目だけを書き換える。スマホで扱えない設定も、そのままPCへ戻る
import N from './ymmt.js';
import { make, FX } from './effects.js';
import { DEF } from './draw.js';

const copy = o => JSON.parse(JSON.stringify(o)), same = (a, b) => JSON.stringify(a) == JSON.stringify(b), r1 = (x, n = 4) => +(+x).toFixed(n), lim = (x, a, b) => Math.max(a, Math.min(b, x));
// ---------- 数値、色、時間 ----------
const BEZ = { Points: [0, 1].map(v => ({ Point: { X: v, Y: v }, ControlPoint1: { X: -.3, Y: -.3 }, ControlPoint2: { X: .3, Y: .3 } })), IsQuadratic: false };
const an = (v, type = 'なし', span = 0) => ({ Values: [v].flat().map(x => ({ Value: +x || 0 })), Span: span, AnimationType: type, Bezier: copy(BEZ) });
const full = x => Array.isArray(x) ? x.map(full) : x && typeof x == 'object' ? '$a' in x ? an(x.$a) : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, full(v)])) : x;
const V = (x, d = 0) => { const v = x?.Values ? x.Values[0]?.Value : x; return v == null || isNaN(v) ? d : +v; };
const rgb = x => '#' + String(x || '#FFFFFFFF').slice(-6).toLowerCase(), alpha = x => { const s = String(x || ''); return s.length == 9 ? Math.round(parseInt(s.slice(1, 3), 16) / 2.55) : 100; }, argb = (c, a = 'FF') => '#' + a + String(c).slice(-6).toUpperCase();
const sec = s => { const q = /^(-?)(?:(\d+)\.)?(\d+):(\d+):(\d+(?:\.\d+)?)$/.exec(s ?? ''); return q ? (q[1] ? -1 : 1) * ((+q[2] || 0) * 86400 + q[3] * 3600 + q[4] * 60 + +q[5]) : 0; };
const span = t => { const u = Math.round(Math.abs(t) * 1e7), f = u % 1e7, s = Math.floor(u / 1e7), p = n => String(n).padStart(2, '0'); return (t < 0 && u ? '-' : '') + `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` + (f ? '.' + String(f).padStart(7, '0') : ''); };
export const base = p => String(p || '').split(/[\\/]/).pop();
const cls = x => String(x?.$type ?? '').split(',')[0].split('.').pop(), isA = (i, k) => cls(i) == k + 'Item';

// ---------- 時間で動く数値 ----------
const TO = { lin: '直線移動', io: '加減速移動', in: 'Cubic_In', out: 'Cubic_Out', step: '瞬間移動', rep: '反復移動', rand: 'ランダム移動' };
const mode = t => ({ 直線移動: 'lin', 加減速移動: 'io', 瞬間移動: 'step', 反復移動: 'rep', ランダム移動: 'rand' })[t] ?? (/InOut|OutIn/.test(t) ? 'io' : /_Out/.test(t) ? 'out' : /_In/.test(t) ? 'in' : 'lin');
const moves = (x, f) => x?.AnimationType && x.AnimationType != 'なし' && x.Values.length > 1 ? { m: mode(x.AnimationType), v: x.Values.slice(1).map(q => r1(f(q.Value))), t: x.Span > 0 ? x.Span : 1 } : null;
const anim = (v, a, f) => a?.m ? an([v, ...a.v].map(x => r1(f(x))), TO[a.m], /rep|rand/.test(a.m) ? a.t : 0) : an(r1(f(v)));

// ---------- エフェクト ----------
const EASE = e => e == 'lin' ? ['Linear', 'Out'] : e == 'back' ? ['Back', 'Out'] : e == 'ela' ? ['Elastic', 'Out'] : e == 'bou' ? ['Bounce', 'Out'] : ['Cubic', e == 'in' ? 'In' : e == 'io' ? 'InOut' : 'Out'], easeOf = e => ({ Linear: 'lin', Back: 'back', Elastic: 'ela', Bounce: 'bou' })[e.EasingType] ?? ({ In: 'in', Out: 'out' }[e.EasingMode] ?? 'io');
const DIR = { up: 'Top', down: 'Bottom', left: 'Left', right: 'Right' }, dirOf = d => Object.keys(DIR).find(k => DIR[k] == d) ?? 'down';
const MIX = { lighter: 'Add', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darker', lighten: 'Lighter', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' }, mixOf = b => b == 'LinearDodge' ? 'lighter' : Object.keys(MIX).find(k => MIX[k] == b) ?? 'source-over', mix = b => MIX[b] ?? 'Normal';
const fxNew = (n, o) => { const e = full(N.fx[n]); for (const k in o) e[k] = typeof o[k] == 'number' && e[k]?.Values ? an(r1(o[k])) : typeof o[k] == 'number' ? r1(o[k]) : o[k]; return e; };
const solid = c => { const b = full(N.fx.Outline.StrokeBrush); b.Parameter.Color = argb(c); return b; };
const brush = (c, g, c2, a) => { if (!g) return solid(c); const b = full(N.grad); b.Parameter.Stops = [{ Offset: 0, Color: argb(c) }, { Offset: 1, Color: argb(c2) }]; b.Parameter.CoordinateMode = 'Relative'; b.Parameter.Angle = an(a); return b; };
const paint = b => { const p = b?.Parameter ?? {}, s = p.Stops; return s?.length ? { c: rgb(s[0].Color), g: true, c2: rgb(s.at(-1).Color), ga: V(p.Angle) } : { c: rgb(p.Color) }; };
const io = (f, n, o) => { const [t, m] = EASE(f.e); return fxNew(n, { ...o, IsInEffect: !!f.in, IsOutEffect: !!f.out, EffectTimeSeconds: +f.s, EasingType: t, EasingMode: m }); };
// スマホの1つのエフェクトを、YMM4のエフェクト（1つか2つ）にする。k はYMM4の1pxがスマホで何pxか
const OUT = {
  line: (f, k) => [fxNew('Outline', { StrokeThickness: f.w / k, Blur: f.b / k, X: f.x / k, Y: f.y / k, Opacity: +f.op, Zoom: +f.z, Rotation: +f.r, StrokeBrush: brush(f.c, f.g, f.c2, f.ga), IsOutlineOnly: !!f.only, IsAngular: !!f.ang })],
  shadow: (f, k) => [fxNew('Shadow', { X: f.x / k, Y: f.y / k, Opacity: +f.op, Zoom: +f.z, Angle: +f.r, Blur: f.b / k, Brush: solid(f.c) })],
  glow: (f, k) => [fxNew('Outline', { StrokeThickness: f.b / 2 / k, Blur: f.b / k, StrokeBrush: solid(f.c) })],
  long: (f, k) => [fxNew('LongShadow', { Angle: +f.a, Length: f.l / k, Opacity: +f.op, Attenuation: 0, Color1: argb(f.c) })],
  solid: (f, k) => [fxNew('LongShadow', { Angle: +f.a, Length: f.l / k, Opacity: +f.op, Attenuation: 0, Color1: argb(f.c) })],
  box: (f, k) => [fxNew('FillBackground', { Opacity: +f.op, Round: f.rr / k, Brush: brush(f.c, f.g, f.c2, f.ga), Top: f.py / k, Bottom: f.py / k, Left: f.px / k, Right: f.px / k })],
  frame: (f, k) => [fxNew('FrameLine', { Opacity: +f.op, Thickness: f.w / k, Top: f.py / k, Bottom: f.py / k, Left: f.px / k, Right: f.px / k, Brush: solid(f.c) })],
  tint: f => [fxNew('FillForeground', { Opacity: +f.op, BlendMode: mix(f.m), Brush: brush(f.c, f.g, f.c2, f.ga) })],
  blur: (f, k) => [fxNew('GaussianBlur', { Blur: f.b / k })],
  mosaic: (f, k) => { const e = full(N.fx.Mosaic); e.MosaicParameter.Size = an(r1(f.b / k)); return [e]; },
  iFade: f => [io(f, 'InOutFade', { Value: 0 })], iMove: (f, k) => [io(f, 'InOutMove', { Value: f.x / k, Value2: f.y / k })], iOut: f => [io(f, 'InOutMoveFromOutsideFrame', { Value: DIR[f.d] })], iZoom: f => [io(f, 'InOutZoom', { Value: +f.z })], iRot: f => [io(f, 'InOutRotate', { ValueZ: +f.r })],
  iPop: (f, k) => [io(f, 'InOutMove', { Value2: -f.y / k })], iUp: f => [io(f, 'InOutGetUp', {})], iFlip: f => [io(f, 'InOutRotate', { ValueY: 90, ValueZ: 0 })], iSkew: (f, k) => [io(f, 'InOutSkew', { AngleX: +f.r }), ...(+f.x ? [io(f, 'InOutMove', { Value: f.x / k })] : [])], iBlur: (f, k) => [io(f, 'InOutGaussianBlur', { Value: f.b / k })], iMos: (f, k) => [io(f, 'InOutMosaic', { Value: f.b / k })],
  iWipe: f => { const [t, m] = EASE(f.e); return [fxNew('InOutCrop', { InCropDirection: f.in ? DIR[f.d] : 'None', OutCropDirection: f.out ? DIR[f.d] : 'None', EffectDuration: +f.s, EasingType: t, EasingMode: m })]; }, iStr: f => [io(f, 'InOutZoom', { Value: 100, X: +f.x, Y: +f.y })],
  rMove: (f, k) => [fxNew('RepeatMove', { X: f.x * 2 / k, Y: f.y * 2 / k, Span: +f.T })], rHop: (f, k) => [fxNew('Jump', { JumpHeight: f.y / k, Stretch: 0, Distortion: 0, Interval: 0, Period: +f.T })], rZoom: f => [fxNew('RepeatZoom', { Zoom: +f.z, Span: +f.T, IsCentering: false })], rRot: f => [fxNew('RepeatRotate', { Z: f.r * 2, Span: +f.T })],
  rSpin: (f, k, L) => { const e = full(N.fx.Rotate); e.Z = an([0, r1(360 * L / f.T * (f.back ? -1 : 1))], '直線移動'); return [e]; }, rShake: (f, k) => [...(+f.x || +f.y ? [fxNew('RandomMove', { X: f.x * 2 / k, Y: f.y * 2 / k, Span: +f.T })] : []), ...(+f.r ? [fxNew('RandomRotate', { Z: f.r * 2, Span: +f.T })] : [])], rBlink: f => [fxNew('RepeatOpacity', { Opacity: +f.op, Span: +f.T })]
};
// スマホの設定のうち、YMM4に同じものがないもの
const LOSS = f => !OUT[f.t] ? FX[f.t]?.n : +f.sg > 0 || f.ch && +f.sg !== 0 && f.t != 'rShake' ? '1文字ごとの遅れ' : null;
const toFx = (f, k, L) => { if (f.t == 'pc') return [{ ...copy(f.j), IsEnabled: !!f.on }]; const o = OUT[f.t]?.(f, k, L) ?? []; if (o.length && f.f && FX[f.t].d.f !== undefined) o.push(io({ ...f, e: 'lin' }, 'InOutFade', { Value: 0 })); for (const e of o) e.IsEnabled = !!f.on; return o; };
const tm = e => ({ in: !!e.IsInEffect, out: !!e.IsOutEffect, s: V(e.EffectTimeSeconds), e: easeOf(e), f: false, sg: 0 }), px = (x, k) => r1(V(x) * k, 2);
const IN = {
  Outline: (e, k) => ['line', { w: px(e.StrokeThickness, k), b: px(e.Blur, k), x: px(e.X, k), y: px(e.Y, k), op: V(e.Opacity, 100), z: V(e.Zoom, 100), r: V(e.Rotation), ...paint(e.StrokeBrush ?? { Parameter: { Color: e.StrokeColor } }), only: !!e.IsOutlineOnly, ang: !!e.IsAngular }],
  Shadow: (e, k) => ['shadow', { c: paint(e.Brush ?? { Parameter: { Color: e.Color } }).c, op: V(e.Opacity, 100), b: px(e.Blur, k), x: px(e.X, k), y: px(e.Y, k), z: V(e.Zoom, 100), r: V(e.Angle) }],
  LongShadow: (e, k) => ['long', { c: rgb(e.Color1), l: px(e.Length, k), a: V(e.Angle), op: V(e.Opacity, 100) }],
  FillBackground: (e, k) => ['box', { ...paint(e.Brush), op: V(e.Opacity, 100), rr: px(e.Round, k), px: px(e.Left, k), py: px(e.Top, k) }], FrameLine: (e, k) => ['frame', { c: paint(e.Brush).c, op: V(e.Opacity, 100), w: px(e.Thickness, k), px: px(e.Left, k), py: px(e.Top, k), rr: 0 }],
  FillForeground: e => ['tint', { g: false, ...paint(e.Brush), op: V(e.Opacity, 100), m: mixOf(e.BlendMode) }], GaussianBlur: (e, k) => ['blur', { b: px(e.Blur, k) }], Mosaic: (e, k) => e.MosaicType == 'Rectangle' ? ['mosaic', { b: px(e.MosaicParameter?.Size, k) }] : null,
  InOutFade: e => ['iFade', tm(e)], InOutMove: (e, k) => ['iMove', { ...tm(e), x: px(e.Value, k), y: px(e.Value2, k) }], InOutMoveFromOutsideFrame: e => ['iOut', { ...tm(e), d: dirOf(e.Value) }], InOutZoom: e => V(e.X, 100) == 100 && V(e.Y, 100) == 100 ? ['iZoom', { ...tm(e), z: V(e.Value) }] : V(e.Value) == 100 ? ['iStr', { ...tm(e), x: V(e.X), y: V(e.Y) }] : null, InOutRotate: e => V(e.ValueX) || V(e.ValueY) ? V(e.ValueY) == 90 && !V(e.ValueX) && !V(e.ValueZ) ? ['iFlip', tm(e)] : null : ['iRot', { ...tm(e), r: V(e.ValueZ) }],
  InOutGetUp: e => e.Base == 'Bottom' && !e.Is3D ? ['iUp', tm(e)] : null, InOutSkew: e => V(e.AngleY) ? null : ['iSkew', { ...tm(e), r: V(e.AngleX), x: 0 }], InOutGaussianBlur: (e, k) => ['iBlur', { ...tm(e), b: px(e.Value, k) }], InOutMosaic: (e, k) => ['iMos', { ...tm(e), b: px(e.Value, k) }],
  InOutCrop: e => { const i = e.InCropDirection != 'None', o = e.OutCropDirection != 'None'; return e.Centering || i && o && e.InCropDirection != e.OutCropDirection ? null : ['iWipe', { in: i, out: o, d: dirOf(i ? e.InCropDirection : e.OutCropDirection), s: V(e.EffectDuration), e: easeOf(e), f: false, sg: 0 }]; },
  RepeatMove: (e, k) => e.IsCentering ? ['rMove', { x: px(e.X, k) / 2, y: px(e.Y, k) / 2, T: V(e.Span), sg: 0 }] : null, RepeatZoom: e => V(e.ZoomX, 100) == 100 && V(e.ZoomY, 100) == 100 ? ['rZoom', { z: V(e.Zoom), T: V(e.Span), sg: 0 }] : null, RepeatRotate: e => V(e.X) || V(e.Y) ? null : ['rRot', { r: V(e.Z) / 2, T: V(e.Span), sg: 0 }], Jump: (e, k) => V(e.X) || V(e.Y) ? null : ['rHop', { y: px(e.JumpHeight, k), T: V(e.Period) + V(e.Interval), sg: 0 }],
  RandomMove: (e, k) => ['rShake', { x: px(e.X, k) / 2, y: px(e.Y, k) / 2, r: 0, T: V(e.Span), ch: false }], RandomRotate: e => V(e.X) || V(e.Y) ? null : ['rShake', { x: 0, y: 0, r: V(e.Z) / 2, T: V(e.Span), ch: false }], RepeatOpacity: e => ['rBlink', { op: V(e.Opacity), soft: true, T: V(e.Span), sg: 0 }]
};
export const fxName = e => N.names[cls(e)] ?? (cls(e) == 'UnknownFaceMosaicEffect' ? '知らない人にモザイク' : cls(e).replace(/Effect$/, ''));
const fromFx = (e, k, i) => { let q = null; try { q = IN[cls(e).replace(/Effect$/, '')]?.(e, k); } catch {} return q ? { ...make(q[0], q[1]), on: !!e.IsEnabled, y: i } : { t: 'pc', on: !!e.IsEnabled, n: fxName(e), j: e, y: i }; };
// 元のエフェクトがあれば、変えた数値だけを書き換える
function mergeFx(L, old, k, D) {
  const out = []; for (const f of L) { const e = old?.[f.y], was = e && fromFx(e, k, f.y); if (was && was.t == f.t) { if (same(was, f)) { out.push(e); continue; } const a = toFx(was, k, D), b = toFx(f, k, D); if (f.t != 'pc' && b.length && a.length && cls(a[0]) == cls(e)) { const q = copy(e); for (const n in b[0]) if (!same(a[0][n], b[0][n])) q[n] = b[0][n]; out.push(q, ...b.slice(1)); continue; } } out.push(...toFx(f, k, D)); } return out;
}

// ---------- 字幕の見た目 ----------
// ボイスは、項目 X が縦、Y が横に入っている（YMM4の画面の表示も入れかわっている）。人物の設定とテキストは名前のとおり
const KEY = { voice: { X: 'Y', Y: 'X', FI: 'JimakuFadeIn', FO: 'JimakuFadeOut', FX: 'JimakuVideoEffects' }, char: { X: 'X', Y: 'Y', FI: 'JimakuFadeIn', FO: 'JimakuFadeOut', FX: 'JimakuVideoEffects' }, text: { X: 'X', Y: 'Y', FI: 'FadeIn', FO: 'FadeOut', FX: 'VideoEffects' } };
const VEIN = ['X', 'Y', 'Z', 'FI', 'FO', 'FX', 'Opacity', 'Zoom', 'Rotation', 'Blend', 'IsInverted', 'IsClippingWithObjectAbove', 'IsAlwaysOnTop', 'IsZOrderEnabled', 'Font', 'FontSize', 'LineHeight2', 'LetterSpacing2', 'WordWrap', 'MaxWidth', 'BasePoint', 'FontColor', 'Style', 'StyleColor', 'Bold', 'Italic', 'Underline', 'Strikethrough', 'IsTrimEndSpace', 'IsDevidedPerCharacter', 'DisplayInterval', 'DisplayDirection', 'HideInterval', 'HideDirection'];
const unit = I => 1080 / Math.min(I.Width, I.Height);
export function styleIn(c, I, kind = 'char') {
  const k = unit(I), K = KEY[kind], B = c.BasePoint || 'CenterBottom', D = c.Style || 'Normal', size = r1(V(c.FontSize, 34) * k, 1), X = v => 50 + v / I.Width * 100, Y = v => 50 - v / I.Height * 100, a = {};
  for (const [q, n, f] of [['x', K.X, X], ['y', K.Y, Y], ['op', 'Opacity', v => v], ['zoom', 'Zoom', v => v], ['rot', 'Rotation', v => v]]) { const m = moves(c[n], f); if (m) a[q] = m; }
  return {
    font: c.Font, size, lh: lim(V(c.LineHeight2, 100), 30, 250), ls: r1(V(c.LetterSpacing2) * k, 1), ww: c.WordWrap == 'WholeWord' ? 'word' : 'char', mw: c.WordWrap == 'NoWrap' || !c.WordWrap ? 0 : Math.round(V(c.MaxWidth) * k), al: /Left/.test(B) ? 'l' : /Right/.test(B) ? 'r' : 'c', va: /Top/.test(B) ? 't' : /Bottom/.test(B) ? 'b' : 'm', vert: /^V/.test(B), color: rgb(c.FontColor), tg: false,
    dk: /Border/.test(D) ? 'border' : /Shadow/.test(D) ? /Light/.test(D) ? 'shadow2' : 'shadow' : 'none', w1: r1(size * (/Light/.test(D) ? .03 : .06), 1), c1: rgb(c.StyleColor), bold: !!c.Bold, ital: !!c.Italic, und: !!c.Underline, strike: !!c.Strikethrough,
    x: r1(X(V(c[K.X])), 3), y: r1(Y(V(c[K.Y])), 3), op: r1(V(c.Opacity, 100) * alpha(c.FontColor) / 100, 1), zoom: V(c.Zoom, 100), rot: V(c.Rotation), fi: +c[K.FI] || 0, fo: +c[K.FO] || 0, inv: !!c.IsInverted, blend: mixOf(c.Blend),
    di: (+c.DisplayInterval || 0) / 1000, dd: /Last/.test(c.DisplayDirection) ? 'last' : 'first', hi: (+c.HideInterval || 0) / 1000, hd: /Last/.test(c.HideDirection) ? 'last' : 'first', an: a, fx: (c[K.FX] || []).map((e, i) => fromFx(e, k, i))
  };
}
function plain(s, I, wrap) {
  const k = unit(I), L = { l: 'Left', c: 'Center', r: 'Right' }[s.al], R = { t: 'Top', m: 'Center', b: 'Bottom' }[s.va], a = s.an ?? {}, w = s.w1 / s.size, st = s.tg || s.dk == 'none' || s.dk == 'soft' ? 'Normal' : s.dk == 'shadow' ? 'Shadow' : s.dk == 'shadow2' ? 'ShadowLight' : Math.abs(w - .06) < .012 ? 'Border' : Math.abs(w - .03) < .006 ? 'BorderLight' : 'Normal';
  const pre = []; if (s.tg) pre.push(make('tint', { c: s.color, g: true, c2: s.tg2, ga: s.tga, op: 100, m: 'source-over' })); if (st == 'Normal' && +s.w1 > 0 && s.dk == 'border') pre.push(make('line', { w: s.w1, c: s.c1 })); if (s.dk == 'soft') pre.push(make('shadow', { c: s.c1, b: s.size * .09, x: 0, y: s.size * .04, op: 90 })); if (s.tg && /shadow/.test(s.dk)) pre.push(make('shadow', { c: s.c1, b: 0, x: s.size * .04, y: s.size * .04, op: s.dk == 'shadow2' ? 50 : 100 }));
  return { X: anim(s.x, a.x, v => (v - 50) / 100 * I.Width), Y: anim(s.y, a.y, v => (50 - v) / 100 * I.Height), FI: +s.fi, FO: +s.fo, Opacity: anim(s.op, a.op, v => v), Zoom: anim(s.zoom, a.zoom, v => v), Rotation: anim(s.rot, a.rot, v => v), Blend: mix(s.blend), IsInverted: !!s.inv, Font: s.font, FontSize: an(r1(s.size / k)), LineHeight2: an(+s.lh), LetterSpacing2: an(r1(s.ls / k)), WordWrap: +s.mw || wrap ? s.ww == 'word' ? 'WholeWord' : 'Character' : 'NoWrap', MaxWidth: an(r1((+s.mw || (s.vert ? I.Height : I.Width) * k * .92) / k, 1)),
    BasePoint: s.vert ? 'V' + R + L : L + R, FontColor: argb(s.color), Style: st, StyleColor: argb(s.c1), Bold: !!s.bold, Italic: !!s.ital, Underline: !!s.und, Strikethrough: !!s.strike, DisplayInterval: r1(s.di * 1000), DisplayDirection: s.dd == 'last' ? 'FromLast' : 'FromFirst', HideInterval: r1(s.hi * 1000), HideDirection: s.hd == 'last' ? 'FromLast' : 'FromFirst', pre };
}
// now の見た目を t に書く。was があれば、違うところだけ
function styleOut(t, kind, now, was, I, D, wrap, loss) {
  const K = KEY[kind], a = plain(now, I, wrap), b = was && plain(was, I, false); let n = 0;
  for (const q in a) if (q != 'pre' && !(b && same(a[q], b[q])) && !(b && q == 'MaxWidth' && a.WordWrap == 'NoWrap')) { const m = K[q] ?? q; t[m] = q == 'FontColor' && b ? argb(now.color, String(t[m] || '#FF').slice(1, 3)) : a[q]; n++; }
  if (!b || !same(a.pre, b.pre) || !same(now.fx, was.fx)) { const old = t[K.FX]; t[K.FX] = [...a.pre.flatMap(f => toFx(f, unit(I), D)), ...mergeFx(now.fx, was ? old : null, unit(I), D)]; n++; for (const f of now.fx) if (f.on && f.t != 'pc') { const l = LOSS(f); if (l) loss?.add(l); } }
  return n;
}
const gives = (from, a, to, b) => { for (const q of VEIN) { const v = from[KEY[a][q] ?? q]; if (v !== undefined) to[KEY[b][q] ?? q] = copy(v); } };

// スマホの見た目を、YMM4へ書き出して読み直した形にする（同じ見た目かどうかを比べるため）
export const echo = (s, d) => { const c = full(N.character), I = line(d).VideoInfo; styleOut(c, 'char', { ...DEF, ...s }, null, I, 5, false); return styleIn(c, I); };

// ---------- 文章の一部だけの飾り ----------
const text = s => String(s ?? '').replace(/\r\n?/g, '\n'), crlf = s => s.replace(/\n/g, '\r\n'), pos = (s, i) => i + (s.slice(0, i).match(/\n/g) ?? []).length, unpos = (raw, i) => i - (String(raw).slice(0, i).match(/\r(?=\n)/g) ?? []).length;
const decoIn = (L, raw) => L?.length ? L.map(q => { const s = unpos(raw, q.Start), o = { s, n: unpos(raw, q.Start + q.Length) - s }; if (q.IsBold) o.b = true; if (q.IsItalic) o.i = true; if (q.IsUnderline) o.u = true; if (q.IsStrikethrough) o.st = true; if (q.Scale && q.Scale != 1) o.z = q.Scale; if (q.Foreground) o.c = rgb(q.Foreground); if (q.DecorationColor) o.dc = rgb(q.DecorationColor); return o; }).filter(o => o.n > 0 && Object.keys(o).length > 2) : undefined;
const decoOut = (d, t, s) => (d ?? []).map(q => ({ Start: pos(t, q.s), Length: pos(t, q.s + q.n) - pos(t, q.s), IsBold: !!(q.b ?? s.bold), IsItalic: !!(q.i ?? s.ital), Scale: q.z ?? 1, Font: s.font, Foreground: q.c ? argb(q.c) : null, IsLineBreak: false, OffsetX: 0, OffsetY: 0, IsAbsoluteX: false, IsAbsoluteY: false, DecorationColor: q.dc ? argb(q.dc) : null, RotationZ: 0, IsStrikethrough: !!(q.st ?? s.strike), IsUnderline: !!(q.u ?? s.und), RotationGroupId: 0, PositionGroupId: 0 }));

// ---------- 読み込み ----------
export function parse(t) { let d; try { d = JSON.parse(String(t).replace(/^\ufeff/, '')); } catch {} if (!Array.isArray(d?.Timelines) || !d.Timelines.length) throw Error('YMM4のプロジェクトとして読み込めませんでした。拡張子が .ymmp のファイルを選んでください。'); return d; }
const line = d => d.Timelines[d.SelectedTimelineIndex] ?? d.Timelines[0], rate = i => V(i.PlaybackRate2 ?? i.PlaybackRate, 100) / 100;
// どのアイテムがスマホのどれになるか。書き出すときも同じものを使い、元の値と比べる
function read(d) {
  const L = line(d), I = L.VideoInfo, F = I.FPS, T = L.Items, sum = new Map(), chars = new Map((d.Characters || []).map(c => [c.Name, c]));
  T.forEach(i => { if (isA(i, 'Video') && !i.IsHidden) sum.set(i.Layer, (sum.get(i.Layer) ?? 0) + i.Length); }); const main = [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  const clips = [], caps = [], audio = [], rest = []; T.forEach((i, y) => {
    const f0 = i.Frame, f1 = f0 + i.Length, v = rate(i), q = { y, i, f0, f1 };
    if (isA(i, 'Video') && i.Layer == main && !i.IsHidden && v > 0 && !i.IsLooped) clips.push({ ...q, path: i.FilePath, in: Math.max(0, sec(i.ContentOffset)), speed: v, vol: V(i.Volume, 100) / 100 });
    else if ((isA(i, 'Voice') ? i.JimakuVisibility != 'Hidden' && (i.JimakuVisibility != 'UseCharacterSetting' || chars.get(i.CharacterName)?.IsJimakuVisible !== false) : isA(i, 'Text')) && !i.IsHidden && text(i.Serif ?? i.Text).trim()) caps.push(q);
    else if (isA(i, 'Audio') && !i.IsHidden && Math.abs(v - 1) < 1e-6) audio.push({ ...q, path: i.FilePath, in: Math.max(0, sec(i.ContentOffset)), vol: V(i.Volume, 100) / 100, fi: +i.FadeIn || 0, fo: +i.FadeOut || 0, loop: !!i.IsLooped });
    else rest.push(q);
  });
  clips.sort((a, b) => a.f0 - b.f0); return { L, I, F, T, chars, clips, caps, audio, rest };
}
const look = (i, R) => isA(i, 'Text') ? styleIn(i, R.I, 'text') : i.JimakuVisibility == 'Custom' || !R.chars.has(i.CharacterName) ? styleIn(i, R.I, 'voice') : styleIn(R.chars.get(i.CharacterName), R.I);
const SHAPE = { '16:9': 16 / 9, '9:16': 9 / 16, '1:1': 1, '4:5': .8 };
export function open(d, uid) {
  const R = read(d), { I, F } = R, media = {}, by = new Map(), med = (path, need, v) => { let m = by.get(path); if (!m) { m = { id: uid(), name: base(path), pc: path, size: 0, dur: 0, w: I.Width, h: I.Height, fps: F, video: false, audio: true, wait: true }; by.set(path, m); media[m.id] = m; } m.dur = Math.max(m.dur, need); m.video ||= v; return m.id; };
  const end = Math.max(0, ...R.clips.map(c => c.f1), ...R.caps.map(c => c.f1)), C = []; let at = 0, hole = 0; const gap = to => { if (to - at < 1) return; C.push({ m: null, in: hole, out: hole + (to - at) / F, speed: 1, vol: 1, f0: at, f1: to }); hole += (to - at) / F; at = to; };
  for (const c of R.clips) { gap(c.f0); const out = c.in + (c.f1 - c.f0) / F * c.speed; C.push({ y: c.y, m: med(c.path, out, true), in: c.in, out, speed: c.speed, vol: c.vol, f0: c.f0, f1: c.f1 }); at = c.f1; } gap(end);
  if (hole) { const m = { id: uid(), name: '動画のない部分', size: 0, dur: Math.ceil(hole) + 1, w: 320, h: 180, fps: 10, video: true, audio: false, blank: true }; media[m.id] = m; for (const c of C) c.m ??= m.id; }
  for (const c of C) c.id = uid(); for (const c of C) if (C.some(q => q != c && q.m == c.m && q.in < c.out - .05 && q.out > c.in + .05)) c.g = c.id; // 同じ場面を2回使っているときは、字幕をその場所だけに出す
  const chars = [...R.chars.values()].map(c => ({ name: c.Name, style: styleIn(c, I) })), caps = [];
  for (const q of R.caps) { const pin = R.caps.some(z => z != q && z.f0 < q.f1 && z.f1 > q.f0), s = look(q.i, R), voice = isA(q.i, 'Voice'), raw = q.i.Serif ?? q.i.Text, t = text(raw), hit = C.filter(c => c.f0 < q.f1 && c.f1 > q.f0); for (const c of hit) { const a = Math.max(q.f0, c.f0), b = Math.min(q.f1, c.f1), T = f => c.in + (f - c.f0) / F * c.speed; caps.push({ id: uid(), y: q.y, m: c.m, s: T(a), e: T(b), t, name: voice ? q.i.CharacterName : null, look: s, d: decoIn(q.i.Decorations, raw), ...(c.g ? { g: c.g } : {}), ...(pin ? { pin } : {}) }); } }
  const total = end / F, audio = R.audio.filter(a => a.f0 / F < total).map(a => { const t = a.f0 / F, n = (a.f1 - a.f0) / F; return { id: uid(), y: a.y, m: med(a.path, a.loop ? 0 : a.in + n, false), t, in: a.in, out: a.in + n, vol: a.vol, loop: a.loop, ...(a.loop && a.f1 / F < total - .05 ? { len: n } : {}), fi: a.fi, fo: a.fo }; });
  const fx = new Set(); for (const s of [...chars.map(c => c.style), ...caps.map(c => c.look)]) for (const f of s.fx) if (f.t == 'pc' && f.on) fx.add(f.n);
  const kinds = new Map(), NAME = { Image: '画像', Shape: '図形', Tachie: '立ち絵', TachieFace: '表情', Group: 'グループ制御', Effect: 'エフェクト', Scene: 'シーン', Transition: '場面切り替え', Video: '別の動画', Audio: '速さを変えた音', Voice: '声だけのセリフ', Text: '空のテキスト' }; for (const q of R.rest) { const n = q.i.IsHidden ? '非表示のアイテム' : NAME[cls(q.i).replace(/Item$/, '')] ?? cls(q.i); kinds.set(n, (kinds.get(n) ?? 0) + 1); }
  const r = I.Width / I.Height, aspect = Object.keys(SHAPE).sort((a, b) => Math.abs(Math.log(SHAPE[a] / r)) - Math.abs(Math.log(SHAPE[b] / r)))[0];
  return { name: base(d.FilePath).replace(/\.ymmp$/i, '') || 'YMM4のプロジェクト', aspect, fps: F >= 50 ? 60 : F >= 28 ? 30 : 24, media, clips: C.map(({ f0, f1, ...c }) => c), chars, caps, audio, hidden: [...kinds], fx: [...fx], video: [...new Set(R.clips.flatMap(c => [...(c.i.VideoEffects ?? []).filter(e => e.IsEnabled).map(e => `動画につけた「${fxName(e)}」`), ...(V(c.i.X) || V(c.i.Y) || V(c.i.Rotation) ? ['動画の位置や回転'] : [])]))] };
}

// ---------- 書き出し ----------
const guid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));
/* P: スマホのプロジェクト, people, view: 画面に出る字幕（a, b 秒、s 見た目、px 位置、wrap 折り返しの有無）, doc: 読み込んだ元のJSON, folder: PCのフォルダ */
export function save({ P, people, view, size, doc, folder = '', mosaic }) {
  const loss = new Set(), d = doc ? copy(doc) : { FilePath: '', SelectedTimelineIndex: 0, Timelines: [full(N.timeline)], Characters: [], CollapsedGroups: [], LayoutXml: '', ToolStates: {} }, R = read(d), { L, I } = R, who = { ...P.ymm?.who }, keep = P.ymm?.keep ?? {}, eq = P.ymm?.eq ?? [], put = [];
  if (!doc) { Object.assign(I, { Width: size[0], Height: size[1], FPS: P.fps }); L.ID = guid(); } const F = I.FPS, fr = t => Math.round(t * F);
  const dir = folder.replace(/[\\/]+$/, ''), path = m => m.pc ?? (dir ? dir + '\\' : '') + m.name;
  // 人物
  const used = new Set(view.map(x => x.k.p).filter(Boolean)), nameOf = new Map(), own = new Map(); d.Characters ??= [];
  for (const p of people) { let c = d.Characters.find(c => who[c.Name] == p.id) ?? d.Characters.find(c => c.Name == p.name && !(c.Name in who)); const s = { ...DEF, ...P.style, ...p.style }; if (keep[p.id] != JSON.stringify(p.style) || eq.includes(p.id)) own.set(p.id, s);
    if (c) { if (c.Name != p.name && !d.Characters.some(q => q.Name == p.name)) { const was = c.Name; c.Name = p.name; for (const t of d.Timelines) for (const i of t.Items) if (i.CharacterName == was) i.CharacterName = p.name; } if (keep[p.id] != JSON.stringify(p.style)) styleOut(c, 'char', s, { ...DEF, ...P.style, ...styleIn(c, I) }, I, 5, false, used.has(p.id) ? loss : null); }
    else if (used.has(p.id)) { c = full(N.character); Object.assign(c, { Name: p.name, GroupName: 'スマホ', Color: argb(p.color), Layer: 1 + d.Characters.length % 20, Voice: { API: 'None', Arg: 'None' }, Volume: an(0) }); styleOut(c, 'char', s, null, I, 5, false, loss); d.Characters.push(c); } if (c) nameOf.set(p.id, c.Name); }
  const charOf = n => d.Characters.find(c => c.Name == n), looks = new Map(), charLook = n => { if (!looks.has(n)) looks.set(n, styleIn(charOf(n), I)); return looks.get(n); };
  const T = copy(R.T), orig = y => R.T[y], now = doc ? read(doc) : R, was = new Map([...now.clips, ...now.audio, ...now.caps].map(q => [q.y, q]));
  const place = (i, a, b, pref) => { i.Frame = a; i.Length = Math.max(1, b - a); put.push([i, pref]); };
  // 動画
  const laid = []; let t = 0; for (const c of P.clips) { const n = (c.out - c.in) / c.speed, a = fr(t), b = fr(t + n), m = P.media[c.m]; t += n; laid.push({ c, a, b }); if (m.blank || b <= a) continue; const q = c.y != null && was.get(c.y); let i;
    if (q) { i = copy(orig(c.y)); if (Math.abs(q.in - c.in) > 1e-4) i.ContentOffset = span(c.in); if (Math.abs(q.speed - c.speed) > 1e-6) { i.PlaybackRate = r1(c.speed * 100); i.PlaybackRate2 = an(i.PlaybackRate); } if (Math.abs(q.vol - c.vol) > 1e-6) i.Volume = an(r1(c.vol * 100)); }
    else { i = full(N.Video); const k = P.fit == 'cover' ? Math.max(I.Width / m.w, I.Height / m.h) : Math.min(I.Width / m.w, I.Height / m.h); Object.assign(i, { FilePath: path(m), ContentOffset: span(c.in), PlaybackRate2: an(r1(c.speed * 100)), PlaybackRate: r1(c.speed * 100), Volume: an(r1(c.vol * 100)), Zoom: an(r1((k || 1) * 100, 3)) }); if (mosaic) i.VideoEffects = [{ $type: 'SoukotoTools.Face.UnknownFaceMosaicEffect, SoukotoTools', Coarseness: an(100), Margin: an(25), Revision: 0, IsEnabled: true, Remark: '' }]; }
    place(i, a, b, q ? 0 : 1); i._y = c.y; }
  const total = fr(t), main = now.clips[0]?.i.Layer ?? 0; for (const [i] of put) if (i._y == null) i.Layer = main;
  // 字幕。カットをまたぐ1つの字幕は、1つのアイテムに戻す
  const runs = []; for (const x of view) { const a = fr(x.a), b = fr(x.b), key = x.k.y != null ? 'y' + x.k.y : x.k.id, q = runs.findLast?.(r => r.key == key) ?? [...runs].reverse().find(r => r.key == key); if (q && Math.abs(q.b - a) < 2 && q.x.k.t == x.k.t && same(q.x.k.o, x.k.o) && q.x.k.p == x.k.p) q.b = Math.max(b, q.b); else runs.push({ key, x, a, b }); }
  const seen = new Set(), lay = {}; for (const q of now.caps) { const n = q.i.CharacterName ?? ''; (lay[n] ??= {})[q.i.Layer] = (lay[n][q.i.Layer] ?? 0) + 1; } const layOf = n => +Object.entries(lay[n] ?? {}).sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const { x, a, b } of runs) {
    if (b <= a) continue; const k = x.k, q = k.y != null && was.get(k.y), name = nameOf.get(k.p), D = (b - a) / F; let i, s = x.s; const moved = x.px ? { x: r1(x.px[0] / size[0] * 100, 3), y: r1((1 - x.px[1] / size[1]) * 100, 3) } : null; if (moved && x.free && Math.abs(moved.y - s.y) > .15) s = { ...s, ...moved };
    if (q) { i = copy(orig(k.y)); const voice = isA(i, 'Voice'), old = look(orig(k.y), now), f = voice ? 'Serif' : 'Text', wasT = text(i[f]), wasD = decoIn(i.Decorations, i[f]); i._y = k.y; const d0 = i.CharacterName;
      if (wasT != k.t) { i[f] = crlf(k.t); if (voice) { i.Hatsuon = crlf(k.t); i.Pronounce = null; i.VoiceCache = null; } } if (wasT != k.t || !same(wasD ?? [], k.d ?? [])) i.Decorations = decoOut(k.d, k.t, s);
      if (voice && name && name != i.CharacterName) i.CharacterName = name;
      const wrap = x.wrap && (wasT != k.t || ['font', 'size', 'ls'].some(n => old[n] != s[n])); if (!voice) styleOut(i, 'text', s, { ...old }, I, D, wrap, loss); else if (i.JimakuVisibility == 'Custom' || !charOf(i.CharacterName)) { if (styleOut(i, 'voice', s, { ...DEF, ...old }, I, D, wrap, loss)) i.JimakuVisibility = 'Custom'; } else if (k.o || s !== x.s || !own.has(k.p) || d0 != i.CharacterName) { const c = own.get(k.p) ?? charLook(i.CharacterName), z = copy(i); gives(charOf(i.CharacterName), 'char', z, 'voice'); if (styleOut(z, 'voice', s, { ...DEF, ...c }, I, D, false, loss)) { z.JimakuVisibility = 'Custom'; i = z; } } }
    else if (name) { const c = charOf(name); i = full(N.Voice); gives(c, 'char', i, 'voice'); for (const n of ['Volume', 'Pan', 'PlaybackRateAudioProcessingMode', 'VoiceParameter', 'AdditionalTime', 'VoiceFadeIn', 'VoiceFadeOut', 'EchoIsEnabled', 'EchoInterval', 'EchoAttenuation', 'AudioEffects']) if (c[n] !== undefined) i[n] = copy(c[n]); Object.assign(i, { CharacterName: name, Serif: crlf(k.t), Hatsuon: crlf(k.t), Decorations: decoOut(k.d, k.t, s), JimakuVisibility: 'UseCharacterSetting' }); if (styleOut(i, 'voice', s, own.get(k.p) ?? { ...DEF, ...charLook(name) }, I, D, x.wrap, loss)) i.JimakuVisibility = 'Custom'; }
    else { i = full(N.Text); Object.assign(i, { Text: crlf(k.t), Decorations: decoOut(k.d, k.t, s) }); styleOut(i, 'text', s, null, I, D, x.wrap, loss); }
    if (q && seen.has(k.y)) i._y = null; if (q) seen.add(k.y); else { const n = name ?? ''; i.Layer = isNaN(layOf(n)) ? main + 1 + (name ? [...nameOf.keys()].filter(z => used.has(z)).indexOf(k.p) : used.size) : layOf(n); } place(i, a, b, q ? 2 : 3);
  }
  // 音
  const top = Math.max(main, ...put.map(([i]) => i.Layer)); for (const c of P.audio) { const a = fr(c.t), m = P.media[c.m], q = c.y != null && was.get(c.y), n = c.loop ? Math.min(c.len ?? Infinity, t - c.t) : c.out - c.in; if (c.t >= t - 1e-6) continue; let i;
    if (q) { i = copy(orig(c.y)); i._y = c.y; if (Math.abs(q.in - c.in) > 1e-4) i.ContentOffset = span(c.in); if (Math.abs(q.vol - c.vol) > 1e-6) i.Volume = an(r1(c.vol * 100)); if (q.fi != c.fi) i.FadeIn = +c.fi; if (q.fo != c.fo) i.FadeOut = +c.fo; if (q.loop != !!c.loop) i.IsLooped = !!c.loop; const L0 = q.f1 - q.f0, wasN = q.loop ? L0 / F : Math.min(L0 / F, m.dur - q.in); place(i, a, Math.abs(n - wasN) < 1.5 / F || q.loop == !!c.loop && q.loop && a + L0 > total ? a + L0 : a + fr(n), 2); }
    else { i = full(N.Audio); Object.assign(i, { FilePath: path(m), ContentOffset: span(c.in), Volume: an(r1(c.vol * 100)), FadeIn: +c.fi, FadeOut: +c.fo, IsLooped: !!c.loop, Layer: top + 1 }); place(i, a, a + Math.max(1, fr(n)), 3); } }
  // スマホで扱えないアイテム。同じ場面についていくように動かす
  const old = now.clips, oldEnd = Math.max(0, ...old.map(c => c.f1)), moved = (f, late) => { const c = old.find(c => late ? f > c.f0 && f <= c.f1 : f >= c.f0 && f < c.f1); if (!c) return null; const src = c.in + (f - c.f0) / F * c.speed, hit = laid.find(z => z.c.y == c.y && src >= z.c.in - 1e-4 && src <= z.c.out + 1e-4); return { c, src, f: hit ? hit.a + Math.round((src - hit.c.in) / hit.c.speed * F) : null }; };
  for (const q of now.rest) { const i = copy(q.i); i._y = q.y; let a = q.f0, b = q.f1; const ends = f => laid.filter(z => z.c.y != null).reduce((m, z) => Math.max(m, z.b), 0) + f - oldEnd;
    if (q.f0 >= oldEnd) { a = Math.max(0, old.length ? ends(q.f0) : q.f0); b = a + q.f1 - q.f0; } else { const s = moved(q.f0), e = moved(q.f1, true); const inside = laid.filter(z => { const c = old.find(c => c.y == z.c.y); return c && c.f0 < q.f1 && c.f1 > q.f0 && z.c.out > c.in + (Math.max(q.f0, c.f0) - c.f0) / F * c.speed && z.c.in < c.in + (Math.min(q.f1, c.f1) - c.f0) / F * c.speed; }); if (s && !inside.length) { loss.add('消した場面にあった画像や図形など'); continue; } if (s) a = s.f ?? Math.min(...inside.map(z => z.a)); b = e?.f ?? (q.f1 > oldEnd ? a + q.f1 - q.f0 : e ? Math.max(...inside.map(z => z.b)) : a + q.f1 - q.f0); if (b <= a) b = a + q.f1 - q.f0; }
    place(i, a, b, 1); }
  // 重なったら、空いているレイヤーへ移す
  const rows = new Map(); for (const [i] of put.sort((p, q) => p[1] - q[1])) { let l = i.Layer; const busy = l => (rows.get(l) ?? []).some(([a, b]) => a < i.Frame + i.Length && b > i.Frame); while (busy(l)) l++; i.Layer = l; if (!rows.has(l)) rows.set(l, []); rows.get(l).push([i.Frame, i.Frame + i.Length]); }
  const items = put.map(([i]) => i), A = items.filter(i => i._y != null).sort((a, b) => a._y - b._y), B = items.filter(i => i._y == null); L.Items = [...A, ...B]; for (const i of L.Items) delete i._y;
  L.Length = Math.max(1, ...L.Items.map(i => i.Frame + i.Length)); L.MaxLayer = Math.max(0, ...L.Items.map(i => i.Layer)); L.CurrentFrame = Math.min(L.CurrentFrame || 0, L.Length - 1); if (!doc) d.FilePath = (dir ? dir + '\\' : '') + P.name.replace(/[\\/:*?"<>|]/g, '_') + '.ymmp';
  return { text: '\ufeff' + JSON.stringify(d), doc: d, loss: [...loss], files: [...new Set([...P.clips, ...P.audio].map(c => P.media[c.m]).filter(m => m && !m.blank && !m.pc).map(m => m.name))] };
}
