let scriptReady;
let widgetId;
let token = '';
let pending;
let endpointUsed;
let failed = false;
let proofModule;
function verificationError(code) {
  const safeCode = String(code || 'unknown').replace(/[^0-9a-z_-]/gi, '').slice(0, 24);
  let hint = '请重新发送以重新验证；若仍失败，请尝试关闭代理或浏览器拦截扩展后刷新。';
  if (safeCode === '110200') hint = '当前网页域名未获授权，请从 limingabc123.github.io 打开。';
  if (safeCode === '200500') hint = '验证页面未加载成功，请检查网络是否拦截 challenges.cloudflare.com。';
  if (safeCode === '200100') hint = '请检查电脑日期时间是否正确，并强制刷新页面。';
  return new Error('安全验证失败（' + safeCode + '）。' + hint);
}
function loadScript() {
  if (window.turnstile) return Promise.resolve();
  if (!scriptReady) scriptReady = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true; script.onload = resolve;
    script.onerror = () => { scriptReady = undefined; script.remove(); reject(new Error('安全验证加载失败，请检查网络后重试。')); };
    document.head.appendChild(script);
  });
  return scriptReady;
}
export async function getChatToken(endpoint) {
  const requested = new URL(endpoint);
  if (requested.origin === 'https://chat.mingli.site') {
    if (window.location.hostname !== 'limingabc123.github.io') {
      throw new Error('请从 https://limingabc123.github.io/ 打开个人主页后再发送。');
    }
    // Choose the provider before loading any script, so the new backend never
    // depends on a request to challenges.cloudflare.com.
    resetChatToken();
    proofModule = await import('./chat-proof.js?v=20261201altcha1');
    return proofModule.getChatProof(endpoint);
  }
  await loadScript();
  if (failed && widgetId !== undefined) {
    window.turnstile.remove(widgetId); widgetId = undefined; token = ''; failed = false;
  }
  if (endpointUsed !== endpoint && widgetId !== undefined) { window.turnstile.remove(widgetId); widgetId = undefined; token = ''; }
  if (widgetId === undefined) {
    const target = new URL(endpoint);
    const productionProxy = target.origin === 'https://liming-chat-proxy.limingabc123.workers.dev';
    if (productionProxy && window.location.hostname !== 'limingabc123.github.io') {
      throw new Error('当前是本地或其他域名预览，生产聊天仅允许在 https://limingabc123.github.io/ 使用。');
    }
    // The sitekey is public; bootstrap on the site itself rather than depending on
    // a cross-origin Worker fetch before even displaying the verification widget.
    let config = { sitekey: '0x4AAAAAAGZJTS4BsVKcMeUH' };
    if (!productionProxy) {
      try {
        const response = await fetch(new URL('/chat-config', endpoint), { signal: AbortSignal.timeout(10000), cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        config = await response.json();
      } catch (_) { throw new Error('无法连接所配置代理的验证接口，请检查代理网址、网络和跨域设置。'); }
    }
    if (!config.sitekey) throw new Error('缺少安全验证配置。');
    let container = document.getElementById('chat-turnstile');
    if (!container) { container = document.createElement('div'); container.id = 'chat-turnstile'; container.style.cssText = 'padding:8px 12px;background:#fff;flex-shrink:0;'; document.getElementById('chat-input-area').before(container); }
    endpointUsed = endpoint;
    widgetId = window.turnstile.render(container, { sitekey: config.sitekey, action: 'chat', size: 'flexible',
      execution: 'execute', appearance: 'interaction-only', retry: 'never',
      'refresh-expired': 'manual', 'refresh-timeout': 'manual',
      callback(value) { token = value; if (pending) { pending.resolve(value); pending = undefined; } },
      'expired-callback'() { token = ''; failed = true; if (pending) { pending.reject(new Error('安全验证已过期，请重新发送。')); pending = undefined; } },
      'timeout-callback'() { token = ''; failed = true; if (pending) { pending.reject(verificationError('110620')); pending = undefined; } },
      'error-callback'(code) { token = ''; failed = true; if (pending) { pending.reject(verificationError(code)); pending = undefined; } return true; }
    });
  }
  if (token) return token;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending = undefined; failed = true; reject(new Error('安全验证超时，请重新发送以重试。')); }, 120000);
    pending = { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); } };
    try { window.turnstile.execute(widgetId); }
    catch (_) { failed = true; pending.reject(new Error('安全验证启动失败，请重新发送。')); pending = undefined; }
  });
}
export function resetChatToken() {
  proofModule?.resetChatProof();
  token = '';
  if (widgetId !== undefined && window.turnstile) window.turnstile.reset(widgetId);
  if (widgetId !== undefined && window.turnstile) window.turnstile.remove(widgetId);
  widgetId = undefined;
  const container = document.getElementById('chat-turnstile');
  if (container) container.remove();
}
