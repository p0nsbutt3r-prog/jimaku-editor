// PWAとして動かすための準備。新しい版があれば、開いた直後に切り替える。
self.isPWA = true;
if ('serviceWorker' in navigator) (async () => {
  const t0 = performance.now(), had = !!navigator.serviceWorker.controller; let once = false;
  const again = () => { if (once) return; once = true; if (sessionStorage.getItem('re') > Date.now() - 20000) return; sessionStorage.setItem('re', Date.now()); location.reload(); };
  // 使い始めてから画面が切り替わらないように、読み直すのは動画を入れる前だけ
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!document.getElementById('hint')?.hidden && !document.querySelector('dialog[open]') || performance.now() - t0 < 4000) again(); });
  const r = await navigator.serviceWorker.register('sw.js'); if (had && r.waiting) r.waiting.postMessage('go');
})().catch(() => {});
