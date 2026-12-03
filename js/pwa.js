// PWA：註冊 Service Worker、安裝按鈕、新版本提示、離線狀態
const $ = (id) => document.getElementById(id);

function toast(html, actions = [], ms = 6000) {
  const box = $('toast');
  if (!box) return;
  box.innerHTML = `<div class="toast-msg">${html}</div>`;
  const row = document.createElement('div');
  row.className = 'toast-actions';
  actions.forEach(({ label, primary, onClick }) => {
    const b = document.createElement('button');
    b.className = `small ${primary ? 'primary' : ''}`;
    b.textContent = label;
    b.onclick = () => {
      onClick?.();
      box.classList.remove('show');
    };
    row.append(b);
  });
  if (actions.length) box.append(row);
  box.classList.add('show');
  clearTimeout(box._t);
  if (ms) box._t = setTimeout(() => box.classList.remove('show'), ms);
}
export { toast };

export function initPWA() {
  // 安裝提示
  let deferred = null;
  const installBtn = $('install-btn');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    installBtn?.classList.remove('hidden');
  });
  installBtn?.addEventListener('click', async () => {
    if (!deferred) {
      toast('在 iPhone／iPad 上：點 Safari 的「分享」→「加入主畫面」即可安裝。');
      return;
    }
    deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    installBtn.classList.add('hidden');
  });
  window.addEventListener('appinstalled', () => {
    installBtn?.classList.add('hidden');
    toast('✅ 已安裝到裝置，可從主畫面開啟。');
  });
  // iOS 沒有 beforeinstallprompt：顯示說明按鈕
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone;
  if (isIOS && !standalone) installBtn?.classList.remove('hidden');
  if (standalone) document.documentElement.classList.add('is-standalone');

  // 網路狀態
  const net = $('net-status');
  const syncNet = () => {
    const on = navigator.onLine;
    net?.classList.toggle('hidden', on);
    document.documentElement.classList.toggle('is-offline', !on);
  };
  window.addEventListener('online', () => {
    syncNet();
    toast('🌐 已恢復連線，地圖與 3D 地球可重新載入。', [], 3500);
  });
  window.addEventListener('offline', () => {
    syncNet();
    toast('📴 目前離線：已快取的頁面、3D 村落與圖解仍可使用；線上地圖需要網路。', [], 5000);
  });
  syncNet();

  // Service Worker
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol === 'file:') return;
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const promptUpdate = (worker) => {
        toast('✨ 有新版本可用。', [
          { label: '立即更新', primary: true, onClick: () => worker.postMessage({ type: 'SKIP_WAITING' }) },
          { label: '稍後', onClick: () => {} }
        ], 0);
      };
      if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(w);
        });
      });
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloaded) return;
        reloaded = true;
        location.reload();
      });
    } catch (e) {
      console.warn('Service Worker 註冊失敗', e);
    }
  });
}
