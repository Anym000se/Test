'use strict';

const API = '';  // same origin

let session = { pk: null, sk: null };
let subPage = 1;
let subSearch = '';
let subSearchTimer = null;

// ─── Auth ──────────────────────────────────────────────────────────────────
function restoreSession() {
  try {
    const s = JSON.parse(sessionStorage.getItem('wl_session') || 'null');
    if (s && s.pk && s.sk) { session = s; return true; }
  } catch (_) {}
  return false;
}

function saveSession() {
  sessionStorage.setItem('wl_session', JSON.stringify(session));
}

async function apiFetch(path, options = {}) {
  const res = await fetch(`${API}${path}`, options);
  return res.json();
}

// ─── Boot ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (restoreSession()) {
    showApp();
    loadOverview();
  }

  document.getElementById('login-btn').addEventListener('click', handleLogin);
  document.getElementById('login-sk').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleLogin();
  });
  document.getElementById('logout-btn').addEventListener('click', () => {
    sessionStorage.removeItem('wl_session');
    location.reload();
  });

  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      setActiveTab(link.dataset.tab);
    });
  });
});

async function handleLogin() {
  const pk = document.getElementById('login-pk').value.trim();
  const sk = document.getElementById('login-sk').value.trim();
  const errEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn');

  if (!pk || !sk) { errEl.textContent = 'Both fields are required.'; errEl.classList.remove('hidden'); return; }
  errEl.classList.add('hidden');
  btn.textContent = 'Loading...';
  btn.disabled = true;

  try {
    const data = await apiFetch(`/api/waitlist/${pk}/dashboard?secret_key=${encodeURIComponent(sk)}`);
    if (data.error) { throw new Error(data.error); }
    session = { pk, sk };
    saveSession();
    document.getElementById('wl-name').textContent = data.name;
    showApp();
    renderOverview(data);
  } catch (err) {
    errEl.textContent = err.message || 'Invalid credentials.';
    errEl.classList.remove('hidden');
  } finally {
    btn.textContent = 'Access Dashboard';
    btn.disabled = false;
  }
}

function showApp() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  setupListeners();
}

// ─── Tabs ──────────────────────────────────────────────────────────────────
function setActiveTab(tab) {
  document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
  document.querySelector(`.nav-link[data-tab="${tab}"]`).classList.add('active');
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.getElementById(`tab-${tab}`).classList.remove('hidden');

  if (tab === 'subscribers') loadSubscribers();
  if (tab === 'quests') loadQuests();
  if (tab === 'integrations') loadIntegrations();
  if (tab === 'embed') renderEmbedSnippets();
}

// ─── Overview ─────────────────────────────────────────────────────────────
async function loadOverview() {
  const data = await apiFetch(`/api/waitlist/${session.pk}/dashboard?secret_key=${encodeURIComponent(session.sk)}`);
  if (!data.error) {
    document.getElementById('wl-name').textContent = data.name;
    renderOverview(data);
  }
}

function renderOverview(data) {
  document.getElementById('stat-total').textContent = (data.stats.total || 0).toLocaleString();
  document.getElementById('stat-today').textContent = (data.stats.today || 0).toLocaleString();
  document.getElementById('stat-week').textContent = (data.stats.this_week || 0).toLocaleString();

  const lbEl = document.getElementById('leaderboard');
  lbEl.innerHTML = data.referral_leaders.length === 0
    ? '<p class="text-sm text-gray-400">No referrals yet.</p>'
    : data.referral_leaders.map((r, i) => `
      <div class="lb-row">
        <span class="lb-rank ${i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : ''}">${i + 1}</span>
        <span class="lb-email">${esc(r.email)}</span>
        <span class="lb-refs">${r.referral_count} refs</span>
      </div>`).join('');

  const tsEl = document.getElementById('task-stats');
  tsEl.innerHTML = data.task_stats.length === 0
    ? '<p class="text-sm text-gray-400">No quests configured yet.</p>'
    : data.task_stats.map(t => `
      <div class="lb-row">
        <span class="lb-email font-medium">${esc(t.label)}</span>
        <span class="lb-refs">${t.completions} completions</span>
      </div>`).join('');
}

// ─── Subscribers ──────────────────────────────────────────────────────────
async function loadSubscribers(page = subPage, search = subSearch) {
  subPage = page;
  subSearch = search;
  const data = await apiFetch(
    `/api/waitlist/${session.pk}/dashboard/subscribers?secret_key=${encodeURIComponent(session.sk)}&page=${page}&limit=50&search=${encodeURIComponent(search)}`
  );
  if (data.error) return;
  renderSubscribers(data);
}

function renderSubscribers({ subscribers, total, page, limit }) {
  const tbody = document.getElementById('sub-table-body');
  tbody.innerHTML = subscribers.length === 0
    ? '<tr><td colspan="6" class="text-center py-8 text-gray-400 text-sm">No subscribers found.</td></tr>'
    : subscribers.map(s => `
      <tr class="border-b border-gray-100 hover:bg-gray-50">
        <td class="px-4 py-3 text-gray-500 font-mono text-xs">${s.position}</td>
        <td class="px-4 py-3 text-gray-800">${esc(s.email)}</td>
        <td class="px-4 py-3 text-gray-500">${esc(s.name || '—')}</td>
        <td class="px-4 py-3 text-indigo-600 font-medium">${s.referral_count || 0}</td>
        <td class="px-4 py-3 text-gray-600">${s.points}</td>
        <td class="px-4 py-3 text-gray-400 text-xs">${formatDate(s.created_at)}</td>
      </tr>`).join('');

  const totalPages = Math.ceil(total / limit);
  const pgEl = document.getElementById('sub-pagination');
  pgEl.innerHTML = `
    <span>${total.toLocaleString()} subscribers</span>
    <div class="flex gap-2">
      <button class="px-3 py-1 rounded border ${page <= 1 ? 'opacity-40 cursor-not-allowed' : 'hover:bg-gray-100'}" ${page <= 1 ? 'disabled' : ''} onclick="loadSubscribers(${page - 1})">Prev</button>
      <span class="px-3 py-1">${page} / ${totalPages || 1}</span>
      <button class="px-3 py-1 rounded border ${page >= totalPages ? 'opacity-40 cursor-not-allowed' : 'hover:bg-gray-100'}" ${page >= totalPages ? 'disabled' : ''} onclick="loadSubscribers(${page + 1})">Next</button>
    </div>
  `;
}

// ─── Quests ───────────────────────────────────────────────────────────────
async function loadQuests() {
  const data = await apiFetch(`/api/waitlist/${session.pk}/tasks?secret_key=${encodeURIComponent(session.sk)}`);
  renderQuests(Array.isArray(data) ? data : []);
}

function renderQuests(tasks) {
  const el = document.getElementById('quest-list');
  el.innerHTML = tasks.length === 0
    ? '<p class="text-sm text-gray-400">No quests yet. Add one to start driving viral growth.</p>'
    : tasks.map(t => `
      <div class="quest-card">
        <div class="flex items-center gap-3">
          <span class="quest-type-badge">${t.type.replace('_', ' ')}</span>
          <span class="font-medium text-sm">${esc(t.label)}</span>
        </div>
        <div class="flex items-center gap-4">
          <span class="text-sm text-gray-500">+${t.points} pts</span>
          <button class="text-xs text-red-400 hover:text-red-600" onclick="deleteQuest('${t.id}')">Remove</button>
        </div>
      </div>`).join('');
}

async function deleteQuest(taskId) {
  if (!confirm('Remove this quest?')) return;
  await apiFetch(`/api/waitlist/${session.pk}/tasks/manage/${taskId}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret_key: session.sk }),
  });
  loadQuests();
}

// ─── Integrations ─────────────────────────────────────────────────────────
const INTEGRATION_META = {
  mailchimp:   { logo: '🐵', name: 'Mailchimp',   desc: 'Sync signups to a Mailchimp audience.', fields: ['api_key', 'list_id', 'dc'] },
  convertkit:  { logo: '✉️',  name: 'ConvertKit',  desc: 'Add signups to a ConvertKit form.',     fields: ['api_key', 'form_id'] },
  airtable:    { logo: '📊', name: 'Airtable',    desc: 'Log signups to an Airtable base.',      fields: ['api_key', 'base_id', 'table_name'] },
  notion:      { logo: '📝', name: 'Notion',      desc: 'Add signups as rows in a Notion DB.',   fields: ['api_key', 'database_id'] },
};

async function loadIntegrations() {
  const data = await apiFetch(`/api/waitlist/${session.pk}/integrations?secret_key=${encodeURIComponent(session.sk)}`);
  const active = Array.isArray(data) ? data : [];
  const grid = document.getElementById('integrations-grid');
  grid.innerHTML = Object.entries(INTEGRATION_META).map(([provider, meta]) => {
    const isActive = active.some(i => i.provider === provider && i.active);
    return `
      <div class="integration-card">
        <div class="provider-logo">${meta.logo}</div>
        <h3>${meta.name} ${isActive ? '<span class="text-xs text-green-500 font-normal ml-1">Connected</span>' : ''}</h3>
        <p>${meta.desc}</p>
        <div class="space-y-2" id="int-fields-${provider}">
          ${meta.fields.map(f => `
            <input type="text" id="int-${provider}-${f}" placeholder="${f.replace(/_/g,' ')}" class="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300"/>
          `).join('')}
        </div>
        <div class="flex gap-2 mt-3">
          <button onclick="saveIntegration('${provider}')" class="flex-1 py-1.5 text-sm font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">Save</button>
          ${isActive ? `<button onclick="removeIntegration('${provider}')" class="px-3 py-1.5 text-sm text-red-400 hover:text-red-600 border border-gray-200 rounded-lg">Remove</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

async function saveIntegration(provider) {
  const meta = INTEGRATION_META[provider];
  const config = {};
  for (const f of meta.fields) {
    const el = document.getElementById(`int-${provider}-${f}`);
    if (el && el.value.trim()) config[f] = el.value.trim();
  }
  await apiFetch(`/api/waitlist/${session.pk}/integrations/${provider}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret_key: session.sk, config }),
  });
  loadIntegrations();
}

async function removeIntegration(provider) {
  await apiFetch(`/api/waitlist/${session.pk}/integrations/${provider}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret_key: session.sk }),
  });
  loadIntegrations();
}

// ─── Embed snippets ───────────────────────────────────────────────────────
function renderEmbedSnippets() {
  const origin = window.location.origin;
  document.getElementById('embed-widget').textContent =
    `<script\n  src="${origin}/widget/waitlisted.js"\n  data-waitlisted-key="${session.pk}"\n  data-api="${origin}"\n><\/script>`;

  document.getElementById('embed-proof').textContent =
    `<script\n  src="${origin}/widget/social-proof.js"\n  data-waitlisted-proof-key="${session.pk}"\n  data-api="${origin}"\n  data-label="people waiting"\n><\/script>`;

  document.getElementById('embed-framer').textContent =
    `// In Framer: Add a Code Component\n// Import from: ${origin}/components/framer/WaitlistForm.jsx\n// Set publicKey="${session.pk}" and apiBase="${origin}"`;

  document.querySelectorAll('.copy-code-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.target);
      navigator.clipboard.writeText(target.textContent).then(() => {
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy'; }, 2000);
      });
    });
  });
}

// ─── Event setup ──────────────────────────────────────────────────────────
function setupListeners() {
  document.getElementById('export-btn').addEventListener('click', () => {
    window.location.href = `/api/waitlist/${session.pk}/dashboard/export?secret_key=${encodeURIComponent(session.sk)}`;
  });

  const searchEl = document.getElementById('sub-search');
  searchEl.addEventListener('input', () => {
    clearTimeout(subSearchTimer);
    subSearchTimer = setTimeout(() => loadSubscribers(1, searchEl.value.trim()), 300);
  });

  // Quest modal
  const modal = document.getElementById('quest-modal');
  document.getElementById('add-quest-btn').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('quest-cancel').addEventListener('click', () => modal.classList.add('hidden'));

  document.getElementById('quest-type').addEventListener('change', function () {
    const surveyQ = document.getElementById('quest-question');
    const urlInput = document.getElementById('quest-url');
    if (this.value === 'survey') {
      surveyQ.classList.remove('hidden');
      urlInput.classList.add('hidden');
    } else {
      surveyQ.classList.add('hidden');
      urlInput.classList.remove('hidden');
    }
  });

  document.getElementById('quest-save').addEventListener('click', async () => {
    const type = document.getElementById('quest-type').value;
    const label = document.getElementById('quest-label').value.trim();
    const url = document.getElementById('quest-url').value.trim();
    const question = document.getElementById('quest-question').value.trim();
    const points = parseInt(document.getElementById('quest-points').value) || 10;
    const errEl = document.getElementById('quest-error');

    if (!label) { errEl.textContent = 'Label is required.'; errEl.classList.remove('hidden'); return; }
    errEl.classList.add('hidden');

    const config = type === 'survey' ? { question } : { url };

    await apiFetch(`/api/waitlist/${session.pk}/tasks/manage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret_key: session.sk, type, label, config, points }),
    });

    modal.classList.add('hidden');
    document.getElementById('quest-label').value = '';
    document.getElementById('quest-url').value = '';
    document.getElementById('quest-question').value = '';
    loadQuests();
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────
function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(unixTs) {
  return new Date(unixTs * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
