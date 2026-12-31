// プレビューの音をまぜる裏方。字幕の描画で画面が忙しくても、音の用意が遅れないように別に動かす
import { mixer } from './sound.js';
let id = 0, mx = null, line = Promise.resolve();
onmessage = ({ data: d }) => {
  if (d.open) { id = d.id; const before = mx; mx = null; line = line.then(() => before?.close()).catch(() => {}); if (d.clips) mx = mixer(d.clips, d.audio, d.total, d.from); return; }
  const me = mx, n = d.id; if (n != id || !me) return;
  line = line.then(async () => { if (n != id) return; const mix = await me.next(d.sec); if (n == id) postMessage({ id: n, mix }, mix ? mix.map(b => b.buffer) : []); }).catch(e => postMessage({ id: n, bad: String(e?.message ?? e) }));
};
postMessage({ up: true });
