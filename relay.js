// Claudeとの置き場所（GitHubの非公開リポジトリ）とのやりとり。1回の編集ごとに、つながりのない枝を1本作り、終わったら枝ごと消す
import * as S from './store.js';
const API = 'https://api.github.com', REPO = 'jimaku-relay', KEY = 'relay-key';
let K = null;
export const saved = async () => K ??= await S.get(KEY) ?? null;
export const forget = async () => { K = null; await S.del(KEY); };
class Gone extends Error {}
const wait = ms => new Promise(r => setTimeout(r, ms));
async function call(path, { method = 'GET', body, signal, key = K, raw, miss } = {}) {
  for (let n = 0; ; n++) {
    let r; try { r = await fetch(API + path, { method, signal, cache: 'no-store', headers: { Authorization: 'Bearer ' + key.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }, body: body && JSON.stringify(body) }); }
    catch (e) { if (signal?.aborted) throw e; if (n < 3) { await wait(1500 * 2 ** n); continue; } throw Error('通信できませんでした。電波のよいところで、もう一度押してください。送り終えたところから続けます。'); }
    if (r.ok) return r.status == 204 ? null : raw ? r.text() : r.json();
    if (r.status == 401) throw Error('鍵が使えなくなっています。期限が切れたか、消されています。新しい鍵を作って、つなぎ直してください。');
    if (r.status == 404 && miss) return null; if (r.status == 404) throw new Gone('置き場所が見つかりませんでした。鍵を作るとき、「Only select repositories」で jimaku-relay を選んだか確かめてください。');
    const t = await r.text(); if ((r.status == 403 || r.status == 429) && /rate limit/i.test(t)) throw Error('GitHubへの送信が混み合っています。数分たってから、もう一度押してください。');
    if (r.status == 403) throw Error('この鍵では書き込めません。鍵の「Contents」を「Read and write」にしてください。');
    if (r.status >= 500 && n < 3) { await wait(1500 * 2 ** n); continue; } const e = Error(`GitHubに断られました（${r.status}）`); e.status = r.status; e.detail = `${r.status} ${method} ${path.replace(/^\/repos\/[^/]+/, '')} ${t.slice(0, 160)}`; throw e;
  }
}
const at = k => `/repos/${k.owner}/${REPO}`;
// 鍵を確かめてから覚える。公開の場所には決して送らない
export async function connect(token) {
  token = token.trim(); if (!/^(github_pat_|ghp_)\w{20,}$/.test(token)) throw Error('鍵の形が違います。「github_pat_」から始まる文字を、全部コピーして貼ってください。');
  const key = { token }; key.owner = (await call('/user', { key })).login; const r = await call(at(key), { key }); if (!r.private) throw Error('置き場所が公開になっているので、送れません。'); await call(at(key) + '/git/blobs', { method: 'POST', key, body: { content: 'ok', encoding: 'utf-8' } }); K = key; await S.put(KEY, key);
}
const b64 = u => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => ng(r.error); r.readAsDataURL(new Blob([u])); });
export const put = async (u, signal) => (await call(at(K) + '/git/blobs', { method: 'POST', signal, body: { content: await b64(u), encoding: 'base64' } })).sha;
// files = { 置く名前: sha }。全部そろってから、いちどに見えるようにする
export async function publish(name, files, signal) {
  if (!(await call(at(K), { signal })).private) throw Error('置き場所が公開になっているので、送れません。');
  const tree = await call(at(K) + '/git/trees', { method: 'POST', signal, body: { tree: Object.entries(files).map(([path, sha]) => ({ path, sha, mode: '100644', type: 'blob' })) } });
  const c = await call(at(K) + '/git/commits', { method: 'POST', signal, body: { message: 'スマホから', tree: tree.sha, parents: [] } });
  await call(at(K) + '/git/refs', { method: 'POST', signal, body: { ref: 'refs/heads/' + name, sha: c.sha } });
}
export const result = (name, signal) => call(`${at(K)}/contents/edit.json?ref=${name}`, { raw: true, miss: true, signal });
export const exists = name => call(`${at(K)}/git/ref/heads/${name}`, { miss: true });
export async function remove(name) { try { await call(`${at(K)}/git/refs/heads/${name}`, { method: 'DELETE', miss: true }); } catch (e) { if (e.status != 422 || !/does not exist/i.test(e.detail)) throw e; } }
// 消し忘れや、消すのに失敗したものを残さないように、30日たった枝を消す
export async function sweep() { const old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10).replace(/\D/g, ''); for (const r of await call(`${at(K)}/git/matching-refs/heads/job-?per_page=100`)) { const n = r.ref.slice(11); if (/^job-\d{12}-/.test(n) && n.slice(4, 12) < old) await remove(n); } }
export const newKey = () => 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'jimaku-app', description: 'スマホの字幕エディタ用', expires_in: '366', contents: 'write' });
