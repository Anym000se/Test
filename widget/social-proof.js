(function () {
  'use strict';

  const script =
    document.currentScript ||
    document.querySelector('script[data-waitlisted-proof-key]');

  const API_BASE =
    (script && script.dataset.api) ||
    (typeof WAITLISTED_API !== 'undefined' ? WAITLISTED_API : 'http://localhost:3000');
  const PUBLIC_KEY =
    (script && script.dataset.waitlistedProofKey) ||
    (typeof WAITLISTED_KEY !== 'undefined' ? WAITLISTED_KEY : null);
  const TARGET_SELECTOR = script && script.dataset.target;
  const LABEL = (script && script.dataset.label) || 'people waiting';
  const POLL_INTERVAL = parseInt((script && script.dataset.interval) || '30000', 10);

  if (!PUBLIC_KEY) {
    console.error('[waitlisted/social-proof] Missing data-waitlisted-proof-key attribute.');
    return;
  }

  const CSS = `
    .wl-proof{display:inline-flex;align-items:center;gap:8px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
    .wl-proof-dot{width:8px;height:8px;border-radius:50%;background:#22c55e;flex-shrink:0;animation:wl-pulse 2s ease-in-out infinite}
    .wl-proof-count{font-weight:700;color:#111827}
    .wl-proof-label{color:#6b7280}
    @keyframes wl-pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.6;transform:scale(1.3)}}
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);

  let currentCount = null;

  function animateCount(el, from, to, duration = 800) {
    if (from === to) { el.textContent = to.toLocaleString(); return; }
    const start = performance.now();
    function step(now) {
      const p = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * ease).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  async function fetchCount() {
    try {
      const res = await fetch(`${API_BASE}/api/waitlist/${PUBLIC_KEY}/count`);
      const data = await res.json();
      return data.count || 0;
    } catch (_) {
      return null;
    }
  }

  async function update(countEl) {
    const count = await fetchCount();
    if (count === null) return;
    const prev = currentCount === null ? count : currentCount;
    currentCount = count;
    animateCount(countEl, prev, count);
  }

  function init() {
    const mount = TARGET_SELECTOR
      ? document.querySelector(TARGET_SELECTOR)
      : (script ? script.parentElement : null);

    if (!mount) {
      console.error('[waitlisted/social-proof] Cannot find mount target.');
      return;
    }

    const wrapper = document.createElement('span');
    wrapper.className = 'wl-proof';
    wrapper.innerHTML = `
      <span class="wl-proof-dot"></span>
      <span class="wl-proof-count">—</span>
      <span class="wl-proof-label">${LABEL}</span>
    `;
    mount.appendChild(wrapper);

    const countEl = wrapper.querySelector('.wl-proof-count');
    update(countEl);
    setInterval(() => update(countEl), POLL_INTERVAL);

    // Also listen to WS for instant updates
    try {
      const wsBase = API_BASE.replace(/^http/, 'ws');
      fetch(`${API_BASE}/api/waitlist/${PUBLIC_KEY}`)
        .then(r => r.json())
        .then(info => {
          if (!info.id) return;
          const ws = new WebSocket(`${wsBase}/ws?waitlist_id=${info.id}`);
          ws.onmessage = (e) => {
            try {
              const msg = JSON.parse(e.data);
              if (msg.type === 'new_signup' && msg.count != null) {
                const prev = currentCount === null ? msg.count : currentCount;
                currentCount = msg.count;
                animateCount(countEl, prev, msg.count);
              }
            } catch (_) {}
          };
          ws.onerror = () => {};
        })
        .catch(() => {});
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
