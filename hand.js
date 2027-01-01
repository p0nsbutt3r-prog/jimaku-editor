// Claudeとの受け渡しの中身。どこに置くかは決めない
const copy = o => JSON.parse(JSON.stringify(o)), num = (x, a, b, d) => Number.isFinite(+x) ? Math.max(a, Math.min(b, +x)) : d;
// 渡すもの。声と顔の特徴、写真、PCのフォルダ名は入れない
export function pack(P, people, ask, parts, fonts = []) {
  const p = copy(P); delete p.ymm; for (const m of Object.values(p.media)) { delete m.strip; delete m.pc; m.parts = parts[m.id] ?? []; } delete p.mosaic; for (const k of [...p.clips, ...p.caps, ...p.audio]) { delete k.y; if (k.o?.fx) k.o.fx = k.o.fx.filter(f => f.t != 'pc'); }
  return { kind: 'jimaku-hand', v: 1, ask, fonts, project: p, people: people.map(({ id, name, color, style }) => ({ id, name, color, style: style && { ...style, fx: style.fx?.filter(f => f.t != 'pc') } })) };
}
// 返ってきた編集を、元のプロジェクトの写しに当てはめる。元のものは変えない。おかしな値は直すか捨てる
export function take(d, P, people, uid, { keys, make, kinds } = {}) {
  if (d?.kind != 'jimaku-hand' || d.v != 1 || d.project?.id != P.id || !Array.isArray(d.project.clips)) throw Error('Claudeの編集として読み込めませんでした');
  const q = d.project, M = P.media, who = new Set(people.map(p => p.id)), drop = { clip: 0, cap: 0, audio: 0 }, obj = o => o && typeof o == 'object' && !Array.isArray(o) ? o : {};
  // 同じidのものは、YMM4の元のアイテムとのつながり（y）と、スマホで表せないエフェクトを引き継ぐ
  const old = new Map([...P.clips, ...P.caps, ...P.audio].map(k => [k.id, k])), tie = k => { const y = old.get(k.id)?.y; return y == null ? {} : { y }; };
  const look = k => { const o = {}, s = obj(k.o); for (const n in s) if (!keys || keys.includes(n)) o[n] = copy(s[n]); if (o.fx) { o.fx = (Array.isArray(o.fx) ? o.fx : []).filter(f => f?.t && f.t != 'pc' && (!kinds || kinds[f.t])).map(f => make ? make(f.t, f) : f); o.fx.push(...(old.get(k.id)?.o?.fx ?? []).filter(f => f.t == 'pc').map(copy)); } return Object.keys(o).length ? { o } : {}; };
  const clips = q.clips.flatMap(c => { const m = M[c?.m]; if (!m?.video) return drop.clip++, []; const a = num(c.in, 0, m.dur, 0), b = num(c.out, 0, m.dur, m.dur); return b - a < .01 ? (drop.clip++, []) : [{ id: uid(), ...tie(c), m: c.m, in: a, out: b, speed: num(c.speed, .25, 4, 1), vol: num(c.vol, 0, 2, 1), ...(c.g ? { g: String(c.g) } : {}) }]; });
  if (!clips.length) throw Error('Claudeの編集に、使える動画がありませんでした');
  const caps = (q.caps ?? []).flatMap(k => { const m = M[k?.m], s = num(k?.s, 0, m?.dur ?? 0, 0), e = num(k?.e, 0, m?.dur ?? 0, 0); return !m || e - s < .01 || !String(k.t ?? '').trim() ? (drop.cap++, []) : [{ id: uid(), ...tie(k), m: k.m, s, e, t: String(k.t), ...(who.has(k.p) ? { p: k.p } : {}), ...(k.km ? { km: 1 } : {}), ...(k.g ? { g: String(k.g) } : {}), ...look(k), ...(Array.isArray(k.d) ? { d: copy(k.d) } : {}) }]; });
  const audio = (q.audio ?? []).flatMap(a => { const m = M[a?.m]; if (!m?.audio) return drop.audio++, []; const i = num(a.in, 0, m.dur, 0); return [{ id: uid(), ...tie(a), m: a.m, t: num(a.t, 0, 1e5, 0), in: i, out: num(a.out, i, m.dur, m.dur), vol: num(a.vol, 0, 2, 1), loop: !!a.loop, ...(a.loop && a.len ? { len: num(a.len, .1, 1e5, 10) } : {}), fi: num(a.fi, 0, 10, 0), fo: num(a.fo, 0, 10, 0) }]; });
  return { P: { ...copy(P), id: uid(), name: P.name + '（Claudeの編集）', style: q.style ? copy(q.style) : P.style ?? null, clips, caps, audio, time: Date.now() }, drop };
}
