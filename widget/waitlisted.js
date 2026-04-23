(function () {
  'use strict';

  const script =
    document.currentScript ||
    document.querySelector('script[data-waitlisted-key]');

  const API_BASE =
    (script && script.dataset.api) ||
    (typeof WAITLISTED_API !== 'undefined' ? WAITLISTED_API : 'http://localhost:3000');
  const PUBLIC_KEY =
    (script && script.dataset.waitlistedKey) ||
    (typeof WAITLISTED_KEY !== 'undefined' ? WAITLISTED_KEY : null);
  const TARGET_SELECTOR = script && script.dataset.target;

  if (!PUBLIC_KEY) {
    console.error('[waitlisted] Missing data-waitlisted-key attribute.');
    return;
  }

  // ─── Styles ────────────────────────────────────────────────────────────────
  const CSS = `
    .wl-wrap *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
    .wl-wrap{width:100%;max-width:480px;margin:0 auto}
    .wl-card{background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:28px 24px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
    .wl-title{font-size:1.15rem;font-weight:700;color:#111827;margin:0 0 6px}
    .wl-sub{font-size:.85rem;color:#6b7280;margin:0 0 20px}
    .wl-form{display:flex;flex-direction:column;gap:10px}
    .wl-input{width:100%;padding:10px 14px;border:1px solid #d1d5db;border-radius:8px;font-size:.9rem;outline:none;transition:border .15s}
    .wl-input:focus{border-color:#6366f1}
    .wl-btn{padding:11px 18px;background:#6366f1;color:#fff;border:none;border-radius:8px;font-size:.9rem;font-weight:600;cursor:pointer;transition:background .15s}
    .wl-btn:hover{background:#4f46e5}
    .wl-btn:disabled{background:#a5b4fc;cursor:not-allowed}
    .wl-error{font-size:.8rem;color:#ef4444;margin-top:2px}

    /* Position screen */
    .wl-position-wrap{text-align:center;padding:8px 0 16px}
    .wl-position-label{font-size:.8rem;color:#6b7280;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px}
    .wl-position-number{font-size:3.5rem;font-weight:800;color:#6366f1;line-height:1;transition:color .3s}
    .wl-position-total{font-size:.82rem;color:#9ca3af;margin-top:4px}
    .wl-share-box{background:#f5f3ff;border-radius:8px;padding:14px;margin:18px 0 0}
    .wl-share-label{font-size:.75rem;color:#7c3aed;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:8px}
    .wl-share-row{display:flex;gap:8px}
    .wl-share-input{flex:1;padding:8px 12px;border:1px solid #ddd6fe;border-radius:6px;font-size:.8rem;background:#fff;color:#374151;outline:none}
    .wl-copy-btn{padding:8px 14px;background:#7c3aed;color:#fff;border:none;border-radius:6px;font-size:.8rem;font-weight:600;cursor:pointer;white-space:nowrap;transition:background .15s}
    .wl-copy-btn:hover{background:#6d28d9}
    .wl-copy-btn.copied{background:#059669}

    /* Tasks */
    .wl-tasks{margin-top:18px}
    .wl-tasks-title{font-size:.78rem;color:#6b7280;font-weight:600;text-transform:uppercase;letter-spacing:.05em;margin-bottom:10px}
    .wl-task{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border:1px solid #e5e7eb;border-radius:8px;margin-bottom:8px;background:#fafafa;transition:border .15s}
    .wl-task.done{background:#f0fdf4;border-color:#bbf7d0}
    .wl-task-left{display:flex;align-items:center;gap:10px}
    .wl-task-icon{width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.85rem;flex-shrink:0}
    .wl-task-icon.twitter{background:#e0f2fe;color:#0284c7}
    .wl-task-icon.discord{background:#ede9fe;color:#7c3aed}
    .wl-task-icon.linkedin{background:#dbeafe;color:#1d4ed8}
    .wl-task-icon.survey{background:#fef3c7;color:#d97706}
    .wl-task-icon.done-icon{background:#dcfce7;color:#16a34a}
    .wl-task-name{font-size:.85rem;font-weight:500;color:#374151}
    .wl-task-pts{font-size:.75rem;color:#6b7280;margin-top:1px}
    .wl-task-action{padding:6px 12px;background:#6366f1;color:#fff;border:none;border-radius:6px;font-size:.78rem;font-weight:600;cursor:pointer;transition:background .15s}
    .wl-task-action:hover{background:#4f46e5}
    .wl-task-done-badge{font-size:.78rem;color:#16a34a;font-weight:600}

    /* Survey inline */
    .wl-survey-form{margin-top:6px;display:flex;gap:6px}
    .wl-survey-input{flex:1;padding:7px 10px;border:1px solid #d1d5db;border-radius:6px;font-size:.82rem;outline:none}
    .wl-survey-input:focus{border-color:#6366f1}
    .wl-survey-submit{padding:7px 12px;background:#6366f1;color:#fff;border:none;border-radius:6px;font-size:.78rem;font-weight:600;cursor:pointer}

    /* Boost banner */
    .wl-boost{display:flex;align-items:center;gap:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:10px 12px;margin-top:14px;font-size:.82rem;color:#15803d;font-weight:500}
    .wl-boost span{font-size:1rem}
  `;

  const styleEl = document.createElement('style');
  styleEl.textContent = CSS;
  document.head.appendChild(styleEl);

  // ─── State ─────────────────────────────────────────────────────────────────
  const STORAGE_KEY = `wl_${PUBLIC_KEY}`;

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function saveState(s) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  }

  let state = loadState() || {
    step: 'form',
    email: null,
    name: null,
    referralCode: null,
    position: null,
    total: null,
    points: 0,
    tasks: [],
  };

  // Read referral from URL
  const urlRef = new URLSearchParams(window.location.search).get('ref');

  // ─── API ───────────────────────────────────────────────────────────────────
  async function api(method, path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res.json();
  }

  // ─── WebSocket ─────────────────────────────────────────────────────────────
  let ws = null;
  let waitlistDbId = null;

  function connectWS(id) {
    if (ws) return;
    waitlistDbId = id;
    const wsBase = API_BASE.replace(/^http/, 'ws');
    ws = new WebSocket(`${wsBase}/ws?waitlist_id=${id}`);
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'new_signup' && state.step === 'position') {
          state.total = msg.count;
          render();
        }
      } catch (_) {}
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      ws = null;
      setTimeout(() => connectWS(waitlistDbId), 3000);
    };
  }

  // ─── Animated counter ──────────────────────────────────────────────────────
  function animateCount(el, from, to, duration = 900) {
    const start = performance.now();
    const diff = to - from;
    function step(now) {
      const progress = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);
      el.textContent = '#' + Math.round(from + diff * ease).toLocaleString();
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // ─── Rendering ─────────────────────────────────────────────────────────────
  let container = null;
  let prevPosition = null;

  function getTaskIcon(type) {
    const icons = {
      twitter_follow: '𝕏',
      discord_join: '💬',
      linkedin_share: 'in',
      survey: '❓',
    };
    return icons[type] || '✦';
  }

  function getTaskIconClass(type) {
    const map = {
      twitter_follow: 'twitter',
      discord_join: 'discord',
      linkedin_share: 'linkedin',
      survey: 'survey',
    };
    return map[type] || '';
  }

  function renderForm() {
    return `
      <div class="wl-card">
        <p class="wl-title">Join the Waitlist</p>
        <p class="wl-sub" id="wl-sub-text">Be first to know when we launch.</p>
        <form class="wl-form" id="wl-signup-form" novalidate>
          <input class="wl-input" id="wl-name" type="text" placeholder="Your name (optional)" autocomplete="name"/>
          <input class="wl-input" id="wl-email" type="email" placeholder="your@email.com" required autocomplete="email"/>
          <div class="wl-error" id="wl-form-error"></div>
          <button class="wl-btn" type="submit" id="wl-submit-btn">Get Early Access</button>
        </form>
      </div>
    `;
  }

  function renderPosition() {
    const refUrl = `${window.location.origin}${window.location.pathname}?ref=${state.referralCode}`;

    const tasksHtml = state.tasks.length === 0 ? '' : `
      <div class="wl-tasks">
        <div class="wl-tasks-title">Complete quests to move up faster</div>
        ${state.tasks.map(task => {
          if (task.completed) {
            return `
              <div class="wl-task done" data-task-id="${task.id}">
                <div class="wl-task-left">
                  <div class="wl-task-icon done-icon">✓</div>
                  <div>
                    <div class="wl-task-name">${escHtml(task.label)}</div>
                    <div class="wl-task-pts">+${task.points} pts earned</div>
                  </div>
                </div>
                <span class="wl-task-done-badge">Done</span>
              </div>`;
          }

          if (task.type === 'survey') {
            return `
              <div class="wl-task" data-task-id="${task.id}">
                <div style="width:100%">
                  <div class="wl-task-left" style="margin-bottom:8px">
                    <div class="wl-task-icon ${getTaskIconClass(task.type)}">${getTaskIcon(task.type)}</div>
                    <div>
                      <div class="wl-task-name">${escHtml(task.label)}</div>
                      <div class="wl-task-pts">+${task.points} pts · move up ${Math.floor(task.points / 2)} spots</div>
                    </div>
                  </div>
                  <div class="wl-survey-form">
                    <input class="wl-survey-input" id="wl-survey-${task.id}" placeholder="${escHtml(task.config.question || 'Your answer...')}" />
                    <button class="wl-survey-submit" data-task-id="${task.id}" data-task-type="survey">Submit</button>
                  </div>
                </div>
              </div>`;
          }

          return `
            <div class="wl-task" data-task-id="${task.id}">
              <div class="wl-task-left">
                <div class="wl-task-icon ${getTaskIconClass(task.type)}">${getTaskIcon(task.type)}</div>
                <div>
                  <div class="wl-task-name">${escHtml(task.label)}</div>
                  <div class="wl-task-pts">+${task.points} pts · move up ${Math.floor(task.points / 2)} spots</div>
                </div>
              </div>
              <button class="wl-task-action" data-task-id="${task.id}" data-task-type="${task.type}" data-task-url="${escHtml(task.config.url || '')}">
                Start
              </button>
            </div>`;
        }).join('')}
      </div>
    `;

    return `
      <div class="wl-card">
        <div class="wl-position-wrap">
          <div class="wl-position-label">Your position</div>
          <div class="wl-position-number" id="wl-pos-num">#${(state.position || 0).toLocaleString()}</div>
          <div class="wl-position-total" id="wl-pos-total">
            out of ${state.total ? state.total.toLocaleString() : '?'} on the waitlist
          </div>
        </div>

        <div class="wl-share-box">
          <div class="wl-share-label">Refer friends → move up faster</div>
          <div class="wl-share-row">
            <input class="wl-share-input" id="wl-ref-input" type="text" value="${escHtml(refUrl)}" readonly/>
            <button class="wl-copy-btn" id="wl-copy-btn">Copy link</button>
          </div>
        </div>

        <div id="wl-boost-banner" style="display:none"></div>

        ${tasksHtml}
      </div>
    `;
  }

  function render() {
    if (!container) return;
    const html = state.step === 'form' ? renderForm() : renderPosition();
    container.innerHTML = html;
    attachListeners();

    if (state.step === 'position') {
      const posEl = document.getElementById('wl-pos-num');
      if (posEl && prevPosition !== null && prevPosition !== state.position) {
        animateCount(posEl, prevPosition, state.position);
      }
      prevPosition = state.position;
    }
  }

  function showBoostBanner(pointsEarned, positionBoost) {
    const banner = document.getElementById('wl-boost-banner');
    if (!banner) return;
    banner.style.display = 'flex';
    banner.className = 'wl-boost';
    banner.innerHTML = `<span>🎉</span> You earned <strong>+${pointsEarned} pts</strong> and moved up <strong>${positionBoost} spots</strong>!`;
    setTimeout(() => { banner.style.display = 'none'; }, 4000);
  }

  // ─── Event listeners ───────────────────────────────────────────────────────
  let pendingTaskId = null;

  function attachListeners() {
    const form = document.getElementById('wl-signup-form');
    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const emailEl = document.getElementById('wl-email');
        const nameEl = document.getElementById('wl-name');
        const errEl = document.getElementById('wl-form-error');
        const btn = document.getElementById('wl-submit-btn');

        const email = emailEl.value.trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          errEl.textContent = 'Please enter a valid email address.';
          return;
        }
        errEl.textContent = '';
        btn.disabled = true;
        btn.textContent = 'Joining...';

        try {
          const data = await api('POST', `/api/waitlist/${PUBLIC_KEY}/signup`, {
            email,
            name: nameEl.value.trim() || null,
            referred_by: urlRef || null,
          });

          if (data.error) {
            errEl.textContent = data.error;
            btn.disabled = false;
            btn.textContent = 'Get Early Access';
            return;
          }

          state = {
            step: 'position',
            email: data.email,
            name: data.name,
            referralCode: data.referral_code,
            position: data.position,
            total: null,
            points: data.points,
            tasks: data.tasks || [],
          };
          prevPosition = null;
          saveState(state);

          // Bootstrap WS
          const wlInfo = await api('GET', `/api/waitlist/${PUBLIC_KEY}`);
          if (wlInfo && wlInfo.id) {
            state.total = wlInfo.count;
            connectWS(wlInfo.id);
          }

          render();
        } catch (_) {
          errEl.textContent = 'Something went wrong. Please try again.';
          btn.disabled = false;
          btn.textContent = 'Get Early Access';
        }
      });
    }

    const copyBtn = document.getElementById('wl-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        const input = document.getElementById('wl-ref-input');
        navigator.clipboard.writeText(input.value).then(() => {
          copyBtn.textContent = 'Copied!';
          copyBtn.classList.add('copied');
          setTimeout(() => {
            copyBtn.textContent = 'Copy link';
            copyBtn.classList.remove('copied');
          }, 2000);
        });
      });
    }

    // Task action buttons
    document.querySelectorAll('.wl-task-action').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const taskId = btn.dataset.taskId;
        const taskType = btn.dataset.taskType;
        const taskUrl = btn.dataset.taskUrl;

        if (taskUrl) {
          window.open(taskUrl, '_blank', 'noopener');
        }

        btn.textContent = 'Done?';
        btn.style.background = '#059669';
        pendingTaskId = taskId;

        btn.addEventListener('click', async function confirmHandler() {
          btn.removeEventListener('click', confirmHandler);
          await completeTask(taskId);
        }, { once: true });
      });
    });

    // Survey submit buttons
    document.querySelectorAll('.wl-survey-submit').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const taskId = btn.dataset.taskId;
        const answerEl = document.getElementById(`wl-survey-${taskId}`);
        const answer = answerEl ? answerEl.value.trim() : '';
        if (!answer) { answerEl && (answerEl.style.borderColor = '#ef4444'); return; }
        await completeTask(taskId, answer);
      });
    });
  }

  async function completeTask(taskId, answer) {
    try {
      const data = await api('POST', `/api/waitlist/${PUBLIC_KEY}/tasks/${taskId}/complete`, {
        referral_code: state.referralCode,
        answer: answer || undefined,
      });

      if (data.error) return;

      const task = state.tasks.find(t => t.id === taskId);
      if (task) task.completed = true;
      state.position = data.new_position;
      state.points = data.total_points;
      saveState(state);
      render();
      showBoostBanner(data.points_earned, data.position_boost);
    } catch (_) {}
  }

  function escHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ─── Init ──────────────────────────────────────────────────────────────────
  async function init() {
    const mount = TARGET_SELECTOR
      ? document.querySelector(TARGET_SELECTOR)
      : (script ? script.parentElement : null);

    if (!mount) {
      console.error('[waitlisted] Cannot find mount target.');
      return;
    }

    container = document.createElement('div');
    container.className = 'wl-wrap';
    mount.appendChild(container);

    // If already signed up, refresh position from server
    if (state.step === 'position' && state.referralCode) {
      try {
        const data = await api('GET', `/api/waitlist/${PUBLIC_KEY}/position/${state.referralCode}`);
        if (!data.error) {
          state.position = data.position;
          state.total = data.total;
          state.points = data.points;
          state.tasks = data.tasks || state.tasks;
          saveState(state);

          const wlInfo = await api('GET', `/api/waitlist/${PUBLIC_KEY}`);
          if (wlInfo && wlInfo.id) connectWS(wlInfo.id);
        }
      } catch (_) {}
    }

    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
