// 電波がなくても開けるように、ソフトの部品を端末に置く。AI（ai/ の中）は ai.js が自分で保存する。
// COOP/COEP のヘッダーを足すのは、AIを複数同時に動かして速くするため（GitHub Pages では付けられない）。
const V = '09f632c98696', SHELL = 'shell-' + V, FONTS = 'fonts-1', FILES = ["./", "ai.js", "app.js", "draw.js", "effects.js", "fonts.js", "hand.js", "icon-180.png", "icon-192.png", "icon-512.png", "lib/MPLUSRounded1c-ExtraBold.woff2", "lib/NotoSansJP-Bold.woff2", "lib/licenses.txt", "lib/licenses/LGPL-2.1.txt", "lib/licenses/MPL-2.0.txt", "lib/licenses/Motion-MIT.txt", "lib/mediabunny-aac-encoder.min.mjs", "lib/mediabunny-aac-encoder.worker.js", "lib/mediabunny.min.mjs", "lib/mediabunny.worker.js", "lib/motion.min.mjs", "lib/ort-wasm-simd-threaded.mjs", "lib/ort-wasm-simd-threaded.wasm", "lib/ort.wasm.min.js", "manifest.webmanifest", "media.js", "mix.js", "relay.js", "sound.js", "start.js", "store.js", "style.css", "ymmp.js", "ymmt.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k.startsWith('shell-') && k != SHELL) await caches.delete(k); await clients.claim(); })()));
self.addEventListener('message', e => { if (e.data == 'go') skipWaiting(); });
const head = r => { if (!r || r.status == 0 || r.redirected && r.type == 'opaqueredirect') return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method != 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith((async () => { const c = await caches.open(FONTS), hit = await c.match(q.url); if (hit) return hit; const r = await fetch(q); if (r.ok) c.put(q.url, r.clone()).catch(() => {}); return r; })());
  if (u.origin != location.origin || !q.url.startsWith(registration.scope)) return;
  e.respondWith((async () => { const c = await caches.open(SHELL), hit = q.mode == 'navigate' ? await c.match('./') : await c.match(u.origin + u.pathname); return head(hit ?? await fetch(q)); })());
});
