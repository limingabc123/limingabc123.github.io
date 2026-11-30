let scriptReady;
let widgetId;
let token = '';
let pending;
let endpointUsed;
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
  await loadScript();
  if (endpointUsed !== endpoint && widgetId !== undefined) { window.turnstile.remove(widgetId); widgetId = undefined; token = ''; }
  if (widgetId === undefined) {
    const url = new URL('/chat-config', endpoint);
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (!response.ok) throw new Error('聊天安全验证尚未就绪，请稍后重试。');
    const config = await response.json();
    if (!config.sitekey) throw new Error('缺少安全验证配置。');
    let container = document.getElementById('chat-turnstile');
    if (!container) { container = document.createElement('div'); container.id = 'chat-turnstile'; container.style.cssText = 'padding:8px 12px;background:#fff;flex-shrink:0;'; document.getElementById('chat-input-area').before(container); }
    endpointUsed = endpoint;
    widgetId = window.turnstile.render(container, { sitekey: config.sitekey, action: 'chat', size: 'flexible',
      callback(value) { token = value; if (pending) { pending.resolve(value); pending = undefined; } },
      'expired-callback'() { token = ''; },
      'error-callback'() { token = ''; if (pending) { pending.reject(new Error('安全验证失败，请重试。')); pending = undefined; } }
    });
  }
  if (token) return token;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending = undefined; reject(new Error('安全验证超时，请重试。')); }, 120000);
    pending = { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); } };
  });
}
export function resetChatToken() {
  token = '';
  if (widgetId !== undefined && window.turnstile) window.turnstile.reset(widgetId);
}
