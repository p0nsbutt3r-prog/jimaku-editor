// 端末の中への保存（IndexedDB）。使えないときは、開いている間だけメモリに置く。
let db = null; const mem = new Map(); export let lasting = true;
const ready = new Promise(ok => { try { const r = indexedDB.open('jimaku-mobile', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { db = r.result; ok(); }; r.onerror = r.onblocked = () => { lasting = false; ok(); }; } catch { lasting = false; ok(); } });
const run = async (mode, f) => { await ready; if (!db) throw Error('no db'); return new Promise((ok, ng) => { const t = db.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ng(t.error ?? q.error ?? Error('保存できませんでした')); }); };
export async function get(k) { if (mem.has(k)) return mem.get(k); try { return await run('readonly', s => s.get(k)); } catch { return undefined; } }
// 保存できたら true。空き容量不足などで保存できなければ、閉じるまでメモリで持っておく
export async function put(k, v) { try { await run('readwrite', s => s.put(v, k)); mem.delete(k); return true; } catch { mem.set(k, v); return false; } }
export async function del(k) { mem.delete(k); try { await run('readwrite', s => s.delete(k)); } catch {} }
export async function keys(pre) { let l = []; try { l = await run('readonly', s => s.getAllKeys(IDBKeyRange.bound(pre, pre + '\uffff'))); } catch {} return [...new Set([...l, ...[...mem.keys()].filter(k => k.startsWith(pre))])]; }
export const persist = () => navigator.storage?.persist?.().catch(() => {});
