// Self-hosted ALTCHA: the widget and its workers are bundled with this website.
let libraryReady;
let active;

function loadLibrary() {
  if (!libraryReady) {
    libraryReady = import('./vendor/altcha-3.7.0.min.js').catch(error => {
      libraryReady = undefined;
      throw error;
    });
  }
  return libraryReady;
}

export function resetChatProof() {
  if (active) active.cancel();
  active = undefined;
}

export async function getChatProof(endpoint) {
  resetChatProof();
  const target = new URL(endpoint);
  if (target.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) {
    throw new Error('聊天连接需要 HTTPS，请从个人主页重新打开。');
  }
  const controller = new AbortController();
  let widget, container, timer;
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      controller.abort();
      try { widget?.reset?.(); } catch (_) { /* widget may not have loaded */ }
      container?.remove();
      if (active?.cancel === cancel) active = undefined;
    };
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error); else resolve(value);
    };
    const cancel = () => finish(new Error('验证已取消，请重新发送。'));
    active = { cancel };
    timer = setTimeout(() => finish(new Error('验证等得有点久，请重新发送试试。')), 90000);

    (async () => {
      let config;
      try {
        const response = await fetch(new URL('/chat-config', target), {
          cache: 'no-store', credentials: 'omit',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error('configuration unavailable');
        config = await response.json();
      } catch (_) {
        if (!settled) finish(new Error('暂时联系不上小机器人，请检查网络后再试。'));
        return;
      }
      if (settled) return;
      if (config.provider !== 'altcha' || config.challenge !== '/challenge') {
        finish(new Error('聊天验证正在准备中，请稍后再试。')); return;
      }
      if (config.chatEnabled !== true) {
        finish(new Error('小机器人正在搬新家，稍后再来找我吧 ⚡')); return;
      }
      try {
        await loadLibrary();
        await customElements.whenDefined('altcha-widget');
      } catch (_) {
        if (!settled) finish(new Error('验证页面没加载好，请刷新后再试。'));
        return;
      }
      if (settled) return;
      const inputArea = document.getElementById('chat-input-area');
      if (!inputArea) { finish(new Error('聊天窗口尚未准备好，请刷新页面。')); return; }
      container = document.createElement('div');
      container.id = 'chat-proof';
      container.style.cssText = 'padding:8px 12px;background:#fff;flex-shrink:0;';
      widget = document.createElement('altcha-widget');
      widget.setAttribute('challenge', new URL('/challenge', target).href);
      widget.setAttribute('auto', 'off');
      widget.setAttribute('language', navigator.language?.toLowerCase().startsWith('zh') ? 'zh-cn' : 'en');
      widget.addEventListener('verified', event => {
        const payload = event.detail?.payload;
        if (typeof payload !== 'string' || !payload.length || payload.length > 4096) {
          finish(new Error('验证未完成，请重新发送。')); return;
        }
        finish(null, { altcha: payload });
      });
      widget.addEventListener('statechange', event => {
        if (event.detail?.state === 'error') finish(new Error('验证暂时没通过，请检查网络后重新发送。'));
        if (event.detail?.state === 'expired') finish(new Error('验证已过期，请重新发送。'));
      });
      widget.addEventListener('load', () => {
        if (settled) return;
        widget.configure({ humanInteractionSignature: false, workers: 2, timeout: 60000, credentials: 'omit' });
        widget.verify();
      }, { once: true });
      container.append(widget);
      inputArea.before(container);
    })().catch(() => { if (!settled) finish(new Error('验证未能启动，请刷新后再试。')); });
  });
}
